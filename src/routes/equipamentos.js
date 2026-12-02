/**
 * HUB ES+ - Rotas de Equipamentos com Upload de Imagem
 * Usa multer para receber imagens via multipart/form-data.
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { getPool } = require('../config/database');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { registrarAuditoria, getClientIp } = require('../middleware/auditoria');

router.use(authMiddleware);

// Diretório de upload de imagens de equipamentos
const UPLOAD_DIR = path.join(process.cwd(), process.env.UPLOAD_DIR || 'uploads', 'equipamentos');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Configuração do multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const nome = `equip_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, nome);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024,
    fieldSize: 20 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Tipo de arquivo não permitido. Use JPG, PNG ou WebP.'));
    }
  }
});

// Helper para salvar foto enviada em Base64 (webcam direta)
function salvarBase64Imagem(base64String) {
  if (!base64String || typeof base64String !== 'string') return null;
  const match = base64String.match(/^data:image\/([a-zA-Z0-9\+\-]+);base64,(.+)$/);
  if (!match) return null;

  const ext = match[1] === 'jpeg' ? '.jpg' : `.${match[1]}`;
  const filename = `equip_cam_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
  const filePath = path.join(UPLOAD_DIR, filename);

  const buffer = Buffer.from(match[2], 'base64');
  fs.writeFileSync(filePath, buffer);
  return `/uploads/equipamentos/${filename}`;
}

// GET /api/v1/equipamentos
router.get('/', requirePermission('equipamentos.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const { estado, q } = req.query;
    let conds = ['e.deleted_at IS NULL'];
    let params = [];
    if (estado) { conds.push('e.estado = ?'); params.push(estado); }
    if (q) { conds.push('(e.nome LIKE ? OR e.patrimonio LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
    const [rows] = await pool.query(
      `SELECT e.id, e.nome, e.patrimonio, e.descricao, e.localizacao, e.estado, e.imagem_url,
              e.created_at, e.updated_at,
              e.responsavel_id, u.nome AS responsavel_nome
       FROM equipamentos e
       LEFT JOIN usuarios u ON u.id = e.responsavel_id
       WHERE ${conds.join(' AND ')}
       ORDER BY e.nome ASC`,
      params
    );
    const data = rows.map(r => {
      let imagem_url = r.imagem_url;
      if (imagem_url && imagem_url.startsWith('data:')) {
        imagem_url = `/api/v1/equipamentos/${r.id}/foto`;
      }
      return { ...r, imagem_url };
    });
    return res.json({ success: true, data });
  } catch (err) {
    console.error('[EQUIPAMENTOS] GET:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao listar equipamentos.' });
  }
});

// GET /api/v1/equipamentos/:id/foto
// A listagem reescreve imagens base64 para esta URL; sem esta rota o Express respondia 404.
router.get('/:id/foto', requirePermission('equipamentos.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query('SELECT imagem_url FROM equipamentos WHERE id = ? AND deleted_at IS NULL LIMIT 1', [req.params.id]);
    if (!rows.length || !rows[0].imagem_url) return res.status(404).send('Imagem não encontrada.');
    const imagem = rows[0].imagem_url;
    if (imagem.startsWith('http://') || imagem.startsWith('https://')) return res.redirect(imagem);
    if (imagem.startsWith('/uploads/')) return res.redirect(imagem);
    const match = imagem.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return res.status(400).send('Formato inválido.');
    res.setHeader('Content-Type', match[1]);
    res.setHeader('Cache-Control', 'private, max-age=86400, stale-while-revalidate=604800');
    return res.send(Buffer.from(match[2], 'base64'));
  } catch (err) {
    return res.status(500).send('Erro ao carregar imagem.');
  }
});

// GET /api/v1/equipamentos/:id/historico
// Ficha do patrimônio: dados do bem, movimentações (quando a tabela existir) e ocorrências vinculadas
// (histórico de manutenção corretiva). Espelho da rota equivalente da Function D1.
router.get('/:id/historico', requirePermission('equipamentos.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT e.*, u.nome AS responsavel_nome
       FROM equipamentos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
       WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Equipamento não encontrado.' });
    const equipamento = rows[0];
    if (equipamento.imagem_url && String(equipamento.imagem_url).startsWith('data:')) {
      equipamento.imagem_url = `/api/v1/equipamentos/${equipamento.id}/foto`;
    }

    // A tabela de movimentações patrimoniais pode não existir em bases MySQL antigas
    let movimentacoes = [];
    try {
      const [movs] = await pool.query(
        `SELECT m.* FROM equipamentos_movimentacoes m WHERE m.equipamento_id = ? ORDER BY m.data_movimentacao DESC, m.id DESC`,
        [req.params.id]
      );
      movimentacoes = movs;
    } catch (_) { movimentacoes = []; }

    const [ocorrencias] = await pool.query(
      `SELECT o.id, o.local, o.tipo, o.descricao, o.status, o.nivel_atendimento, o.parecer_tecnico,
              o.created_at, o.updated_at,
              o.usuario_id, ua.nome AS aberto_por_nome,
              o.responsavel_id, ur.nome AS responsavel_nome
       FROM ocorrencias o
       LEFT JOIN usuarios ua ON ua.id = o.usuario_id
       LEFT JOIN usuarios ur ON ur.id = o.responsavel_id
       WHERE o.equipamento_id = ? AND o.deleted_at IS NULL
       ORDER BY o.created_at DESC, o.id DESC`,
      [req.params.id]
    );

    return res.json({ success: true, data: { equipamento, movimentacoes, ocorrencias } });
  } catch (err) {
    console.error('[EQUIPAMENTOS] GET historico:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao carregar o histórico do equipamento.' });
  }
});

// GET /api/v1/equipamentos/:id
router.get('/:id', requirePermission('equipamentos.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT e.id, e.nome, e.patrimonio, e.descricao, e.localizacao, e.estado, e.imagem_url, e.created_at,
              e.responsavel_id, u.nome AS responsavel_nome
       FROM equipamentos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
       WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Equipamento não encontrado.' });
    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao buscar equipamento.' });
  }
});

// POST /api/v1/equipamentos (com upload opcional de imagem ou foto via webcam)
router.post('/', requirePermission('equipamentos.criar'), upload.single('imagem'), async (req, res) => {
  const { nome, patrimonio, descricao, localizacao, estado, responsavel_id, imagem_base64 } = req.body;
  const erros = {};
  if (!nome || nome.trim().length < 3) erros.nome = 'Nome inválido (mínimo 3 caracteres).';
  if (!patrimonio || patrimonio.trim().length < 3) erros.patrimonio = 'Número de patrimônio inválido.';
  if (Object.keys(erros).length > 0) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(422).json({ success: false, message: 'Dados inválidos.', errors: erros });
  }
  try {
    const pool = getPool();
    let imagem_url = req.file ? `/uploads/equipamentos/${req.file.filename}` : null;
    if (!imagem_url && imagem_base64) {
      imagem_url = salvarBase64Imagem(imagem_base64);
    }

    const [result] = await pool.query(
      `INSERT INTO equipamentos (nome, patrimonio, descricao, localizacao, estado, responsavel_id, imagem_url) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [nome.trim(), patrimonio.trim().toUpperCase(), descricao?.trim() || null, localizacao?.trim() || null, estado || 'bom', responsavel_id || null, imagem_url]
    );
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'CRIAR_EQUIPAMENTO', entidade: 'equipamentos', entidade_id: result.insertId, descricao: `Equipamento "${nome.trim()}" (${patrimonio.trim()}) cadastrado.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.status(201).json({ success: true, message: 'Equipamento cadastrado.', data: { id: result.insertId, imagem_url } });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(422).json({ success: false, message: 'Número de patrimônio já cadastrado.', errors: { patrimonio: 'Já em uso.' } });
    }
    console.error('[EQUIPAMENTOS] POST:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao cadastrar equipamento.' });
  }
});

// PUT /api/v1/equipamentos/:id
router.put('/:id', requirePermission('equipamentos.editar'), upload.single('imagem'), async (req, res) => {
  const { nome, patrimonio, descricao, localizacao, estado, responsavel_id, imagem_base64, remover_imagem } = req.body;
  const erros = {};
  if (!nome || nome.trim().length < 3) erros.nome = 'Nome inválido.';
  if (!patrimonio || patrimonio.trim().length < 3) erros.patrimonio = 'Patrimônio inválido.';
  if (Object.keys(erros).length > 0) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(422).json({ success: false, message: 'Dados inválidos.', errors: erros });
  }
  try {
    const pool = getPool();
    // Buscar imagem atual para deletar se substituída ou removida
    const [current] = await pool.query(`SELECT imagem_url FROM equipamentos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [req.params.id]);
    const imagemAtual = current[0]?.imagem_url || null;

    let novaImagem = imagemAtual;
    if (req.file) {
      novaImagem = `/uploads/equipamentos/${req.file.filename}`;
    } else if (imagem_base64) {
      novaImagem = salvarBase64Imagem(imagem_base64);
    } else if (remover_imagem === 'true' || remover_imagem === true) {
      novaImagem = null;
    }

    await pool.query(
      `UPDATE equipamentos SET nome = ?, patrimonio = ?, descricao = ?, localizacao = ?, estado = ?, responsavel_id = ?, imagem_url = ?, updated_at = NOW() WHERE id = ? AND deleted_at IS NULL`,
      [nome.trim(), patrimonio.trim().toUpperCase(), descricao?.trim() || null, localizacao?.trim() || null, estado || 'bom', responsavel_id || null, novaImagem, req.params.id]
    );

    // Remover imagem antiga do disco se substituída ou apagada
    if (imagemAtual && novaImagem !== imagemAtual) {
      const oldPath = path.join(process.cwd(), imagemAtual.replace(/^\//, ''));
      if (fs.existsSync(oldPath)) {
        try { fs.unlinkSync(oldPath); } catch (_) {}
      }
    }

    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'EDITAR_EQUIPAMENTO', entidade: 'equipamentos', entidade_id: parseInt(req.params.id), descricao: `Equipamento #${req.params.id} atualizado.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.json({ success: true, message: 'Equipamento atualizado.', data: { imagem_url: novaImagem } });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(422).json({ success: false, message: 'Número de patrimônio já cadastrado.', errors: { patrimonio: 'Já em uso.' } });
    }
    return res.status(500).json({ success: false, message: 'Erro ao atualizar equipamento.' });
  }
});

// DELETE /api/v1/equipamentos/:id
router.delete('/:id', requirePermission('equipamentos.excluir'), async (req, res) => {
  try {
    const pool = getPool();
    await pool.query(`UPDATE equipamentos SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL`, [req.params.id]);
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'DELETAR_EQUIPAMENTO', entidade: 'equipamentos', entidade_id: parseInt(req.params.id), descricao: `Equipamento #${req.params.id} removido.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.json({ success: true, message: 'Equipamento removido.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao remover equipamento.' });
  }
});

module.exports = router;

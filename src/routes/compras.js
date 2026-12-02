/**
 * HUB ES+ - Rotas de Compras
 * GET    /api/v1/compras
 * GET    /api/v1/compras/:id
 * GET    /api/v1/compras/:id/proposta     (download autenticado do anexo da proposta)
 * POST   /api/v1/compras                  (JSON ou multipart com o campo "proposta")
 * PUT    /api/v1/compras/:id              (JSON ou multipart com o campo "proposta")
 * PATCH  /api/v1/compras/:id/status       (transições validadas)
 * PATCH  /api/v1/compras/:id/entrada      (recebimento + movimentação de estoque opcional)
 * DELETE /api/v1/compras/:id              (soft delete)
 *
 * Ciclo de vida (espelho de functions/api/[[catchall]].js):
 *   pendente   -> em_cotacao | aprovado | cancelado
 *   em_cotacao -> aprovado | cancelado
 *   aprovado   -> entregue (somente pela entrada) | cancelado
 *   entregue e cancelado são finais. ADMIN/ADMINISTRADOR mantêm a edição administrativa (PUT),
 *   podendo pular etapas, mas sem sair de status final nem marcar "entregue" fora da entrada.
 */
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { getPool } = require('../config/database');
const { authMiddleware } = require('../middleware/auth');
const { hasPermission, requirePermission, requireAnyPermission } = require('../middleware/permissions');
const { registrarAuditoria, getClientIp } = require('../middleware/auditoria');

router.use(authMiddleware);

const STATUS_COMPRA_VALIDOS = ['pendente', 'em_cotacao', 'aprovado', 'entregue', 'cancelado'];
const TRANSICOES_COMPRA = {
  pendente: ['em_cotacao', 'aprovado', 'cancelado'],
  em_cotacao: ['aprovado', 'cancelado'],
  aprovado: ['cancelado'],
  entregue: [],
  cancelado: []
};
const ROTULO_STATUS_COMPRA = {
  pendente: 'Pendente', em_cotacao: 'Em cotação', aprovado: 'Aprovado', entregue: 'Entregue', cancelado: 'Cancelado'
};

function validarTransicaoCompra(atual, novo, { administrativo = false } = {}) {
  if (!STATUS_COMPRA_VALIDOS.includes(novo)) return `Status inválido. Use: ${STATUS_COMPRA_VALIDOS.join(', ')}.`;
  if (novo === atual) return null;
  if (novo === 'entregue') return 'O status "Entregue" é registrado somente pela entrada do pedido (botão "Dar entrada").';
  if (['entregue', 'cancelado'].includes(atual)) return `Pedido ${ROTULO_STATUS_COMPRA[atual].toLowerCase()} é final e não pode mudar de status.`;
  if (administrativo) return null;
  const permitidos = TRANSICOES_COMPRA[atual] || [];
  if (!permitidos.includes(novo)) {
    const opcoes = permitidos.map(s => ROTULO_STATUS_COMPRA[s]).join(', ') || 'nenhuma';
    return `Transição inválida: ${ROTULO_STATUS_COMPRA[atual] || atual} → ${ROTULO_STATUS_COMPRA[novo]}. A partir de "${ROTULO_STATUS_COMPRA[atual] || atual}" é permitido: ${opcoes}.`;
  }
  return null;
}

function ehAdministrativo(usuario) {
  return ['ADMIN', 'ADMINISTRADOR'].includes(String(usuario?.perfil || '').toUpperCase());
}

// ─── Upload do anexo da proposta (mesmo padrão de documentos/equipamentos) ───
const UPLOAD_DIR = path.join(process.cwd(), process.env.UPLOAD_DIR || 'uploads', 'compras');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const LIMITE_PROPOSTA_BYTES = 1.5 * 1024 * 1024; // mesmo limite da Function D1
const EXTENSOES_PROPOSTA = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];

const uploadProposta = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `proposta_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`);
    }
  }),
  limits: { fileSize: LIMITE_PROPOSTA_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (EXTENSOES_PROPOSTA.includes(ext)) return cb(null, true);
    const err = new Error('Formato de proposta não suportado. Envie PDF, PNG, JPG ou WEBP.');
    err.status = 415;
    return cb(err);
  }
}).single('proposta');

// Converte erros do multer em respostas JSON no envelope padrão
function receberProposta(req, res, next) {
  uploadProposta(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: 'A proposta deve ter no máximo 1,5 MB.' });
    return res.status(err.status || 422).json({ success: false, message: err.message || 'Falha ao receber o anexo da proposta.' });
  });
}

function validarPrazoEntrega(prazo) {
  if (prazo && !/^\d{4}-\d{2}-\d{2}$/.test(String(prazo))) return 'Prazo de entrega inválido (use o formato AAAA-MM-DD).';
  return null;
}

function descartarUpload(req) {
  if (req.file?.path) fs.promises.unlink(req.file.path).catch(() => {});
}

const SELECT_COLUNAS_COMPRA = `c.id, c.produto, c.descricao, c.quantidade, c.valor_estimado, c.status,
       c.justificativa, c.created_at, c.updated_at,
       c.solicitante_id, u.nome AS solicitante_nome,
       c.setor_id, s.nome AS setor_nome,
       c.fornecedor, c.prazo_entrega, c.proposta_nome,
       CASE WHEN c.proposta_url IS NOT NULL AND c.proposta_url <> '' THEN 1 ELSE 0 END AS tem_proposta,
       c.insumo_id, i.nome AS insumo_nome, c.recebido_em, c.recebido_por, r.nome AS recebido_por_nome`;
const FROM_COMPRAS = `FROM compras c
       LEFT JOIN usuarios u ON u.id = c.solicitante_id
       LEFT JOIN setores s ON s.id = c.setor_id
       LEFT JOIN insumos i ON i.id = c.insumo_id
       LEFT JOIN usuarios r ON r.id = c.recebido_por`;

const PERMISSOES_LEITURA = ['compras.visualizar', 'compras.visualizar_pedidos', 'compras.visualizar_proprias'];

// Busca uma compra respeitando o escopo de visibilidade do perfil
async function buscarCompraVisivel(pool, usuario, id, colunas = SELECT_COLUNAS_COMPRA) {
  const [rows] = await pool.query(
    `SELECT ${colunas}
     ${FROM_COMPRAS}
     WHERE c.id = ? AND c.deleted_at IS NULL
       AND (
         ? = 1
         OR (? = 1 AND c.solicitante_id = ?)
         OR (? = 1 AND c.status IN ('aprovado', 'entregue'))
       ) LIMIT 1`,
    [
      id,
      (await hasPermission(usuario, 'compras.visualizar')) ? 1 : 0,
      (await hasPermission(usuario, 'compras.visualizar_proprias')) ? 1 : 0,
      usuario.id,
      (await hasPermission(usuario, 'compras.visualizar_pedidos')) ? 1 : 0
    ]
  );
  return rows[0] || null;
}

// GET /api/v1/compras
router.get('/', requireAnyPermission(...PERMISSOES_LEITURA), async (req, res) => {
  try {
    const pool = getPool();
    const { status, setor_id, q } = req.query;
    let conds = ['c.deleted_at IS NULL'];
    let params = [];
    const visualizaTodas = await hasPermission(req.usuario, 'compras.visualizar');
    const visualizaProprias = await hasPermission(req.usuario, 'compras.visualizar_proprias');
    const visualizaPedidos = await hasPermission(req.usuario, 'compras.visualizar_pedidos');
    if (!visualizaTodas && visualizaProprias) {
      conds.push('c.solicitante_id = ?');
      params.push(req.usuario.id);
    } else if (!visualizaTodas && visualizaPedidos) {
      conds.push(`c.status IN ('aprovado', 'entregue')`);
    }

    if (status) { conds.push('c.status = ?'); params.push(status); }
    if (setor_id) { conds.push('c.setor_id = ?'); params.push(setor_id); }
    if (q) { conds.push('(c.produto LIKE ? OR c.fornecedor LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }

    const [rows] = await pool.query(
      `SELECT ${SELECT_COLUNAS_COMPRA}
       ${FROM_COMPRAS}
       WHERE ${conds.join(' AND ')}
       ORDER BY c.created_at DESC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[COMPRAS] GET:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao listar compras.' });
  }
});

// GET /api/v1/compras/:id/proposta
router.get('/:id/proposta', requireAnyPermission(...PERMISSOES_LEITURA), async (req, res) => {
  try {
    const pool = getPool();
    const row = await buscarCompraVisivel(pool, req.usuario, req.params.id, 'c.id, c.proposta_url, c.proposta_nome');
    if (!row || !row.proposta_url) return res.status(404).json({ success: false, message: 'Proposta não encontrada para este pedido.' });
    const arquivo = path.join(UPLOAD_DIR, path.basename(String(row.proposta_url)));
    if (!fs.existsSync(arquivo)) return res.status(404).json({ success: false, message: 'Arquivo da proposta não encontrado no servidor.' });
    return res.download(arquivo, row.proposta_nome || path.basename(arquivo));
  } catch (err) {
    console.error('[COMPRAS] GET proposta:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao baixar a proposta.' });
  }
});

// GET /api/v1/compras/:id
router.get('/:id', requireAnyPermission(...PERMISSOES_LEITURA), async (req, res) => {
  try {
    const row = await buscarCompraVisivel(getPool(), req.usuario, req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Compra não encontrada.' });
    return res.json({ success: true, data: row });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao buscar compra.' });
  }
});

// POST /api/v1/compras
router.post('/', requirePermission('compras.criar'), receberProposta, async (req, res) => {
  const { produto, descricao, quantidade, valor_estimado, setor_id, justificativa, fornecedor, prazo_entrega } = req.body;
  const isAdminGeral = ehAdministrativo(req.usuario);
  const statusInicial = isAdminGeral ? 'aprovado' : 'pendente';
  const qtd = quantidade === undefined || quantidade === null || quantidade === '' ? 1 : Number(quantidade);
  if (typeof produto !== 'string' || produto.trim().length < 3) {
    descartarUpload(req);
    return res.status(422).json({ success: false, message: 'Produto inválido.', errors: { produto: 'Mínimo 3 caracteres.' } });
  }
  if (!Number.isInteger(qtd) || qtd < 1) {
    descartarUpload(req);
    return res.status(422).json({ success: false, message: 'Quantidade inválida.', errors: { quantidade: 'Informe um inteiro maior que zero.' } });
  }
  const erroPrazo = validarPrazoEntrega(prazo_entrega);
  if (erroPrazo) { descartarUpload(req); return res.status(422).json({ success: false, message: erroPrazo }); }
  try {
    const pool = getPool();
    // Quem só enxerga as próprias solicitações (ex.: LIMPEZA) pede sempre para o próprio setor
    const somenteProprias = (await hasPermission(req.usuario, 'compras.visualizar_proprias')) &&
      !(await hasPermission(req.usuario, 'compras.visualizar'));
    const [result] = await pool.query(
      `INSERT INTO compras (produto, descricao, quantidade, valor_estimado, solicitante_id, setor_id, status, justificativa,
                            fornecedor, prazo_entrega, proposta_url, proposta_nome)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        produto.trim(),
        descricao?.trim() || null,
        qtd,
        valor_estimado !== undefined && valor_estimado !== null && valor_estimado !== '' ? Number(valor_estimado) : null,
        req.usuario.id,
        somenteProprias ? (req.usuario.setor_id || null) : (setor_id || req.usuario.setor_id || null),
        statusInicial,
        justificativa?.trim() || null,
        fornecedor ? String(fornecedor).trim() : null,
        prazo_entrega || null,
        req.file ? `/uploads/compras/${req.file.filename}` : null,
        req.file ? req.file.originalname : null
      ]
    );
    await registrarAuditoria({
      usuario_id: req.usuario.id,
      acao: isAdminGeral ? 'GERAR_PEDIDO_COMPRA' : 'SOLICITAR_COMPRA',
      entidade: 'compras',
      entidade_id: result.insertId,
      descricao: `${isAdminGeral ? 'Pedido' : 'Solicitação'} "${produto.trim()}" criada${req.file ? ' com proposta anexada' : ''}.`,
      ip: getClientIp(req),
      user_agent: req.headers['user-agent']
    });
    return res.status(201).json({
      success: true,
      message: isAdminGeral ? 'Pedido de compra gerado para entrada.' : 'Solicitação de compra criada.',
      data: { id: result.insertId, status: statusInicial }
    });
  } catch (err) {
    descartarUpload(req);
    console.error('[COMPRAS] POST:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao criar compra.' });
  }
});

// PUT /api/v1/compras/:id
// Admin/Gestor (compras.editar) editam o pedido; o solicitante edita a própria solicitação enquanto pendente
router.put('/:id', receberProposta, async (req, res) => {
  const { produto, descricao, quantidade, valor_estimado, setor_id, justificativa, status, solicitante_id, fornecedor, prazo_entrega, remover_proposta } = req.body;
  if (!produto || String(produto).trim().length < 3) {
    descartarUpload(req);
    return res.status(422).json({ success: false, message: 'Produto inválido.', errors: { produto: 'Mínimo 3 caracteres.' } });
  }
  const qtd = quantidade === undefined || quantidade === null || quantidade === '' ? 1 : Number(quantidade);
  if (!Number.isInteger(qtd) || qtd < 1) {
    descartarUpload(req);
    return res.status(422).json({ success: false, message: 'Quantidade inválida.', errors: { quantidade: 'Informe um número inteiro maior que zero.' } });
  }
  const erroPrazo = validarPrazoEntrega(prazo_entrega);
  if (erroPrazo) { descartarUpload(req); return res.status(422).json({ success: false, message: erroPrazo }); }

  try {
    const pool = getPool();
    const [existing] = await pool.query(`SELECT * FROM compras WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [req.params.id]);
    if (!existing.length) {
      descartarUpload(req);
      return res.status(404).json({ success: false, message: 'Compra não encontrada.' });
    }

    const currentItem = existing[0];
    const isAdmin = ehAdministrativo(req.usuario);
    const canEditGeneral = isAdmin || (await hasPermission(req.usuario, 'compras.editar'));
    const isOwner = Number(currentItem.solicitante_id) === Number(req.usuario.id);
    const isPending = currentItem.status === 'pendente';

    if (!canEditGeneral && !(isOwner && isPending)) {
      descartarUpload(req);
      return res.status(403).json({
        success: false,
        message: 'Você só pode editar a sua própria solicitação enquanto ela estiver com status pendente.'
      });
    }
    // Pedidos finalizados (entregue/cancelado) só recebem edição administrativa
    if (!isAdmin && ['entregue', 'cancelado'].includes(currentItem.status)) {
      descartarUpload(req);
      return res.status(409).json({ success: false, message: `Pedido ${ROTULO_STATUS_COMPRA[currentItem.status].toLowerCase()} é final e não pode mais ser editado.` });
    }

    let statusFinal = currentItem.status;
    if (canEditGeneral && status && status !== currentItem.status) {
      const erroTransicao = validarTransicaoCompra(currentItem.status, status, { administrativo: isAdmin });
      if (erroTransicao) {
        descartarUpload(req);
        return res.status(erroTransicao.startsWith('Status inválido') ? 422 : 409).json({ success: false, message: erroTransicao });
      }
      statusFinal = status;
    }

    let solicitanteFinal = currentItem.solicitante_id;
    if (isAdmin && solicitante_id !== undefined && solicitante_id !== null && solicitante_id !== '') {
      solicitanteFinal = Number(solicitante_id) || null;
    }
    const setorFinal = (canEditGeneral && setor_id !== undefined && setor_id !== null && setor_id !== '')
      ? Number(setor_id)
      : currentItem.setor_id;
    const valorFinal = (valor_estimado !== undefined && valor_estimado !== null && valor_estimado !== '')
      ? Number(valor_estimado)
      : (canEditGeneral ? null : currentItem.valor_estimado);
    const justificativaFinal = justificativa !== undefined ? (justificativa?.trim() || null) : currentItem.justificativa;
    const removerProposta = remover_proposta === true || remover_proposta === 'true' || remover_proposta === '1';
    const propostaUrl = req.file ? `/uploads/compras/${req.file.filename}` : (removerProposta ? null : currentItem.proposta_url);
    const propostaNome = req.file ? req.file.originalname : (removerProposta ? null : currentItem.proposta_nome);

    await pool.query(
      `UPDATE compras
       SET produto = ?, descricao = ?, quantidade = ?, valor_estimado = ?, setor_id = ?, solicitante_id = ?, status = ?, justificativa = ?,
           fornecedor = ?, prazo_entrega = ?, proposta_url = ?, proposta_nome = ?, updated_at = NOW()
       WHERE id = ? AND deleted_at IS NULL`,
      [
        String(produto).trim(),
        descricao?.trim() || null,
        qtd,
        valorFinal,
        setorFinal,
        solicitanteFinal,
        statusFinal,
        justificativaFinal,
        fornecedor !== undefined ? (fornecedor ? String(fornecedor).trim() : null) : currentItem.fornecedor,
        prazo_entrega !== undefined ? (prazo_entrega || null) : currentItem.prazo_entrega,
        propostaUrl,
        propostaNome,
        req.params.id
      ]
    );

    const descAuditoria = isAdmin
      ? `Compra #${req.params.id} ("${String(produto).trim()}") editada integralmente pelo Administrador (${req.usuario.nome}). Status: ${statusFinal}.`
      : `Solicitação de compra #${req.params.id} editada por ${req.usuario.nome}. Status: ${statusFinal}.`;

    await registrarAuditoria({
      usuario_id: req.usuario.id,
      acao: 'EDITAR_COMPRA',
      entidade: 'compras',
      entidade_id: parseInt(req.params.id, 10),
      descricao: descAuditoria + (req.file ? ' Proposta anexada.' : (removerProposta ? ' Proposta removida.' : '')),
      ip: getClientIp(req),
      user_agent: req.headers['user-agent']
    });

    return res.json({
      success: true,
      message: isAdmin ? 'Pedido de compra atualizado com sucesso.' : 'Sua solicitação de compra foi atualizada com sucesso!'
    });
  } catch (err) {
    descartarUpload(req);
    console.error('[COMPRAS] PUT /:id:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao atualizar compra.' });
  }
});

// PATCH /api/v1/compras/:id/status
router.patch('/:id/status', requirePermission('compras.aprovar'), async (req, res) => {
  const { status, justificativa } = req.body;
  try {
    const pool = getPool();
    const [current] = await pool.query(`SELECT status, produto FROM compras WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [req.params.id]);
    if (!current.length) return res.status(404).json({ success: false, message: 'Compra não encontrada.' });
    const erroTransicao = validarTransicaoCompra(current[0].status, status);
    if (erroTransicao) {
      return res.status(erroTransicao.startsWith('Status inválido') ? 422 : 409).json({ success: false, message: erroTransicao });
    }
    // Atualização condicionada ao status lido: evita sobrescrever uma mudança concorrente
    const [upd] = await pool.query(
      `UPDATE compras SET status = ?, justificativa = COALESCE(?, justificativa), updated_at = NOW() WHERE id = ? AND status = ? AND deleted_at IS NULL`,
      [status, justificativa || null, req.params.id, current[0].status]
    );
    if (!upd.affectedRows) {
      return res.status(409).json({ success: false, message: 'O pedido foi alterado por outro usuário. Atualize a lista e tente novamente.' });
    }
    await registrarAuditoria({
      usuario_id: req.usuario.id, acao: 'ALTERAR_STATUS_COMPRA', entidade: 'compras', entidade_id: parseInt(req.params.id),
      descricao: `Status da compra "${current[0].produto}" alterado de "${current[0].status}" para "${status}".`,
      ip: getClientIp(req), user_agent: req.headers['user-agent']
    });
    return res.json({ success: true, message: `Status atualizado para ${ROTULO_STATUS_COMPRA[status]}.` });
  } catch (err) {
    console.error('[COMPRAS] PATCH status:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao alterar status.' });
  }
});

// PATCH /api/v1/compras/:id/entrada
// Recebe um pedido aprovado. destino_estoque: 'vincular' (insumo_id), 'criar' (novo insumo) ou 'nenhum' (serviços).
// A saída de 'aprovado' é atômica e o estoque é movimentado na mesma transação, uma única vez.
router.patch('/:id/entrada', requirePermission('compras.receber'), async (req, res) => {
  const destino = String(req.body?.destino_estoque || 'nenhum').trim().toLowerCase();
  if (!['vincular', 'criar', 'nenhum'].includes(destino)) {
    return res.status(422).json({ success: false, message: 'Destino de estoque inválido. Use vincular, criar ou nenhum.' });
  }
  const pool = getPool();
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [compras] = await conn.query(
      `SELECT id, produto, quantidade, status, setor_id FROM compras WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE`,
      [req.params.id]
    );
    if (!compras.length) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Compra não encontrada.' });
    }
    const compra = compras[0];
    if (compra.status !== 'aprovado') {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'A entrada só pode ser registrada para um pedido aprovado e ainda não recebido.' });
    }

    let insumoId = null;
    if (destino === 'vincular') {
      const [insumos] = await conn.query(`SELECT id FROM insumos WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE`, [Number(req.body.insumo_id) || 0]);
      if (!insumos.length) {
        await conn.rollback();
        return res.status(422).json({ success: false, message: 'Selecione um insumo existente para vincular a entrada.' });
      }
      insumoId = insumos[0].id;
    } else if (destino === 'criar') {
      const nome = String(req.body.novo_insumo_nome || compra.produto || '').trim();
      if (nome.length < 2) {
        await conn.rollback();
        return res.status(422).json({ success: false, message: 'Informe o nome do novo insumo.' });
      }
      const [novo] = await conn.query(
        `INSERT INTO insumos (nome, descricao, quantidade, estoque_minimo, unidade, setor_id) VALUES (?, ?, 0, ?, ?, ?)`,
        [nome, `Cadastrado na entrada do pedido de compra #${compra.id}.`, Math.max(0, parseInt(req.body.novo_insumo_estoque_minimo, 10) || 1),
          String(req.body.novo_insumo_unidade || 'unid').trim() || 'unid', compra.setor_id || null]
      );
      insumoId = novo.insertId;
    }

    const [upd] = await conn.query(
      `UPDATE compras SET status = 'entregue', recebido_por = ?, recebido_em = NOW(), insumo_id = ?, updated_at = NOW()
       WHERE id = ? AND status = 'aprovado' AND deleted_at IS NULL`,
      [req.usuario.id, insumoId, compra.id]
    );
    if (!upd.affectedRows) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'A entrada só pode ser registrada para um pedido aprovado e ainda não recebido.' });
    }

    let novaQuantidade = null;
    if (insumoId) {
      const qtd = Number(compra.quantidade || 0);
      await conn.query(`UPDATE insumos SET quantidade = quantidade + ?, updated_at = NOW() WHERE id = ?`, [qtd, insumoId]);
      await conn.query(
        `INSERT INTO estoque_movimentacoes (insumo_id, usuario_id, tipo, quantidade, observacao) VALUES (?, ?, 'ENTRADA', ?, ?)`,
        [insumoId, req.usuario.id, qtd, `Entrada do pedido de compra #${compra.id} (${compra.produto}).`]
      );
      const [[saldo]] = await conn.query(`SELECT quantidade FROM insumos WHERE id = ?`, [insumoId]);
      novaQuantidade = saldo ? Number(saldo.quantidade) : null;
    }
    await conn.commit();

    if (destino === 'criar') {
      await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'CRIAR_INSUMO', entidade: 'insumos', entidade_id: insumoId, descricao: `Insumo cadastrado na entrada do pedido #${compra.id}.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    }
    await registrarAuditoria({
      usuario_id: req.usuario.id,
      acao: 'REGISTRAR_ENTRADA_COMPRA',
      entidade: 'compras',
      entidade_id: compra.id,
      descricao: insumoId
        ? `Entrada do pedido #${compra.id} registrada: +${compra.quantidade} no insumo #${insumoId}.`
        : `Entrada do pedido #${compra.id} registrada sem movimentação de estoque.`,
      ip: getClientIp(req),
      user_agent: req.headers['user-agent']
    });
    return res.json({
      success: true,
      message: insumoId ? `Entrada registrada e estoque atualizado (+${compra.quantidade}).` : 'Entrada do pedido registrada (sem movimentação de estoque).',
      data: { insumo_id: insumoId, nova_quantidade: novaQuantidade }
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('[COMPRAS] ENTRADA:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao registrar entrada do pedido.' });
  } finally {
    if (conn) conn.release();
  }
});

// DELETE /api/v1/compras/:id (soft delete)
router.delete('/:id', requirePermission('compras.excluir'), async (req, res) => {
  try {
    const pool = getPool();
    const [upd] = await pool.query(`UPDATE compras SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL`, [req.params.id]);
    if (!upd.affectedRows) return res.status(404).json({ success: false, message: 'Compra não encontrada.' });
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'DELETAR_COMPRA', entidade: 'compras', entidade_id: parseInt(req.params.id), descricao: `Compra #${req.params.id} removida.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.json({ success: true, message: 'Compra removida.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao remover compra.' });
  }
});

module.exports = router;

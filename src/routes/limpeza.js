/**
 * HUB ES+ - Rotas de Limpeza, Ocorrências, Eventos, Equipamentos, Insumos, Comunicados, Auditoria e Dashboard
 * Agrupados por recurso em arquivos separados conforme o padrão REST.
 */

// ── LIMPEZA ──────────────────────────────────────────────────────────────────
const express = require('express');
const router = express.Router();
const { getPool } = require('../config/database');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { registrarAuditoria, getClientIp } = require('../middleware/auditoria');

router.use(authMiddleware);

// Vistoria: status aceitos (limpo/não limpo são apelidos de concluido/pendente) e checklist padrão
const STATUS_LIMPEZA_VALIDOS = ['pendente', 'em_execucao', 'concluido'];
const CHECKLIST_LIMPEZA_ITENS = ['recolhimento_lixo', 'higienizacao_pisos', 'reposicao_sabonete', 'reposicao_papel'];

function normalizarStatusLimpeza(status) {
  const s = String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (s === 'limpo') return 'concluido';
  if (s === 'nao_limpo') return 'pendente';
  return s;
}

// undefined = não informado (mantém o atual); null = limpar; objeto/JSON = itens marcados
function normalizarChecklistLimpeza(valor) {
  if (valor === undefined) return undefined;
  if (valor === null || valor === '') return null;
  let obj = valor;
  if (typeof valor === 'string') {
    try { obj = JSON.parse(valor); } catch (_) { return null; }
  }
  if (!obj || typeof obj !== 'object') return null;
  const limpo = {};
  for (const chave of CHECKLIST_LIMPEZA_ITENS) limpo[chave] = !!obj[chave];
  return JSON.stringify(limpo);
}

// GET /api/v1/limpeza
router.get('/', requirePermission('limpeza.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const { status, q } = req.query;
    let conds = ['l.deleted_at IS NULL'];
    let params = [];
    if (status) { conds.push('l.status = ?'); params.push(status); }
    if (q) { conds.push('l.local LIKE ?'); params.push(`%${q}%`); }
    const [rows] = await pool.query(
      `SELECT l.id, l.local, l.descricao, l.status, l.data_prevista, l.checklist, l.observacoes, l.created_at, l.updated_at,
              l.responsavel_id, u.nome AS responsavel_nome
       FROM limpeza l
       LEFT JOIN usuarios u ON u.id = l.responsavel_id
       WHERE ${conds.join(' AND ')}
       ORDER BY l.created_at DESC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[LIMPEZA] GET:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao listar tarefas de limpeza.' });
  }
});

// GET /api/v1/limpeza/:id
router.get('/:id', requirePermission('limpeza.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT l.id, l.local, l.descricao, l.status, l.data_prevista, l.checklist, l.observacoes, l.created_at, l.updated_at,
              l.responsavel_id, u.nome AS responsavel_nome
       FROM limpeza l LEFT JOIN usuarios u ON u.id = l.responsavel_id
       WHERE l.id = ? AND l.deleted_at IS NULL LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Registro não encontrado.' });
    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao buscar registro.' });
  }
});

// POST /api/v1/limpeza
router.post('/', requirePermission('limpeza.criar'), async (req, res) => {
  const { local, descricao, responsavel_id, data_prevista, status, checklist, observacoes } = req.body;
  if (!local || String(local).trim().length < 3) {
    return res.status(422).json({ success: false, message: 'Local inválido.', errors: { local: 'Mínimo 3 caracteres.' } });
  }
  const statusInicial = normalizarStatusLimpeza(status || 'pendente');
  if (!STATUS_LIMPEZA_VALIDOS.includes(statusInicial)) {
    return res.status(422).json({ success: false, message: 'Status de limpeza inválido.' });
  }
  try {
    const pool = getPool();
    const [result] = await pool.query(
      `INSERT INTO limpeza (local, descricao, responsavel_id, data_prevista, status, checklist, observacoes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [String(local).trim(), descricao?.trim() || null, responsavel_id || req.usuario.id, data_prevista || null, statusInicial,
        normalizarChecklistLimpeza(checklist) || null, observacoes ? String(observacoes).trim() : null]
    );
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'CRIAR_LIMPEZA', entidade: 'limpeza', entidade_id: result.insertId, descricao: `Tarefa de limpeza no local "${local.trim()}" criada.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.status(201).json({ success: true, message: 'Tarefa de limpeza criada.', data: { id: result.insertId } });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao criar tarefa.' });
  }
});

// PUT /api/v1/limpeza/:id
router.put('/:id', requirePermission('limpeza.editar'), async (req, res) => {
  const { local, descricao, responsavel_id, data_prevista, status, checklist, observacoes } = req.body;
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT * FROM limpeza WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Registro de limpeza não encontrado.' });
    }
    const atual = rows[0];

    const novoLocal = local !== undefined && local !== null ? String(local).trim() : atual.local;
    if (!novoLocal || novoLocal.length < 3) {
      return res.status(422).json({ success: false, message: 'Local inválido (mínimo 3 caracteres).' });
    }

    const novaDescricao = descricao !== undefined ? (descricao?.trim() || null) : atual.descricao;
    const novoResponsavelId = responsavel_id !== undefined ? (responsavel_id || null) : atual.responsavel_id;
    const novaDataPrevista = data_prevista !== undefined ? (data_prevista || null) : atual.data_prevista;

    const novoStatus = status !== undefined ? normalizarStatusLimpeza(status) : atual.status;
    if (!STATUS_LIMPEZA_VALIDOS.includes(novoStatus)) {
      return res.status(422).json({ success: false, message: 'Status de limpeza inválido.' });
    }
    const checklistNorm = normalizarChecklistLimpeza(checklist);
    const novoChecklist = checklistNorm !== undefined ? checklistNorm : (atual.checklist ?? null);
    const novasObservacoes = observacoes !== undefined ? (observacoes ? String(observacoes).trim() : null) : (atual.observacoes ?? null);

    await pool.query(
      `UPDATE limpeza SET local = ?, descricao = ?, responsavel_id = ?, data_prevista = ?, status = ?, checklist = ?, observacoes = ?, updated_at = NOW()
       WHERE id = ? AND deleted_at IS NULL`,
      [novoLocal, novaDescricao, novoResponsavelId, novaDataPrevista, novoStatus, novoChecklist, novasObservacoes, req.params.id]
    );

    await registrarAuditoria({
      usuario_id: req.usuario.id,
      acao: 'EDITAR_LIMPEZA',
      entidade: 'limpeza',
      entidade_id: parseInt(req.params.id),
      descricao: `Tarefa de limpeza #${req.params.id} (${novoLocal}) editada. Status: ${novoStatus}.`,
      ip: getClientIp(req),
      user_agent: req.headers['user-agent']
    });

    return res.json({ success: true, message: 'Tarefa de limpeza atualizada com sucesso.' });
  } catch (err) {
    console.error('[LIMPEZA] PUT:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao atualizar tarefa.' });
  }
});

// PATCH /api/v1/limpeza/:id/status (Alternar se está limpo ou não)
router.patch('/:id/status', requirePermission('limpeza.editar'), async (req, res) => {
  const { status, checklist, observacoes } = req.body;
  if (!status) {
    return res.status(422).json({ success: false, message: 'O status é obrigatório.' });
  }

  const statusNormalizado = normalizarStatusLimpeza(status);
  if (!STATUS_LIMPEZA_VALIDOS.includes(statusNormalizado)) {
    return res.status(422).json({
      success: false,
      message: 'Status inválido. Use limpo, nao_limpo, pendente, em_execucao ou concluido.'
    });
  }

  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT id, local, status, checklist, observacoes FROM limpeza WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Registro de limpeza não encontrado.' });
    }

    const anterior = rows[0].status;
    const checklistNorm = normalizarChecklistLimpeza(checklist);
    await pool.query(
      `UPDATE limpeza SET status = ?, checklist = ?, observacoes = ?, updated_at = NOW() WHERE id = ? AND deleted_at IS NULL`,
      [
        statusNormalizado,
        checklistNorm !== undefined ? checklistNorm : (rows[0].checklist ?? null),
        observacoes !== undefined ? (observacoes ? String(observacoes).trim() : null) : (rows[0].observacoes ?? null),
        req.params.id
      ]
    );

    const descStatus = statusNormalizado === 'concluido' ? 'Limpo' : (statusNormalizado === 'pendente' ? 'Não Limpo' : statusNormalizado);

    await registrarAuditoria({
      usuario_id: req.usuario.id,
      acao: 'ATUALIZAR_STATUS_LIMPEZA',
      entidade: 'limpeza',
      entidade_id: parseInt(req.params.id),
      descricao: `Status de limpeza no local "${rows[0].local}" alterado de "${anterior}" para "${statusNormalizado}".`,
      ip: getClientIp(req),
      user_agent: req.headers['user-agent']
    });

    return res.json({
      success: true,
      message: `Status atualizado: ambiente marcado como ${descStatus}.`,
      data: { id: parseInt(req.params.id), status: statusNormalizado }
    });
  } catch (err) {
    console.error('[LIMPEZA] PATCH /status:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao atualizar status de limpeza.' });
  }
});

// DELETE /api/v1/limpeza/:id
router.delete('/:id', requirePermission('limpeza.excluir'), async (req, res) => {
  try {
    const pool = getPool();
    await pool.query(`UPDATE limpeza SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL`, [req.params.id]);
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'DELETAR_LIMPEZA', entidade: 'limpeza', entidade_id: parseInt(req.params.id), descricao: `Limpeza #${req.params.id} removida.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.json({ success: true, message: 'Tarefa removida.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao remover tarefa.' });
  }
});

module.exports = router;

/**
 * HUB ES+ - Rotas de Eventos (Agenda)
 */
const express = require('express');
const router = express.Router();
const { getPool } = require('../config/database');
const { authMiddleware } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { registrarAuditoria, getClientIp } = require('../middleware/auditoria');
const {
  VISIBILIDADES_EVENTO,
  validarPeriodoEvento,
  buscarConflitoEvento,
  mensagemConflitoEvento
} = require('../services/agenda');

router.use(authMiddleware);

// GET /api/v1/eventos
router.get('/', requirePermission('eventos.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const { status, q } = req.query;
    let conds = ['e.deleted_at IS NULL'];
    let params = [];
    if (status) { conds.push('e.status = ?'); params.push(status); }
    if (q) { conds.push('(e.titulo LIKE ? OR e.local LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
    const [rows] = await pool.query(
      `SELECT e.id, e.titulo, e.local, e.descricao, e.data, e.data_fim, e.status, e.created_at,
              e.participantes, e.setor_id, COALESCE(e.visibilidade, 'publico') AS visibilidade, s.nome AS setor_nome,
              e.responsavel_id, u.nome AS responsavel_nome
       FROM eventos e
       LEFT JOIN usuarios u ON u.id = e.responsavel_id
       LEFT JOIN setores s ON s.id = e.setor_id
       WHERE ${conds.join(' AND ')}
       ORDER BY e.data ASC`,
      params
    );
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[EVENTOS] GET:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao listar eventos.' });
  }
});

// GET /api/v1/eventos/:id
router.get('/:id', requirePermission('eventos.visualizar'), async (req, res) => {
  try {
    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT e.id, e.titulo, e.local, e.descricao, e.data, e.data_fim, e.status, e.created_at,
              e.participantes, e.setor_id, COALESCE(e.visibilidade, 'publico') AS visibilidade, s.nome AS setor_nome,
              e.responsavel_id, u.nome AS responsavel_nome
       FROM eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
       LEFT JOIN setores s ON s.id = e.setor_id
       WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Evento não encontrado.' });
    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao buscar evento.' });
  }
});

// Valida participantes (número estimado) e visibilidade; devolve { erro } ou os valores normalizados
function normalizarExtrasEvento({ participantes, visibilidade }, atual = {}) {
  let qtd = atual.participantes ?? null;
  if (participantes !== undefined) {
    qtd = participantes === null || participantes === '' ? null : parseInt(participantes, 10);
    if (qtd !== null && (!Number.isFinite(qtd) || qtd < 0)) return { erro: 'Número de participantes inválido.' };
  }
  const visib = visibilidade !== undefined && visibilidade !== null && visibilidade !== ''
    ? String(visibilidade).trim().toLowerCase()
    : (atual.visibilidade || 'publico');
  if (!VISIBILIDADES_EVENTO.includes(visib)) return { erro: 'Visibilidade inválida. Use publico ou interno.' };
  return { participantes: qtd, visibilidade: visib };
}

// POST /api/v1/eventos
router.post('/', requirePermission('eventos.criar'), async (req, res) => {
  const { titulo, local, descricao, data, data_fim, responsavel_id, status, setor_id } = req.body;
  const erros = {};
  if (!local || String(local).trim().length < 3) erros.local = 'Local inválido (mínimo 3 caracteres).';
  if (!data) erros.data = 'Data do evento é obrigatória.';
  if (Object.keys(erros).length > 0) {
    return res.status(422).json({ success: false, message: 'Dados inválidos.', errors: erros });
  }
  const erroPeriodo = validarPeriodoEvento(data, data_fim);
  if (erroPeriodo) return res.status(422).json({ success: false, message: erroPeriodo, errors: { data_fim: erroPeriodo } });
  const extras = normalizarExtrasEvento(req.body);
  if (extras.erro) return res.status(422).json({ success: false, message: extras.erro });
  const statusInicial = status || 'agendado';
  try {
    const pool = getPool();
    if (statusInicial !== 'cancelado') {
      const conflito = await buscarConflitoEvento(pool, { local, data, data_fim });
      if (conflito) return res.status(409).json({ success: false, message: mensagemConflitoEvento(conflito), data: { conflito_id: conflito.id } });
    }
    const [result] = await pool.query(
      `INSERT INTO eventos (titulo, local, descricao, data, data_fim, responsavel_id, status, participantes, setor_id, visibilidade)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [titulo?.trim() || null, String(local).trim(), descricao?.trim() || null, data, data_fim, responsavel_id || req.usuario.id, statusInicial,
        extras.participantes, setor_id ? Number(setor_id) : null, extras.visibilidade]
    );
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'CRIAR_EVENTO', entidade: 'eventos', entidade_id: result.insertId, descricao: `Evento "${titulo || local}" criado (${extras.visibilidade}).`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.status(201).json({ success: true, message: 'Evento criado.', data: { id: result.insertId } });
  } catch (err) {
    console.error('[EVENTOS] POST:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao criar evento.' });
  }
});

// PUT /api/v1/eventos/:id
router.put('/:id', requirePermission('eventos.editar'), async (req, res) => {
  const { titulo, local, descricao, data, data_fim, responsavel_id, status, setor_id } = req.body;
  try {
    const pool = getPool();
    const [atuais] = await pool.query(`SELECT * FROM eventos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [req.params.id]);
    if (!atuais.length) return res.status(404).json({ success: false, message: 'Evento não encontrado.' });
    const atual = atuais[0];
    const localFinal = local ? String(local).trim() : atual.local;
    const dataFinal = data || atual.data;
    const dataFimFinal = data_fim !== undefined ? (data_fim || null) : atual.data_fim;
    const statusFinal = status || atual.status || 'agendado';
    if (String(localFinal).length < 3) {
      return res.status(422).json({ success: false, message: 'Local inválido.', errors: { local: 'Mínimo 3 caracteres.' } });
    }
    const erroPeriodo = validarPeriodoEvento(dataFinal, dataFimFinal);
    if (erroPeriodo) return res.status(422).json({ success: false, message: erroPeriodo, errors: { data_fim: erroPeriodo } });
    const extras = normalizarExtrasEvento(req.body, atual);
    if (extras.erro) return res.status(422).json({ success: false, message: extras.erro });
    if (statusFinal !== 'cancelado') {
      const conflito = await buscarConflitoEvento(pool, { local: localFinal, data: dataFinal, data_fim: dataFimFinal, ignorarId: req.params.id });
      if (conflito) return res.status(409).json({ success: false, message: mensagemConflitoEvento(conflito), data: { conflito_id: conflito.id } });
    }
    await pool.query(
      `UPDATE eventos SET titulo = ?, local = ?, descricao = ?, data = ?, data_fim = ?, responsavel_id = ?, status = ?,
              participantes = ?, setor_id = ?, visibilidade = ?, updated_at = NOW()
       WHERE id = ? AND deleted_at IS NULL`,
      [
        titulo !== undefined ? (titulo?.trim() || null) : atual.titulo,
        localFinal,
        descricao !== undefined ? (descricao?.trim() || null) : atual.descricao,
        dataFinal,
        dataFimFinal,
        responsavel_id !== undefined ? (responsavel_id || null) : atual.responsavel_id,
        statusFinal,
        extras.participantes,
        setor_id !== undefined ? (setor_id ? Number(setor_id) : null) : (atual.setor_id ?? null),
        extras.visibilidade,
        req.params.id
      ]
    );
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'EDITAR_EVENTO', entidade: 'eventos', entidade_id: parseInt(req.params.id), descricao: `Evento #${req.params.id} atualizado.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.json({ success: true, message: 'Evento atualizado.' });
  } catch (err) {
    console.error('[EVENTOS] PUT:', err.message);
    return res.status(500).json({ success: false, message: 'Erro ao atualizar evento.' });
  }
});

// DELETE /api/v1/eventos/:id
router.delete('/:id', requirePermission('eventos.excluir'), async (req, res) => {
  try {
    const pool = getPool();
    await pool.query(`UPDATE eventos SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL`, [req.params.id]);
    await registrarAuditoria({ usuario_id: req.usuario.id, acao: 'DELETAR_EVENTO', entidade: 'eventos', entidade_id: parseInt(req.params.id), descricao: `Evento #${req.params.id} removido.`, ip: getClientIp(req), user_agent: req.headers['user-agent'] });
    return res.json({ success: true, message: 'Evento removido.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Erro ao remover evento.' });
  }
});

module.exports = router;

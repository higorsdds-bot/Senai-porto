/**
 * HUB ES+ - Regras da Agenda (reserva de espaços)
 * Espelho das funções equivalentes em functions/api/[[catchall]].js (Cloudflare D1).
 *
 * - O término do evento é obrigatório e deve ser posterior ao início.
 * - Dois eventos ativos (não excluídos e não cancelados) no mesmo espaço não podem ter horários sobrepostos.
 *   O espaço é comparado sem diferenciar maiúsculas/minúsculas e espaços extras.
 * - Eventos antigos sem término contam como 1 hora de duração na verificação de conflito.
 */

const DURACAO_PADRAO_EVENTO_MIN = 60;
const VISIBILIDADES_EVENTO = ['publico', 'interno'];

function normalizarLocalEvento(local) {
  return String(local || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Converte "YYYY-MM-DD[T ]HH:MM" (ou Date do mysql2, em horário local) em minutos absolutos
function minutosDataHora(valor) {
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null;
    return Date.UTC(valor.getFullYear(), valor.getMonth(), valor.getDate(), valor.getHours(), valor.getMinutes()) / 60000;
  }
  const m = String(valor || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / 60000;
}

function formatarDataHoraBR(valor) {
  const min = minutosDataHora(valor);
  if (min === null) return String(valor || '');
  const d = new Date(min * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function validarPeriodoEvento(data, dataFim) {
  const ini = minutosDataHora(data);
  if (ini === null) return 'Informe uma data e horário de início válidos.';
  if (!dataFim) return 'Informe a data e o horário de término do evento.';
  const fim = minutosDataHora(dataFim);
  if (fim === null) return 'Informe uma data e horário de término válidos.';
  if (fim <= ini) return 'O término do evento deve ser posterior ao início.';
  return null;
}

function intervaloEvento(data, dataFim) {
  const ini = minutosDataHora(data);
  if (ini === null) return null;
  let fim = minutosDataHora(dataFim);
  if (fim === null || fim <= ini) fim = ini + DURACAO_PADRAO_EVENTO_MIN;
  return [ini, fim];
}

function diaIso(minutos) {
  return new Date(minutos * 60000).toISOString().slice(0, 10);
}

/**
 * Retorna o primeiro evento ativo no mesmo espaço com horário sobreposto (ou null).
 * @param {import('mysql2/promise').Pool} pool
 */
async function buscarConflitoEvento(pool, { local, data, data_fim, ignorarId = null }) {
  const alvo = intervaloEvento(data, data_fim);
  const localNorm = normalizarLocalEvento(local);
  if (!alvo || !localNorm) return null;
  const params = [diaIso(alvo[1] + 1440), diaIso(alvo[0] - 1440)];
  let sql = `SELECT id, titulo, local, data, data_fim FROM eventos
             WHERE deleted_at IS NULL AND COALESCE(status, 'agendado') <> 'cancelado'
               AND DATE(data) <= ? AND DATE(COALESCE(data_fim, data)) >= ?`;
  if (ignorarId) { sql += ' AND id <> ?'; params.push(Number(ignorarId)); }
  const [candidatos] = await pool.query(sql, params);
  return candidatos.find(ev => {
    if (normalizarLocalEvento(ev.local) !== localNorm) return false;
    const outro = intervaloEvento(ev.data, ev.data_fim);
    return outro && alvo[0] < outro[1] && outro[0] < alvo[1];
  }) || null;
}

function mensagemConflitoEvento(ev) {
  const fim = ev.data_fim ? ` a ${formatarDataHoraBR(ev.data_fim)}` : '';
  return `Conflito de agenda: o espaço "${ev.local}" já está reservado para "${ev.titulo || 'evento'}" (#EVT-${ev.id}) de ${formatarDataHoraBR(ev.data)}${fim}. Escolha outro horário ou espaço.`;
}

module.exports = {
  DURACAO_PADRAO_EVENTO_MIN,
  VISIBILIDADES_EVENTO,
  normalizarLocalEvento,
  minutosDataHora,
  validarPeriodoEvento,
  buscarConflitoEvento,
  mensagemConflitoEvento
};

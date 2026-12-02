/**
 * ============================================================================
 * HUB ES+ / SECULT - Cloudflare Pages Functions + D1 Database (Serverless API)
 * ============================================================================
 * Manipulador unificado de rotas `/api/v1/*` compatível com Cloudflare Workers
 * e banco de dados SQLite nativo (Cloudflare D1 - binding `DB`).
 * ============================================================================
 */
import bcrypt from 'bcryptjs';

const DEFAULT_JWT_SECRET = 'secult_hub_es_plus_cloudflare_d1_secret_2026';

// ─── Hierarquia de Permissões e Módulos (Idêntica ao Backend Express) ─────────
function normalizeProfile(perfil) {
  const raw = String(perfil || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
  const aliases = {
    ADMINGERAL: 'ADMIN',
    ADMIN_GERAL: 'ADMIN',
    ADMINISTRADOR_GERAL: 'ADMIN',
    ADMINISTRADORGERAL: 'ADMIN',
    ADMINISTRADOR_INSTITUCIONAL: 'ADMINISTRADOR',
    ADMINISTRADORINSTITUCIONAL: 'ADMINISTRADOR',
    GESTOR_GERAL: 'GESTOR',
    GESTORGERAL: 'GESTOR',
    GESTORRH: 'GESTOR_RH',
    GESTOR_DE_RH: 'GESTOR_RH',
    ANALISTARH: 'ANALISTA_RH',
    ANALISTA_DE_RH: 'ANALISTA_RH',
    GESTORINFRA: 'GESTOR_INFRA',
    GESTOR_DE_INFRA: 'GESTOR_INFRA',
    GESTOR_INFRAESTRUTURA: 'GESTOR_INFRA',
    TECNICON1: 'TECNICO_N1',
    TECNICON2: 'TECNICO_N2',
    TECNICON3: 'TECNICO_N3',
    GESTOROPERADOR: 'GESTOR_OPERADOR',
    GESTOR_DE_OPERADOR: 'GESTOR_OPERADOR',
    GESTOR_DE_OPERADORES: 'GESTOR_OPERADOR'
  };
  return aliases[raw] || raw;
}

const CONTAS_TESTE_D1 = [
  { cargo: 'ADMIN', nome: 'Administrador Geral', emails: ['admin@secult.es.gov.br', 'admin.geral@hubes.gov.br'], senha: 'Admin@Secult2026!' },
  { cargo: 'ADMINISTRADOR', nome: 'Administrador Institucional', emails: ['administrador@secult.es.gov.br', 'admin@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'ADMINISTRACAO', nome: 'Operador Administrativo', emails: ['administracao@secult.es.gov.br', 'administracao@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'GESTOR', nome: 'Gestor Geral', emails: ['gestor@secult.es.gov.br', 'gestor@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'GESTOR_RH', nome: 'Gestor de Recursos Humanos', emails: ['gestor.rh@secult.es.gov.br', 'gestor.rh@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'GESTOR_INFRA', nome: 'Gestor de Infraestrutura e TI', emails: ['gestor.infra@secult.es.gov.br', 'gestor.infra@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'GESTOR_OPERADOR', nome: 'Gestor Operacional', emails: ['gestor.operador@secult.es.gov.br', 'gestor.operador@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'ANALISTA_RH', nome: 'Analista de RH', emails: ['analista.rh@secult.es.gov.br', 'analista.rh@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'RH', nome: 'Assistente de RH', emails: ['rh@secult.es.gov.br', 'rh@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'TECNICO_N3', nome: 'Técnico de Suporte N3', emails: ['tecnico.n3@secult.es.gov.br', 'tecnico.n3@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'TECNICO_N2', nome: 'Técnico de Suporte N2', emails: ['tecnico.n2@secult.es.gov.br', 'tecnico.n2@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'TECNICO_N1', nome: 'Técnico de Suporte N1', emails: ['tecnico.n1@secult.es.gov.br', 'tecnico.n1@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'TECNICO', nome: 'Técnico Geral', emails: ['tecnico@secult.es.gov.br', 'tecnico@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'OPERADOR', nome: 'Operador de Atendimento', emails: ['operador@secult.es.gov.br', 'operador@hubes.gov.br'], senha: 'Teste@2026!' },
  { cargo: 'LIMPEZA', nome: 'Equipe de Limpeza', emails: ['limpeza@secult.es.gov.br', 'limpeza@hubes.gov.br'], senha: 'Teste@2026!' }
];

const MODULE_PERMISSIONS = {
  dashboard: ['dashboard.visualizar'],
  compras: [
    'compras.visualizar',
    'compras.visualizar_pedidos',
    'compras.visualizar_proprias',
    'compras.criar',
    'compras.editar',
    'compras.aprovar',
    'compras.receber'
  ],
  insumos: [
    'insumos.visualizar',
    'insumos.criar',
    'insumos.editar',
    'insumos.movimentar',
    'insumos.baixar'
  ],
  agenda: ['eventos.visualizar', 'eventos.criar', 'eventos.editar'],
  documentos: [
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.criar',
    'documentos.editar',
    'documentos.baixar',
    'documentos.arquivar'
  ],
  ocorrencias: [
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar'
  ],
  comunicacao: ['comunicados.visualizar', 'comunicados.criar'],
  indicadores: ['indicadores.visualizar'],
  limpeza: ['limpeza.visualizar', 'limpeza.criar', 'limpeza.editar'],
  equipamentos: ['equipamentos.visualizar', 'equipamentos.criar', 'equipamentos.editar'],
  auditoria: ['auditoria.visualizar', 'usuarios.aprovar'],
  setores: ['setores.visualizar', 'setores.criar', 'setores.editar'],
  advertencias: [
    'advertencias.visualizar',
    'advertencias.solicitar',
    'advertencias.aplicar',
    'advertencias.homologar'
  ],
  usuarios: [
    'usuarios.visualizar',
    'usuarios.pre_cadastrar',
    'usuarios.criar',
    'usuarios.editar',
    'usuarios.bloquear'
  ],
  rh: ['rh.visualizar', 'rh.gerenciar']
};

const ALL_SYSTEM_PERMISSIONS = [
  'dashboard.visualizar',
  'indicadores.visualizar',
  'limpeza.visualizar',
  'limpeza.criar',
  'limpeza.editar',
  'limpeza.excluir',
  'compras.visualizar',
  'compras.visualizar_pedidos',
  'compras.visualizar_proprias',
  'compras.criar',
  'compras.editar',
  'compras.aprovar',
  'compras.receber',
  'compras.excluir',
  'equipamentos.visualizar',
  'equipamentos.criar',
  'equipamentos.editar',
  'equipamentos.excluir',
  'documentos.visualizar',
  'documentos.enviar',
  'documentos.criar',
  'documentos.editar',
  'documentos.baixar',
  'documentos.arquivar',
  'documentos.excluir',
  'ocorrencias.visualizar',
  'ocorrencias.criar',
  'ocorrencias.editar',
  'ocorrencias.assumir',
  'ocorrencias.atender',
  'ocorrencias.escalonar',
  'ocorrencias.fechar',
  'ocorrencias.excluir',
  'eventos.visualizar',
  'eventos.criar',
  'eventos.editar',
  'eventos.excluir',
  'insumos.visualizar',
  'insumos.criar',
  'insumos.editar',
  'insumos.movimentar',
  'insumos.baixar',
  'insumos.excluir',
  'comunicados.visualizar',
  'comunicados.criar',
  'comunicados.excluir',
  'usuarios.visualizar',
  'usuarios.criar',
  'usuarios.pre_cadastrar',
  'usuarios.aprovar',
  'usuarios.editar',
  'usuarios.alterar_status',
  'usuarios.bloquear',
  'usuarios.excluir',
  'setores.visualizar',
  'setores.criar',
  'setores.editar',
  'setores.excluir',
  'auditoria.visualizar',
  'auditoria.exportar',
  'advertencias.visualizar',
  'advertencias.solicitar',
  'advertencias.aplicar',
  'advertencias.homologar',
  'advertencias.revogar',
  'rh.visualizar',
  'rh.gerenciar'
];

const FIXED_PROFILE_PERMISSIONS = {
  ADMIN: ALL_SYSTEM_PERMISSIONS,
  ADMINISTRADOR: ALL_SYSTEM_PERMISSIONS.filter(p => !['advertencias.homologar', 'advertencias.revogar'].includes(p)),
  GESTOR: [
    'dashboard.visualizar',
    'indicadores.visualizar',
    'limpeza.visualizar',
    'limpeza.criar',
    'limpeza.editar',
    'compras.visualizar',
    'compras.visualizar_pedidos',
    'compras.criar',
    'compras.editar',
    'compras.aprovar',
    'compras.receber',
    'insumos.visualizar',
    'insumos.criar',
    'insumos.editar',
    'insumos.movimentar',
    'insumos.baixar',
    'eventos.visualizar',
    'eventos.criar',
    'eventos.editar',
    'eventos.excluir',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.criar',
    'documentos.editar',
    'documentos.baixar',
    'documentos.arquivar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'comunicados.visualizar',
    'comunicados.criar',
    'equipamentos.visualizar',
    'equipamentos.criar',
    'equipamentos.editar',
    'setores.visualizar',
    'usuarios.visualizar',
    'usuarios.pre_cadastrar',
    'advertencias.visualizar',
    'advertencias.solicitar'
  ],
  GESTOR_RH: [
    'dashboard.visualizar',
    'indicadores.visualizar',
    'comunicados.visualizar',
    'comunicados.criar',
    'eventos.visualizar',
    'eventos.criar',
    'eventos.editar',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.criar',
    'documentos.editar',
    'documentos.baixar',
    'documentos.arquivar',
    'usuarios.visualizar',
    'usuarios.criar',
    'usuarios.pre_cadastrar',
    'usuarios.aprovar',
    'usuarios.editar',
    'usuarios.alterar_status',
    'usuarios.bloquear',
    'setores.visualizar',
    'setores.criar',
    'setores.editar',
    'advertencias.visualizar',
    'advertencias.solicitar',
    'advertencias.aplicar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'rh.visualizar',
    'rh.gerenciar'
  ],
  ANALISTA_RH: [
    'dashboard.visualizar',
    'indicadores.visualizar',
    'comunicados.visualizar',
    'comunicados.criar',
    'eventos.visualizar',
    'usuarios.visualizar',
    'usuarios.pre_cadastrar',
    'usuarios.editar',
    'setores.visualizar',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.criar',
    'documentos.baixar',
    'advertencias.visualizar',
    'advertencias.solicitar',
    'advertencias.aplicar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'rh.visualizar'
  ],
  RH: [
    'dashboard.visualizar',
    'comunicados.visualizar',
    'eventos.visualizar',
    'usuarios.visualizar',
    'usuarios.pre_cadastrar',
    'setores.visualizar',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.baixar',
    'advertencias.visualizar',
    'advertencias.solicitar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'rh.visualizar'
  ],
  GESTOR_INFRA: [
    'dashboard.visualizar',
    'indicadores.visualizar',
    'eventos.visualizar',
    'eventos.criar',
    'eventos.editar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.excluir',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'equipamentos.visualizar',
    'equipamentos.criar',
    'equipamentos.editar',
    'equipamentos.excluir',
    'insumos.visualizar',
    'insumos.criar',
    'insumos.editar',
    'insumos.movimentar',
    'insumos.baixar',
    'compras.visualizar',
    'compras.visualizar_pedidos',
    'compras.criar',
    'compras.editar',
    'compras.aprovar',
    'compras.receber',
    'limpeza.visualizar',
    'limpeza.criar',
    'limpeza.editar',
    'comunicados.visualizar',
    'comunicados.criar',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.baixar',
    'advertencias.visualizar',
    'advertencias.solicitar',
    'usuarios.visualizar',
    'setores.visualizar'
  ],
  TECNICO_N1: [
    'dashboard.visualizar',
    'eventos.visualizar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'equipamentos.visualizar',
    'insumos.visualizar',
    'documentos.visualizar',
    'documentos.baixar',
    'comunicados.visualizar',
    'setores.visualizar'
  ],
  TECNICO: [
    'dashboard.visualizar',
    'eventos.visualizar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'equipamentos.visualizar',
    'insumos.visualizar',
    'documentos.visualizar',
    'documentos.baixar',
    'comunicados.visualizar',
    'setores.visualizar'
  ],
  TECNICO_N2: [
    'dashboard.visualizar',
    'eventos.visualizar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'equipamentos.visualizar',
    'equipamentos.editar',
    'insumos.visualizar',
    'insumos.movimentar',
    'insumos.baixar',
    'documentos.visualizar',
    'documentos.baixar',
    'comunicados.visualizar',
    'setores.visualizar'
  ],
  TECNICO_N3: [
    'dashboard.visualizar',
    'indicadores.visualizar',
    'eventos.visualizar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'equipamentos.visualizar',
    'equipamentos.criar',
    'equipamentos.editar',
    'insumos.visualizar',
    'insumos.movimentar',
    'insumos.baixar',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.baixar',
    'comunicados.visualizar',
    'setores.visualizar'
  ],
  GESTOR_OPERADOR: [
    'dashboard.visualizar',
    'indicadores.visualizar',
    'insumos.visualizar',
    'insumos.criar',
    'insumos.editar',
    'insumos.movimentar',
    'insumos.baixar',
    'compras.visualizar',
    'compras.criar',
    'compras.editar',
    'equipamentos.visualizar',
    'equipamentos.criar',
    'equipamentos.editar',
    'documentos.visualizar',
    'documentos.enviar',
    'documentos.baixar',
    'eventos.visualizar',
    'eventos.criar',
    'eventos.editar',
    'eventos.excluir',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'ocorrencias.editar',
    'ocorrencias.assumir',
    'ocorrencias.atender',
    'ocorrencias.escalonar',
    'ocorrencias.fechar',
    'limpeza.visualizar',
    'limpeza.criar',
    'limpeza.editar',
    'comunicados.visualizar',
    'comunicados.criar',
    'advertencias.visualizar',
    'advertencias.solicitar',
    'usuarios.visualizar',
    'setores.visualizar'
  ],
  OPERADOR: [
    'dashboard.visualizar',
    'limpeza.visualizar',
    'limpeza.criar',
    'equipamentos.visualizar',
    'documentos.visualizar',
    'documentos.baixar',
    'ocorrencias.visualizar',
    'ocorrencias.criar',
    'eventos.visualizar',
    'eventos.criar',
    'insumos.visualizar',
    'insumos.movimentar',
    'insumos.baixar',
    'comunicados.visualizar'
  ],
  ADMINISTRACAO: [
    'comunicados.visualizar',
    'compras.visualizar_pedidos',
    'compras.receber',
    'eventos.visualizar',
    'insumos.visualizar',
    'insumos.baixar',
    'usuarios.pre_cadastrar',
    'limpeza.visualizar',
    'limpeza.criar',
    'limpeza.editar',
    'advertencias.visualizar',
    'advertencias.solicitar'
  ],
  LIMPEZA: [
    'comunicados.visualizar',
    'limpeza.visualizar',
    'limpeza.editar',
    'compras.visualizar_proprias',
    'compras.criar'
  ]
};

function expandImpliedPermissions(permSet) {
  const list = [...permSet];
  for (const chave of list) {
    if (chave.startsWith('documentos.')) {
      permSet.add('documentos.visualizar');
      permSet.add('documentos.baixar');
    } else if (chave.startsWith('ocorrencias.')) {
      permSet.add('ocorrencias.visualizar');
      if (chave === 'ocorrencias.atender' || chave === 'ocorrencias.assumir' || chave === 'ocorrencias.escalonar') {
        permSet.add('ocorrencias.assumir');
        permSet.add('ocorrencias.atender');
        permSet.add('ocorrencias.editar');
      }
    } else if (chave.startsWith('insumos.')) {
      permSet.add('insumos.visualizar');
    } else if (chave.startsWith('compras.')) {
      if (chave === 'compras.criar' && !permSet.has('compras.visualizar')) {
        permSet.add('compras.visualizar_proprias');
      } else if (chave === 'compras.editar' || chave === 'compras.aprovar') {
        permSet.add('compras.visualizar');
      } else if (chave === 'compras.receber') {
        permSet.add('compras.visualizar_pedidos');
      }
    } else if (chave.startsWith('equipamentos.')) {
      permSet.add('equipamentos.visualizar');
    } else if (chave.startsWith('limpeza.')) {
      permSet.add('limpeza.visualizar');
    } else if (chave.startsWith('eventos.')) {
      permSet.add('eventos.visualizar');
    } else if (chave.startsWith('comunicados.')) {
      permSet.add('comunicados.visualizar');
    } else if (chave.startsWith('usuarios.') && chave !== 'usuarios.pre_cadastrar') {
      permSet.add('usuarios.visualizar');
    } else if (chave.startsWith('setores.')) {
      permSet.add('setores.visualizar');
    } else if (chave.startsWith('advertencias.')) {
      permSet.add('advertencias.visualizar');
    }
  }
  return permSet;
}

// ─── Utilitários de Resposta HTTP e CORS ─────────────────────────────────────
// O cabeçalho Access-Control-Allow-Origin é definido por requisição em onRequest(),
// somente para a origem do próprio site, previews *.hub-es-secult.pages.dev e desenvolvimento local.
const corsHeaders = {
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
  'Content-Type': 'application/json; charset=utf-8'
};

const ORIGENS_PERMITIDAS_REGEX = [
  /^https:\/\/([a-z0-9-]+\.)?hub-es-secult\.pages\.dev$/i,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i
];

function origemPermitida(origin, env) {
  if (!origin) return false;
  const extras = String(env?.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
  if (extras.includes(origin)) return true;
  return ORIGENS_PERMITIDAS_REGEX.some(re => re.test(origin));
}

function aplicarCors(response, request, env) {
  const origin = request.headers.get('Origin');
  let res = response;
  try {
    res.headers.set('Vary', 'Origin');
  } catch (_) {
    // Respostas com cabeçalhos imutáveis (ex.: Response.redirect) são clonadas
    res = new Response(response.body, response);
    res.headers.set('Vary', 'Origin');
  }
  if (origemPermitida(origin, env)) {
    res.headers.set('Access-Control-Allow-Origin', origin);
  } else {
    res.headers.delete('Access-Control-Allow-Origin');
  }
  return res;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

// ─── RBAC por rota (espelho de src/routes/*.js) ──────────────────────────────
// Cada entrada: [métodos, regex da rota, permissões aceitas (basta uma)].
// ADMIN e ADMINISTRADOR têm bypass (hasAnyPerm). Rotas sem entrada exigem apenas login
// (ex.: GET /setores, GET /usuarios com campos básicos, /auth/*). Regras de negócio
// adicionais (dono do registro, governança do perfil ADMIN, filtros por linha) ficam nos handlers.
const ROUTE_PERMISSIONS = [
  [['GET'], /^\/dashboard(\/stats)?$/, ['dashboard.visualizar']],
  [['GET'], /^\/dashboard\/indicadores$/, ['indicadores.visualizar']],
  [['POST'], /^\/setores$/, ['setores.criar']],
  [['GET'], /^\/setores\/\d+$/, ['setores.visualizar', 'setores.criar', 'setores.editar']],
  [['PUT'], /^\/setores\/\d+$/, ['setores.editar']],
  [['DELETE'], /^\/setores\/\d+$/, ['setores.excluir']],
  [['GET'], /^\/usuarios\/permissoes-disponiveis$/, ['usuarios.visualizar']],
  [['GET'], /^\/usuarios\/pre-cadastros$/, ['usuarios.pre_cadastrar', 'usuarios.visualizar']],
  [['POST'], /^\/usuarios\/pre-cadastro$/, ['usuarios.pre_cadastrar', 'usuarios.criar']],
  [['PUT'], /^\/usuarios\/pre-cadastro\/\d+$/, ['usuarios.pre_cadastrar', 'usuarios.editar']],
  [['GET'], /^\/usuarios\/\d+$/, ['usuarios.visualizar']],
  [['POST'], /^\/usuarios$/, ['usuarios.criar']],
  [['PUT', 'DELETE'], /^\/usuarios\/\d+$/, ['usuarios.editar']],
  [['PATCH'], /^\/usuarios\/\d+\/status$/, ['usuarios.bloquear']],
  [['GET'], /^\/ocorrencias(\/\d+(\/foto)?)?$/, ['ocorrencias.visualizar']],
  [['POST'], /^\/ocorrencias$/, ['ocorrencias.criar']],
  [['PUT'], /^\/ocorrencias\/\d+$/, ['ocorrencias.editar']],
  [['PATCH', 'POST'], /^\/ocorrencias\/\d+\/assumir$/, ['ocorrencias.assumir', 'ocorrencias.editar']],
  [['PATCH', 'POST'], /^\/ocorrencias\/\d+\/escalonar$/, ['ocorrencias.escalonar', 'ocorrencias.editar']],
  [['PATCH'], /^\/ocorrencias\/\d+\/status$/, ['ocorrencias.editar', 'ocorrencias.atender', 'ocorrencias.fechar']],
  [['DELETE'], /^\/ocorrencias\/\d+$/, ['ocorrencias.excluir']],
  [['GET'], /^\/compras(\/\d+(\/proposta)?)?$/, ['compras.visualizar', 'compras.visualizar_pedidos', 'compras.visualizar_proprias']],
  [['POST'], /^\/compras$/, ['compras.criar']],
  [['PATCH'], /^\/compras\/\d+\/status$/, ['compras.aprovar']],
  [['PATCH', 'POST'], /^\/compras\/\d+\/entrada$/, ['compras.receber']],
  [['DELETE'], /^\/compras\/\d+$/, ['compras.excluir']],
  [['GET'], /^\/insumos(\/historico|\/\d+(\/movimentacoes)?)?$/, ['insumos.visualizar']],
  [['POST'], /^\/insumos$/, ['insumos.criar']],
  [['PUT'], /^\/insumos\/\d+$/, ['insumos.editar']],
  [['POST'], /^\/insumos\/\d+\/movimentar$/, ['insumos.movimentar', 'insumos.baixar']],
  [['DELETE'], /^\/insumos\/\d+$/, ['insumos.excluir']],
  [['GET'], /^\/equipamentos(\/\d+(\/historico|\/foto|\/nota-fiscal)?)?$/, ['equipamentos.visualizar']],
  [['POST'], /^\/equipamentos$/, ['equipamentos.criar']],
  [['PUT'], /^\/equipamentos\/\d+$/, ['equipamentos.editar']],
  [['POST'], /^\/equipamentos\/\d+\/(movimentar|baixa)$/, ['equipamentos.editar']],
  [['DELETE'], /^\/equipamentos\/\d+$/, ['equipamentos.excluir']],
  [['GET'], /^\/eventos(\/\d+)?$/, ['eventos.visualizar']],
  [['POST'], /^\/eventos$/, ['eventos.criar']],
  [['PUT'], /^\/eventos\/\d+$/, ['eventos.editar']],
  [['DELETE'], /^\/eventos\/\d+$/, ['eventos.excluir']],
  [['GET'], /^\/comunicados(\/\d+)?$/, ['comunicados.visualizar']],
  [['POST'], /^\/comunicados$/, ['comunicados.criar']],
  [['DELETE'], /^\/comunicados\/\d+$/, ['comunicados.excluir']],
  [['GET'], /^\/limpeza(\/\d+)?$/, ['limpeza.visualizar']],
  [['POST'], /^\/limpeza$/, ['limpeza.criar']],
  [['PUT'], /^\/limpeza\/\d+$/, ['limpeza.editar']],
  [['PATCH'], /^\/limpeza\/\d+\/status$/, ['limpeza.editar']],
  [['DELETE'], /^\/limpeza\/\d+$/, ['limpeza.excluir']],
  [['GET'], /^\/documentos(\/\d+)?$/, ['documentos.visualizar']],
  [['GET'], /^\/documentos\/\d+\/download$/, ['documentos.baixar']],
  [['POST'], /^\/documentos\/numeracao$/, ['documentos.visualizar', 'documentos.enviar', 'documentos.criar']],
  [['POST'], /^\/documentos$/, ['documentos.enviar', 'documentos.criar']],
  [['GET'], /^\/auditoria\/exportar$/, ['auditoria.exportar']],
  [['PUT'], /^\/documentos\/\d+$/, ['documentos.enviar', 'documentos.criar', 'documentos.editar']],
  [['PATCH'], /^\/documentos\/\d+\/status$/, ['documentos.arquivar']],
  [['DELETE'], /^\/documentos\/\d+$/, ['documentos.excluir']],
  [['GET'], /^\/advertencias(\/\d+)?$/, ['advertencias.visualizar']],
  [['POST'], /^\/advertencias$/, ['advertencias.solicitar']],
  [['POST'], /^\/advertencias\/\d+\/(aceitar|aprovar|rejeitar|revogar)$/, ['advertencias.visualizar', 'advertencias.solicitar', 'advertencias.aplicar', 'advertencias.homologar']],
  // Painel de auditoria: exige auditoria.visualizar, exceto a fila de aprovação de cadastros,
  // liberada também para quem tem só usuarios.aprovar (ex.: GESTOR_RH)
  [['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], /^\/auditoria(?!\/solicitacoes-pendentes$|\/solicitacoes\/\d+(\/(aprovar|rejeitar))?$|\/usuarios\/\d+\/reenviar-ativacao$)(\/.*)?$/, ['auditoria.visualizar']],
  [['GET'], /^\/auditoria\/solicitacoes-pendentes$/, ['auditoria.visualizar', 'usuarios.aprovar']],
  [['POST'], /^\/auditoria\/solicitacoes\/\d+\/(aprovar|rejeitar)$/, ['usuarios.aprovar']],
  [['PUT'], /^\/auditoria\/solicitacoes\/\d+$/, ['usuarios.aprovar']],
  [['POST'], /^\/auditoria\/usuarios\/\d+\/reenviar-ativacao$/, ['usuarios.aprovar']]
];

// Retorna uma resposta 403 quando o usuário não possui nenhuma das permissões exigidas
// por QUALQUER entrada que case com a rota (todas as entradas aplicáveis precisam ser atendidas).
function verificarPermissaoRota(auth, method, route) {
  for (const [metodos, re, chaves] of ROUTE_PERMISSIONS) {
    if (!metodos.includes(method) || !re.test(route)) continue;
    if (!hasAnyPerm(auth, chaves)) {
      return jsonResponse({
        success: false,
        message: `Acesso negado. Necessária uma destas permissões: ${chaves.join(', ')}`
      }, 403);
    }
  }
  return null;
}

const PERFIS_VALIDOS = [
  'ADMIN', 'ADMIN_GERAL', 'ADMINISTRADOR', 'GESTOR', 'GESTOR_RH', 'ANALISTA_RH', 'RH',
  'GESTOR_INFRA', 'TECNICO_N3', 'TECNICO_N2', 'TECNICO_N1', 'TECNICO', 'GESTOR_OPERADOR',
  'OPERADOR', 'ADMINISTRACAO', 'LIMPEZA'
];

// Perfis de destinatário de comunicado visíveis ao usuário (null = vê todos).
// Espelho de src/routes/comunicados.js: ADMIN, ADMINISTRADOR e GESTOR veem todos.
function perfisDestinatarioComunicado(usuario) {
  const perfil = String(usuario?.perfil || '').toUpperCase().trim();
  if (['ADMIN', 'ADMIN_GERAL', 'ADMINISTRADOR', 'GESTOR'].includes(perfil)) return null;
  const perfis = [perfil];
  if (perfil.startsWith('GESTOR_')) perfis.push('GESTOR');
  if (perfil.startsWith('TECNICO')) perfis.push('TECNICO', 'OPERADOR');
  if (['ANALISTA_RH', 'RH'].includes(perfil)) perfis.push('RH', 'OPERADOR');
  if (perfil === 'ADMINISTRACAO') perfis.push('ADMINISTRADOR', 'OPERADOR');
  return [...new Set(perfis)];
}

// Administrador Geral (governança de contas ADMIN e homologação de advertências)
function isAdminGeral(usuario) {
  return normalizeProfile(usuario?.perfil) === 'ADMIN';
}

function perfilEhAdmin(perfil) {
  return normalizeProfile(perfil) === 'ADMIN';
}

// ─── JWT WebCrypto (HMAC SHA-256 Nativo) ─────────────────────────────────────
function base64UrlEncode(str) {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return atob(s);
}

async function signJwt(payload, secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const exp = Math.floor(Date.now() / 1000) + 8 * 3600;
  const fullPayload = { ...payload, iat: Math.floor(Date.now() / 1000), exp };

  const encHeader = base64UrlEncode(JSON.stringify(header));
  const encPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${encHeader}.${encPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const sigStr = String.fromCharCode(...new Uint8Array(sig));
  return `${data}.${base64UrlEncode(sigStr)}`;
}

async function verifyJwt(token, secret) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Token inválido.');

  const [encHeader, encPayload, encSig] = parts;
  const data = `${encHeader}.${encPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const sigStr = base64UrlDecode(encSig);
  const sigBytes = new Uint8Array(sigStr.length);
  for (let i = 0; i < sigStr.length; i++) sigBytes[i] = sigStr.charCodeAt(i);

  const valid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(data));
  if (!valid) throw new Error('Token inválido.');

  const payload = JSON.parse(base64UrlDecode(encPayload));
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  return payload;
}

// ─── Helpers de Banco D1 ─────────────────────────────────────────────────────
async function d1All(db, sql, params = []) {
  const stmt = db.prepare(sql);
  const bound = params.length > 0 ? stmt.bind(...params) : stmt;
  const res = await bound.all();
  return res.results || [];
}

async function d1First(db, sql, params = []) {
  const stmt = db.prepare(sql);
  const bound = params.length > 0 ? stmt.bind(...params) : stmt;
  return await bound.first();
}

async function d1Run(db, sql, params = []) {
  const stmt = db.prepare(sql);
  const bound = params.length > 0 ? stmt.bind(...params) : stmt;
  const res = await bound.run();
  return {
    insertId: res.meta?.last_row_id || null,
    affectedRows: res.meta?.changes || 0
  };
}

async function registrarAuditoria(db, { usuario_id = null, acao, entidade = null, entidade_id = null, descricao = null, ip = null, user_agent = null }) {
  try {
    await d1Run(
      db,
      `INSERT INTO auditoria (usuario_id, acao, entidade, entidade_id, descricao, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [usuario_id, acao, entidade, entidade_id, descricao, ip, user_agent]
    );
  } catch (e) {
    console.warn('[AUDITORIA D1] Erro ao gravar:', e.message);
  }
}

const BREVO_FALLBACK_SENDER_EMAIL = 'higor.sdds@gmail.com';
const BREVO_FALLBACK_SENDER_NAME = 'HUB ES+ | SECULT';
const ADMIN_DEFAULT_NOTIFY_EMAIL = 'higor.sdds@gmail.com';

function getAdminNotificationEmails(env) {
  const envAdmin = (env?.ADMIN_NOTIFICATION_EMAIL || env?.ADMIN_NOTIFY_EMAIL || '').trim().toLowerCase();
  const list = [];
  if (envAdmin && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(envAdmin) && !envAdmin.includes('@secult.es.gov.br')) {
    list.push(envAdmin);
  }
  if (!list.includes(ADMIN_DEFAULT_NOTIFY_EMAIL)) {
    list.push(ADMIN_DEFAULT_NOTIFY_EMAIL);
  }
  return list;
}

async function enviarEmailGenericoD1(env, { para, assunto, html, texto }) {
  try {
    const brevoKey = (env?.BREVO_API_KEY || '').trim();
    const resendKey = (env?.RESEND_API_KEY || '').trim();
    const senderEmail = (env?.BREVO_SENDER_EMAIL || BREVO_FALLBACK_SENDER_EMAIL).trim();
    const senderName = (env?.BREVO_SENDER_NAME || BREVO_FALLBACK_SENDER_NAME).trim();

    const destinatarios = (Array.isArray(para) ? para : [para])
      .map(e => String(e).trim().toLowerCase())
      .filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

    if (!destinatarios.length) {
      console.warn('[D1 EMAIL] Nenhum destinatário válido informado:', para);
      return false;
    }

    if (brevoKey) {
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'accept': 'application/json',
          'content-type': 'application/json',
          'api-key': brevoKey
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: destinatarios.map(email => ({ email })),
          subject: assunto,
          htmlContent: html,
          textContent: texto || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        })
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        console.error('[BREVO API ERROR ' + resp.status + ']:', errText);
        return false;
      }

      const resData = await resp.json().catch(() => ({}));
      console.log('[BREVO API SUCCESS] E-mail "' + assunto + '" entregue para ' + destinatarios.join(', ') + ' (ID: ' + (resData.messageId || 'OK') + ')');
      return true;
    }

    if (resendKey) {
      const fromSender = (env?.RESEND_SENDER_EMAIL || senderEmail || 'onboarding@resend.dev').trim();
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + resendKey
        },
        body: JSON.stringify({
          from: fromSender.includes('<') ? fromSender : 'HUB ES+ <' + fromSender + '>',
          to: destinatarios,
          subject: assunto,
          html: html,
          text: texto || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        })
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        console.error('[RESEND API ERROR ' + resp.status + ']:', errText);
        return false;
      }
      return true;
    }

    console.warn('[D1 EMAIL] Nenhum provedor (BREVO_API_KEY ou RESEND_API_KEY) configurado no Cloudflare Pages.');
  } catch (err) {
    console.error('[D1 EMAIL] Erro ao despachar e-mail:', err.message);
  }
  return false;
}

function gerarTemplateEmail({ titulo, saudacao, mensagemPrincipal, botaoTexto, botaoUrl, rodapeAviso }) {
  return '<!DOCTYPE html>' +
    '<html lang="pt-BR">' +
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>' +
    '<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">' +
    '  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:32px 16px;">' +
    '    <tr>' +
    '      <td align="center">' +
    '        <table role="presentation" width="100%" style="max-width:560px;background-color:#ffffff;border-radius:16px;box-shadow:0 4px 6px -1px rgba(0,0,0,0.05);overflow:hidden;border:1px solid #e2e8f0;">' +
    '          <tr>' +
    '            <td style="background:linear-gradient(135deg, #0b1320 0%, #1e293b 100%);padding:28px 32px;text-align:center;">' +
    '              <h1 style="margin:0;color:#38bdf8;font-size:22px;font-weight:800;letter-spacing:-0.5px;">HUB ES+</h1>' +
    '              <p style="margin:4px 0 0 0;color:#94a3b8;font-size:12px;font-weight:500;">SECULT • Governo do Estado do Espírito Santo</p>' +
    '            </td>' +
    '          </tr>' +
    '          <tr>' +
    '            <td style="padding:32px;">' +
    '              <h2 style="margin:0 0 16px 0;color:#0f172a;font-size:18px;font-weight:700;">' + titulo + '</h2>' +
    '              <p style="margin:0 0 16px 0;font-size:14px;line-height:22px;color:#334155;">Olá <strong>' + saudacao + '</strong>,</p>' +
    '              <div style="font-size:14px;line-height:22px;color:#334155;margin-bottom:24px;">' +
    '                ' + mensagemPrincipal +
    '              </div>' +
    '              ' + (botaoUrl ? '<div style="text-align:center;margin:32px 0;"><a href="' + botaoUrl + '" target="_blank" style="display:inline-block;background:#2563eb;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:14px 28px;border-radius:10px;box-shadow:0 2px 4px rgba(37,99,235,0.2);">' + botaoTexto + '</a></div><p style="font-size:12px;line-height:18px;color:#64748b;margin:24px 0 0 0;word-break:break-all;">Se o botão não funcionar, copie e cole o link no navegador:<br><a href="' + botaoUrl + '" style="color:#2563eb;text-decoration:underline;">' + botaoUrl + '</a></p>' : '') +
    '              ' + (rodapeAviso ? '<div style="margin-top:24px;padding:12px 16px;background-color:#f8fafc;border-left:4px solid #3b82f6;border-radius:4px;font-size:12px;color:#64748b;">' + rodapeAviso + '</div>' : '') +
    '            </td>' +
    '          </tr>' +
    '          <tr>' +
    '            <td style="background-color:#f8fafc;padding:20px 32px;text-align:center;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8;">' +
    '              <p style="margin:0;">HUB ES+ • Plataforma Integrada de Gestão Administrativa</p>' +
    '              <p style="margin:4px 0 0 0;">Mensagem automática do sistema. Por favor, não responda a este e-mail.</p>' +
    '            </td>' +
    '          </tr>' +
    '        </table>' +
    '      </td>' +
    '    </tr>' +
    '  </table>' +
    '</body>' +
    '</html>';
}

// ─── Permissões e Módulos do Usuário no D1 ───────────────────────────────────
async function obterPermissoesEModulos(db, usuario) {
  const perfilNorm = normalizeProfile(usuario.perfil);
  const isAdmin = ['ADMIN', 'ADMINISTRADOR'].includes(perfilNorm);

  let permSet = new Set();

  if (isAdmin) {
    for (const p of ALL_SYSTEM_PERMISSIONS) permSet.add(p);
    try {
      const todas = await d1All(db, `SELECT chave FROM permissoes`);
      for (const r of todas) permSet.add(r.chave);
    } catch (_) { }
    // Decisões disciplinares exclusivas do Administrador Geral (Skill 9)
    if (perfilNorm === 'ADMINISTRADOR') for (const p of PERMISSOES_EXCLUSIVAS_ADMIN_GERAL) permSet.delete(p);
  } else {
    // Mesma semântica do Express (src/middleware/permissions.js): para os cargos oficiais
    // a matriz fixa é a fonte de verdade; perfil_permissoes só é consultada para perfis
    // fora da matriz. Evita que linhas antigas no D1 (ex.: compras.* do OPERADOR) vazem.
    if (Object.prototype.hasOwnProperty.call(FIXED_PROFILE_PERMISSIONS, perfilNorm)) {
      for (const p of FIXED_PROFILE_PERMISSIONS[perfilNorm]) permSet.add(p);
    } else {
      try {
        const permsProfile = await d1All(
          db,
          `SELECT p.chave FROM perfil_permissoes pp
           JOIN permissoes p ON p.id = pp.permissao_id
           WHERE UPPER(pp.perfil) = ?`,
          [perfilNorm]
        );
        for (const r of permsProfile) permSet.add(r.chave);
      } catch (_) { }
    }

    try {
      const permsUser = await d1All(
        db,
        `SELECT p.chave, up.concedida FROM usuario_permissoes up
         JOIN permissoes p ON p.id = up.permissao_id
         WHERE up.usuario_id = ? AND up.deleted_at IS NULL`,
        [usuario.id]
      );
      for (const r of permsUser) {
        if (r.concedida) permSet.add(r.chave);
        else permSet.delete(r.chave);
      }
    } catch (_) { }

    expandImpliedPermissions(permSet);
  }

  const permissoes = Array.from(permSet);
  const modulos = isAdmin
    ? Object.keys(MODULE_PERMISSIONS)
    : Object.entries(MODULE_PERMISSIONS)
      .filter(([, reqPerms]) => reqPerms.some(p => permSet.has(p)))
      .map(([mod]) => mod);

  return { permissoes, modulos };
}

async function syncPermissoesExtrasUsuarioD1(db, usuarioId, permissoesAdicionais) {
  try {
    // Garante a coluna deleted_at em bases D1 criadas antes do soft delete
    try { await d1Run(db, 'ALTER TABLE usuario_permissoes ADD COLUMN deleted_at DATETIME'); } catch (_) { }

    // Soft delete (padrão do projeto): revoga só o que saiu da lista, sem DELETE físico
    const chaves = Array.isArray(permissoesAdicionais)
      ? [...new Set(permissoesAdicionais.map(c => String(c || '').trim()).filter(Boolean))]
      : [];
    if (chaves.length === 0) {
      await d1Run(
        db,
        `UPDATE usuario_permissoes SET deleted_at = datetime('now') WHERE usuario_id = ? AND deleted_at IS NULL`,
        [usuarioId]
      );
      return;
    }
    const placeholders = chaves.map(() => '?').join(',');
    await d1Run(
      db,
      `UPDATE usuario_permissoes SET deleted_at = datetime('now')
       WHERE usuario_id = ? AND deleted_at IS NULL
         AND permissao_id NOT IN (SELECT id FROM permissoes WHERE chave IN (${placeholders}))`,
      [usuarioId, ...chaves]
    );

    for (const chave of chaves) {
      await d1Run(db, `INSERT OR IGNORE INTO permissoes (chave, nome) VALUES (?, ?)`, [chave, chave]);
      const perm = await d1First(db, `SELECT id FROM permissoes WHERE chave = ? LIMIT 1`, [chave]);
      if (perm && perm.id) {
        await d1Run(
          db,
          `INSERT INTO usuario_permissoes (usuario_id, permissao_id, concedida, deleted_at) VALUES (?, ?, 1, NULL)
           ON CONFLICT(usuario_id, permissao_id) DO UPDATE SET concedida = 1, deleted_at = NULL`,
          [usuarioId, perm.id]
        );
      }
    }
  } catch (e) {
    console.warn('[PERMISSOES D1] Erro ao sincronizar permissoes_adicionais:', e.message);
  }
}

async function anexarPermissoesAdicionaisD1(db, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  try {
    const extras = await d1All(
      db,
      `SELECT up.usuario_id, p.chave
       FROM usuario_permissoes up
       JOIN permissoes p ON p.id = up.permissao_id
       WHERE up.concedida = 1 AND up.deleted_at IS NULL`
    );
    const mapExtras = {};
    for (const e of extras) {
      if (!mapExtras[e.usuario_id]) mapExtras[e.usuario_id] = [];
      mapExtras[e.usuario_id].push(e.chave);
    }
    for (const r of rows) {
      r.permissoes_adicionais = mapExtras[r.id] || [];
    }
  } catch (_) {
    for (const r of rows) {
      r.permissoes_adicionais = [];
    }
  }
  return rows;
}

// ─── Autenticação por Request ────────────────────────────────────────────────
async function autenticarRequest(request, db, secret) {
  const authHeader = request.headers.get('Authorization') || '';
  let token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  // Mesmo comportamento do Express (src/middleware/auth.js): aceita ?token= para recursos
  // binários carregados por <img>/<a> (fotos e nota fiscal), que não enviam cabeçalho.
  if (!token) {
    try { token = String(new URL(request.url).searchParams.get('token') || '').trim(); } catch (_) { token = ''; }
  }
  if (!token) {
    return { erro: jsonResponse({ success: false, message: 'Token não fornecido.' }, 401) };
  }
  try {
    const decoded = await verifyJwt(token, secret);
    let usuario;
    try {
      usuario = await d1First(
        db,
        `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, u.foto_url, s.nome AS setor_nome
         FROM usuarios u
         LEFT JOIN setores s ON s.id = u.setor_id
         WHERE u.id = ? AND u.deleted_at IS NULL LIMIT 1`,
        [decoded.id]
      );
    } catch (_) {
      usuario = await d1First(
        db,
        `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, s.nome AS setor_nome
         FROM usuarios u
         LEFT JOIN setores s ON s.id = u.setor_id
         WHERE u.id = ? AND u.deleted_at IS NULL LIMIT 1`,
        [decoded.id]
      );
      if (usuario) usuario.foto_url = null;
    }
    if (!usuario) {
      return { erro: jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 401) };
    }
    if (usuario.status !== 'ATIVO') {
      return { erro: jsonResponse({ success: false, message: 'Conta inativa ou bloqueada.' }, 403) };
    }
    const { permissoes, modulos } = await obterPermissoesEModulos(db, usuario);
    return { usuario, permissoes, modulos };
  } catch (err) {
    return { erro: jsonResponse({ success: false, message: err.message || 'Token inválido.' }, 401) };
  }
}

function isUserAdmin(usuario) {
  const p = normalizeProfile(usuario?.perfil);
  return ['ADMIN', 'ADMINISTRADOR'].includes(p);
}

// Decisões disciplinares reservadas ao Administrador Geral (ADMIN): homologar/aceitar, rejeitar e revogar advertências
const PERMISSOES_EXCLUSIVAS_ADMIN_GERAL = ['advertencias.homologar', 'advertencias.revogar'];

function hasPerm(auth, chave) {
  if (!auth || !auth.usuario) return false;
  if (isUserAdmin(auth.usuario)) return !(normalizeProfile(auth.usuario.perfil) === 'ADMINISTRADOR' && PERMISSOES_EXCLUSIVAS_ADMIN_GERAL.includes(chave));
  return Array.isArray(auth.permissoes) && auth.permissoes.includes(chave);
}

function hasAnyPerm(auth, chaves = []) {
  if (!auth || !auth.usuario) return false;
  if (isUserAdmin(auth.usuario)) return true;
  return chaves.some(c => Array.isArray(auth.permissoes) && auth.permissoes.includes(c));
}

// ─── Parser de Body Unificado (JSON + multipart/form-data com Base64) ────────
async function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1];
  const b64 = match[2];
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { mime, bytes };
  } catch {
    return null;
  }
}


async function getBodyData(request) {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await request.formData();
      const data = { _files: {} };
      for (const [key, value] of formData.entries()) {
        if (value && typeof value === 'object' && typeof value.arrayBuffer === 'function') {
          if (value.size > 0) {
            const buf = await value.arrayBuffer();
            const b64 = await arrayBufferToBase64(buf);
            const mime = value.type || 'application/octet-stream';
            const dataUrl = `data:${mime};base64,${b64}`;
            const fileMeta = {
              name: value.name || 'arquivo',
              size: value.size,
              type: mime,
              dataUrl
            };
            data._files[key] = fileMeta;
            if (key === 'imagem') data.imagem_url = dataUrl;
            if (key === 'foto') data.foto_url = dataUrl;
            if (key === 'anexo') {
              data.anexo_url = dataUrl;
              data.anexo_nome = value.name || 'anexo';
            }
            if (key === 'nota_fiscal') {
              data.nota_fiscal_url = dataUrl;
              data.nota_fiscal_nome = value.name || 'nota_fiscal';
            }
            if (key === 'arquivo') data._arquivo = fileMeta;
          }
        } else {
          data[key] = value;
        }
      }
      return data;
    } catch (e) {
      console.warn('[BODY PARSER] Erro ao ler FormData:', e.message);
      return {};
    }
  }
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str)));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Colunas aditivas: bases D1 já publicadas recebem as colunas novas sem migração manual.
// Somente ADD COLUMN (nunca remove nem altera dados existentes).
const D1_COLUNAS_ADITIVAS = {
  usuario_permissoes: [['deleted_at', 'DATETIME']],
  eventos: [
    ['participantes', 'INTEGER'],
    ['setor_id', 'INTEGER'],
    ['visibilidade', "TEXT NOT NULL DEFAULT 'publico'"]
  ],
  compras: [
    ['fornecedor', 'TEXT'],
    ['prazo_entrega', 'DATE'],
    ['proposta_url', 'TEXT'],
    ['proposta_nome', 'TEXT'],
    ['insumo_id', 'INTEGER'],
    ['recebido_por', 'INTEGER'],
    ['recebido_em', 'DATETIME']
  ],
  limpeza: [
    ['checklist', 'TEXT'],
    ['observacoes', 'TEXT']
  ],
  documentos: [['numero_ato', 'TEXT']]
};

async function garantirColunasD1(db, tabela, colunas) {
  let existentes;
  try {
    existentes = new Set((await d1All(db, `PRAGMA table_info(${tabela})`)).map(c => c.name));
  } catch (_) { return; }
  if (!existentes.size) return; // tabela inexistente: nada a fazer
  for (const [nome, definicao] of colunas) {
    if (existentes.has(nome)) continue;
    try { await d1Run(db, `ALTER TABLE ${tabela} ADD COLUMN ${nome} ${definicao}`); } catch (_) { }
  }
}

let _dbInitPromise = null;
async function ensureDbInit(db) {
  if (_dbInitPromise) return _dbInitPromise;
  _dbInitPromise = (async () => {
    for (const [tabela, colunas] of Object.entries(D1_COLUNAS_ADITIVAS)) {
      await garantirColunasD1(db, tabela, colunas);
    }
    // Numeração oficial sequencial por tipo e ano (ex.: Carta de Anuência 2026/0001)
    try {
      await d1Run(db, `CREATE TABLE IF NOT EXISTS documentos_numeracao (
        tipo          TEXT NOT NULL,
        ano           INTEGER NOT NULL,
        ultimo_numero INTEGER NOT NULL DEFAULT 0,
        updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (tipo, ano)
      )`);
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_eventos_del_data ON eventos(deleted_at, data)');
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_documentos_numero_ato ON documentos(numero_ato)');
    } catch (_) { }
    try {
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_ocorrencias_del_created ON ocorrencias(deleted_at, created_at DESC)');
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_ocorrencias_status ON ocorrencias(status, deleted_at)');
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_equipamentos_del ON equipamentos(deleted_at)');
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_usuarios_del ON usuarios(deleted_at)');
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_comunicados_del ON comunicados(destinatario_perfil, deleted_at)');
      await d1Run(db, 'CREATE INDEX IF NOT EXISTS idx_equip_mov_equip_id ON equipamentos_movimentacoes(equipamento_id, data_movimentacao DESC)');
    } catch (_) { }
  })();
  return _dbInitPromise;
}

// ─── Ocorrências: caixa de status padronizada e ciclo de vida do equipamento ──
const STATUS_OCORRENCIA_VALIDOS = ['aberto', 'em_andamento', 'resolvido'];
const PARECER_ESCALONAMENTO_MIN = 10;
// Tipos de documento com numeração oficial (chave -> prefixo usado no título)
const TIPOS_NUMERACAO_DOCUMENTO = { carta_anuencia: 'Carta de Anuência' };
function normalizarStatusOcorrencia(status) {
  if (status === undefined || status === null || status === '') return status;
  return String(status).trim().toLowerCase().replace(/[\s-]+/g, '_');
}
// Ao resolver a ocorrência, o equipamento vinculado (gravado na ocorrência) volta para 'bom'
async function restaurarEquipamentoSeResolvidaD1(db, ocorrenciaId, status) {
  if (status !== 'resolvido') return;
  const oc = await d1First(db, `SELECT equipamento_id FROM ocorrencias WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [ocorrenciaId]);
  if (oc && oc.equipamento_id) {
    await d1Run(db, `UPDATE equipamentos SET estado = 'bom', updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [oc.equipamento_id]);
  }
}

// ─── Agenda: período obrigatório e conflito de reserva por espaço ───────────
// Espelho de src/services/agenda.js (Express). Datas no formato "YYYY-MM-DD[T ]HH:MM[:SS]".
const DURACAO_PADRAO_EVENTO_MIN = 60; // eventos antigos sem término contam como 1 hora
const VISIBILIDADES_EVENTO = ['publico', 'interno'];

function normalizarLocalEvento(local) {
  return String(local || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function minutosDataHora(valor) {
  const m = String(valor || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / 60000;
}

function formatarDataHoraBR(valor) {
  const m = String(valor || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return String(valor || '');
  return `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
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

// Retorna o primeiro evento ativo (não excluído e não cancelado) no mesmo espaço com horário sobreposto
async function buscarConflitoEventoD1(db, { local, data, data_fim, ignorarId = null }) {
  const alvo = intervaloEvento(data, data_fim);
  const localNorm = normalizarLocalEvento(local);
  if (!alvo || !localNorm) return null;
  const params = [diaIso(alvo[1] + 1440), diaIso(alvo[0] - 1440)];
  let sql = `SELECT id, titulo, local, data, data_fim FROM eventos
             WHERE deleted_at IS NULL AND COALESCE(status, 'agendado') <> 'cancelado'
               AND substr(data, 1, 10) <= ? AND substr(COALESCE(data_fim, data), 1, 10) >= ?`;
  if (ignorarId) { sql += ' AND id <> ?'; params.push(Number(ignorarId)); }
  const candidatos = await d1All(db, sql, params);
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

// ─── Compras: ciclo de vida do pedido ───────────────────────────────────────
// Espelho de src/routes/compras.js. 'entregue' só é alcançado pela entrada (PATCH /compras/:id/entrada).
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
const LIMITE_PROPOSTA_BYTES = 1.5 * 1024 * 1024; // limite seguro para gravar o anexo em uma linha do D1

// administrativo = edição integral do ADMIN/ADMINISTRADOR: pode pular etapas, mas não sai de status final
// nem marca 'entregue' (isso só acontece na entrada, que movimenta o estoque).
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

function validarCamposCompra({ prazo_entrega, proposta } = {}) {
  if (prazo_entrega && !/^\d{4}-\d{2}-\d{2}$/.test(String(prazo_entrega))) {
    return { status: 422, message: 'Prazo de entrega inválido (use o formato AAAA-MM-DD).' };
  }
  if (proposta) {
    if (proposta.size > LIMITE_PROPOSTA_BYTES) return { status: 413, message: 'A proposta deve ter no máximo 1,5 MB.' };
    if (!/^(application\/pdf|image\/(png|jpe?g|webp))$/i.test(proposta.type || '')) {
      return { status: 415, message: 'Formato de proposta não suportado. Envie PDF, PNG, JPG ou WEBP.' };
    }
  }
  return null;
}

// Colunas da listagem de compras (nunca devolve o conteúdo do anexo, só o indicador)
const SELECT_COLUNAS_COMPRA_D1 = `c.id, c.produto, c.descricao, c.quantidade, c.valor_estimado, c.status,
       c.justificativa, c.created_at, c.updated_at,
       c.solicitante_id, u.nome AS solicitante_nome,
       c.setor_id, s.nome AS setor_nome,
       c.fornecedor, c.prazo_entrega, c.proposta_nome,
       CASE WHEN c.proposta_url IS NOT NULL AND c.proposta_url <> '' THEN 1 ELSE 0 END AS tem_proposta,
       c.insumo_id, i.nome AS insumo_nome, c.recebido_em, c.recebido_por, r.nome AS recebido_por_nome`;
const FROM_COMPRAS_D1 = `FROM compras c
       LEFT JOIN usuarios u ON u.id = c.solicitante_id
       LEFT JOIN setores s ON s.id = c.setor_id
       LEFT JOIN insumos i ON i.id = c.insumo_id
       LEFT JOIN usuarios r ON r.id = c.recebido_por`;

// ─── Auditoria: filtros compartilhados entre a listagem e a exportação CSV ─
const LIMITE_EXPORTACAO_AUDITORIA = 5000;
// Perfis que só ADMIN/ADMINISTRADOR podem conceder ao aprovar um cadastro
const PERFIS_NIVEL_SUPERIOR = ['ADMIN', 'ADMINISTRADOR'];
function filtrosAuditoriaD1(searchParams) {
  const conds = ['1=1'];
  const params = [];
  const usuario_id = searchParams.get('usuario_id');
  const acao = searchParams.get('acao');
  const entidade = searchParams.get('entidade');
  const data_inicio = searchParams.get('data_inicio');
  const data_fim = searchParams.get('data_fim');
  const q = searchParams.get('q');
  if (usuario_id) { conds.push('a.usuario_id = ?'); params.push(usuario_id); }
  if (acao) { conds.push('a.acao LIKE ?'); params.push(`%${acao}%`); }
  if (entidade) { conds.push('a.entidade = ?'); params.push(entidade); }
  if (data_inicio) { conds.push('date(a.created_at) >= ?'); params.push(data_inicio); }
  if (data_fim) { conds.push('date(a.created_at) <= ?'); params.push(data_fim); }
  if (q) {
    conds.push('(a.descricao LIKE ? OR a.acao LIKE ? OR u.nome LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  return { where: conds.join(' AND '), params };
}

// ─── Limpeza: checklist padrão da vistoria ──────────────────────────────────
const STATUS_LIMPEZA_VALIDOS = ['pendente', 'em_execucao', 'concluido'];
const CHECKLIST_LIMPEZA_ITENS = ['recolhimento_lixo', 'higienizacao_pisos', 'reposicao_sabonete', 'reposicao_papel'];
function normalizarStatusLimpeza(status) {
  const s = String(status || '').trim().toLowerCase().replace(/[\s-]+/g, '_').normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (s === 'limpo') return 'concluido';
  if (s === 'nao_limpo') return 'pendente';
  return s;
}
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

// ─── Handler Principal do Cloudflare Pages Functions ─────────────────────────
// Envolve o roteador para aplicar CORS restrito (origem do site + desenvolvimento local)
export async function onRequest(context) {
  const response = await handleRequest(context);
  return aplicarCors(response, context.request, context.env);
}

async function handleRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...corsHeaders, 'Access-Control-Max-Age': '86400' } });
  }

  const db = env.DB;
  if (!db) {
    return jsonResponse({
      success: false,
      message: 'Binding D1 "DB" não encontrado. Configure o banco D1 no Cloudflare Pages (Settings > Functions > D1 database bindings > DB).'
    }, 500);
  }

  const jwtSecret = env.JWT_SECRET || DEFAULT_JWT_SECRET;
  const url = new URL(request.url);
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '0.0.0.0';
  const userAgent = request.headers.get('User-Agent') || null;

  let route = url.pathname.replace(/^\/api(\/v1)?/, '');
  if (!route.startsWith('/')) route = '/' + route;
  if (route.length > 1 && route.endsWith('/')) route = route.slice(0, -1);

  try {
    // Garante inicialização e índices de forma assíncrona/cacheada por isolate
    await ensureDbInit(db);

    // =========================================================================
    // 1. HEALTH CHECK
    // =========================================================================
    if (route === '/health' && method === 'GET') {
      return jsonResponse({
        success: true,
        status: 'online',
        engine: 'Cloudflare Pages + D1 Serverless',
        timestamp: new Date().toISOString()
      });
    }

    // =========================================================================
    // 2. ROTAS PÚBLICAS (/publico/*)
    // =========================================================================
    if (route === '/publico/comunicados' && method === 'GET') {
      const prioridade = url.searchParams.get('prioridade');
      const q = url.searchParams.get('q');
      let conds = ['c.deleted_at IS NULL', "(c.destinatario_perfil = 'TODOS' OR c.destinatario_perfil IS NULL)"];
      let params = [];
      if (prioridade) { conds.push('c.prioridade = ?'); params.push(prioridade); }
      if (q) { conds.push('(c.titulo LIKE ? OR c.mensagem LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
      const rows = await d1All(
        db,
        `SELECT c.id, c.titulo, c.mensagem, c.prioridade, c.destinatario_perfil, c.created_at, c.updated_at,
                c.autor_id, u.nome AS autor_nome
         FROM comunicados c
         LEFT JOIN usuarios u ON u.id = c.autor_id
         WHERE ${conds.join(' AND ')}
         ORDER BY c.created_at DESC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchPubCom = route.match(/^\/publico\/comunicados\/(\d+)$/);
    if (matchPubCom && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT c.id, c.titulo, c.mensagem, c.prioridade, c.created_at, c.autor_id, u.nome AS autor_nome
         FROM comunicados c LEFT JOIN usuarios u ON u.id = c.autor_id
         WHERE c.id = ? AND c.deleted_at IS NULL
           AND (c.destinatario_perfil = 'TODOS' OR c.destinatario_perfil IS NULL) LIMIT 1`,
        [matchPubCom[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Comunicado não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/publico/eventos' && method === 'GET') {
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q');
      // Visitantes veem apenas eventos públicos (eventos antigos, sem visibilidade, continuam públicos)
      let conds = ['e.deleted_at IS NULL', "COALESCE(e.visibilidade, 'publico') = 'publico'"];
      let params = [];
      if (status) { conds.push('e.status = ?'); params.push(status); }
      if (q) { conds.push('(e.titulo LIKE ? OR e.local LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
      const rows = await d1All(
        db,
        `SELECT e.id, e.titulo, e.local, e.descricao, e.data, e.data_fim, e.status, e.created_at,
                e.responsavel_id, u.nome AS responsavel_nome
         FROM eventos e
         LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE ${conds.join(' AND ')}
         ORDER BY e.data ASC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchPubEv = route.match(/^\/publico\/eventos\/(\d+)$/);
    if (matchPubEv && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT e.id, e.titulo, e.local, e.descricao, e.data, e.data_fim, e.status, e.created_at,
                e.responsavel_id, u.nome AS responsavel_nome
         FROM eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE e.id = ? AND e.deleted_at IS NULL AND COALESCE(e.visibilidade, 'publico') = 'publico' LIMIT 1`,
        [matchPubEv[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Evento não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    // =========================================================================
    // 3. AUTENTICAÇÃO (/auth/*)
    // =========================================================================
    if (route === '/auth/login' && method === 'POST') {
      const { email, senha } = await getBodyData(request);
      if (!email || !senha) {
        return jsonResponse({ success: false, message: 'Email e senha são obrigatórios.' }, 422);
      }

      let usuario;
      try {
        usuario = await d1First(
          db,
          `SELECT u.id, u.nome, u.email, u.senha, u.perfil, u.setor_id, u.status, u.foto_url, s.nome AS setor_nome
           FROM usuarios u
           LEFT JOIN setores s ON s.id = u.setor_id
           WHERE u.email = ? AND u.deleted_at IS NULL LIMIT 1`,
          [String(email).toLowerCase().trim()]
        );
      } catch (_) {
        usuario = await d1First(
          db,
          `SELECT u.id, u.nome, u.email, u.senha, u.perfil, u.setor_id, u.status, s.nome AS setor_nome
           FROM usuarios u
           LEFT JOIN setores s ON s.id = u.setor_id
           WHERE u.email = ? AND u.deleted_at IS NULL LIMIT 1`,
          [String(email).toLowerCase().trim()]
        );
        if (usuario) usuario.foto_url = null;
      }

      if (!usuario) {
        const sanitizedEmail = String(email || '').slice(0, 80).replace(/[\r\n\t]/g, ' ').trim();
        await registrarAuditoria(db, { acao: 'LOGIN_FALHOU', descricao: `Tentativa com email inexistente: ${sanitizedEmail}`, ip, user_agent: userAgent });
        return jsonResponse({ success: false, message: 'Credenciais inválidas.' }, 401);
      }

      if (usuario.status === 'PENDENTE') {
        return jsonResponse({ success: false, message: 'Sua solicitação de cadastro está pendente de aprovação por um administrador.' }, 403);
      }
      if (usuario.status === 'AGUARDANDO_ATIVACAO') {
        return jsonResponse({ success: false, message: 'Sua conta aguarda ativação pelo link enviado ao e-mail.' }, 403);
      }
      if (usuario.status !== 'ATIVO') {
        return jsonResponse({ success: false, message: `Conta com status ${usuario.status}. Contate o administrador.` }, 401);
      }

      const senhaValida = await bcrypt.compare(String(senha), usuario.senha);
      if (!senhaValida) {
        await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'LOGIN_FALHOU', descricao: 'Senha incorreta.', ip, user_agent: userAgent });
        return jsonResponse({ success: false, message: 'Credenciais inválidas.' }, 401);
      }

      const token = await signJwt({ id: usuario.id, email: usuario.email, perfil: usuario.perfil }, jwtSecret);
      await d1Run(db, `UPDATE usuarios SET ultimo_acesso = datetime('now'), ultimo_heartbeat = datetime('now') WHERE id = ?`, [usuario.id]);

      const { permissoes, modulos } = await obterPermissoesEModulos(db, usuario);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'LOGIN', descricao: 'Login realizado com sucesso.', ip, user_agent: userAgent });

      return jsonResponse({
        success: true,
        data: {
          token,
          usuario: {
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            perfil: usuario.perfil,
            setor_id: usuario.setor_id,
            setor_nome: usuario.setor_nome,
            foto_url: usuario.foto_url || null
          },
          permissoes,
          modulos
        }
      });
    }

    if ((route === '/auth/solicitar-cadastro' || route === '/auth/registro') && method === 'POST') {
      const { nome, email, setor_id } = await getBodyData(request);
      if (!nome || String(nome).trim().length < 3 || !email || !String(email).includes('@')) {
        return jsonResponse({ success: false, message: 'Informe nome completo e e-mail válido.' }, 422);
      }
      const cleanEmail = String(email).toLowerCase().trim();
      const existing = await d1First(db, `SELECT id, status, deleted_at FROM usuarios WHERE email = ? LIMIT 1`, [cleanEmail]);

      let solicitacaoId = null;
      const tempHash = await bcrypt.hash(crypto.randomUUID(), 10);

      if (existing) {
        if (existing.deleted_at !== null || existing.status === 'REJEITADO') {
          // Usuário previamente rejeitado ou desativado: reativa para PENDENTE com os novos dados
          await d1Run(
            db,
            `UPDATE usuarios SET nome = ?, senha = ?, perfil = 'OPERADOR', setor_id = ?, status = 'PENDENTE', deleted_at = NULL, updated_at = datetime('now') WHERE id = ?`,
            [String(nome).trim(), tempHash, setor_id || null, existing.id]
          );
          solicitacaoId = existing.id;
        } else if (existing.status === 'PENDENTE') {
          return jsonResponse({
            success: false,
            message: 'Já existe uma solicitação de cadastro pendente para este e-mail. Por favor, aguarde a aprovação do Administrador Geral.'
          }, 409);
        } else if (existing.status === 'AGUARDANDO_ATIVACAO') {
          return jsonResponse({
            success: false,
            message: 'Seu cadastro já foi aprovado! Verifique a mensagem com o link de ativação enviada para sua caixa de entrada.'
          }, 409);
        } else if (existing.status === 'ATIVO') {
          return jsonResponse({
            success: false,
            message: 'Este e-mail já possui cadastro ativo no sistema. Se você esqueceu sua senha, utilize a opção "Esqueci minha senha" na tela de login.'
          }, 409);
        } else {
          return jsonResponse({
            success: false,
            message: `Este e-mail já está registrado no sistema com status ${existing.status}.`
          }, 409);
        }
      } else {
        try {
          const res = await d1Run(
            db,
            `INSERT INTO usuarios (nome, email, senha, perfil, setor_id, status) VALUES (?, ?, ?, 'OPERADOR', ?, 'PENDENTE')`,
            [String(nome).trim(), cleanEmail, tempHash, setor_id || null]
          );
          solicitacaoId = res.insertId;
        } catch (dbErr) {
          if (dbErr.message && (dbErr.message.includes('UNIQUE') || dbErr.message.includes('SQLITE_CONSTRAINT'))) {
            return jsonResponse({
              success: false,
              message: 'Este e-mail já possui cadastro ou solicitação registrada no sistema. Se já possui cadastro, tente fazer login ou recuperar sua senha.'
            }, 409);
          }
          throw dbErr;
        }
      }

      await registrarAuditoria(db, {
        acao: 'SOLICITACAO_CADASTRO',
        entidade: 'usuarios',
        entidade_id: solicitacaoId,
        descricao: `Solicitação de cadastro para ${nome} (${cleanEmail}).`,
        ip,
        user_agent: userAgent
      });

      // 1. Notifica o Administrador Geral (Higor) sobre nova solicitação de acesso
      const adminEmails = getAdminNotificationEmails(env);
      const dataHoraBR = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      const htmlAvisoAdmin = gerarTemplateEmail({
        titulo: 'Nova Solicitação de Acesso',
        saudacao: 'Administrador Geral',
        mensagemPrincipal: `Uma nova solicitação de acesso foi submetida na tela de login da plataforma <strong>HUB ES+</strong>.<br><br>` +
          `<strong>Dados do Solicitante:</strong><br>` +
          `• <strong>Nome:</strong> ${String(nome).trim()}<br>` +
          `• <strong>E-mail:</strong> ${cleanEmail}<br>` +
          `• <strong>Data/Hora:</strong> ${dataHoraBR}<br>` +
          `• <strong>Status:</strong> PENDENTE DE HOMOLOGAÇÃO<br><br>` +
          `Acesse o módulo de Auditoria & Governança para avaliar o pedido e homologar o acesso deste colaborador.`,
        botaoTexto: 'Avaliar Solicitação no Painel',
        botaoUrl: url.origin + '/#auditoria',
        rodapeAviso: 'Notificação automática de governança gerada pelo HUB ES+ SECULT.'
      });

      await enviarEmailGenericoD1(env, {
        para: adminEmails,
        assunto: `[HUB ES+] Nova Solicitação de Acesso: ${String(nome).trim()}`,
        html: htmlAvisoAdmin
      });

      // 2. Notifica o Usuário confirmando que o pedido foi recebido
      const htmlConfirmacaoUsuario = gerarTemplateEmail({
        titulo: 'Solicitação de Cadastro Recebida',
        saudacao: String(nome).trim(),
        mensagemPrincipal: `Recebemos sua solicitação de cadastro no sistema integrado <strong>HUB ES+ SECULT</strong>.<br><br>` +
          `Seu pedido foi registrado com o protocolo <strong>#${solicitacaoId}</strong> e está em análise pela equipe de Administração e Governança da SECULT.<br><br>` +
          `Assim que seu acesso for homologado, você receberá uma nova notificação neste endereço de e-mail com as instruções para acesso à plataforma.`,
        botaoTexto: 'Acessar Portal HUB ES+',
        botaoUrl: url.origin,
        rodapeAviso: 'Se você não realizou esta solicitação, desconsidere este e-mail com segurança.'
      });

      const userEmailSent = await enviarEmailGenericoD1(env, {
        para: cleanEmail,
        assunto: 'Solicitação de Cadastro Recebida - HUB ES+ SECULT',
        html: htmlConfirmacaoUsuario
      });

      return jsonResponse({
        success: true,
        userEmailSent,
        message: 'Solicitação enviada com sucesso! O Administrador Geral foi notificado e uma confirmação foi enviada para o seu e-mail.',
        data: { id: solicitacaoId }
      }, 201);
    }

    if (route === '/auth/esqueci-senha' && method === 'POST') {
      const { email } = await getBodyData(request);
      if (!email || !String(email).includes('@')) {
        return jsonResponse({ success: false, message: 'Informe um e-mail válido.' }, 422);
      }
      const cleanEmail = String(email).toLowerCase().trim();
      const user = await d1First(db, 'SELECT id, nome, email, status FROM usuarios WHERE email = ? AND deleted_at IS NULL LIMIT 1', [cleanEmail]);

      const msgGenerica = 'Se o e-mail informado estiver cadastrado em nossa base, um link seguro de recuperação foi enviado.';
      // Só emite link para contas ATIVO ou AGUARDANDO_ATIVACAO: contas PENDENTE, INATIVO,
      // BLOQUEADO ou REJEITADO não podem usar a recuperação para contornar aprovação/bloqueio.
      if (!user || !['ATIVO', 'AGUARDANDO_ATIVACAO'].includes(user.status)) {
        return jsonResponse({ success: true, message: msgGenerica });
      }

      const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
      const tokenHash = await sha256Hex(rawToken);
      await d1Run(
        db,
        "INSERT INTO tokens_ativacao (usuario_id, token_hash, expira_em, ip_criacao) VALUES (?, ?, datetime('now', '+24 hours'), ?)",
        [user.id, tokenHash, ip]
      );

      const linkAtivacao = url.origin + '/#ativar-conta?token=' + encodeURIComponent(rawToken);
      const htmlEmail = gerarTemplateEmail({
        titulo: 'Recuperação de Acesso',
        saudacao: user.nome,
        mensagemPrincipal: 'Recebemos uma solicitação para redefinir a senha da sua conta de acesso ao <strong>HUB ES+</strong>. Clique no botão abaixo para criar sua nova senha com segurança.',
        botaoTexto: 'Redefinir Minha Senha',
        botaoUrl: linkAtivacao,
        rodapeAviso: 'Este link é exclusivo e expira em 24 horas. Se você não solicitou esta alteração, ignore esta mensagem com segurança.'
      });

      const emailEnviado = await enviarEmailGenericoD1(env, {
        para: user.email,
        assunto: 'Recuperação de Acesso - HUB ES+',
        html: htmlEmail
      });

      await registrarAuditoria(db, {
        usuario_id: user.id,
        acao: 'SOLICITAR_RECUPERACAO_SENHA',
        entidade: 'usuarios',
        entidade_id: user.id,
        descricao: 'Solicitação de recuperação de senha para ' + user.email + '. (Email enviado: ' + (emailEnviado ? 'SIM' : 'NÃO') + ')',
        ip,
        user_agent: userAgent
      });

      return jsonResponse({ success: true, message: msgGenerica });
    }

    if (route === '/auth/verificar-token-ativacao' && method === 'GET') {
      const token = url.searchParams.get('token') || '';
      if (!token || token.length < 10) {
        return jsonResponse({ success: false, message: 'Link de ativação inválido.' }, 400);
      }
      const tokenHash = await sha256Hex(token.trim());
      const item = await d1First(
        db,
        `SELECT t.id AS token_id, t.usuario_id, t.expira_em, t.usado_em,
                u.nome, u.email, u.perfil, u.status, s.nome AS setor_nome
         FROM tokens_ativacao t
         JOIN usuarios u ON u.id = t.usuario_id
         LEFT JOIN setores s ON s.id = u.setor_id
         WHERE t.token_hash = ? AND u.deleted_at IS NULL LIMIT 1`,
        [tokenHash]
      );
      if (!item) return jsonResponse({ success: false, message: 'Link de ativação não encontrado ou expirado.' }, 400);
      if (item.usado_em) return jsonResponse({ success: false, message: 'Este link de ativação já foi utilizado.' }, 400);
      if (!['ATIVO', 'AGUARDANDO_ATIVACAO'].includes(item.status)) {
        return jsonResponse({ success: false, message: 'Esta conta está pendente, inativa, bloqueada ou rejeitada e não pode ser ativada por este link.' }, 403);
      }
      if (item.expira_em) {
        const expDate = new Date(String(item.expira_em).replace(' ', 'T') + 'Z');
        if (!isNaN(expDate.getTime()) && expDate.getTime() < Date.now()) {
          return jsonResponse({ success: false, message: 'Este link de ativação expirou (validade de 48 horas). Solicite um novo link ao administrador.' }, 400);
        }
      }
      return jsonResponse({
        success: true,
        data: {
          nome: item.nome,
          email: item.email,
          perfil: item.perfil,
          setor_nome: item.setor_nome || 'Geral'
        }
      });
    }

    if (route === '/auth/ativar-conta' && method === 'POST') {
      const { token, senha, confirmacao_senha } = await getBodyData(request);
      if (!token) return jsonResponse({ success: false, message: 'Token de ativação é obrigatório.' }, 400);
      if (!senha || String(senha).length < 8) {
        return jsonResponse({ success: false, message: 'A senha deve possuir no mínimo 8 caracteres.' }, 422);
      }
      if (confirmacao_senha !== undefined && senha !== confirmacao_senha) {
        return jsonResponse({ success: false, message: 'A confirmação de senha não coincide.' }, 422);
      }
      const tokenHash = await sha256Hex(String(token).trim());
      const item = await d1First(
        db,
        `SELECT t.id AS token_id, t.usuario_id, t.usado_em, t.expira_em, u.nome, u.email, u.status
         FROM tokens_ativacao t
         JOIN usuarios u ON u.id = t.usuario_id
         WHERE t.token_hash = ? AND u.deleted_at IS NULL LIMIT 1`,
        [tokenHash]
      );
      if (!item || item.usado_em) {
        return jsonResponse({ success: false, message: 'Link de ativação inválido ou já utilizado.' }, 400);
      }
      // Conta precisa estar aprovada (AGUARDANDO_ATIVACAO) ou ativa (redefinição de senha)
      if (!['ATIVO', 'AGUARDANDO_ATIVACAO'].includes(item.status)) {
        return jsonResponse({ success: false, message: 'Esta conta está pendente, inativa, bloqueada ou rejeitada e não pode ser ativada por este link.' }, 403);
      }
      if (item.expira_em) {
        const expDate = new Date(String(item.expira_em).replace(' ', 'T') + 'Z');
        if (!isNaN(expDate.getTime()) && expDate.getTime() < Date.now()) {
          return jsonResponse({ success: false, message: 'Este link de ativação expirou. Solicite um novo link ao administrador.' }, 400);
        }
      }
      const senhaHash = await bcrypt.hash(String(senha), 10);
      await d1Run(db, `UPDATE usuarios SET senha = ?, status = 'ATIVO', updated_at = datetime('now') WHERE id = ?`, [senhaHash, item.usuario_id]);
      await d1Run(db, `UPDATE tokens_ativacao SET usado_em = datetime('now'), ip_ativacao = ? WHERE id = ?`, [ip, item.token_id]);
      await registrarAuditoria(db, {
        usuario_id: item.usuario_id,
        acao: 'ATIVACAO_CONTA',
        entidade: 'usuarios',
        entidade_id: item.usuario_id,
        descricao: `Conta ativada com sucesso e senha definida por ${item.nome} (${item.email}).`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({ success: true, message: 'Sua conta foi ativada com sucesso! Você já pode fazer login.' });
    }

    // ─── A partir daqui todas as rotas exigem JWT válido ─────────────────────

    // ─── Streaming de Fotos / Imagens Binárias com Cache HTTP de 24h ─────────────
    // Exigem JWT (cabeçalho ou ?token=): fotos de usuários/ocorrências e notas fiscais
    // não podem ser acessadas anonimamente por enumeração de ID (LGPD).
    if (method === 'GET' && /^\/(ocorrencias|equipamentos|usuarios)\/\d+\/(foto|nota-fiscal)$/.test(route)) {
      const authBinario = await autenticarRequest(request, db, jwtSecret);
      if (authBinario.erro) return authBinario.erro;
      // Foto/NF de ocorrência e equipamento exigem a permissão de visualização do módulo
      const negadoBinario = verificarPermissaoRota(authBinario, method, route);
      if (negadoBinario) return negadoBinario;
    }

    const matchOcorrenciaFoto = route.match(/^\/ocorrencias\/(\d+)\/foto$/);
    if (matchOcorrenciaFoto && method === 'GET') {
      const id = matchOcorrenciaFoto[1];
      const row = await d1First(db, 'SELECT foto_url FROM ocorrencias WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
      if (!row || !row.foto_url) {
        return new Response('Foto não encontrada.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (row.foto_url.startsWith('http://') || row.foto_url.startsWith('https://')) {
        return Response.redirect(row.foto_url, 302);
      }
      const parsed = parseDataUrl(row.foto_url);
      if (!parsed) {
        return new Response('Formato inválido.', { status: 400 });
      }
      return new Response(parsed.bytes, {
        headers: {
          'Content-Type': parsed.mime,
          'Cache-Control': 'private, max-age=86400, stale-while-revalidate=604800',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    const matchEquipamentoFoto = route.match(/^\/equipamentos\/(\d+)\/foto$/);
    if (matchEquipamentoFoto && method === 'GET') {
      const id = matchEquipamentoFoto[1];
      const row = await d1First(db, 'SELECT imagem_url FROM equipamentos WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
      if (!row || !row.imagem_url) {
        return new Response('Imagem não encontrada.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (row.imagem_url.startsWith('http://') || row.imagem_url.startsWith('https://')) {
        return Response.redirect(row.imagem_url, 302);
      }
      const parsed = parseDataUrl(row.imagem_url);
      if (!parsed) {
        return new Response('Formato inválido.', { status: 400 });
      }
      return new Response(parsed.bytes, {
        headers: {
          'Content-Type': parsed.mime,
          'Cache-Control': 'private, max-age=86400, stale-while-revalidate=604800',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    const matchEquipamentoNf = route.match(/^\/equipamentos\/(\d+)\/nota-fiscal$/);
    if (matchEquipamentoNf && method === 'GET') {
      const id = matchEquipamentoNf[1];
      const row = await d1First(db, 'SELECT nota_fiscal_url, nota_fiscal_nome FROM equipamentos WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
      if (!row || !row.nota_fiscal_url) {
        return new Response('Nota fiscal não encontrada.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (row.nota_fiscal_url.startsWith('http://') || row.nota_fiscal_url.startsWith('https://')) {
        return Response.redirect(row.nota_fiscal_url, 302);
      }
      const parsed = parseDataUrl(row.nota_fiscal_url);
      if (!parsed) {
        return new Response('Formato inválido.', { status: 400 });
      }
      const safeName = String(row.nota_fiscal_nome || `nota_fiscal_${id}`).replace(/[^a-zA-Z0-9._-]/g, '_');
      return new Response(parsed.bytes, {
        headers: {
          'Content-Type': parsed.mime,
          'Content-Disposition': `inline; filename="${safeName}"`,
          'Cache-Control': 'private, max-age=86400',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    const matchUsuarioFoto = route.match(/^\/usuarios\/(\d+)\/foto$/);
    if (matchUsuarioFoto && method === 'GET') {
      const id = matchUsuarioFoto[1];
      const row = await d1First(db, 'SELECT foto_url FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
      if (!row || !row.foto_url) {
        return new Response('Foto não encontrada.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (row.foto_url.startsWith('http://') || row.foto_url.startsWith('https://')) {
        return Response.redirect(row.foto_url, 302);
      }
      const parsed = parseDataUrl(row.foto_url);
      if (!parsed) {
        return new Response('Formato inválido.', { status: 400 });
      }
      return new Response(parsed.bytes, {
        headers: {
          'Content-Type': parsed.mime,
          'Cache-Control': 'private, max-age=86400, stale-while-revalidate=604800',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    const auth = await autenticarRequest(request, db, jwtSecret);
    if (auth.erro) return auth.erro;
    const { usuario, permissoes, modulos } = auth;

    // RBAC central: aplica a matriz por rota (ROUTE_PERMISSIONS) antes de qualquer handler
    const negadoRota = verificarPermissaoRota(auth, method, route);
    if (negadoRota) return negadoRota;

    if (route === '/auth/me' && method === 'GET') {
      return jsonResponse({
        success: true,
        data: { usuario, permissoes, modulos }
      });
    }

    if (route === '/auth/heartbeat' && method === 'POST') {
      await d1Run(db, `UPDATE usuarios SET ultimo_heartbeat = datetime('now') WHERE id = ?`, [usuario.id]);
      return jsonResponse({ success: true });
    }

    if (route === '/auth/logout' && method === 'POST') {
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'LOGOUT', descricao: 'Logout realizado.', ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Logout realizado com sucesso.' });
    }

    if (route === '/auth/alterar-senha' && method === 'PUT') {
      const { senha_atual, nova_senha } = await getBodyData(request);
      if (!senha_atual) return jsonResponse({ success: false, message: 'Informe a senha atual.' }, 422);
      if (!nova_senha || String(nova_senha).length < 8) {
        return jsonResponse({ success: false, message: 'A nova senha precisa ter no mínimo 8 caracteres.' }, 422);
      }
      const userRow = await d1First(db, `SELECT id, senha FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [usuario.id]);
      if (!userRow) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);
      const ok = await bcrypt.compare(String(senha_atual), userRow.senha);
      if (!ok) return jsonResponse({ success: false, message: 'Senha atual incorreta.' }, 401);
      const novoHash = await bcrypt.hash(String(nova_senha), 10);
      await d1Run(db, `UPDATE usuarios SET senha = ?, updated_at = datetime('now') WHERE id = ?`, [novoHash, usuario.id]);
      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'ALTERAR_SENHA',
        entidade: 'usuarios',
        entidade_id: usuario.id,
        descricao: 'Senha alterada pelo próprio usuário.',
        ip,
        user_agent: userAgent
      });
      return jsonResponse({ success: true, message: 'Senha alterada com sucesso!' });
    }

    if (route === '/auth/perfil' && method === 'PUT') {
      const { nome, email, foto_url } = await getBodyData(request);
      if (!nome || String(nome).trim().length < 3) {
        return jsonResponse({ success: false, message: 'O nome deve ter no mínimo 3 caracteres.' }, 422);
      }
      if (!email || !String(email).includes('@')) {
        return jsonResponse({ success: false, message: 'Informe um e-mail válido.' }, 422);
      }
      const nomeLimpo = String(nome).trim();
      const emailLimpo = String(email).toLowerCase().trim();
      const fotoLimpa = foto_url !== undefined ? (foto_url ? String(foto_url).trim() : null) : undefined;

      // Se email mudou, verifica duplicidade
      if (emailLimpo !== (usuario.email || '').toLowerCase()) {
        const existente = await d1First(db, `SELECT id FROM usuarios WHERE email = ? AND id != ? AND deleted_at IS NULL LIMIT 1`, [emailLimpo, usuario.id]);
        if (existente) {
          return jsonResponse({ success: false, message: 'Este e-mail já está em uso por outro usuário.' }, 409);
        }
      }

      // Garante coluna foto_url se ainda não existir
      try { await d1Run(db, 'ALTER TABLE usuarios ADD COLUMN foto_url TEXT'); } catch (_) { }

      if (fotoLimpa !== undefined) {
        await d1Run(db, `UPDATE usuarios SET nome = ?, email = ?, foto_url = ?, updated_at = datetime('now') WHERE id = ?`, [nomeLimpo, emailLimpo, fotoLimpa, usuario.id]);
      } else {
        await d1Run(db, `UPDATE usuarios SET nome = ?, email = ?, updated_at = datetime('now') WHERE id = ?`, [nomeLimpo, emailLimpo, usuario.id]);
      }

      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'PERFIL_ATUALIZADO',
        entidade: 'usuarios',
        entidade_id: usuario.id,
        descricao: `Usuário ${usuario.nome} atualizou seu próprio perfil.`,
        ip,
        user_agent: userAgent
      });

      const fotoFinal = fotoLimpa !== undefined ? fotoLimpa : (usuario.foto_url || null);

      return jsonResponse({
        success: true,
        message: 'Perfil atualizado com sucesso!',
        data: {
          id: usuario.id,
          nome: nomeLimpo,
          email: emailLimpo,
          perfil: usuario.perfil,
          setor_id: usuario.setor_id,
          setor_nome: usuario.setor_nome,
          foto_url: fotoFinal
        }
      });
    }

    // =========================================================================
    // 4. DASHBOARD & INDICADORES (/dashboard/*)
    // =========================================================================
    if ((route === '/dashboard' || route === '/dashboard/stats') && method === 'GET') {
      const [
        limpeza,
        compras,
        equipamentos,
        documentos,
        ocorrencias,
        eventos,
        insumos,
        usuariosStats,
        ultimasAcoes
      ] = await Promise.all([
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'pendente' THEN 1 ELSE 0 END) AS pendentes, SUM(CASE WHEN status = 'em_execucao' THEN 1 ELSE 0 END) AS em_execucao, SUM(CASE WHEN status = 'concluido' THEN 1 ELSE 0 END) AS concluidas FROM limpeza WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'pendente' THEN 1 ELSE 0 END) AS pendentes, SUM(CASE WHEN status = 'aprovado' THEN 1 ELSE 0 END) AS aprovadas, SUM(CASE WHEN status = 'entregue' THEN 1 ELSE 0 END) AS entregues, SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END) AS canceladas, COALESCE(SUM(valor_estimado), 0) AS valor_total FROM compras WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN estado = 'bom' THEN 1 ELSE 0 END) AS em_bom_estado, SUM(CASE WHEN estado = 'manutencao' THEN 1 ELSE 0 END) AS em_manutencao, SUM(CASE WHEN estado = 'descartado' THEN 1 ELSE 0 END) AS descartados FROM equipamentos WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'ativo' THEN 1 ELSE 0 END) AS ativos, SUM(CASE WHEN status = 'arquivado' THEN 1 ELSE 0 END) AS arquivados FROM documentos WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'aberto' THEN 1 ELSE 0 END) AS abertas, SUM(CASE WHEN status = 'em_andamento' THEN 1 ELSE 0 END) AS em_andamento, SUM(CASE WHEN status = 'resolvido' THEN 1 ELSE 0 END) AS resolvidas FROM ocorrencias WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'agendado' THEN 1 ELSE 0 END) AS agendados, SUM(CASE WHEN status = 'em_andamento' THEN 1 ELSE 0 END) AS em_andamento, SUM(CASE WHEN status = 'concluido' THEN 1 ELSE 0 END) AS concluidos, SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END) AS cancelados FROM eventos WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN quantidade <= estoque_minimo THEN 1 ELSE 0 END) AS baixo_estoque FROM insumos WHERE deleted_at IS NULL`),
        d1First(db, `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'ATIVO' THEN 1 ELSE 0 END) AS ativos, SUM(CASE WHEN status = 'INATIVO' THEN 1 ELSE 0 END) AS inativos, SUM(CASE WHEN status = 'BLOQUEADO' THEN 1 ELSE 0 END) AS bloqueados, SUM(CASE WHEN ultimo_heartbeat >= datetime('now', '-5 minutes') THEN 1 ELSE 0 END) AS online_agora FROM usuarios WHERE deleted_at IS NULL`),
        d1All(db, `SELECT a.id, a.acao, a.entidade, a.entidade_id, a.descricao, a.created_at, u.nome AS usuario_nome FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.created_at DESC LIMIT 5`)
      ]);

      // Cada bloco só é devolvido a quem pode ver o módulo correspondente; a trilha de
      // auditoria (ultimas_acoes) fica restrita a ADMIN/ADMINISTRADOR/auditoria.visualizar.
      // O frontend (dashboard.js) já trata blocos ausentes com fallback.
      const bloco = (dados, chaves) => (hasAnyPerm(auth, chaves) ? dados : null);
      return jsonResponse({
        success: true,
        data: {
          limpeza: bloco(limpeza, ['limpeza.visualizar']),
          compras: bloco(compras, ['compras.visualizar', 'compras.visualizar_pedidos', 'compras.visualizar_proprias']),
          equipamentos: bloco(equipamentos, ['equipamentos.visualizar']),
          documentos: bloco(documentos, ['documentos.visualizar']),
          ocorrencias: bloco(ocorrencias, ['ocorrencias.visualizar']),
          eventos: bloco(eventos, ['eventos.visualizar']),
          insumos: bloco(insumos, ['insumos.visualizar']),
          usuarios: bloco(usuariosStats, ['usuarios.visualizar']),
          ultimas_acoes: hasPerm(auth, 'auditoria.visualizar') ? ultimasAcoes : []
        }
      });
    }

    if (route === '/dashboard/indicadores' && method === 'GET') {
      const diasNum = Math.min(Math.max(parseInt(url.searchParams.get('periodo_dias') || '30', 10) || 30, 1), 365);
      const offsetStr = `-${diasNum} days`;
      const [comprasPorDia, limpezaPorDia, ocorrenciasPorDia] = await Promise.all([
        d1All(db, `SELECT date(created_at) AS data, status, COUNT(*) AS total FROM compras WHERE created_at >= date('now', ?) AND deleted_at IS NULL GROUP BY date(created_at), status ORDER BY data ASC`, [offsetStr]),
        d1All(db, `SELECT date(created_at) AS data, status, COUNT(*) AS total FROM limpeza WHERE created_at >= date('now', ?) AND deleted_at IS NULL GROUP BY date(created_at), status ORDER BY data ASC`, [offsetStr]),
        d1All(db, `SELECT date(created_at) AS data, status, COUNT(*) AS total FROM ocorrencias WHERE created_at >= date('now', ?) AND deleted_at IS NULL GROUP BY date(created_at), status ORDER BY data ASC`, [offsetStr])
      ]);
      return jsonResponse({
        success: true,
        data: {
          periodo_dias: diasNum,
          compras_por_dia: comprasPorDia,
          limpeza_por_dia: limpezaPorDia,
          ocorrencias_por_dia: ocorrenciasPorDia
        }
      });
    }

    // =========================================================================
    // 5. SETORES (/setores)
    // =========================================================================
    if (route === '/setores' && method === 'GET') {
      const rows = await d1All(
        db,
        `SELECT s.id, s.nome, s.descricao, s.created_at, s.updated_at,
                (SELECT COUNT(*) FROM usuarios u WHERE u.setor_id = s.id AND u.deleted_at IS NULL) AS total_usuarios
         FROM setores s WHERE s.deleted_at IS NULL ORDER BY s.nome ASC`
      );
      return jsonResponse({ success: true, data: rows });
    }

    // Nome de setor único entre os ativos (comparação sem diferenciar caixa e espaços extras)
    const setorDuplicadoD1 = async (nome, ignorarId = null) => {
      const ativos = await d1All(db, `SELECT id, nome FROM setores WHERE deleted_at IS NULL`);
      const alvo = String(nome).trim().replace(/\s+/g, ' ').toLowerCase();
      return ativos.find(s => Number(s.id) !== Number(ignorarId) && String(s.nome).trim().replace(/\s+/g, ' ').toLowerCase() === alvo) || null;
    };

    if (route === '/setores' && method === 'POST') {
      if (!hasPerm(auth, 'setores.criar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para criar setor.' }, 403);
      }
      const { nome, descricao } = await getBodyData(request);
      if (!nome || String(nome).trim().length < 2) {
        return jsonResponse({ success: false, message: 'Nome do setor é obrigatório (mínimo 2 caracteres).' }, 422);
      }
      if (await setorDuplicadoD1(nome)) {
        return jsonResponse({ success: false, message: `Já existe um setor ativo chamado "${String(nome).trim()}".` }, 409);
      }
      const res = await d1Run(db, `INSERT INTO setores (nome, descricao) VALUES (?, ?)`, [String(nome).trim(), descricao ? String(descricao).trim() : null]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_SETOR', entidade: 'setores', entidade_id: res.insertId, descricao: `Setor "${String(nome).trim()}" criado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Setor criado.', data: { id: res.insertId, nome: String(nome).trim() } }, 201);
    }

    const matchSetorId = route.match(/^\/setores\/(\d+)$/);
    if (matchSetorId && method === 'GET') {
      const row = await d1First(db, `SELECT id, nome, descricao, created_at, updated_at FROM setores WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [matchSetorId[1]]);
      if (!row) return jsonResponse({ success: false, message: 'Setor não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    if (matchSetorId && method === 'PUT') {
      const id = matchSetorId[1];
      const { nome, descricao } = await getBodyData(request);
      if (!nome || String(nome).trim().length < 2) {
        return jsonResponse({ success: false, message: 'Nome do setor é obrigatório (mínimo 2 caracteres).' }, 422);
      }
      const atual = await d1First(db, `SELECT id, nome FROM setores WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Setor não encontrado.' }, 404);
      if (await setorDuplicadoD1(nome, id)) {
        return jsonResponse({ success: false, message: `Já existe um setor ativo chamado "${String(nome).trim()}".` }, 409);
      }
      await d1Run(db, `UPDATE setores SET nome = ?, descricao = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [String(nome).trim(), descricao ? String(descricao).trim() : null, id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_SETOR', entidade: 'setores', entidade_id: Number(id), descricao: `Setor #${id} atualizado ("${atual.nome}" → "${String(nome).trim()}").`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Setor atualizado.' });
    }

    if (matchSetorId && method === 'DELETE') {
      const id = matchSetorId[1];
      const atual = await d1First(db, `SELECT id, nome FROM setores WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Setor não encontrado.' }, 404);
      const vinculados = await d1First(db, `SELECT COUNT(*) AS total FROM usuarios WHERE setor_id = ? AND deleted_at IS NULL`, [id]);
      if (Number(vinculados?.total || 0) > 0) {
        return jsonResponse({ success: false, message: `O setor "${atual.nome}" possui ${vinculados.total} usuário(s) ativo(s). Transfira-os para outro setor antes de removê-lo.` }, 409);
      }
      await d1Run(db, `UPDATE setores SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_SETOR', entidade: 'setores', entidade_id: Number(id), descricao: `Setor "${atual.nome}" removido (soft delete).`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Setor removido.' });
    }

    // =========================================================================
    // 6. USUÁRIOS (/usuarios/*)
    // =========================================================================
    if (route === '/usuarios/permissoes-disponiveis' && method === 'GET') {
      const rows = await d1All(db, `SELECT id, chave, nome, descricao FROM permissoes ORDER BY chave ASC`);
      return jsonResponse({ success: true, data: rows });
    }

    if (route === '/usuarios/pre-cadastros' && method === 'GET') {
      if (!hasAnyPerm(auth, ['usuarios.pre_cadastrar', 'usuarios.visualizar'])) {
        return jsonResponse({ success: false, message: 'Sem permissão para visualizar pré-cadastros.' }, 403);
      }
      const rows = await d1All(
        db,
        `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, u.created_at, s.nome AS setor_nome
         FROM usuarios u
         LEFT JOIN setores s ON s.id = u.setor_id
         WHERE u.deleted_at IS NULL
         ORDER BY u.created_at DESC LIMIT 50`
      );
      await anexarPermissoesAdicionaisD1(db, rows);
      return jsonResponse({ success: true, data: rows });
    }

    if (route === '/usuarios/pre-cadastro' && method === 'POST') {
      if (!hasAnyPerm(auth, ['usuarios.pre_cadastrar', 'usuarios.criar'])) {
        return jsonResponse({ success: false, message: 'Sem permissão para pré-cadastrar colaboradores.' }, 403);
      }
      const { nome, email, senha } = await getBodyData(request);
      if (!nome || String(nome).trim().length < 3 || !email || !String(email).includes('@') || !senha || String(senha).length < 8) {
        return jsonResponse({ success: false, message: 'Informe nome (mín. 3), e-mail válido e senha (mín. 8 caracteres).' }, 422);
      }
      const cleanEmail = String(email).toLowerCase().trim();
      const existing = await d1First(db, `SELECT id FROM usuarios WHERE email = ? AND deleted_at IS NULL LIMIT 1`, [cleanEmail]);
      if (existing) {
        return jsonResponse({ success: false, message: 'Este e-mail já está cadastrado no sistema.' }, 409);
      }
      const senhaHash = await bcrypt.hash(String(senha), 10);
      const res = await d1Run(
        db,
        `INSERT INTO usuarios (nome, email, senha, perfil, setor_id, status) VALUES (?, ?, ?, 'OPERADOR', NULL, 'PENDENTE')`,
        [String(nome).trim(), cleanEmail, senhaHash]
      );
      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'PRE_CADASTRO_USUARIO',
        entidade: 'usuarios',
        entidade_id: res.insertId,
        descricao: `Pré-cadastro realizado para "${String(nome).trim()}" (${cleanEmail}).`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({
        success: true,
        message: 'Colaborador pré-cadastrado com sucesso! Encaminhado para aprovação do Administrador Geral.',
        data: { id: res.insertId }
      }, 201);
    }

    const matchPreCadId = route.match(/^\/usuarios\/pre-cadastro\/(\d+)$/);
    if (matchPreCadId && method === 'PUT') {
      if (!hasAnyPerm(auth, ['usuarios.pre_cadastrar', 'usuarios.editar'])) {
        return jsonResponse({ success: false, message: 'Sem permissão para editar pré-cadastro.' }, 403);
      }
      const id = matchPreCadId[1];
      const { nome, email, senha } = await getBodyData(request);
      const existing = await d1First(db, `SELECT id, nome, email, status FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!existing) return jsonResponse({ success: false, message: 'Solicitação não encontrada.' }, 404);
      if (!isUserAdmin(usuario) && existing.status !== 'PENDENTE') {
        return jsonResponse({ success: false, message: 'Apenas solicitações PENDENTES podem ser alteradas.' }, 403);
      }
      const cleanEmail = email ? String(email).toLowerCase().trim() : existing.email;
      const dup = await d1First(db, `SELECT id FROM usuarios WHERE email = ? AND id != ? AND deleted_at IS NULL LIMIT 1`, [cleanEmail, id]);
      if (dup) return jsonResponse({ success: false, message: 'Já existe outro usuário com este e-mail.' }, 409);

      let sql = `UPDATE usuarios SET nome = ?, email = ?, updated_at = datetime('now')`;
      const params = [nome ? String(nome).trim() : existing.nome, cleanEmail];
      if (senha && String(senha).length >= 8) {
        const hash = await bcrypt.hash(String(senha), 10);
        sql += `, senha = ?`;
        params.push(hash);
      }
      sql += ` WHERE id = ?`;
      params.push(id);
      await d1Run(db, sql, params);
      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'EDITAR_PRE_CADASTRO',
        entidade: 'usuarios',
        entidade_id: Number(id),
        descricao: `Pré-cadastro #${id} atualizado por ${usuario.nome}.`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({ success: true, message: 'Solicitação atualizada com sucesso!' });
    }

    if (route === '/usuarios' && method === 'GET') {
      const status = url.searchParams.get('status');
      const perfil = url.searchParams.get('perfil');
      const setor_id = url.searchParams.get('setor_id');
      const q = url.searchParams.get('q');
      // Listagem auxiliar aberta a qualquer logado (dropdowns), mas campos sensíveis
      // (e-mail, último acesso, heartbeat, permissões extras) só com usuarios.visualizar.
      const listagemCompleta = hasPerm(auth, 'usuarios.visualizar');

      let conds = ['u.deleted_at IS NULL'];
      let params = [];
      if (status) { conds.push('u.status = ?'); params.push(status); }
      if (perfil) { conds.push('u.perfil = ?'); params.push(perfil); }
      if (setor_id) { conds.push('u.setor_id = ?'); params.push(setor_id); }
      if (q) {
        if (listagemCompleta) {
          conds.push('(u.nome LIKE ? OR u.email LIKE ?)');
          params.push(`%${q}%`, `%${q}%`);
        } else {
          conds.push('u.nome LIKE ?');
          params.push(`%${q}%`);
        }
      }

      if (!listagemCompleta) {
        const basicos = await d1All(
          db,
          `SELECT u.id, u.nome, u.perfil, u.setor_id, u.status, s.nome AS setor_nome
           FROM usuarios u
           LEFT JOIN setores s ON s.id = u.setor_id
           WHERE ${conds.join(' AND ')}
           ORDER BY u.nome ASC`,
          params
        );
        return jsonResponse({ success: true, data: basicos });
      }

      const rows = await d1All(
        db,
        `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, u.ultimo_acesso, u.ultimo_heartbeat, u.created_at,
                s.nome AS setor_nome,
                CASE WHEN u.ultimo_heartbeat >= datetime('now', '-5 minutes') THEN 1 ELSE 0 END AS online
         FROM usuarios u
         LEFT JOIN setores s ON s.id = u.setor_id
         WHERE ${conds.join(' AND ')}
         ORDER BY u.nome ASC`,
        params
      );
      await anexarPermissoesAdicionaisD1(db, rows);
      return jsonResponse({ success: true, data: rows });
    }

    const matchUsuarioId = route.match(/^\/usuarios\/(\d+)$/);
    if (matchUsuarioId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, u.ultimo_acesso, u.ultimo_heartbeat, u.created_at,
                s.nome AS setor_nome,
                CASE WHEN u.ultimo_heartbeat >= datetime('now', '-5 minutes') THEN 1 ELSE 0 END AS online
         FROM usuarios u LEFT JOIN setores s ON s.id = u.setor_id
         WHERE u.id = ? AND u.deleted_at IS NULL LIMIT 1`,
        [matchUsuarioId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);
      await anexarPermissoesAdicionaisD1(db, [row]);
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/usuarios' && method === 'POST') {
      // Paridade com o Express: criação direta exige usuarios.criar (pré-cadastro tem rota própria)
      if (!hasPerm(auth, 'usuarios.criar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para criar usuário.' }, 403);
      }
      const { nome, email, senha, perfil, setor_id, status, permissoes_adicionais, modo_senha, enviar_email_ativacao } = await getBodyData(request);
      if (!nome || !email) {
        return jsonResponse({ success: false, message: 'Nome e e-mail são obrigatórios.' }, 422);
      }
      if (perfil && !PERFIS_VALIDOS.includes(String(perfil))) {
        return jsonResponse({ success: false, message: 'Perfil inválido.' }, 422);
      }
      // Governança: somente o Administrador Geral cria contas com perfil ADMIN
      if (perfilEhAdmin(perfil) && !isAdminGeral(usuario)) {
        return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode gerenciar contas do perfil ADMIN.' }, 403);
      }
      const cleanEmail = String(email).toLowerCase().trim();
      const dup = await d1First(db, 'SELECT id, deleted_at FROM usuarios WHERE email = ? LIMIT 1', [cleanEmail]);

      const porEmail = (modo_senha === 'email' || enviar_email_ativacao === true || !senha);
      const senhaHash = await bcrypt.hash(porEmail ? crypto.randomUUID() : String(senha), 10);
      const statusFinal = porEmail ? 'AGUARDANDO_ATIVACAO' : (isUserAdmin(usuario) ? (status || 'ATIVO') : 'PENDENTE');
      const perfilFinal = perfil || 'OPERADOR';

      let targetUserId = null;
      if (dup) {
        if (dup.deleted_at === null) {
          return jsonResponse({ success: false, message: 'Já existe um usuário ativo cadastrado com este e-mail.' }, 409);
        }
        // Se estava previamente excluído, reativa com os novos dados sem quebrar constraint UNIQUE:
        await d1Run(
          db,
          'UPDATE usuarios SET nome = ?, senha = ?, perfil = ?, setor_id = ?, status = ?, deleted_at = NULL, updated_at = datetime("now") WHERE id = ?',
          [String(nome).trim(), senhaHash, perfilFinal, setor_id || null, statusFinal, dup.id]
        );
        targetUserId = dup.id;
      } else {
        try {
          const res = await d1Run(
            db,
            'INSERT INTO usuarios (nome, email, senha, perfil, setor_id, status) VALUES (?, ?, ?, ?, ?, ?)',
            [String(nome).trim(), cleanEmail, senhaHash, perfilFinal, setor_id || null, statusFinal]
          );
          targetUserId = res.insertId;
        } catch (dbErr) {
          if (dbErr.message && (dbErr.message.includes('UNIQUE') || dbErr.message.includes('SQLITE_CONSTRAINT'))) {
            return jsonResponse({ success: false, message: 'Já existe um usuário registrado com este e-mail no sistema.' }, 409);
          }
          throw dbErr;
        }
      }

      if (Array.isArray(permissoes_adicionais)) {
        await syncPermissoesExtrasUsuarioD1(db, targetUserId, permissoes_adicionais);
      }

      // O colaborador SEMPRE recebe o link seguro para definir a própria senha (uso único).
      // Nenhuma senha trafega por e-mail, inclusive quando o admin define uma senha direta.
      let linkAtivacao = null;
      let emailEnviado = false;
      try {
        const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        const tokenHash = await sha256Hex(rawToken);
        await d1Run(
          db,
          "INSERT INTO tokens_ativacao (usuario_id, token_hash, expira_em, ip_criacao) VALUES (?, ?, datetime('now', '+48 hours'), ?)",
          [targetUserId, tokenHash, ip]
        );
        linkAtivacao = url.origin + '/#ativar-conta?token=' + encodeURIComponent(rawToken);
        const htmlEmail = gerarTemplateEmail({
          titulo: 'Ativação de Conta e Definição de Senha',
          saudacao: String(nome).trim(),
          mensagemPrincipal: 'Seu cadastro de acesso ao <strong>HUB ES+</strong> foi criado com o cargo <strong>' + perfilFinal + '</strong>. Clique no botão abaixo para definir sua própria senha de acesso. Por segurança, nenhuma senha é enviada por e-mail.',
          botaoTexto: 'Criar Minha Senha e Ativar Conta',
          botaoUrl: linkAtivacao,
          rodapeAviso: 'Este link é seguro, de uso único e expira em 48 horas.'
        });
        emailEnviado = await enviarEmailGenericoD1(env, {
          para: cleanEmail,
          assunto: 'Ativação de Acesso - HUB ES+',
          html: htmlEmail
        });
      } catch (mailErr) {
        console.error('[D1 USUARIOS] Falha ao gerar/enviar e-mail de ativação:', mailErr.message);
      }

      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'CRIAR_USUARIO',
        entidade: 'usuarios',
        entidade_id: targetUserId,
        descricao: 'Usuário "' + nome + '" (' + cleanEmail + ') criado com perfil ' + perfilFinal + '. Link de ativação enviado por e-mail: ' + (emailEnviado ? 'SIM' : 'NÃO') + '.',
        ip,
        user_agent: userAgent
      });

      return jsonResponse({
        success: true,
        emailEnviado,
        message: emailEnviado
          ? 'Usuário cadastrado com sucesso! Link seguro para definir a senha enviado para ' + cleanEmail + '.'
          : 'Usuário cadastrado com sucesso, mas o e-mail com o link de ativação não pôde ser enviado. Peça ao colaborador para usar "Esqueci minha senha" na tela de login.',
        // O link de uso único só é devolvido a ADMIN/ADMINISTRADOR (para repasse manual quando o e-mail falha)
        data: { id: targetUserId, linkAtivacao: isUserAdmin(usuario) ? linkAtivacao : null, emailEnviado }
      }, 201);
    }

    if (matchUsuarioId && method === 'PUT') {
      if (!hasPerm(auth, 'usuarios.editar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para editar usuário.' }, 403);
      }
      const id = matchUsuarioId[1];
      const { nome, email, perfil, setor_id, status, senha, permissoes_adicionais } = await getBodyData(request);
      const atual = await d1First(db, `SELECT * FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);

      // Governança (paridade com src/routes/usuarios.js): só o Administrador Geral altera
      // contas ADMIN ou promove alguém (inclusive a si mesmo) ao perfil ADMIN.
      if (perfil && !PERFIS_VALIDOS.includes(String(perfil))) {
        return jsonResponse({ success: false, message: 'Perfil inválido.' }, 422);
      }
      if (!isAdminGeral(usuario) && (perfilEhAdmin(atual.perfil) || perfilEhAdmin(perfil))) {
        return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode gerenciar contas do perfil ADMIN.' }, 403);
      }
      // Ninguém altera o próprio perfil ou status por esta rota (evita autopromoção/autodesbloqueio)
      if (Number(id) === Number(usuario.id) && !isAdminGeral(usuario)
        && ((perfil && perfil !== atual.perfil) || (status && status !== atual.status))) {
        return jsonResponse({ success: false, message: 'Você não pode alterar o seu próprio perfil ou status.' }, 403);
      }

      const cleanEmail = email ? String(email).toLowerCase().trim() : atual.email;
      if (cleanEmail !== atual.email) {
        const dup = await d1First(db, `SELECT id FROM usuarios WHERE email = ? AND id != ? AND deleted_at IS NULL LIMIT 1`, [cleanEmail, id]);
        if (dup) return jsonResponse({ success: false, message: 'Este e-mail já está em uso por outro usuário.' }, 422);
      }

      const nomeFinal = nome ? String(nome).trim() : atual.nome;
      const perfilFinal = perfil || atual.perfil;
      const setorFinal = setor_id !== undefined ? (setor_id || null) : atual.setor_id;
      const statusFinal = status || atual.status;

      if (senha && String(senha).trim().length >= 8) {
        const hash = await bcrypt.hash(String(senha).trim(), 10);
        await d1Run(
          db,
          `UPDATE usuarios SET nome = ?, email = ?, perfil = ?, setor_id = ?, status = ?, senha = ?, updated_at = datetime('now') WHERE id = ?`,
          [nomeFinal, cleanEmail, perfilFinal, setorFinal, statusFinal, hash, id]
        );
      } else {
        await d1Run(
          db,
          `UPDATE usuarios SET nome = ?, email = ?, perfil = ?, setor_id = ?, status = ?, updated_at = datetime('now') WHERE id = ?`,
          [nomeFinal, cleanEmail, perfilFinal, setorFinal, statusFinal, id]
        );
      }

      if (permissoes_adicionais !== undefined) {
        await syncPermissoesExtrasUsuarioD1(db, Number(id), permissoes_adicionais);
      }
      if (atual.status === 'PENDENTE' && (statusFinal === 'ATIVO' || statusFinal === 'AGUARDANDO_ATIVACAO')) {
        try {
          const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
          const tokenHash = await sha256Hex(rawToken);
          await d1Run(
            db,
            "INSERT INTO tokens_ativacao (usuario_id, token_hash, expira_em, ip_criacao) VALUES (?, ?, datetime('now', '+48 hours'), ?)",
            [Number(id), tokenHash, ip]
          );
          const linkAtivacao = url.origin + '/#ativar-conta?token=' + encodeURIComponent(rawToken);
          const htmlEmail = gerarTemplateEmail({
            titulo: 'Cadastro Aprovado - Ativação de Acesso',
            saudacao: String(nomeFinal).trim(),
            mensagemPrincipal: 'Sua solicitação de acesso à plataforma integrada <strong>HUB ES+ SECULT</strong> foi <strong>APROVADA</strong> pelo Administrador Geral.<br><br>Seu perfil de acesso foi definido como <strong>' + perfilFinal + '</strong>.<br><br>Clique no botão abaixo para definir sua senha pessoal confidencial e concluir a ativação do seu acesso.',
            botaoTexto: 'Criar Minha Senha e Ativar Conta',
            botaoUrl: linkAtivacao,
            rodapeAviso: 'Este link é de uso único, confidencial e expira em 48 horas.'
          });
          await enviarEmailGenericoD1(env, {
            para: cleanEmail,
            assunto: 'Cadastro Aprovado: Ative sua Conta no HUB ES+',
            html: htmlEmail
          });
        } catch (eMail) {
          console.warn('[EMAIL ATIVACAO D1] Falha ao enviar email pós-aprovação:', eMail.message);
        }
      }

      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'EDITAR_USUARIO',
        entidade: 'usuarios',
        entidade_id: Number(id),
        descricao: `Usuário #${id} ("${nomeFinal}") atualizado (Perfil: ${perfilFinal}, Status: ${statusFinal}).`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({ success: true, message: 'Usuário atualizado com sucesso.' });
    }

    const matchUsuarioStatus = route.match(/^\/usuarios\/(\d+)\/status$/);
    if (matchUsuarioStatus && method === 'PATCH') {
      if (!hasPerm(auth, 'usuarios.bloquear')) {
        return jsonResponse({ success: false, message: 'Sem permissão para alterar status de usuário.' }, 403);
      }
      const id = matchUsuarioStatus[1];
      const { status } = await getBodyData(request);
      if (!['ATIVO', 'INATIVO', 'BLOQUEADO', 'PENDENTE', 'AGUARDANDO_ATIVACAO'].includes(status)) {
        return jsonResponse({ success: false, message: 'Status inválido. Use ATIVO, INATIVO, BLOQUEADO, PENDENTE ou AGUARDANDO_ATIVACAO.' }, 422);
      }
      if (Number(id) === Number(usuario.id)) {
        return jsonResponse({ success: false, message: 'Você não pode alterar o seu próprio status.' }, 422);
      }
      const targetUser = await d1First(db, 'SELECT id, nome, email, perfil, status FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
      if (!targetUser) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);
      if (perfilEhAdmin(targetUser.perfil) && !isAdminGeral(usuario)) {
        return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode alterar o status de outro Administrador.' }, 403);
      }
      await d1Run(db, `UPDATE usuarios SET status = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [status, id]);
      if (targetUser && targetUser.status === 'PENDENTE' && (status === 'ATIVO' || status === 'AGUARDANDO_ATIVACAO')) {
        try {
          const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
          const tokenHash = await sha256Hex(rawToken);
          await d1Run(
            db,
            "INSERT INTO tokens_ativacao (usuario_id, token_hash, expira_em, ip_criacao) VALUES (?, ?, datetime('now', '+48 hours'), ?)",
            [Number(id), tokenHash, ip]
          );
          const linkAtivacao = url.origin + '/#ativar-conta?token=' + encodeURIComponent(rawToken);
          const htmlEmail = gerarTemplateEmail({
            titulo: 'Cadastro Aprovado - Ativação de Acesso',
            saudacao: String(targetUser.nome).trim(),
            mensagemPrincipal: 'Sua solicitação de acesso à plataforma integrada <strong>HUB ES+ SECULT</strong> foi <strong>APROVADA</strong> pelo Administrador Geral.<br><br>Seu perfil de acesso foi definido como <strong>' + targetUser.perfil + '</strong>.<br><br>Clique no botão abaixo para definir sua senha pessoal confidencial e concluir a ativação do seu acesso.',
            botaoTexto: 'Criar Minha Senha e Ativar Conta',
            botaoUrl: linkAtivacao,
            rodapeAviso: 'Este link é de uso único, confidencial e expira em 48 horas.'
          });
          await enviarEmailGenericoD1(env, {
            para: targetUser.email,
            assunto: 'Cadastro Aprovado: Ative sua Conta no HUB ES+',
            html: htmlEmail
          });
        } catch (eMail) {
          console.warn('[EMAIL STATUS ATIVACAO D1] Falha:', eMail.message);
        }
      }
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ALTERAR_STATUS_USUARIO', entidade: 'usuarios', entidade_id: Number(id), descricao: `Status alterado para ${status}.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: `Status alterado para ${status}.` });
    }

    if (matchUsuarioId && method === 'DELETE') {
      if (!hasPerm(auth, 'usuarios.editar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para excluir usuário.' }, 403);
      }
      const id = matchUsuarioId[1];
      if (Number(id) === Number(usuario.id)) {
        return jsonResponse({ success: false, message: 'Você não pode excluir sua própria conta.' }, 422);
      }
      const alvoExclusao = await d1First(db, `SELECT id, perfil FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!alvoExclusao) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);
      if (perfilEhAdmin(alvoExclusao.perfil) && !isAdminGeral(usuario)) {
        return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode remover outro Administrador.' }, 403);
      }
      await d1Run(db, `UPDATE usuarios SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EXCLUIR_USUARIO', entidade: 'usuarios', entidade_id: Number(id), descricao: `Usuário #${id} removido (soft delete).`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Usuário removido com sucesso.' });
    }

    // =========================================================================
    // 7. OCORRÊNCIAS (/ocorrencias/*)
    // =========================================================================
    if (route === '/ocorrencias' && method === 'GET') {
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q');
      let conds = ['o.deleted_at IS NULL'];
      let params = [];
      if (status) { conds.push('LOWER(o.status) = ?'); params.push(normalizarStatusOcorrencia(status)); }
      if (q) {
        conds.push('(o.local LIKE ? OR o.descricao LIKE ? OR o.tipo LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10)));
      const rows = await d1All(
        db,
        `SELECT o.id, o.local, o.descricao, o.tipo, LOWER(o.status) AS status,
                o.nivel_atendimento, o.equipamento_id, o.parecer_tecnico,
                CASE WHEN o.foto_url LIKE 'data:%' THEN ('/api/v1/ocorrencias/' || o.id || '/foto') ELSE o.foto_url END AS foto_url,
                o.anexo_url, o.anexo_nome,
                o.created_at, o.updated_at,
                o.usuario_id, u1.nome AS usuario_nome,
                o.responsavel_id, u2.nome AS responsavel_nome,
                eq.nome AS equipamento_nome, eq.patrimonio AS equipamento_patrimonio
         FROM ocorrencias o
         LEFT JOIN usuarios u1 ON u1.id = o.usuario_id
         LEFT JOIN usuarios u2 ON u2.id = o.responsavel_id
         LEFT JOIN equipamentos eq ON eq.id = o.equipamento_id
         WHERE ${conds.join(' AND ')}
         ORDER BY o.created_at DESC
         LIMIT ?`,
        [...params, limit]
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchOcorrenciaId = route.match(/^\/ocorrencias\/(\d+)$/);
    if (matchOcorrenciaId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT o.id, o.local, o.descricao, o.tipo, LOWER(o.status) AS status,
                o.nivel_atendimento, o.equipamento_id, o.parecer_tecnico,
                o.foto_url, o.anexo_url, o.anexo_nome,
                o.created_at, o.updated_at,
                o.usuario_id, u1.nome AS usuario_nome,
                o.responsavel_id, u2.nome AS responsavel_nome,
                eq.nome AS equipamento_nome, eq.patrimonio AS equipamento_patrimonio
         FROM ocorrencias o
         LEFT JOIN usuarios u1 ON u1.id = o.usuario_id
         LEFT JOIN usuarios u2 ON u2.id = o.responsavel_id
         LEFT JOIN equipamentos eq ON eq.id = o.equipamento_id
         WHERE o.id = ? AND o.deleted_at IS NULL LIMIT 1`,
        [matchOcorrenciaId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Ocorrência não encontrada.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/ocorrencias' && method === 'POST') {
      if (!hasPerm(auth, 'ocorrencias.criar')) {
        return jsonResponse({ success: false, message: 'Acesso negado. Permissão necessária: ocorrencias.criar' }, 403);
      }
      const body = await getBodyData(request);
      const { local, descricao, tipo, responsavel_id, nivel_atendimento, equipamento_id, foto_url, foto_base64, anexo_url, anexo_nome } = body;
      if (!local || String(local).trim().length < 3) {
        return jsonResponse({ success: false, message: 'Informe um local com no mínimo 3 caracteres.' }, 422);
      }
      const nivelFinal = ['N1', 'N2', 'N3'].includes(nivel_atendimento) ? nivel_atendimento : 'N1';
      const eqId = equipamento_id ? Number(equipamento_id) : null;
      const fotoFinal = foto_url || foto_base64 || null;

      const res = await d1Run(
        db,
        `INSERT INTO ocorrencias (local, descricao, tipo, status, nivel_atendimento, equipamento_id, usuario_id, responsavel_id, foto_url, anexo_url, anexo_nome)
         VALUES (?, ?, ?, 'aberto', ?, ?, ?, ?, ?, ?, ?)`,
        [String(local).trim(), descricao || null, tipo || null, nivelFinal, eqId, usuario.id, responsavel_id || null, fotoFinal, anexo_url || null, anexo_nome || null]
      );

      if (eqId) {
        await d1Run(db, `UPDATE equipamentos SET estado = 'manutencao', updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [eqId]);
      }

      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_OCORRENCIA', entidade: 'ocorrencias', entidade_id: res.insertId, descricao: `Ocorrência criada em "${local}".`, ip, user_agent: userAgent });
      return jsonResponse({
        success: true,
        message: 'Ocorrência registrada com sucesso.',
        data: { id: res.insertId, nivel_atendimento: nivelFinal, foto_url: fotoFinal, anexo_url: anexo_url || null, anexo_nome: anexo_nome || null }
      }, 201);
    }

    if (matchOcorrenciaId && method === 'PUT') {
      if (!hasPerm(auth, 'ocorrencias.editar')) {
        return jsonResponse({ success: false, message: 'Acesso negado. Permissão necessária: ocorrencias.editar' }, 403);
      }
      const id = matchOcorrenciaId[1];
      const { local, descricao, tipo, status: statusRaw, nivel_atendimento, parecer_tecnico, responsavel_id, equipamento_id } = await getBodyData(request);
      const status = normalizarStatusOcorrencia(statusRaw);
      if (status && !STATUS_OCORRENCIA_VALIDOS.includes(status)) {
        return jsonResponse({ success: false, message: `Status inválido. Use: ${STATUS_OCORRENCIA_VALIDOS.join(', ')}` }, 422);
      }
      const eqId = equipamento_id ? Number(equipamento_id) : null;
      const updOc = await d1Run(
        db,
        `UPDATE ocorrencias SET local = COALESCE(?, local), descricao = COALESCE(?, descricao), tipo = COALESCE(?, tipo),
         status = COALESCE(?, status), nivel_atendimento = COALESCE(?, nivel_atendimento),
         parecer_tecnico = COALESCE(?, parecer_tecnico), responsavel_id = COALESCE(?, responsavel_id),
         equipamento_id = COALESCE(?, equipamento_id),
         updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`,
        [local || null, descricao || null, tipo || null, status || null, nivel_atendimento || null, parecer_tecnico || null, responsavel_id || null, eqId, id]
      );
      if (!updOc.affectedRows) return jsonResponse({ success: false, message: 'Ocorrência não encontrada.' }, 404);
      // Usa o equipamento gravado na ocorrência (o corpo pode omitir equipamento_id)
      await restaurarEquipamentoSeResolvidaD1(db, id, status);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_OCORRENCIA', entidade: 'ocorrencias', entidade_id: Number(id), descricao: `Ocorrência #${id} atualizada.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Ocorrência atualizada com sucesso.' });
    }

    const matchOcorrenciaAssumir = route.match(/^\/ocorrencias\/(\d+)\/assumir$/);
    if (matchOcorrenciaAssumir && (method === 'PATCH' || method === 'POST')) {
      if (!hasAnyPerm(auth, ['ocorrencias.assumir', 'ocorrencias.editar'])) {
        return jsonResponse({ success: false, message: 'Acesso negado. Permissão necessária: ocorrencias.assumir' }, 403);
      }
      const id = matchOcorrenciaAssumir[1];
      const updAssumir = await d1Run(db, `UPDATE ocorrencias SET responsavel_id = ?, status = 'em_andamento', updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [usuario.id, id]);
      if (!updAssumir.affectedRows) return jsonResponse({ success: false, message: 'Ocorrência não encontrada.' }, 404);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ASSUMIR_OCORRENCIA', entidade: 'ocorrencias', entidade_id: Number(id), descricao: `Chamado #${id} assumido por ${usuario.nome}.`, ip, user_agent: userAgent });
      return jsonResponse({
        success: true,
        message: `Atendimento assumido com sucesso por ${usuario.nome}!`,
        data: { responsavel_id: usuario.id, responsavel_nome: usuario.nome, status: 'em_andamento' }
      });
    }

    const matchOcorrenciaEscalonar = route.match(/^\/ocorrencias\/(\d+)\/escalonar$/);
    if (matchOcorrenciaEscalonar && (method === 'PATCH' || method === 'POST')) {
      if (!hasAnyPerm(auth, ['ocorrencias.escalonar', 'ocorrencias.editar'])) {
        return jsonResponse({ success: false, message: 'Acesso negado. Permissão necessária: ocorrencias.escalonar' }, 403);
      }
      const id = matchOcorrenciaEscalonar[1];
      const { nivel, nivel_atendimento, parecer_tecnico } = await getBodyData(request);
      const novoNivel = nivel || nivel_atendimento || 'N2';
      if (!['N1', 'N2', 'N3'].includes(novoNivel)) {
        return jsonResponse({ success: false, message: 'Nível de escalonamento inválido. Use N1, N2 ou N3.' }, 422);
      }
      // Parecer técnico obrigatório: registra o diagnóstico que justifica o escalonamento
      const parecerInformado = String(parecer_tecnico || '').trim();
      if (parecerInformado.length < PARECER_ESCALONAMENTO_MIN) {
        return jsonResponse({ success: false, message: `Informe o parecer técnico do escalonamento (mínimo ${PARECER_ESCALONAMENTO_MIN} caracteres).` }, 422);
      }
      const atual = await d1First(db, `SELECT id, nivel_atendimento, parecer_tecnico FROM ocorrencias WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Ocorrência não encontrada.' }, 404);

      let parecerAtualizado = atual.parecer_tecnico || '';
      const entrada = `[${new Date().toLocaleString('pt-BR')}] Escalonado de ${atual.nivel_atendimento || 'N1'} para ${novoNivel} por ${usuario.nome}:\n${parecerInformado}\n`;
      parecerAtualizado = parecerAtualizado ? `${parecerAtualizado}\n${entrada}` : entrada;

      await d1Run(db, `UPDATE ocorrencias SET nivel_atendimento = ?, parecer_tecnico = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [novoNivel, parecerAtualizado, id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ESCALONAR_OCORRENCIA', entidade: 'ocorrencias', entidade_id: Number(id), descricao: `Ocorrência #${id} escalonada para ${novoNivel}.`, ip, user_agent: userAgent });
      return jsonResponse({
        success: true,
        message: `Chamado escalonado com sucesso para o nível ${novoNivel}!`,
        data: { nivel_atendimento: novoNivel, parecer_tecnico: parecerAtualizado }
      });
    }

    const matchOcorrenciaStatus = route.match(/^\/ocorrencias\/(\d+)\/status$/);
    if (matchOcorrenciaStatus && method === 'PATCH') {
      if (!hasAnyPerm(auth, ['ocorrencias.editar', 'ocorrencias.atender', 'ocorrencias.fechar'])) {
        return jsonResponse({ success: false, message: 'Acesso negado. Permissão necessária: ocorrencias.editar | ocorrencias.atender | ocorrencias.fechar' }, 403);
      }
      const id = matchOcorrenciaStatus[1];
      const bodyStatus = await getBodyData(request);
      const status = normalizarStatusOcorrencia(bodyStatus.status);
      if (!STATUS_OCORRENCIA_VALIDOS.includes(status)) {
        return jsonResponse({ success: false, message: `Status inválido. Use: ${STATUS_OCORRENCIA_VALIDOS.join(', ')}` }, 422);
      }
      const atualStatus = await d1First(db, `SELECT id, parecer_tecnico FROM ocorrencias WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atualStatus) return jsonResponse({ success: false, message: 'Ocorrência não encontrada.' }, 404);
      // Parecer informado na mudança de status (obrigatório no frontend ao resolver) é anexado ao histórico
      const parecerInformado = bodyStatus.parecer_tecnico ? String(bodyStatus.parecer_tecnico).trim() : '';
      if (parecerInformado) {
        const entrada = `[${new Date().toLocaleString('pt-BR')}] Status alterado para ${status} por ${usuario.nome}:\n${parecerInformado}\n`;
        const parecerAtualizado = atualStatus.parecer_tecnico ? `${atualStatus.parecer_tecnico}\n${entrada}` : entrada;
        await d1Run(db, `UPDATE ocorrencias SET status = ?, parecer_tecnico = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [status, parecerAtualizado, id]);
      } else {
        await d1Run(db, `UPDATE ocorrencias SET status = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [status, id]);
      }
      // Paridade com o Express: resolver a ocorrência restaura o equipamento vinculado para 'bom'
      await restaurarEquipamentoSeResolvidaD1(db, id, status);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ALTERAR_STATUS_OCORRENCIA', entidade: 'ocorrencias', entidade_id: Number(id), descricao: `Status da ocorrência #${id} alterado para ${status}.${parecerInformado ? ` Parecer: ${parecerInformado}` : ''}`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: `Status alterado para ${status}.` });
    }

    if (matchOcorrenciaId && method === 'DELETE') {
      if (!hasPerm(auth, 'ocorrencias.excluir')) {
        return jsonResponse({ success: false, message: 'Acesso negado. Permissão necessária: ocorrencias.excluir' }, 403);
      }
      const id = matchOcorrenciaId[1];
      const delOc = await d1Run(db, `UPDATE ocorrencias SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [id]);
      if (!delOc.affectedRows) return jsonResponse({ success: false, message: 'Ocorrência não encontrada.' }, 404);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EXCLUIR_OCORRENCIA', entidade: 'ocorrencias', entidade_id: Number(id), descricao: `Ocorrência #${id} removida.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Ocorrência removida.' });
    }

    // =========================================================================
    // 8. COMPRAS (/compras/*)
    // =========================================================================
    if (route === '/compras' && method === 'GET') {
      const status = url.searchParams.get('status');
      const setor_id = url.searchParams.get('setor_id');
      const q = url.searchParams.get('q');

      let conds = ['c.deleted_at IS NULL'];
      let params = [];

      const visualizaTodas = hasPerm(auth, 'compras.visualizar');
      const visualizaProprias = hasPerm(auth, 'compras.visualizar_proprias');
      const visualizaPedidos = hasPerm(auth, 'compras.visualizar_pedidos');
      if (!visualizaTodas && visualizaProprias) {
        conds.push('c.solicitante_id = ?');
        params.push(usuario.id);
      } else if (!visualizaTodas && visualizaPedidos) {
        conds.push(`c.status IN ('aprovado', 'entregue')`);
      }

      if (status) { conds.push('c.status = ?'); params.push(status); }
      if (setor_id) { conds.push('c.setor_id = ?'); params.push(setor_id); }
      if (q) { conds.push('(c.produto LIKE ? OR c.fornecedor LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }

      const rows = await d1All(
        db,
        `SELECT ${SELECT_COLUNAS_COMPRA_D1}
         ${FROM_COMPRAS_D1}
         WHERE ${conds.join(' AND ')}
         ORDER BY c.created_at DESC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    // Leitura de uma compra respeitando o escopo de visibilidade do perfil
    const buscarCompraVisivelD1 = async (id, colunas = SELECT_COLUNAS_COMPRA_D1) => d1First(
      db,
      `SELECT ${colunas}
       ${FROM_COMPRAS_D1}
       WHERE c.id = ? AND c.deleted_at IS NULL
         AND (
           ? = 1
           OR (? = 1 AND c.solicitante_id = ?)
           OR (? = 1 AND c.status IN ('aprovado', 'entregue'))
         ) LIMIT 1`,
      [
        id,
        hasPerm(auth, 'compras.visualizar') ? 1 : 0,
        hasPerm(auth, 'compras.visualizar_proprias') ? 1 : 0,
        usuario.id,
        hasPerm(auth, 'compras.visualizar_pedidos') ? 1 : 0
      ]
    );

    const matchCompraId = route.match(/^\/compras\/(\d+)$/);
    if (matchCompraId && method === 'GET') {
      const row = await buscarCompraVisivelD1(matchCompraId[1]);
      if (!row) return jsonResponse({ success: false, message: 'Compra não encontrada.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    const matchCompraProposta = route.match(/^\/compras\/(\d+)\/proposta$/);
    if (matchCompraProposta && method === 'GET') {
      const row = await buscarCompraVisivelD1(matchCompraProposta[1], 'c.id, c.proposta_url, c.proposta_nome');
      if (!row || !row.proposta_url) return jsonResponse({ success: false, message: 'Proposta não encontrada para este pedido.' }, 404);
      const parsed = parseDataUrl(row.proposta_url);
      if (!parsed) return jsonResponse({ success: false, message: 'Arquivo da proposta em formato inválido.' }, 400);
      const safeName = String(row.proposta_nome || `proposta_compra_${row.id}`).replace(/[^a-zA-Z0-9._-]/g, '_');
      return new Response(parsed.bytes, {
        headers: {
          'Content-Type': parsed.mime,
          'Content-Disposition': `attachment; filename="${safeName}"`,
          'Cache-Control': 'private, no-store'
        }
      });
    }

    if (route === '/compras' && method === 'POST') {
      if (!hasPerm(auth, 'compras.criar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para solicitar compras.' }, 403);
      }
      const body = await getBodyData(request);
      const { produto, descricao, quantidade, valor_estimado, setor_id, justificativa, fornecedor, prazo_entrega } = body;
      if (!produto || String(produto).trim().length < 3) {
        return jsonResponse({ success: false, message: 'Produto inválido (mínimo 3 caracteres).' }, 422);
      }
      const qtd = quantidade === undefined || quantidade === null || quantidade === '' ? 1 : Number(quantidade);
      if (!Number.isInteger(qtd) || qtd < 1) {
        return jsonResponse({ success: false, message: 'Quantidade inválida. Informe um inteiro maior que zero.' }, 422);
      }
      const erroCampos = validarCamposCompra({ prazo_entrega, proposta: body._files?.proposta });
      if (erroCampos) return jsonResponse({ success: false, message: erroCampos.message }, erroCampos.status);

      const statusInicial = isUserAdmin(usuario) ? 'aprovado' : 'pendente';
      // Paridade com o Express: quem só enxerga as próprias solicitações (ex.: LIMPEZA) pede sempre para o próprio setor
      const somenteProprias = hasPerm(auth, 'compras.visualizar_proprias') && !hasPerm(auth, 'compras.visualizar');
      const setorFinal = somenteProprias
        ? (usuario.setor_id || null)
        : (setor_id ? Number(setor_id) : (usuario.setor_id || null));
      const proposta = body._files?.proposta || null;
      const res = await d1Run(
        db,
        `INSERT INTO compras (produto, descricao, quantidade, valor_estimado, status, justificativa, solicitante_id, setor_id,
                              fornecedor, prazo_entrega, proposta_url, proposta_nome)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(produto).trim(), descricao || null, qtd,
          valor_estimado !== undefined && valor_estimado !== null && valor_estimado !== '' ? Number(valor_estimado) : null,
          statusInicial, justificativa || null, usuario.id, setorFinal,
          fornecedor ? String(fornecedor).trim() : null, prazo_entrega || null,
          proposta ? proposta.dataUrl : null, proposta ? proposta.name : null
        ]
      );
      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: statusInicial === 'aprovado' ? 'GERAR_PEDIDO_COMPRA' : 'SOLICITAR_COMPRA',
        entidade: 'compras',
        entidade_id: res.insertId,
        descricao: `${statusInicial === 'aprovado' ? 'Pedido' : 'Solicitação'} "${String(produto).trim()}" criada${proposta ? ' com proposta anexada' : ''}.`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({ success: true, message: 'Solicitação de compra registrada.', data: { id: res.insertId, status: statusInicial } }, 201);
    }

    if (matchCompraId && method === 'PUT') {
      const id = matchCompraId[1];
      const body = await getBodyData(request);
      const { produto, descricao, quantidade, valor_estimado, setor_id, justificativa, status, solicitante_id, fornecedor, prazo_entrega, remover_proposta } = body;
      const current = await d1First(db, `SELECT * FROM compras WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!current) return jsonResponse({ success: false, message: 'Compra não encontrada.' }, 404);

      const isAdminInst = isUserAdmin(usuario);
      const canEditGeneral = isAdminInst || hasPerm(auth, 'compras.editar');
      const isOwner = Number(current.solicitante_id) === Number(usuario.id);
      if (!canEditGeneral && !(isOwner && current.status === 'pendente')) {
        return jsonResponse({ success: false, message: 'Você só pode editar a sua própria solicitação enquanto ela estiver com status pendente.' }, 403);
      }
      // Pedidos finalizados (entregue/cancelado) só recebem edição administrativa
      if (!isAdminInst && ['entregue', 'cancelado'].includes(current.status)) {
        return jsonResponse({ success: false, message: `Pedido ${ROTULO_STATUS_COMPRA[current.status].toLowerCase()} é final e não pode mais ser editado.` }, 409);
      }
      if (produto !== undefined && String(produto || '').trim().length < 3) {
        return jsonResponse({ success: false, message: 'Produto inválido (mínimo 3 caracteres).' }, 422);
      }
      let qtdFinal = current.quantidade;
      if (quantidade !== undefined && quantidade !== null && quantidade !== '') {
        qtdFinal = Number(quantidade);
        if (!Number.isInteger(qtdFinal) || qtdFinal < 1) {
          return jsonResponse({ success: false, message: 'Quantidade inválida. Informe um inteiro maior que zero.' }, 422);
        }
      }
      const erroCampos = validarCamposCompra({ prazo_entrega, proposta: body._files?.proposta });
      if (erroCampos) return jsonResponse({ success: false, message: erroCampos.message }, erroCampos.status);

      let statusFinal = current.status;
      if (canEditGeneral && status && status !== current.status) {
        const erroTransicao = validarTransicaoCompra(current.status, status, { administrativo: isAdminInst });
        if (erroTransicao) return jsonResponse({ success: false, message: erroTransicao }, erroTransicao.startsWith('Status inválido') ? 422 : 409);
        statusFinal = status;
      }
      const solicitanteFinal = (isAdminInst && solicitante_id) ? Number(solicitante_id) : current.solicitante_id;
      const setorFinal = (canEditGeneral && setor_id !== undefined && setor_id !== '')
        ? (setor_id ? Number(setor_id) : null)
        : current.setor_id;
      const valorFinal = (valor_estimado !== undefined && valor_estimado !== null && valor_estimado !== '')
        ? Number(valor_estimado)
        : (valor_estimado === null && canEditGeneral ? null : current.valor_estimado);
      const proposta = body._files?.proposta || null;
      const removerProposta = remover_proposta === true || remover_proposta === 'true' || remover_proposta === '1';

      await d1Run(
        db,
        `UPDATE compras SET produto = ?, descricao = ?, quantidade = ?, valor_estimado = ?, setor_id = ?, solicitante_id = ?, status = ?, justificativa = ?,
                fornecedor = ?, prazo_entrega = ?, proposta_url = ?, proposta_nome = ?, updated_at = datetime('now')
         WHERE id = ? AND deleted_at IS NULL`,
        [
          produto ? String(produto).trim() : current.produto,
          descricao !== undefined ? (descricao || null) : current.descricao,
          qtdFinal,
          valorFinal,
          setorFinal,
          solicitanteFinal,
          statusFinal,
          justificativa !== undefined ? (justificativa || null) : current.justificativa,
          fornecedor !== undefined ? (fornecedor ? String(fornecedor).trim() : null) : (current.fornecedor ?? null),
          prazo_entrega !== undefined ? (prazo_entrega || null) : (current.prazo_entrega ?? null),
          proposta ? proposta.dataUrl : (removerProposta ? null : (current.proposta_url ?? null)),
          proposta ? proposta.name : (removerProposta ? null : (current.proposta_nome ?? null)),
          id
        ]
      );
      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'EDITAR_COMPRA',
        entidade: 'compras',
        entidade_id: Number(id),
        descricao: `Compra #${id} atualizada por ${usuario.nome}. Status: ${statusFinal}${proposta ? '; proposta anexada' : (removerProposta ? '; proposta removida' : '')}.`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({ success: true, message: isAdminInst ? 'Pedido de compra atualizado com sucesso.' : 'Sua solicitação de compra foi atualizada com sucesso!' });
    }

    const matchCompraStatus = route.match(/^\/compras\/(\d+)\/status$/);
    if (matchCompraStatus && method === 'PATCH') {
      const id = matchCompraStatus[1];
      const { status, justificativa } = await getBodyData(request);
      const atual = await d1First(db, `SELECT id, status, produto FROM compras WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Compra não encontrada.' }, 404);
      const erroTransicao = validarTransicaoCompra(atual.status, status);
      if (erroTransicao) return jsonResponse({ success: false, message: erroTransicao }, erroTransicao.startsWith('Status inválido') ? 422 : 409);
      // Atualização condicionada ao status lido: evita sobrescrever uma mudança concorrente
      const upd = await d1Run(
        db,
        `UPDATE compras SET status = ?, justificativa = COALESCE(?, justificativa), updated_at = datetime('now') WHERE id = ? AND status = ? AND deleted_at IS NULL`,
        [status, justificativa || null, id, atual.status]
      );
      if (!upd.affectedRows) return jsonResponse({ success: false, message: 'O pedido foi alterado por outro usuário. Atualize a lista e tente novamente.' }, 409);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ALTERAR_STATUS_COMPRA', entidade: 'compras', entidade_id: Number(id), descricao: `Status da compra "${atual.produto}" alterado de "${atual.status}" para "${status}".`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: `Status atualizado para ${ROTULO_STATUS_COMPRA[status]}.` });
    }

    const matchCompraEntrada = route.match(/^\/compras\/(\d+)\/entrada$/);
    if (matchCompraEntrada && (method === 'PATCH' || method === 'POST')) {
      const id = matchCompraEntrada[1];
      const body = await getBodyData(request);
      const destino = String(body.destino_estoque || 'nenhum').trim().toLowerCase();
      if (!['vincular', 'criar', 'nenhum'].includes(destino)) {
        return jsonResponse({ success: false, message: 'Destino de estoque inválido. Use vincular, criar ou nenhum.' }, 422);
      }
      const compra = await d1First(db, `SELECT id, produto, quantidade, status, setor_id FROM compras WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!compra) return jsonResponse({ success: false, message: 'Compra não encontrada.' }, 404);
      if (compra.status !== 'aprovado') {
        return jsonResponse({ success: false, message: 'A entrada só pode ser registrada para um pedido aprovado e ainda não recebido.' }, 409);
      }

      // Validações antes de efetivar a entrada (nada é gravado se algo estiver inválido)
      let insumoAlvo = null;
      if (destino === 'vincular') {
        insumoAlvo = await d1First(db, `SELECT id, nome, quantidade FROM insumos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [Number(body.insumo_id) || 0]);
        if (!insumoAlvo) return jsonResponse({ success: false, message: 'Selecione um insumo existente para vincular a entrada.' }, 422);
      }
      const novoNome = String(body.novo_insumo_nome || compra.produto || '').trim();
      if (destino === 'criar' && novoNome.length < 2) {
        return jsonResponse({ success: false, message: 'Informe o nome do novo insumo.' }, 422);
      }

      // 1. Efetiva a entrada de forma atômica: somente uma requisição consegue sair de 'aprovado'
      const updEntrada = await d1Run(
        db,
        `UPDATE compras SET status = 'entregue', recebido_por = ?, recebido_em = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND status = 'aprovado' AND deleted_at IS NULL`,
        [usuario.id, id]
      );
      if (!updEntrada.affectedRows) return jsonResponse({ success: false, message: 'A entrada só pode ser registrada para um pedido aprovado e ainda não recebido.' }, 409);

      // 2. Movimenta o estoque uma única vez (saldo + movimentação ENTRADA + vínculo na compra em transação)
      let insumoId = null;
      let novaQuantidade = null;
      try {
        if (destino === 'criar') {
          const criado = await d1Run(
            db,
            `INSERT INTO insumos (nome, descricao, quantidade, estoque_minimo, unidade, setor_id) VALUES (?, ?, 0, ?, ?, ?)`,
            [novoNome, `Cadastrado na entrada do pedido de compra #${id}.`, Math.max(0, parseInt(body.novo_insumo_estoque_minimo, 10) || 1), String(body.novo_insumo_unidade || 'unid').trim() || 'unid', compra.setor_id || null]
          );
          insumoId = criado.insertId;
          await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_INSUMO', entidade: 'insumos', entidade_id: insumoId, descricao: `Insumo "${novoNome}" cadastrado na entrada do pedido #${id}.`, ip, user_agent: userAgent });
        } else if (destino === 'vincular') {
          insumoId = insumoAlvo.id;
        }
        if (insumoId) {
          const qtd = Number(compra.quantidade || 0);
          await db.batch([
            db.prepare(`UPDATE insumos SET quantidade = quantidade + ?, updated_at = datetime('now') WHERE id = ?`).bind(qtd, insumoId),
            db.prepare(`INSERT INTO estoque_movimentacoes (insumo_id, usuario_id, tipo, quantidade, observacao) VALUES (?, ?, 'ENTRADA', ?, ?)`)
              .bind(insumoId, usuario.id, qtd, `Entrada do pedido de compra #${id} (${compra.produto}).`),
            db.prepare(`UPDATE compras SET insumo_id = ? WHERE id = ?`).bind(insumoId, id)
          ]);
          const saldo = await d1First(db, `SELECT quantidade FROM insumos WHERE id = ? LIMIT 1`, [insumoId]);
          novaQuantidade = saldo ? Number(saldo.quantidade) : null;
        }
      } catch (errEstoque) {
        // Desfaz a entrada para permitir nova tentativa sem duplicar o estoque
        await d1Run(db, `UPDATE compras SET status = 'aprovado', recebido_por = NULL, recebido_em = NULL, insumo_id = NULL, updated_at = datetime('now') WHERE id = ?`, [id]);
        console.error('[COMPRAS] Falha ao movimentar estoque na entrada:', errEstoque?.message);
        return jsonResponse({ success: false, message: 'Não foi possível atualizar o estoque. A entrada não foi registrada; tente novamente.' }, 500);
      }

      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'REGISTRAR_ENTRADA_COMPRA',
        entidade: 'compras',
        entidade_id: Number(id),
        descricao: insumoId
          ? `Entrada do pedido #${id} registrada: +${compra.quantidade} no insumo #${insumoId}.`
          : `Entrada do pedido #${id} registrada sem movimentação de estoque.`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({
        success: true,
        message: insumoId ? `Entrada registrada e estoque atualizado (+${compra.quantidade}).` : 'Entrada do pedido registrada (sem movimentação de estoque).',
        data: { insumo_id: insumoId, nova_quantidade: novaQuantidade }
      });
    }

    if (matchCompraId && method === 'DELETE') {
      const id = matchCompraId[1];
      const delCompra = await d1Run(db, `UPDATE compras SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [id]);
      if (!delCompra.affectedRows) return jsonResponse({ success: false, message: 'Compra não encontrada.' }, 404);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_COMPRA', entidade: 'compras', entidade_id: Number(id), descricao: `Compra #${id} removida.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Compra removida.' });
    }
    // =========================================================================
    // 9. INSUMOS E ESTOQUE (/insumos/*)
    // =========================================================================
    if (route === '/insumos' && method === 'GET') {
      const setor_id = url.searchParams.get('setor_id');
      const q = url.searchParams.get('q');
      const baixo_estoque = url.searchParams.get('baixo_estoque');
      let conds = ['i.deleted_at IS NULL'];
      let params = [];
      if (setor_id) { conds.push('i.setor_id = ?'); params.push(setor_id); }
      if (q) { conds.push('i.nome LIKE ?'); params.push(`%${q}%`); }
      if (baixo_estoque === '1') { conds.push('i.quantidade <= i.estoque_minimo'); }

      const rows = await d1All(
        db,
        `SELECT i.id, i.nome, i.descricao, i.quantidade, i.estoque_minimo, i.unidade, i.created_at, i.updated_at,
                i.setor_id, s.nome AS setor_nome,
                CASE WHEN i.quantidade <= i.estoque_minimo THEN 1 ELSE 0 END AS alerta_baixo_estoque
         FROM insumos i
         LEFT JOIN setores s ON s.id = i.setor_id
         WHERE ${conds.join(' AND ')}
         ORDER BY i.nome ASC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    if (route === '/insumos/historico' && method === 'GET') {
      const rows = await d1All(
        db,
        `SELECT m.*, i.nome AS insumo_nome, i.unidade AS insumo_unidade,
                u.nome AS usuario_nome, u.email AS usuario_email, u.perfil AS usuario_perfil
         FROM estoque_movimentacoes m
         LEFT JOIN insumos i ON i.id = m.insumo_id
         LEFT JOIN usuarios u ON u.id = m.usuario_id
         ORDER BY m.created_at DESC LIMIT 200`
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchInsumoId = route.match(/^\/insumos\/(\d+)$/);
    if (matchInsumoId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT i.*, s.nome AS setor_nome FROM insumos i LEFT JOIN setores s ON s.id = i.setor_id WHERE i.id = ? AND i.deleted_at IS NULL LIMIT 1`,
        [matchInsumoId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Insumo não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    const matchInsumoMovList = route.match(/^\/insumos\/(\d+)\/movimentacoes$/);
    if (matchInsumoMovList && method === 'GET') {
      const rows = await d1All(
        db,
        `SELECT em.*, u.nome AS usuario_nome
         FROM estoque_movimentacoes em
         LEFT JOIN usuarios u ON u.id = em.usuario_id
         WHERE em.insumo_id = ?
         ORDER BY em.created_at DESC LIMIT 50`,
        [matchInsumoMovList[1]]
      );
      return jsonResponse({ success: true, data: rows });
    }

    if (route === '/insumos' && method === 'POST') {
      const { nome, descricao, quantidade, estoque_minimo, unidade, setor_id } = await getBodyData(request);
      if (!nome || String(nome).trim().length < 2) return jsonResponse({ success: false, message: 'Informe o nome do insumo.' }, 422);
      const qtd = Number(quantidade || 0);
      const res = await d1Run(
        db,
        `INSERT INTO insumos (nome, descricao, quantidade, estoque_minimo, unidade, setor_id) VALUES (?, ?, ?, ?, ?, ?)`,
        [String(nome).trim(), descricao || null, qtd, Number(estoque_minimo || 1), unidade || 'unid', setor_id || null]
      );
      if (qtd > 0) {
        await d1Run(
          db,
          `INSERT INTO estoque_movimentacoes (insumo_id, usuario_id, tipo, quantidade, observacao) VALUES (?, ?, 'ENTRADA', ?, 'Estoque inicial no cadastro.')`,
          [res.insertId, usuario.id, qtd]
        );
      }
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_INSUMO', entidade: 'insumos', entidade_id: res.insertId, descricao: `Insumo "${nome}" cadastrado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Insumo cadastrado.', data: { id: res.insertId } }, 201);
    }

    if (matchInsumoId && method === 'PUT') {
      const id = matchInsumoId[1];
      const { nome, descricao, estoque_minimo, unidade, setor_id } = await getBodyData(request);
      await d1Run(
        db,
        `UPDATE insumos SET nome = COALESCE(?, nome), descricao = ?, estoque_minimo = COALESCE(?, estoque_minimo), unidade = COALESCE(?, unidade), setor_id = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`,
        [nome ? String(nome).trim() : null, descricao || null, estoque_minimo ? Number(estoque_minimo) : null, unidade || null, setor_id || null, id]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_INSUMO', entidade: 'insumos', entidade_id: Number(id), descricao: `Insumo #${id} atualizado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Insumo atualizado.' });
    }

    const matchInsumoMov = route.match(/^\/insumos\/(\d+)\/movimentar$/);
    if (matchInsumoMov && method === 'POST') {
      const id = matchInsumoMov[1];
      const { tipo, quantidade, local_origem, local_destino, observacao } = await getBodyData(request);
      // Paridade com o Express: quem tem só insumos.baixar registra apenas saídas
      if (!hasPerm(auth, 'insumos.movimentar') && tipo !== 'SAIDA') {
        return jsonResponse({ success: false, message: 'Este perfil pode registrar somente saídas/baixas de estoque.' }, 403);
      }
      if (!['ENTRADA', 'SAIDA', 'AJUSTE', 'TRANSFERENCIA'].includes(tipo)) {
        return jsonResponse({ success: false, message: 'Tipo inválido. Use: ENTRADA, SAIDA, AJUSTE, TRANSFERENCIA.' }, 422);
      }
      if (!Number.isSafeInteger(Number(quantidade)) || Number(quantidade) <= 0) {
        return jsonResponse({ success: false, message: 'Quantidade deve ser um inteiro maior que zero.' }, 422);
      }
      const item = await d1First(db, `SELECT * FROM insumos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!item) return jsonResponse({ success: false, message: 'Insumo não encontrado.' }, 404);

      const qtd = Number(quantidade || 0);
      if ((tipo === 'SAIDA' || tipo === 'TRANSFERENCIA') && item.quantidade < qtd) {
        return jsonResponse({ success: false, message: `Estoque insuficiente. Disponível: ${item.quantidade}.` }, 422);
      }

      let novaQtd = Number(item.quantidade || 0);
      if (tipo === 'ENTRADA') novaQtd += qtd;
      else if (tipo === 'SAIDA') novaQtd = Math.max(0, novaQtd - qtd);
      else if (tipo === 'AJUSTE') novaQtd = qtd;

      await d1Run(db, `UPDATE insumos SET quantidade = ?, updated_at = datetime('now') WHERE id = ?`, [novaQtd, id]);
      await d1Run(
        db,
        `INSERT INTO estoque_movimentacoes (insumo_id, usuario_id, tipo, quantidade, local_origem, local_destino, observacao)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, usuario.id, tipo || 'ENTRADA', qtd, local_origem || null, local_destino || null, observacao || null]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'MOVIMENTAR_INSUMO', entidade: 'insumos', entidade_id: Number(id), descricao: `${tipo}: ${qtd} (${item.nome}).`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Movimentação registrada com sucesso.', data: { nova_quantidade: novaQtd } });
    }

    if (matchInsumoId && method === 'DELETE') {
      const id = matchInsumoId[1];
      await d1Run(db, `UPDATE insumos SET deleted_at = datetime('now') WHERE id = ?`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_INSUMO', entidade: 'insumos', entidade_id: Number(id), descricao: `Insumo #${id} removido.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Insumo removido.' });
    }

    // =========================================================================
    // 10. EQUIPAMENTOS (/equipamentos/*) — PATRIMONIO, NF, MOVIMENTACAO & BAIXA
    // =========================================================================
    if (route === '/equipamentos' && method === 'GET') {
      const estado = url.searchParams.get('estado');
      const q = url.searchParams.get('q');
      let conds = ['e.deleted_at IS NULL'];
      let params = [];
      if (estado) { conds.push('e.estado = ?'); params.push(estado); }
      if (q) {
        conds.push('(e.nome LIKE ? OR e.patrimonio LIKE ? OR e.localizacao LIKE ? OR e.descricao LIKE ? OR e.numero_nf LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }

      const data = await d1All(
        db,
        `SELECT e.id, e.nome, e.patrimonio, e.descricao, e.localizacao, e.estado,
                CASE WHEN e.imagem_url LIKE 'data:%' THEN ('/api/v1/equipamentos/' || e.id || '/foto') ELSE e.imagem_url END AS imagem_url,
                e.data_aquisicao, e.numero_nf,
                CASE WHEN e.nota_fiscal_url LIKE 'data:%' THEN ('/api/v1/equipamentos/' || e.id || '/nota-fiscal') ELSE e.nota_fiscal_url END AS nota_fiscal_url,
                e.nota_fiscal_nome,
                e.baixa_usuario_id, e.baixa_usuario_nome, e.baixa_motivo, e.baixa_data, e.baixa_destino,
                e.created_at, e.updated_at,
                e.responsavel_id, u.nome AS responsavel_nome
         FROM equipamentos e
         LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE ${conds.join(' AND ')}
         ORDER BY e.nome ASC`,
        params
      );
      return jsonResponse({ success: true, data });
    }

    const matchEqHistorico = route.match(/^\/equipamentos\/(\d+)\/historico$/);
    if (matchEqHistorico && method === 'GET') {
      const id = matchEqHistorico[1];
      const eq = await d1First(
        db,
        `SELECT e.id, e.nome, e.patrimonio, e.descricao, e.localizacao, e.estado, e.imagem_url,
                e.data_aquisicao, e.numero_nf, e.nota_fiscal_url, e.nota_fiscal_nome,
                e.baixa_usuario_id, e.baixa_usuario_nome, e.baixa_motivo, e.baixa_data, e.baixa_destino,
                e.created_at, e.updated_at,
                e.responsavel_id, u.nome AS responsavel_nome
         FROM equipamentos e
         LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
        [id]
      );
      if (!eq) return jsonResponse({ success: false, message: 'Equipamento não encontrado.' }, 404);
      const movimentacoes = await d1All(
        db,
        `SELECT m.*,
                COALESCE(m.responsavel_anterior_nome, ua.nome) AS responsavel_anterior_nome,
                COALESCE(m.responsavel_novo_nome, un.nome) AS responsavel_novo_nome,
                COALESCE(m.movimentado_por_nome, um.nome) AS movimentado_por_nome
         FROM equipamentos_movimentacoes m
         LEFT JOIN usuarios ua ON ua.id = m.responsavel_anterior_id
         LEFT JOIN usuarios un ON un.id = m.responsavel_novo_id
         LEFT JOIN usuarios um ON um.id = m.movimentado_por_id
         WHERE m.equipamento_id = ?
         ORDER BY m.data_movimentacao DESC, m.id DESC`,
        [id]
      );
      // Histórico de manutenção corretiva: ocorrências vinculadas ao equipamento
      const ocorrencias = await d1All(
        db,
        `SELECT o.id, o.titulo, o.local, o.tipo, o.descricao, o.status, o.nivel_atendimento, o.parecer_tecnico,
                o.created_at, o.updated_at,
                o.usuario_id, ua.nome AS aberto_por_nome,
                o.responsavel_id, ur.nome AS responsavel_nome
         FROM ocorrencias o
         LEFT JOIN usuarios ua ON ua.id = o.usuario_id
         LEFT JOIN usuarios ur ON ur.id = o.responsavel_id
         WHERE o.equipamento_id = ? AND o.deleted_at IS NULL
         ORDER BY o.created_at DESC, o.id DESC`,
        [id]
      );
      if (eq.imagem_url && eq.imagem_url.startsWith('data:')) eq.imagem_url = `/api/v1/equipamentos/${eq.id}/foto`;
      if (eq.nota_fiscal_url && eq.nota_fiscal_url.startsWith('data:')) eq.nota_fiscal_url = `/api/v1/equipamentos/${eq.id}/nota-fiscal`;
      return jsonResponse({ success: true, data: { equipamento: eq, movimentacoes, ocorrencias } });
    }

    const matchEqMovimentar = route.match(/^\/equipamentos\/(\d+)\/movimentar$/);
    if (matchEqMovimentar && method === 'POST') {
      if (!hasPerm(auth, 'equipamentos.editar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para movimentar patrimônio.' }, 403);
      }
      const id = matchEqMovimentar[1];
      const body = await getBodyData(request);
      const { local_destino, responsavel_novo_id, observacao, data_movimentacao } = body;

      const current = await d1First(
        db,
        `SELECT e.*, u.nome AS responsavel_nome
         FROM equipamentos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
        [id]
      );
      if (!current) return jsonResponse({ success: false, message: 'Equipamento não encontrado.' }, 404);
      if (current.estado === 'descartado') {
        return jsonResponse({ success: false, message: 'Não é possível movimentar um patrimônio já baixado/descartado.' }, 422);
      }

      const destinoFinal = local_destino ? String(local_destino).trim() : '';
      if (!destinoFinal) {
        return jsonResponse({ success: false, message: 'Informe a nova localização de destino.' }, 422);
      }

      const respNovoId = responsavel_novo_id ? Number(responsavel_novo_id) : null;
      let respNovoNome = null;
      if (respNovoId) {
        const uNovo = await d1First(db, 'SELECT nome FROM usuarios WHERE id = ? LIMIT 1', [respNovoId]);
        respNovoNome = uNovo?.nome || null;
      }

      const dataMov = data_movimentacao ? String(data_movimentacao).replace('T', ' ') : null;
      const obsFinal = observacao ? String(observacao).trim() : null;

      await d1Run(
        db,
        `UPDATE equipamentos SET localizacao = ?, responsavel_id = ?, updated_at = datetime('now') WHERE id = ?`,
        [destinoFinal, respNovoId, id]
      );

      await d1Run(
        db,
        `INSERT INTO equipamentos_movimentacoes (
           equipamento_id, tipo, local_origem, local_destino,
           responsavel_anterior_id, responsavel_anterior_nome,
           responsavel_novo_id, responsavel_novo_nome,
           movimentado_por_id, movimentado_por_nome, observacao, data_movimentacao
         ) VALUES (?, 'movimentacao', ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
        [
          id,
          current.localizacao || 'Não informada',
          destinoFinal,
          current.responsavel_id || null,
          current.responsavel_nome || 'Sem responsável',
          respNovoId,
          respNovoNome || 'Sem responsável',
          usuario.id,
          usuario.nome,
          obsFinal,
          dataMov
        ]
      );

      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'MOVIMENTAR_EQUIPAMENTO',
        entidade: 'equipamentos',
        entidade_id: Number(id),
        descricao: `Patrimônio "${current.nome}" (${current.patrimonio}) movimentado de "${current.localizacao || '-'}" para "${destinoFinal}".`,
        ip,
        user_agent: userAgent
      });

      return jsonResponse({ success: true, message: 'Movimentação patrimonial registrada com sucesso.' });
    }

    const matchEqBaixa = route.match(/^\/equipamentos\/(\d+)\/baixa$/);
    if (matchEqBaixa && method === 'POST') {
      if (!hasPerm(auth, 'equipamentos.editar')) {
        return jsonResponse({ success: false, message: 'Sem permissão para dar baixa em patrimônio.' }, 403);
      }
      const id = matchEqBaixa[1];
      const body = await getBodyData(request);
      const { motivo, destino, data_baixa } = body;

      const motivoFinal = motivo ? String(motivo).trim() : '';
      const destinoFinal = destino ? String(destino).trim() : '';
      if (motivoFinal.length < 3 || !destinoFinal) {
        return jsonResponse({ success: false, message: 'Informe o motivo (mín. 3 caracteres) e o destino da baixa.' }, 422);
      }

      const current = await d1First(
        db,
        `SELECT e.*, u.nome AS responsavel_nome
         FROM equipamentos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
        [id]
      );
      if (!current) return jsonResponse({ success: false, message: 'Equipamento não encontrado.' }, 404);

      const dataBaixaFinal = data_baixa ? String(data_baixa).replace('T', ' ') : null;

      await d1Run(
        db,
        `UPDATE equipamentos
         SET estado = 'descartado',
             baixa_usuario_id = ?,
             baixa_usuario_nome = ?,
             baixa_motivo = ?,
             baixa_data = COALESCE(?, datetime('now')),
             baixa_destino = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
        [usuario.id, usuario.nome, motivoFinal, dataBaixaFinal, destinoFinal, id]
      );

      await d1Run(
        db,
        `INSERT INTO equipamentos_movimentacoes (
           equipamento_id, tipo, local_origem, local_destino,
           responsavel_anterior_id, responsavel_anterior_nome,
           responsavel_novo_id, responsavel_novo_nome,
           movimentado_por_id, movimentado_por_nome, observacao, data_movimentacao
         ) VALUES (?, 'baixa', ?, ?, ?, ?, NULL, 'Baixado', ?, ?, ?, COALESCE(?, datetime('now')))`,
        [
          id,
          current.localizacao || 'Não informada',
          `BAIXA: ${destinoFinal}`,
          current.responsavel_id || null,
          current.responsavel_nome || 'Sem responsável',
          usuario.id,
          usuario.nome,
          `Motivo: ${motivoFinal} | Destino: ${destinoFinal}`,
          dataBaixaFinal
        ]
      );

      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: 'BAIXA_EQUIPAMENTO',
        entidade: 'equipamentos',
        entidade_id: Number(id),
        descricao: `Baixa do patrimônio "${current.nome}" (${current.patrimonio}) por ${usuario.nome}. Motivo: ${motivoFinal}. Destino: ${destinoFinal}.`,
        ip,
        user_agent: userAgent
      });

      return jsonResponse({ success: true, message: 'Baixa patrimonial registrada com sucesso.' });
    }

    const matchEqId = route.match(/^\/equipamentos\/(\d+)$/);
    if (matchEqId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT e.id, e.nome, e.patrimonio, e.descricao, e.localizacao, e.estado, e.imagem_url,
                e.data_aquisicao, e.numero_nf, e.nota_fiscal_url, e.nota_fiscal_nome,
                e.baixa_usuario_id, e.baixa_usuario_nome, e.baixa_motivo, e.baixa_data, e.baixa_destino,
                e.created_at, e.updated_at,
                e.responsavel_id, u.nome AS responsavel_nome
         FROM equipamentos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
        [matchEqId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Equipamento não encontrado.' }, 404);
      if (row.imagem_url && row.imagem_url.startsWith('data:')) row.imagem_url = `/api/v1/equipamentos/${row.id}/foto`;
      if (row.nota_fiscal_url && row.nota_fiscal_url.startsWith('data:')) row.nota_fiscal_url = `/api/v1/equipamentos/${row.id}/nota-fiscal`;
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/equipamentos' && method === 'POST') {
      const body = await getBodyData(request);
      const {
        nome, patrimonio, codigo_patrimonio, descricao, localizacao, local, estado, status,
        responsavel_id, imagem_url, imagem_base64,
        data_aquisicao, numero_nf, nota_fiscal_url, nota_fiscal_nome
      } = body;
      const nomeFinal = String(nome || '').trim();
      const patFinal = String(patrimonio || codigo_patrimonio || '').trim();

      if (nomeFinal.length < 3 || !patFinal) {
        return jsonResponse({ success: false, message: 'Nome (mín. 3 caracteres) e código de patrimônio são obrigatórios.' }, 422);
      }

      const dup = await d1First(db, `SELECT id FROM equipamentos WHERE patrimonio = ? AND deleted_at IS NULL LIMIT 1`, [patFinal]);
      if (dup) {
        return jsonResponse({ success: false, message: 'Código de patrimônio já cadastrado.' }, 422);
      }

      const imgFinal = imagem_url || imagem_base64 || null;
      const estadoFinal = ['bom', 'manutencao', 'descartado'].includes(estado || status) ? (estado || status) : 'bom';
      const localFinal = (localizacao || local) ? String(localizacao || local).trim() : null;
      const respIdFinal = responsavel_id ? Number(responsavel_id) : null;

      const res = await d1Run(
        db,
        `INSERT INTO equipamentos (nome, patrimonio, descricao, localizacao, estado, responsavel_id, imagem_url, data_aquisicao, numero_nf, nota_fiscal_url, nota_fiscal_nome)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nomeFinal,
          patFinal,
          descricao ? String(descricao).trim() : null,
          localFinal,
          estadoFinal,
          respIdFinal,
          imgFinal,
          data_aquisicao ? String(data_aquisicao).trim() : null,
          numero_nf ? String(numero_nf).trim() : null,
          nota_fiscal_url || null,
          nota_fiscal_nome || null
        ]
      );

      let respNome = 'Sem responsável';
      if (respIdFinal) {
        const uResp = await d1First(db, 'SELECT nome FROM usuarios WHERE id = ? LIMIT 1', [respIdFinal]);
        if (uResp?.nome) respNome = uResp.nome;
      }

      await d1Run(
        db,
        `INSERT INTO equipamentos_movimentacoes (
           equipamento_id, tipo, local_origem, local_destino,
           responsavel_anterior_id, responsavel_anterior_nome,
           responsavel_novo_id, responsavel_novo_nome,
           movimentado_por_id, movimentado_por_nome, observacao
         ) VALUES (?, 'cadastro', 'Entrada / Aquisição', ?, NULL, '—', ?, ?, ?, ?, ?)`,
        [
          res.insertId,
          localFinal || 'Não informada',
          respIdFinal,
          respNome,
          usuario.id,
          usuario.nome,
          numero_nf ? `Cadastro inicial (NF: ${String(numero_nf).trim()})` : 'Cadastro inicial de patrimônio'
        ]
      );

      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_EQUIPAMENTO', entidade: 'equipamentos', entidade_id: res.insertId, descricao: `Equipamento "${nomeFinal}" (Pat: ${patFinal}) cadastrado.`, ip, user_agent: userAgent });
      return jsonResponse({
        success: true,
        message: 'Equipamento cadastrado com sucesso.',
        data: { id: res.insertId, imagem_url: imgFinal }
      }, 201);
    }

    if (matchEqId && method === 'PUT') {
      const id = matchEqId[1];
      const body = await getBodyData(request);
      const {
        nome, patrimonio, codigo_patrimonio, descricao, localizacao, local, estado, status,
        responsavel_id, imagem_url, imagem_base64, remover_imagem,
        data_aquisicao, numero_nf, nota_fiscal_url, nota_fiscal_nome, remover_nota_fiscal,
        baixa_motivo, baixa_destino, baixa_data
      } = body;

      const current = await d1First(
        db,
        `SELECT e.*, u.nome AS responsavel_nome
         FROM equipamentos e LEFT JOIN usuarios u ON u.id = e.responsavel_id
         WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
        [id]
      );
      if (!current) return jsonResponse({ success: false, message: 'Equipamento não encontrado.' }, 404);

      const nomeFinal = nome ? String(nome).trim() : current.nome;
      const patFinal = (patrimonio || codigo_patrimonio) ? String(patrimonio || codigo_patrimonio).trim() : current.patrimonio;

      const dup = await d1First(db, `SELECT id FROM equipamentos WHERE patrimonio = ? AND id != ? AND deleted_at IS NULL LIMIT 1`, [patFinal, id]);
      if (dup) return jsonResponse({ success: false, message: 'Patrimônio já em uso por outro equipamento.' }, 422);

      let imgFinal = current.imagem_url;
      if (imagem_url || imagem_base64) {
        imgFinal = imagem_url || imagem_base64;
      } else if (remover_imagem === '1' || remover_imagem === 'true' || remover_imagem === true) {
        imgFinal = null;
      }

      let nfUrlFinal = current.nota_fiscal_url;
      let nfNomeFinal = current.nota_fiscal_nome;
      if (nota_fiscal_url) {
        nfUrlFinal = nota_fiscal_url;
        nfNomeFinal = nota_fiscal_nome || 'nota_fiscal';
      } else if (remover_nota_fiscal === '1' || remover_nota_fiscal === 'true' || remover_nota_fiscal === true) {
        nfUrlFinal = null;
        nfNomeFinal = null;
      }

      const estadoFinal = ['bom', 'manutencao', 'descartado'].includes(estado || status) ? (estado || status) : current.estado;
      const localFinal = (localizacao !== undefined || local !== undefined) ? (String(localizacao || local || '').trim() || null) : current.localizacao;
      const respFinal = responsavel_id !== undefined ? (responsavel_id ? Number(responsavel_id) : null) : current.responsavel_id;
      const dataAqFinal = data_aquisicao !== undefined ? (String(data_aquisicao || '').trim() || null) : current.data_aquisicao;
      const numNfFinal = numero_nf !== undefined ? (String(numero_nf || '').trim() || null) : current.numero_nf;

      const baixaChanged = estadoFinal === 'descartado' && current.estado !== 'descartado';
      const baixaUserFinal = baixaChanged ? usuario.id : current.baixa_usuario_id;
      const baixaUserNomeFinal = baixaChanged ? usuario.nome : current.baixa_usuario_nome;
      const baixaMotivoFinal = baixa_motivo !== undefined ? (String(baixa_motivo || '').trim() || null) : current.baixa_motivo;
      const baixaDestinoFinal = baixa_destino !== undefined ? (String(baixa_destino || '').trim() || null) : current.baixa_destino;
      const baixaDataFinal = baixaChanged
        ? (baixa_data ? String(baixa_data).replace('T', ' ') : new Date().toISOString().slice(0, 19).replace('T', ' '))
        : (baixa_data ? String(baixa_data).replace('T', ' ') : current.baixa_data);

      await d1Run(
        db,
        `UPDATE equipamentos
         SET nome = ?, patrimonio = ?, descricao = ?, localizacao = ?, estado = ?, responsavel_id = ?, imagem_url = ?,
             data_aquisicao = ?, numero_nf = ?, nota_fiscal_url = ?, nota_fiscal_nome = ?,
             baixa_usuario_id = ?, baixa_usuario_nome = ?, baixa_motivo = ?, baixa_data = ?, baixa_destino = ?,
             updated_at = datetime('now')
         WHERE id = ? AND deleted_at IS NULL`,
        [
          nomeFinal, patFinal,
          descricao !== undefined ? (descricao ? String(descricao).trim() : null) : current.descricao,
          localFinal, estadoFinal, respFinal, imgFinal,
          dataAqFinal, numNfFinal, nfUrlFinal, nfNomeFinal,
          baixaUserFinal, baixaUserNomeFinal, baixaMotivoFinal, baixaDataFinal, baixaDestinoFinal,
          id
        ]
      );

      // Registra movimentação automática no histórico se localização ou responsável mudou
      const localMudou = (localFinal || '') !== (current.localizacao || '');
      const respMudou = Number(respFinal || 0) !== Number(current.responsavel_id || 0);
      if (localMudou || respMudou) {
        let respNovoNome = 'Sem responsável';
        if (respFinal) {
          const uNovo = await d1First(db, 'SELECT nome FROM usuarios WHERE id = ? LIMIT 1', [respFinal]);
          if (uNovo?.nome) respNovoNome = uNovo.nome;
        }
        await d1Run(
          db,
          `INSERT INTO equipamentos_movimentacoes (
             equipamento_id, tipo, local_origem, local_destino,
             responsavel_anterior_id, responsavel_anterior_nome,
             responsavel_novo_id, responsavel_novo_nome,
             movimentado_por_id, movimentado_por_nome, observacao
           ) VALUES (?, 'movimentacao', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            current.localizacao || 'Não informada',
            localFinal || 'Não informada',
            current.responsavel_id || null,
            current.responsavel_nome || 'Sem responsável',
            respFinal,
            respNovoNome,
            usuario.id,
            usuario.nome,
            'Atualização cadastral de localização/responsável'
          ]
        );
      }

      if (baixaChanged) {
        await d1Run(
          db,
          `INSERT INTO equipamentos_movimentacoes (
             equipamento_id, tipo, local_origem, local_destino,
             responsavel_anterior_id, responsavel_anterior_nome,
             responsavel_novo_id, responsavel_novo_nome,
             movimentado_por_id, movimentado_por_nome, observacao, data_movimentacao
           ) VALUES (?, 'baixa', ?, ?, ?, ?, NULL, 'Baixado', ?, ?, ?, ?)`,
          [
            id,
            current.localizacao || 'Não informada',
            `BAIXA: ${baixaDestinoFinal || 'Não informado'}`,
            current.responsavel_id || null,
            current.responsavel_nome || 'Sem responsável',
            usuario.id,
            usuario.nome,
            `Motivo: ${baixaMotivoFinal || 'Não informado'} | Destino: ${baixaDestinoFinal || 'Não informado'}`,
            baixaDataFinal
          ]
        );
      }

      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_EQUIPAMENTO', entidade: 'equipamentos', entidade_id: Number(id), descricao: `Equipamento #${id} ("${nomeFinal}") atualizado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Equipamento atualizado com sucesso.', data: { imagem_url: imgFinal } });
    }

    if (matchEqId && method === 'DELETE') {
      const id = matchEqId[1];
      await d1Run(db, `UPDATE equipamentos SET deleted_at = datetime('now') WHERE id = ?`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_EQUIPAMENTO', entidade: 'equipamentos', entidade_id: Number(id), descricao: `Equipamento #${id} removido.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Equipamento removido.' });
    }

    // =========================================================================
    // 11. EVENTOS / AGENDA (/eventos/*)
    // =========================================================================
    if (route === '/eventos' && method === 'GET') {
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q');
      let conds = ['e.deleted_at IS NULL'];
      let params = [];
      if (status) { conds.push('e.status = ?'); params.push(status); }
      if (q) { conds.push('(e.titulo LIKE ? OR e.local LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
      const rows = await d1All(
        db,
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
      return jsonResponse({ success: true, data: rows });
    }

    const matchEvId = route.match(/^\/eventos\/(\d+)$/);
    if (matchEvId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT e.*, u.nome AS responsavel_nome FROM eventos e LEFT JOIN usuarios u ON u.id = e.responsavel_id WHERE e.id = ? AND e.deleted_at IS NULL LIMIT 1`,
        [matchEvId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Evento não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/eventos' && method === 'POST') {
      const { titulo, local, descricao, data, data_fim, status, responsavel_id, participantes, setor_id, visibilidade } = await getBodyData(request);
      if (!local || String(local).trim().length < 3 || !data) return jsonResponse({ success: false, message: 'Espaço (mínimo 3 caracteres) e data de início são obrigatórios.' }, 422);
      const erroPeriodo = validarPeriodoEvento(data, data_fim);
      if (erroPeriodo) return jsonResponse({ success: false, message: erroPeriodo }, 422);
      const visib = visibilidade ? String(visibilidade).trim().toLowerCase() : 'publico';
      if (!VISIBILIDADES_EVENTO.includes(visib)) return jsonResponse({ success: false, message: 'Visibilidade inválida. Use publico ou interno.' }, 422);
      const qtdParticipantes = participantes === undefined || participantes === null || participantes === '' ? null : parseInt(participantes, 10);
      if (qtdParticipantes !== null && (!Number.isFinite(qtdParticipantes) || qtdParticipantes < 0)) {
        return jsonResponse({ success: false, message: 'Número de participantes inválido.' }, 422);
      }
      const statusInicial = status || 'agendado';
      if (statusInicial !== 'cancelado') {
        const conflito = await buscarConflitoEventoD1(db, { local, data, data_fim });
        if (conflito) return jsonResponse({ success: false, message: mensagemConflitoEvento(conflito), data: { conflito_id: conflito.id } }, 409);
      }
      const res = await d1Run(
        db,
        `INSERT INTO eventos (titulo, local, descricao, data, data_fim, status, responsavel_id, participantes, setor_id, visibilidade)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [titulo || null, String(local).trim(), descricao || null, data, data_fim, statusInicial, responsavel_id || usuario.id, qtdParticipantes, setor_id ? Number(setor_id) : null, visib]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_EVENTO', entidade: 'eventos', entidade_id: res.insertId, descricao: `Evento "${titulo || local}" criado (${visib}).`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Evento criado.', data: { id: res.insertId } }, 201);
    }

    if (matchEvId && method === 'PUT') {
      const id = matchEvId[1];
      const body = await getBodyData(request);
      const { titulo, local, descricao, data, data_fim, responsavel_id, status, participantes, setor_id, visibilidade } = body;
      const atual = await d1First(db, `SELECT * FROM eventos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Evento não encontrado.' }, 404);
      const localFinal = local ? String(local).trim() : atual.local;
      const dataFinal = data || atual.data;
      const dataFimFinal = data_fim !== undefined ? (data_fim || null) : atual.data_fim;
      const statusFinal = status || atual.status || 'agendado';
      if (localFinal.length < 3) return jsonResponse({ success: false, message: 'O espaço do evento deve ter no mínimo 3 caracteres.' }, 422);
      const erroPeriodo = validarPeriodoEvento(dataFinal, dataFimFinal);
      if (erroPeriodo) return jsonResponse({ success: false, message: erroPeriodo }, 422);
      const visib = visibilidade !== undefined && visibilidade !== null && visibilidade !== ''
        ? String(visibilidade).trim().toLowerCase()
        : (atual.visibilidade || 'publico');
      if (!VISIBILIDADES_EVENTO.includes(visib)) return jsonResponse({ success: false, message: 'Visibilidade inválida. Use publico ou interno.' }, 422);
      let qtdParticipantes = atual.participantes ?? null;
      if (participantes !== undefined) {
        qtdParticipantes = participantes === null || participantes === '' ? null : parseInt(participantes, 10);
        if (qtdParticipantes !== null && (!Number.isFinite(qtdParticipantes) || qtdParticipantes < 0)) {
          return jsonResponse({ success: false, message: 'Número de participantes inválido.' }, 422);
        }
      }
      if (statusFinal !== 'cancelado') {
        const conflito = await buscarConflitoEventoD1(db, { local: localFinal, data: dataFinal, data_fim: dataFimFinal, ignorarId: id });
        if (conflito) return jsonResponse({ success: false, message: mensagemConflitoEvento(conflito), data: { conflito_id: conflito.id } }, 409);
      }
      await d1Run(
        db,
        `UPDATE eventos SET titulo = ?, local = ?, descricao = ?, data = ?, data_fim = ?, responsavel_id = ?, status = ?,
                participantes = ?, setor_id = ?, visibilidade = ?, updated_at = datetime('now')
         WHERE id = ? AND deleted_at IS NULL`,
        [
          titulo !== undefined ? (titulo || null) : atual.titulo,
          localFinal,
          descricao !== undefined ? (descricao || null) : atual.descricao,
          dataFinal,
          dataFimFinal,
          responsavel_id !== undefined ? (responsavel_id || null) : atual.responsavel_id,
          statusFinal,
          qtdParticipantes,
          setor_id !== undefined ? (setor_id ? Number(setor_id) : null) : (atual.setor_id ?? null),
          visib,
          id
        ]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_EVENTO', entidade: 'eventos', entidade_id: Number(id), descricao: `Evento #${id} atualizado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Evento atualizado.' });
    }

    if (matchEvId && method === 'DELETE') {
      const id = matchEvId[1];
      await d1Run(db, `UPDATE eventos SET deleted_at = datetime('now') WHERE id = ?`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_EVENTO', entidade: 'eventos', entidade_id: Number(id), descricao: `Evento #${id} removido.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Evento removido.' });
    }

    // =========================================================================
    // 12. COMUNICADOS (/comunicados/*)
    // =========================================================================
    if (route === '/comunicados' && method === 'GET') {
      const prioridade = url.searchParams.get('prioridade');
      const destinatario_perfil = url.searchParams.get('destinatario_perfil');
      const q = url.searchParams.get('q');
      const perfisVisiveis = perfisDestinatarioComunicado(usuario);

      let conds = ['c.deleted_at IS NULL'];
      let params = [];
      if (perfisVisiveis) {
        conds.push(`(c.destinatario_perfil = 'TODOS' OR c.destinatario_perfil IS NULL OR c.destinatario_perfil IN (${perfisVisiveis.map(() => '?').join(',')}) OR c.autor_id = ?)`);
        params.push(...perfisVisiveis, usuario.id);
      }
      if (destinatario_perfil && destinatario_perfil !== 'TODOS_FILTRO') {
        conds.push('c.destinatario_perfil = ?');
        params.push(destinatario_perfil);
      }
      if (prioridade) { conds.push('c.prioridade = ?'); params.push(prioridade); }
      if (q) { conds.push('(c.titulo LIKE ? OR c.mensagem LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }

      const rows = await d1All(
        db,
        `SELECT c.id, c.titulo, c.mensagem, c.prioridade, c.destinatario_perfil, c.created_at, c.updated_at,
                c.autor_id, u.nome AS autor_nome, u.perfil AS autor_perfil
         FROM comunicados c
         LEFT JOIN usuarios u ON u.id = c.autor_id
         WHERE ${conds.join(' AND ')}
         ORDER BY c.created_at DESC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchComId = route.match(/^\/comunicados\/(\d+)$/);
    if (matchComId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT c.*, u.nome AS autor_nome FROM comunicados c LEFT JOIN usuarios u ON u.id = c.autor_id WHERE c.id = ? AND c.deleted_at IS NULL LIMIT 1`,
        [matchComId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Comunicado não encontrado.' }, 404);
      // Mesmo filtro de destinatário da listagem: comunicado de outro perfil responde como inexistente
      const perfisVisiveisCom = perfisDestinatarioComunicado(usuario);
      if (perfisVisiveisCom && row.destinatario_perfil && row.destinatario_perfil !== 'TODOS'
        && !perfisVisiveisCom.includes(row.destinatario_perfil) && Number(row.autor_id) !== Number(usuario.id)) {
        return jsonResponse({ success: false, message: 'Comunicado não encontrado.' }, 404);
      }
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/comunicados' && method === 'POST') {
      const { titulo, mensagem, prioridade, destinatario_perfil } = await getBodyData(request);
      if (!titulo || !mensagem) return jsonResponse({ success: false, message: 'Título e mensagem são obrigatórios.' }, 422);
      const res = await d1Run(
        db,
        `INSERT INTO comunicados (titulo, mensagem, prioridade, destinatario_perfil, autor_id)
         VALUES (?, ?, ?, ?, ?)`,
        [String(titulo).trim(), String(mensagem).trim(), prioridade || 'normal', destinatario_perfil || 'TODOS', usuario.id]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_COMUNICADO', entidade: 'comunicados', entidade_id: res.insertId, descricao: `Comunicado "${titulo}" publicado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Comunicado publicado.', data: { id: res.insertId } }, 201);
    }

    if (matchComId && method === 'DELETE') {
      const id = matchComId[1];
      await d1Run(db, `UPDATE comunicados SET deleted_at = datetime('now') WHERE id = ?`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_COMUNICADO', entidade: 'comunicados', entidade_id: Number(id), descricao: `Comunicado #${id} removido.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Comunicado removido.' });
    }

    // =========================================================================
    // 13. LIMPEZA (/limpeza/*)
    // =========================================================================
    if (route === '/limpeza' && method === 'GET') {
      const status = url.searchParams.get('status');
      const q = url.searchParams.get('q');
      let conds = ['l.deleted_at IS NULL'];
      let params = [];
      if (status) { conds.push('l.status = ?'); params.push(status); }
      if (q) { conds.push('l.local LIKE ?'); params.push(`%${q}%`); }
      const rows = await d1All(
        db,
        `SELECT l.id, l.local, l.descricao, l.status, l.data_prevista, l.checklist, l.observacoes, l.created_at, l.updated_at,
                l.responsavel_id, u.nome AS responsavel_nome
         FROM limpeza l
         LEFT JOIN usuarios u ON u.id = l.responsavel_id
         WHERE ${conds.join(' AND ')}
         ORDER BY l.created_at DESC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchLimpezaId = route.match(/^\/limpeza\/(\d+)$/);
    if (matchLimpezaId && method === 'GET') {
      const row = await d1First(db, `SELECT l.*, u.nome AS responsavel_nome FROM limpeza l LEFT JOIN usuarios u ON u.id = l.responsavel_id WHERE l.id = ? AND l.deleted_at IS NULL LIMIT 1`, [matchLimpezaId[1]]);
      if (!row) return jsonResponse({ success: false, message: 'Registro não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/limpeza' && method === 'POST') {
      const { local, descricao, status, data_prevista, responsavel_id, checklist, observacoes } = await getBodyData(request);
      if (!local || String(local).trim().length < 3) return jsonResponse({ success: false, message: 'Local inválido.' }, 422);
      const statusInicial = normalizarStatusLimpeza(status || 'pendente');
      if (!STATUS_LIMPEZA_VALIDOS.includes(statusInicial)) return jsonResponse({ success: false, message: 'Status de limpeza inválido.' }, 422);
      const res = await d1Run(
        db,
        `INSERT INTO limpeza (local, descricao, status, data_prevista, responsavel_id, checklist, observacoes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [String(local).trim(), descricao || null, statusInicial, data_prevista || null, responsavel_id || usuario.id, normalizarChecklistLimpeza(checklist) || null, observacoes ? String(observacoes).trim() : null]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'CRIAR_LIMPEZA', entidade: 'limpeza', entidade_id: res.insertId, descricao: `Tarefa de limpeza em "${local}" criada.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Tarefa de limpeza criada.', data: { id: res.insertId } }, 201);
    }

    if (matchLimpezaId && method === 'PUT') {
      const id = matchLimpezaId[1];
      const { local, descricao, responsavel_id, data_prevista, status, checklist, observacoes } = await getBodyData(request);
      const atual = await d1First(db, `SELECT * FROM limpeza WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Registro não encontrado.' }, 404);

      const novoStatus = status !== undefined ? normalizarStatusLimpeza(status) : atual.status;
      if (!STATUS_LIMPEZA_VALIDOS.includes(novoStatus)) return jsonResponse({ success: false, message: 'Status de limpeza inválido.' }, 422);
      const checklistNorm = normalizarChecklistLimpeza(checklist);

      await d1Run(
        db,
        `UPDATE limpeza SET local = ?, descricao = ?, responsavel_id = ?, data_prevista = ?, status = ?, checklist = ?, observacoes = ?, updated_at = datetime('now') WHERE id = ?`,
        [
          local ? String(local).trim() : atual.local,
          descricao !== undefined ? (descricao || null) : atual.descricao,
          responsavel_id !== undefined ? (responsavel_id || null) : atual.responsavel_id,
          data_prevista !== undefined ? (data_prevista || null) : atual.data_prevista,
          novoStatus,
          checklistNorm !== undefined ? checklistNorm : (atual.checklist ?? null),
          observacoes !== undefined ? (observacoes ? String(observacoes).trim() : null) : (atual.observacoes ?? null),
          id
        ]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_LIMPEZA', entidade: 'limpeza', entidade_id: Number(id), descricao: `Tarefa de limpeza #${id} editada.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Tarefa de limpeza atualizada com sucesso.' });
    }

    const matchLimpezaStatus = route.match(/^\/limpeza\/(\d+)\/status$/);
    if (matchLimpezaStatus && method === 'PATCH') {
      const id = matchLimpezaStatus[1];
      const { status, checklist, observacoes } = await getBodyData(request);
      if (status === undefined || status === null || String(status).trim() === '') {
        return jsonResponse({ success: false, message: 'Informe o status da vistoria.' }, 422);
      }
      const statusNormalizado = normalizarStatusLimpeza(status);
      if (!STATUS_LIMPEZA_VALIDOS.includes(statusNormalizado)) {
        return jsonResponse({ success: false, message: 'Status de limpeza inválido. Use limpo, não limpo ou em execução.' }, 422);
      }
      const atual = await d1First(db, `SELECT id, checklist, observacoes FROM limpeza WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Registro não encontrado.' }, 404);
      const checklistNorm = normalizarChecklistLimpeza(checklist);

      await d1Run(
        db,
        `UPDATE limpeza SET status = ?, checklist = ?, observacoes = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`,
        [
          statusNormalizado,
          checklistNorm !== undefined ? checklistNorm : (atual.checklist ?? null),
          observacoes !== undefined ? (observacoes ? String(observacoes).trim() : null) : (atual.observacoes ?? null),
          id
        ]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ATUALIZAR_STATUS_LIMPEZA', entidade: 'limpeza', entidade_id: Number(id), descricao: `Status de limpeza #${id} alterado para ${statusNormalizado}.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Status atualizado.', data: { id: Number(id), status: statusNormalizado } });
    }

    if (matchLimpezaId && method === 'DELETE') {
      const id = matchLimpezaId[1];
      await d1Run(db, `UPDATE limpeza SET deleted_at = datetime('now') WHERE id = ?`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_LIMPEZA', entidade: 'limpeza', entidade_id: Number(id), descricao: `Limpeza #${id} removida.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Tarefa removida.' });
    }

    // =========================================================================
    // 14. DOCUMENTOS (/documentos/*) — CORRIGIDO PARA O SCHEMA REAL
    // =========================================================================
    if (route === '/documentos' && method === 'GET') {
      const status = url.searchParams.get('status');
      const setor_id = url.searchParams.get('setor_id');
      const q = url.searchParams.get('q');
      let conds = ['d.deleted_at IS NULL'];
      let params = [];
      if (status) { conds.push('d.status = ?'); params.push(status); }
      if (setor_id) { conds.push('d.setor_id = ?'); params.push(setor_id); }
      if (q) { conds.push('d.titulo LIKE ?'); params.push(`%${q}%`); }

      const rows = await d1All(
        db,
        `SELECT d.id, d.titulo, d.descricao, d.nome_original,
                CASE WHEN d.caminho LIKE 'data:%' THEN ('/api/v1/documentos/' || d.id || '/download') ELSE d.caminho END AS caminho,
                d.mime_type, d.tamanho, d.extensao, d.status, d.created_at,
                d.setor_id, s.nome AS setor_nome,
                d.responsavel_id, u.nome AS responsavel_nome
         FROM documentos d
         LEFT JOIN setores s ON s.id = d.setor_id
         LEFT JOIN usuarios u ON u.id = d.responsavel_id
         WHERE ${conds.join(' AND ')}
         ORDER BY d.created_at DESC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchDocId = route.match(/^\/documentos\/(\d+)$/);
    if (matchDocId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT d.id, d.titulo, d.descricao, d.nome_original,
                CASE WHEN d.caminho LIKE 'data:%' THEN ('/api/v1/documentos/' || d.id || '/download') ELSE d.caminho END AS caminho,
                d.mime_type, d.tamanho, d.extensao, d.status, d.created_at,
                d.setor_id, s.nome AS setor_nome, d.responsavel_id, u.nome AS responsavel_nome
         FROM documentos d
         LEFT JOIN setores s ON s.id = d.setor_id
         LEFT JOIN usuarios u ON u.id = d.responsavel_id
         WHERE d.id = ? AND d.deleted_at IS NULL LIMIT 1`,
        [matchDocId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Documento não encontrado.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    const matchDocDownload = route.match(/^\/documentos\/(\d+)\/download$/);
    if (matchDocDownload && method === 'GET') {
      const doc = await d1First(db, `SELECT nome_original, caminho, mime_type FROM documentos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [matchDocDownload[1]]);
      if (!doc) return jsonResponse({ success: false, message: 'Documento não encontrado.' }, 404);

      if (doc.caminho && doc.caminho.startsWith('data:')) {
        const match = doc.caminho.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const binStr = atob(match[2]);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
          return new Response(bytes, {
            status: 200,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'Content-Type': doc.mime_type || match[1] || 'application/octet-stream',
              'Content-Disposition': `attachment; filename="${encodeURIComponent(doc.nome_original || 'documento')}"`
            }
          });
        }
      }
      const docName = encodeURIComponent(doc.nome_original || 'documento.pdf');
      const miniPdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R/Resources<<>>>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000009 00000 n\n0000000052 00000 n\n0000000101 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n178\n%%EOF';
      return new Response(miniPdf, {
        status: 200,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="' + docName + '"'
        }
      });
    }

    // Numeração oficial sequencial por tipo e ano, sem repetição (ex.: Carta de Anuência 2026/552)
    if (route === '/documentos/numeracao' && method === 'POST') {
      const { tipo } = await getBodyData(request);
      const tipoDoc = String(tipo || 'carta_anuencia').trim().toLowerCase();
      if (!TIPOS_NUMERACAO_DOCUMENTO[tipoDoc]) {
        return jsonResponse({ success: false, message: 'Tipo de documento sem numeração oficial.' }, 422);
      }
      const ano = new Date().getFullYear();
      // Na primeira emissão do ano, continua a partir do maior número já usado (evita colidir com cartas antigas)
      const existente = await d1First(db, `SELECT ultimo_numero FROM documentos_numeracao WHERE tipo = ? AND ano = ? LIMIT 1`, [tipoDoc, ano]);
      if (!existente) {
        const prefixo = TIPOS_NUMERACAO_DOCUMENTO[tipoDoc];
        const antigos = await d1All(
          db,
          `SELECT titulo, numero_ato FROM documentos WHERE numero_ato LIKE ? OR titulo LIKE ?`,
          [`${ano}/%`, `${prefixo} Nº ${ano}/%`]
        );
        let maior = 0;
        for (const d of antigos) {
          const m = String(d.numero_ato || d.titulo || '').match(new RegExp(`${ano}/(\\d+)`));
          if (m) maior = Math.max(maior, parseInt(m[1], 10) || 0);
        }
        await d1Run(db, `INSERT OR IGNORE INTO documentos_numeracao (tipo, ano, ultimo_numero) VALUES (?, ?, ?)`, [tipoDoc, ano, maior]);
      }
      const prox = await d1First(
        db,
        `UPDATE documentos_numeracao SET ultimo_numero = ultimo_numero + 1, updated_at = datetime('now') WHERE tipo = ? AND ano = ? RETURNING ultimo_numero`,
        [tipoDoc, ano]
      );
      if (!prox) return jsonResponse({ success: false, message: 'Não foi possível reservar o número do documento.' }, 500);
      const numero = `${ano}/${String(prox.ultimo_numero).padStart(3, '0')}`;
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'RESERVAR_NUMERO_DOCUMENTO', entidade: 'documentos', entidade_id: null, descricao: `Número ${numero} reservado para ${TIPOS_NUMERACAO_DOCUMENTO[tipoDoc]}.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, data: { numero, ano, sequencial: Number(prox.ultimo_numero), tipo: tipoDoc } }, 201);
    }

    if (route === '/documentos' && method === 'POST') {
      const body = await getBodyData(request);
      const { titulo, descricao, setor_id } = body;
      if (!titulo || String(titulo).trim().length < 3) {
        return jsonResponse({ success: false, message: 'O título do documento deve ter no mínimo 3 caracteres.' }, 422);
      }
      // Idempotência: um ato numerado é arquivado uma única vez (evita duplicar "Gerar" + "Salvar no Acervo")
      const numeroAto = body.numero_ato ? String(body.numero_ato).trim() : null;
      if (numeroAto) {
        const jaArquivado = await d1First(db, `SELECT id FROM documentos WHERE numero_ato = ? AND deleted_at IS NULL LIMIT 1`, [numeroAto]);
        if (jaArquivado) {
          return jsonResponse({ success: true, message: `O documento nº ${numeroAto} já está arquivado no acervo.`, data: { id: jaArquivado.id, ja_arquivado: true } });
        }
      }
      const arq = body._arquivo || {};
      const nomeOriginal = arq.name || body.nome_original || `${String(titulo).trim()}.pdf`;
      const extMatch = nomeOriginal.match(/\.[a-zA-Z0-9]+$/);
      const ext = extMatch ? extMatch[0].toLowerCase() : '.pdf';
      const caminho = arq.dataUrl || body.caminho || `/uploads/documentos/doc_${Date.now()}${ext}`;
      const mime = arq.type || body.mime_type || 'application/pdf';
      const tamanho = arq.size || body.tamanho || 0;

      const res = await d1Run(
        db,
        `INSERT INTO documentos (titulo, descricao, setor_id, responsavel_id, nome_original, nome_armazenado, caminho, mime_type, tamanho, extensao, status, numero_ato)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ativo', ?)`,
        [String(titulo).trim(), descricao ? String(descricao).trim() : null, setor_id ? Number(setor_id) : null, usuario.id, nomeOriginal, `doc_${Date.now()}${ext}`, caminho, mime, tamanho, ext, numeroAto]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ENVIAR_DOCUMENTO', entidade: 'documentos', entidade_id: res.insertId, descricao: `Documento "${titulo}" enviado.`, ip, user_agent: userAgent });
      return jsonResponse({
        success: true,
        message: 'Documento armazenado com sucesso.',
        data: { id: res.insertId, caminho, tamanho, nome_original: nomeOriginal }
      }, 201);
    }

    if (matchDocId && method === 'PUT') {
      const id = matchDocId[1];
      const body = await getBodyData(request);
      const { titulo, descricao, setor_id } = body;
      const atual = await d1First(db, `SELECT * FROM documentos WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!atual) return jsonResponse({ success: false, message: 'Documento não encontrado.' }, 404);

      const arq = body._arquivo;
      await d1Run(
        db,
        `UPDATE documentos SET titulo = ?, descricao = ?, setor_id = ?,
         nome_original = ?, caminho = ?, mime_type = ?, tamanho = ?, updated_at = datetime('now')
         WHERE id = ?`,
        [
          titulo ? String(titulo).trim() : atual.titulo,
          descricao !== undefined ? (descricao ? String(descricao).trim() : null) : atual.descricao,
          setor_id !== undefined ? (setor_id ? Number(setor_id) : null) : atual.setor_id,
          arq ? arq.name : atual.nome_original,
          arq ? arq.dataUrl : atual.caminho,
          arq ? arq.type : atual.mime_type,
          arq ? arq.size : atual.tamanho,
          id
        ]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EDITAR_DOCUMENTO', entidade: 'documentos', entidade_id: Number(id), descricao: `Documento #${id} atualizado.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Documento atualizado com sucesso.' });
    }

    const matchDocStatus = route.match(/^\/documentos\/(\d+)\/status$/);
    if (matchDocStatus && method === 'PATCH') {
      const id = matchDocStatus[1];
      const { status } = await getBodyData(request);
      await d1Run(db, `UPDATE documentos SET status = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`, [status, id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'ALTERAR_STATUS_DOCUMENTO', entidade: 'documentos', entidade_id: Number(id), descricao: `Status do documento #${id} alterado para ${status}.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: `Documento ${status === 'arquivado' ? 'arquivado' : 'reativado'}.` });
    }

    if (matchDocId && method === 'DELETE') {
      const id = matchDocId[1];
      await d1Run(db, `UPDATE documentos SET deleted_at = datetime('now') WHERE id = ?`, [id]);
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'DELETAR_DOCUMENTO', entidade: 'documentos', entidade_id: Number(id), descricao: `Documento #${id} removido.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: 'Documento removido.' });
    }

    // =========================================================================
    // 15. ADVERTÊNCIAS DISCIPLINARES (/advertencias/*)
    // =========================================================================
    if (route === '/advertencias' && method === 'GET') {
      const status = url.searchParams.get('status');
      const gravidade = url.searchParams.get('gravidade');
      const colaborador_id = url.searchParams.get('colaborador_id');
      const q = url.searchParams.get('q');

      let conds = ['a.deleted_at IS NULL'];
      let params = [];
      if (status && status !== 'TODOS') { conds.push('a.status = ?'); params.push(status.toUpperCase()); }
      if (gravidade && gravidade !== 'TODOS') { conds.push('a.gravidade = ?'); params.push(gravidade.toUpperCase()); }
      if (colaborador_id) { conds.push('a.colaborador_id = ?'); params.push(colaborador_id); }
      if (q) {
        conds.push('(u.nome LIKE ? OR a.motivo LIKE ? OR a.descricao LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }

      const rows = await d1All(
        db,
        `SELECT a.*, u.nome AS colaborador_nome, u.email AS colaborador_email, u.perfil AS colaborador_perfil,
                s.nome AS solicitante_nome, s.perfil AS solicitante_perfil,
                h.nome AS homologador_nome
         FROM advertencias a
         LEFT JOIN usuarios u ON u.id = a.colaborador_id
         LEFT JOIN usuarios s ON s.id = a.solicitante_id
         LEFT JOIN usuarios h ON h.id = a.homologador_id
         WHERE ${conds.join(' AND ')}
         ORDER BY a.created_at DESC`,
        params
      );
      return jsonResponse({ success: true, data: rows });
    }

    const matchAdvId = route.match(/^\/advertencias\/(\d+)$/);
    if (matchAdvId && method === 'GET') {
      const row = await d1First(
        db,
        `SELECT a.*, u.nome AS colaborador_nome, u.email AS colaborador_email, u.perfil AS colaborador_perfil,
                s.nome AS solicitante_nome, h.nome AS homologador_nome
         FROM advertencias a
         LEFT JOIN usuarios u ON u.id = a.colaborador_id
         LEFT JOIN usuarios s ON s.id = a.solicitante_id
         LEFT JOIN usuarios h ON h.id = a.homologador_id
         WHERE a.id = ? AND a.deleted_at IS NULL LIMIT 1`,
        [matchAdvId[1]]
      );
      if (!row) return jsonResponse({ success: false, message: 'Advertência não encontrada.' }, 404);
      return jsonResponse({ success: true, data: row });
    }

    if (route === '/advertencias' && method === 'POST') {
      const { colaborador_id, motivo, descricao, gravidade, data_ocorrencia, aceitar_imediatamente } = await getBodyData(request);
      if (!colaborador_id || !motivo || !descricao || !data_ocorrencia) {
        return jsonResponse({ success: false, message: 'Preencha colaborador, motivo, descrição e data da ocorrência.' }, 422);
      }
      if (!['LEVE', 'MEDIA', 'GRAVE'].includes(String(gravidade || 'LEVE').toUpperCase())) {
        return jsonResponse({ success: false, message: 'Gravidade deve ser: LEVE, MEDIA, GRAVE' }, 422);
      }
      const colaboradorAdv = await d1First(db, `SELECT id FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [colaborador_id]);
      if (!colaboradorAdv) return jsonResponse({ success: false, message: 'Colaborador não encontrado.' }, 404);
      const ehAdminGeral = ['ADMIN', 'ADMIN_GERAL'].includes(String(usuario.perfil || '').toUpperCase());
      const deveAceitarJa = ehAdminGeral && (aceitar_imediatamente === true || aceitar_imediatamente === '1' || aceitar_imediatamente === 'true');
      const statusInicial = deveAceitarJa ? 'APLICADA' : 'PENDENTE';
      const homologadorId = deveAceitarJa ? usuario.id : null;
      const dataDecisao = deveAceitarJa ? new Date().toISOString() : null;
      const motivoDecisao = deveAceitarJa ? 'Aceita e aplicada diretamente pelo Administrador Geral.' : null;
      const gravNorm = String(gravidade || 'LEVE').toUpperCase();

      const res = await d1Run(
        db,
        `INSERT INTO advertencias (colaborador_id, solicitante_id, homologador_id, motivo, descricao, gravidade, status, data_ocorrencia, motivo_decisao, data_decisao)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [colaborador_id, usuario.id, homologadorId, String(motivo).trim(), String(descricao).trim(), gravNorm, statusInicial, data_ocorrencia, motivoDecisao, dataDecisao]
      );
      await registrarAuditoria(db, {
        usuario_id: usuario.id,
        acao: deveAceitarJa ? 'APLICAR_ADVERTENCIA' : 'SOLICITAR_ADVERTENCIA',
        entidade: 'advertencias',
        entidade_id: res.insertId,
        descricao: `Advertência [${gravNorm}] registrada para colaborador #${colaborador_id}.`,
        ip,
        user_agent: userAgent
      });
      return jsonResponse({
        success: true,
        message: deveAceitarJa ? 'Advertência aplicada com sucesso.' : 'Advertência registrada e aguardando aceite do Administrador Geral.',
        data: { id: res.insertId, status: statusInicial }
      }, 201);
    }

    const matchAdvAction = route.match(/^\/advertencias\/(\d+)\/(aceitar|aprovar|rejeitar|revogar)$/);
    if (matchAdvAction && method === 'POST') {
      const [, id, action] = matchAdvAction;
      // Paridade com src/routes/advertencias.js: somente o Administrador Geral (ADMIN) decide
      if (!isAdminGeral(usuario)) {
        return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode aceitar, rejeitar ou revogar advertências.' }, 403);
      }
      const { motivo_decisao } = await getBodyData(request);
      const novoStatus = (action === 'aceitar' || action === 'aprovar') ? 'APLICADA' : (action === 'rejeitar' ? 'REJEITADA' : 'REVOGADA');
      const motivoInformado = motivo_decisao && String(motivo_decisao).trim() ? String(motivo_decisao).trim() : '';
      if (!motivoInformado && (novoStatus === 'REJEITADA' || novoStatus === 'REVOGADA')) {
        return jsonResponse({ success: false, message: novoStatus === 'REJEITADA' ? 'Informe a justificativa da rejeição.' : 'Informe a justificativa da revogação.' }, 422);
      }
      const advAtual = await d1First(db, `SELECT id, status FROM advertencias WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
      if (!advAtual) return jsonResponse({ success: false, message: 'Advertência não encontrada.' }, 404);
      const statusExigido = novoStatus === 'REVOGADA' ? 'APLICADA' : 'PENDENTE';
      if (advAtual.status !== statusExigido) {
        return jsonResponse({ success: false, message: `Não é possível alterar uma advertência com status ${advAtual.status} para ${novoStatus}.` }, 400);
      }
      const parecer = motivoInformado || `Decisão (${novoStatus}) registrada pelo Administrador Geral.`;

      await d1Run(
        db,
        `UPDATE advertencias SET status = ?, homologador_id = ?, motivo_decisao = ?, data_decisao = datetime('now'), updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`,
        [novoStatus, usuario.id, parecer, id]
      );
      await registrarAuditoria(db, { usuario_id: usuario.id, acao: `${novoStatus}_ADVERTENCIA`, entidade: 'advertencias', entidade_id: Number(id), descricao: `Advertência #${id}: ${novoStatus}.`, ip, user_agent: userAgent });
      return jsonResponse({ success: true, message: `Advertência atualizada para ${novoStatus}.` });
    }

    // =========================================================================
    // 16. AUDITORIA & GESTÃO DE ACESSOS (/auditoria/*)
    // =========================================================================
    if (route.startsWith('/auditoria')) {
      const podeGovernanca = isUserAdmin(usuario) || hasPerm(auth, 'auditoria.visualizar');
      // Fila de aprovação de cadastros: liberada também a quem tem só usuarios.aprovar (sem logs nem outras abas)
      const rotaFilaAprovacao = (route === '/auditoria/solicitacoes-pendentes' && method === 'GET')
        || (/^\/auditoria\/solicitacoes\/\d+$/.test(route) && method === 'PUT')
        || (/^\/auditoria\/solicitacoes\/\d+\/(aprovar|rejeitar)$/.test(route) && method === 'POST')
        || (/^\/auditoria\/usuarios\/\d+\/reenviar-ativacao$/.test(route) && method === 'POST');
      if (!podeGovernanca && !(rotaFilaAprovacao && hasPerm(auth, 'usuarios.aprovar'))) {
        return jsonResponse({ success: false, message: 'Acesso restrito ao módulo de Auditoria.' }, 403);
      }
      // Aprovador sem perfil administrativo: só atua em cadastros pendentes e não concede perfis de nível superior
      const aprovadorRestrito = !isUserAdmin(usuario);
      const validarAlvoAprovadorRestrito = (alvo, perfilDestino) => {
        if (!aprovadorRestrito) return null;
        if (alvo && !['PENDENTE', 'AGUARDANDO_ATIVACAO'].includes(String(alvo.status || '').toUpperCase())) {
          return jsonResponse({ success: false, message: 'Seu perfil só pode atuar em solicitações de cadastro pendentes.' }, 403);
        }
        const perfis = [perfilDestino, alvo?.perfil].map(p => normalizeProfile(p)).filter(Boolean);
        if (perfis.some(p => PERFIS_NIVEL_SUPERIOR.includes(p))) {
          return jsonResponse({ success: false, message: 'Somente ADMIN ou ADMINISTRADOR podem aprovar contas dos perfis ADMIN e ADMINISTRADOR.' }, 403);
        }
        return null;
      };
      // Aprovador restrito não concede permissões avulsas (evita escalonamento de privilégio)
      const negarPermissoesExtrasRestrito = (extras) => (aprovadorRestrito && Array.isArray(extras) && extras.length)
        ? jsonResponse({ success: false, message: 'Seu perfil não pode conceder permissões adicionais. Solicite à administração.' }, 403)
        : null;

      if (route === '/auditoria/exportar' && method === 'GET') {
        if (!hasPerm(auth, 'auditoria.exportar')) {
          return jsonResponse({ success: false, message: 'Acesso negado. Necessária a permissão auditoria.exportar.' }, 403);
        }
        const { where, params } = filtrosAuditoriaD1(url.searchParams);
        const rows = await d1All(
          db,
          `SELECT a.id, a.created_at, a.acao, a.entidade, a.entidade_id, a.descricao, a.ip,
                  a.usuario_id, u.nome AS usuario_nome, u.email AS usuario_email
           FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id
           WHERE ${where}
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT ${LIMITE_EXPORTACAO_AUDITORIA}`,
          params
        );
        await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'EXPORTAR_AUDITORIA', entidade: 'auditoria', entidade_id: null, descricao: `Exportação CSV da trilha de auditoria (${rows.length} registros).`, ip, user_agent: userAgent });
        return jsonResponse({ success: true, data: rows, meta: { total: rows.length, limite: LIMITE_EXPORTACAO_AUDITORIA } });
      }

      if (route === '/auditoria/usuarios-online' && method === 'GET') {
        const rows = await d1All(
          db,
          `SELECT u.id, u.nome, u.email, u.perfil, u.status, u.ultimo_acesso, u.ultimo_heartbeat, s.nome AS setor_nome
           FROM usuarios u LEFT JOIN setores s ON s.id = u.setor_id
           WHERE u.deleted_at IS NULL AND u.status = 'ATIVO'
             AND u.ultimo_heartbeat >= datetime('now', '-5 minutes')
           ORDER BY u.ultimo_heartbeat DESC`
        );
        return jsonResponse({ success: true, data: rows, total_online: rows.length });
      }

      if (route === '/auditoria/usuarios' && method === 'GET') {
        const status = url.searchParams.get('status');
        const perfil = url.searchParams.get('perfil');
        const q = url.searchParams.get('q');

        let conds = ['u.deleted_at IS NULL'];
        let params = [];
        if (status) { conds.push('u.status = ?'); params.push(status); }
        if (perfil) { conds.push('u.perfil = ?'); params.push(perfil); }
        if (q) {
          conds.push('(u.nome LIKE ? OR u.email LIKE ?)');
          params.push(`%${q}%`, `%${q}%`);
        }

        const rows = await d1All(
          db,
          `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, u.created_at,
                  u.ultimo_acesso, u.ultimo_heartbeat,
                  s.nome AS setor_nome,
                  CASE WHEN u.ultimo_heartbeat >= datetime('now', '-5 minutes') THEN 1 ELSE 0 END AS online,
                  (SELECT COUNT(*) FROM auditoria a WHERE a.usuario_id = u.id) AS total_acoes,
                  (SELECT a.created_at FROM auditoria a WHERE a.usuario_id = u.id ORDER BY a.created_at DESC LIMIT 1) AS ultima_acao_data
           FROM usuarios u
           LEFT JOIN setores s ON s.id = u.setor_id
           WHERE ${conds.join(' AND ')}
           ORDER BY u.created_at DESC`,
          params
        );
        await anexarPermissoesAdicionaisD1(db, rows);
        return jsonResponse({ success: true, data: rows });
      }

      const matchHistUser = route.match(/^\/auditoria\/usuarios\/(\d+)\/historico$/);
      if (matchHistUser && method === 'GET') {
        const uid = matchHistUser[1];
        const userRow = await d1First(db, `SELECT id, nome, email, perfil, status, created_at, ultimo_acesso FROM usuarios WHERE id = ? LIMIT 1`, [uid]);
        if (!userRow) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);
        const acoes = await d1All(
          db,
          `SELECT id, acao, entidade, entidade_id, descricao, ip, user_agent, created_at
           FROM auditoria WHERE usuario_id = ? ORDER BY created_at DESC LIMIT 100`,
          [uid]
        );
        return jsonResponse({ success: true, data: { usuario: userRow, acoes } });
      }

      if (route === '/auditoria/solicitacoes-pendentes' && method === 'GET') {
        const rows = await d1All(
          db,
          `SELECT u.id, u.nome, u.email, u.perfil, u.setor_id, u.status, u.created_at, s.nome AS setor_nome
           FROM usuarios u LEFT JOIN setores s ON s.id = u.setor_id
           WHERE u.deleted_at IS NULL AND u.status IN ('PENDENTE', 'AGUARDANDO_ATIVACAO')
           ORDER BY u.created_at DESC`
        );
        await anexarPermissoesAdicionaisD1(db, rows);
        return jsonResponse({ success: true, data: rows, total_pendentes: rows.length });
      }

      const matchSolEdit = route.match(/^\/auditoria\/solicitacoes\/(\d+)$/);
      if (matchSolEdit && method === 'PUT') {
        const id = matchSolEdit[1];
        const { nome, email, perfil, setor_id, senha, permissoes_adicionais } = await getBodyData(request);
        const atual = await d1First(db, `SELECT * FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
        if (!atual) return jsonResponse({ success: false, message: 'Solicitação não encontrada.' }, 404);
        if (perfil && !PERFIS_VALIDOS.includes(String(perfil))) {
          return jsonResponse({ success: false, message: 'Perfil inválido.' }, 422);
        }
        const negadoEdicao = validarAlvoAprovadorRestrito(atual, perfil) || negarPermissoesExtrasRestrito(permissoes_adicionais);
        if (negadoEdicao) return negadoEdicao;
        if (!isAdminGeral(usuario) && (perfilEhAdmin(perfil) || perfilEhAdmin(atual.perfil))) {
          return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode gerenciar contas do perfil ADMIN.' }, 403);
        }

        const cleanEmail = email ? String(email).toLowerCase().trim() : atual.email;
        const nomeFinal = nome ? String(nome).trim() : atual.nome;
        const perfilFinal = perfil || atual.perfil;
        const setorFinal = setor_id !== undefined && setor_id !== '' ? Number(setor_id) : (setor_id === null ? null : atual.setor_id);

        if (senha && String(senha).trim().length >= 8) {
          const hash = await bcrypt.hash(String(senha).trim(), 10);
          await d1Run(
            db,
            `UPDATE usuarios SET nome = ?, email = ?, perfil = ?, setor_id = ?, senha = ?, updated_at = datetime('now') WHERE id = ?`,
            [nomeFinal, cleanEmail, perfilFinal, setorFinal, hash, id]
          );
        } else {
          await d1Run(
            db,
            `UPDATE usuarios SET nome = ?, email = ?, perfil = ?, setor_id = ?, updated_at = datetime('now') WHERE id = ?`,
            [nomeFinal, cleanEmail, perfilFinal, setorFinal, id]
          );
        }

        if (permissoes_adicionais !== undefined && !aprovadorRestrito) {
          await syncPermissoesExtrasUsuarioD1(db, Number(id), permissoes_adicionais);
        }

        await registrarAuditoria(db, {
          usuario_id: usuario.id,
          acao: 'EDITAR_SOLICITACAO_CADASTRO',
          entidade: 'usuarios',
          entidade_id: Number(id),
          descricao: `Solicitação #${id} ("${nomeFinal}") editada por ${usuario.nome}.`,
          ip,
          user_agent: userAgent
        });
        return jsonResponse({ success: true, message: `Dados da solicitação de "${nomeFinal}" atualizados com sucesso!` });
      }

      const matchAprovar = route.match(/^\/auditoria\/solicitacoes\/(\d+)\/aprovar$/);
      if (matchAprovar && method === 'POST') {
        const id = matchAprovar[1];
        const { nome, email, perfil, setor_id, senha, permissoes_adicionais } = await getBodyData(request);
        const atual = await d1First(db, `SELECT * FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
        if (!atual) return jsonResponse({ success: false, message: 'Solicitação não encontrada.' }, 404);

        const nomeFinal = nome && String(nome).trim().length >= 3 ? String(nome).trim() : atual.nome;
        const cleanEmail = email ? String(email).toLowerCase().trim() : atual.email;
        const perfilFinal = perfil || 'OPERADOR';
        if (!PERFIS_VALIDOS.includes(String(perfilFinal))) {
          return jsonResponse({ success: false, message: 'Perfil inválido.' }, 422);
        }
        const negadoAprovacao = validarAlvoAprovadorRestrito(atual, perfilFinal) || negarPermissoesExtrasRestrito(permissoes_adicionais);
        if (negadoAprovacao) return negadoAprovacao;
        if (!isAdminGeral(usuario) && (perfilEhAdmin(perfilFinal) || perfilEhAdmin(atual.perfil))) {
          return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode gerenciar contas do perfil ADMIN.' }, 403);
        }
        const setorFinal = setor_id !== undefined && setor_id !== '' ? Number(setor_id) : atual.setor_id;

        // Se o administrador informou uma senha provisória, salvamos seu hash
        let senhaParam = null;
        if (senha && String(senha).trim().length >= 8) {
          senhaParam = await bcrypt.hash(String(senha).trim(), 10);
        }

        // A conta é homologada com status AGUARDANDO_ATIVACAO para autenticação via link de e-mail e definição de senha pelo usuário
        if (senhaParam) {
          await d1Run(
            db,
            `UPDATE usuarios SET status = 'AGUARDANDO_ATIVACAO', nome = ?, email = ?, perfil = ?, setor_id = ?, senha = ?, updated_at = datetime('now') WHERE id = ?`,
            [nomeFinal, cleanEmail, perfilFinal, setorFinal, senhaParam, id]
          );
        } else {
          await d1Run(
            db,
            `UPDATE usuarios SET status = 'AGUARDANDO_ATIVACAO', nome = ?, email = ?, perfil = ?, setor_id = ?, updated_at = datetime('now') WHERE id = ?`,
            [nomeFinal, cleanEmail, perfilFinal, setorFinal, id]
          );
        }

        if (permissoes_adicionais !== undefined && !aprovadorRestrito) {
          await syncPermissoesExtrasUsuarioD1(db, Number(id), permissoes_adicionais);
        }

        // Invalida tokens anteriores não utilizados (expira em vez de apagar: sem DELETE físico)
        try {
          await d1Run(db, `UPDATE tokens_ativacao SET expira_em = datetime('now', '-1 second') WHERE usuario_id = ? AND usado_em IS NULL`, [id]);
        } catch (_) { }

        // Gera token de ativação seguro de alta entropia (64 caracteres hex)
        const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        const tokenHash = await sha256Hex(rawToken);

        await d1Run(
          db,
          "INSERT INTO tokens_ativacao (usuario_id, token_hash, expira_em, ip_criacao) VALUES (?, ?, datetime('now', '+48 hours'), ?)",
          [id, tokenHash, ip]
        );

        const linkAtivacao = url.origin + '/#ativar-conta?token=' + encodeURIComponent(rawToken);

        let setorNome = 'Geral';
        if (setorFinal) {
          const sRow = await d1First(db, `SELECT nome FROM setores WHERE id = ? LIMIT 1`, [setorFinal]);
          if (sRow?.nome) setorNome = sRow.nome;
        }

        await registrarAuditoria(db, {
          usuario_id: usuario.id,
          acao: 'APROVAR_CADASTRO',
          entidade: 'usuarios',
          entidade_id: Number(id),
          descricao: `Solicitação #${id} ("${nomeFinal}") homologada com perfil ${perfilFinal}. Link seguro de ativação e definição de senha gerado.`,
          ip,
          user_agent: userAgent
        });

        // Envia e-mail ao usuário com o link seguro de ativação para autenticar a conta e definir a senha
        const htmlAprovacao = gerarTemplateEmail({
          titulo: 'Seu Acesso foi Homologado!',
          saudacao: nomeFinal,
          mensagemPrincipal: `Temos a satisfação de informar que sua solicitação de acesso à plataforma integrada <strong>HUB ES+ SECULT</strong> foi avaliada e <strong>aprovada pela Administração Geral</strong>!<br><br>` +
            `<strong>Perfil / Nível de Acesso:</strong> ${perfilFinal}<br>` +
            `<strong>Setor Atribuído:</strong> ${setorNome}<br><br>` +
            `Para autenticar sua conta com segurança e liberar seu acesso ao painel, clique no botão abaixo para <strong>definir a sua senha pessoal</strong> de acesso:`,
          botaoTexto: 'Autenticar Conta e Definir Senha',
          botaoUrl: linkAtivacao,
          rodapeAviso: 'Por motivos de governança e segurança institucional, este link de ativação é de uso único e expira em 48 horas.'
        });

        const emailEnviado = await enviarEmailGenericoD1(env, {
          para: cleanEmail,
          assunto: 'Ative sua Conta - HUB ES+ SECULT',
          html: htmlAprovacao
        });

        return jsonResponse({
          success: true,
          ativacao_direta: false,
          emailEnviado,
          linkAtivacao,
          message: emailEnviado
            ? `Solicitação de "${nomeFinal}" aprovada com sucesso! Um e-mail com o link de ativação e definição de senha foi enviado para ${cleanEmail}.`
            : `Solicitação aprovada! Link de ativação gerado com sucesso. (Você pode copiar o link gerado abaixo e enviar ao colaborador se necessário).`
        });
      }

      const matchRejeitar = route.match(/^\/auditoria\/solicitacoes\/(\d+)\/rejeitar$/);
      if (matchRejeitar && method === 'POST') {
        const id = matchRejeitar[1];
        const solicitacao = await d1First(db, `SELECT nome, email, perfil, status FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [id]);
        if (!solicitacao) return jsonResponse({ success: false, message: 'Solicitação não encontrada.' }, 404);
        const negadoRejeicao = validarAlvoAprovadorRestrito(solicitacao, null);
        if (negadoRejeicao) return negadoRejeicao;
        if (perfilEhAdmin(solicitacao.perfil) && !isAdminGeral(usuario)) {
          return jsonResponse({ success: false, message: 'Apenas o Administrador Geral pode gerenciar contas do perfil ADMIN.' }, 403);
        }
        await d1Run(db, `UPDATE usuarios SET status = 'REJEITADO', deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`, [id]);
        // Invalida links de ativação pendentes da conta rejeitada
        try { await d1Run(db, `UPDATE tokens_ativacao SET expira_em = datetime('now', '-1 second') WHERE usuario_id = ? AND usado_em IS NULL`, [id]); } catch (_) { }
        await registrarAuditoria(db, { usuario_id: usuario.id, acao: 'REJEITAR_CADASTRO', entidade: 'usuarios', entidade_id: Number(id), descricao: `Solicitação #${id} rejeitada.`, ip, user_agent: userAgent });

        if (solicitacao?.email) {
          const htmlRejeicao = gerarTemplateEmail({
            titulo: 'Atualização sobre Solicitação de Cadastro',
            saudacao: solicitacao.nome || 'Colaborador',
            mensagemPrincipal: `Informamos que sua solicitação de cadastro no sistema integrado <strong>HUB ES+ SECULT</strong> não foi homologada neste momento pela Administração Geral.<br><br>` +
              `Caso necessite de esclarecimentos adicionais ou acredite que se trata de uma inconsistência, por favor entre em contato com a equipe de gestão institucional do HUB ES+.`,
            botaoTexto: 'Visitar HUB ES+',
            botaoUrl: url.origin,
            rodapeAviso: 'HUB ES+ • Secretaria da Cultura (SECULT) • Governo do Estado do Espírito Santo.'
          });

          await enviarEmailGenericoD1(env, {
            para: solicitacao.email,
            assunto: 'Atualização sobre sua Solicitação de Cadastro - HUB ES+',
            html: htmlRejeicao
          });
        }

        return jsonResponse({ success: true, message: 'Solicitação rejeitada e notificação enviada ao solicitante.' });
      }

      const matchReenviar = route.match(/^\/auditoria\/usuarios\/(\d+)\/reenviar-ativacao$/);
      if (matchReenviar && method === 'POST') {
        const id = matchReenviar[1];
        const userTarget = await d1First(db, 'SELECT id, nome, email, perfil, status FROM usuarios WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
        if (!userTarget) return jsonResponse({ success: false, message: 'Usuário não encontrado.' }, 404);
        const negadoReenvio = validarAlvoAprovadorRestrito(userTarget, null);
        if (negadoReenvio) return negadoReenvio;

        const rawToken = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
        const tokenHash = await sha256Hex(rawToken);
        await d1Run(
          db,
          "INSERT INTO tokens_ativacao (usuario_id, token_hash, expira_em, ip_criacao) VALUES (?, ?, datetime('now', '+48 hours'), ?)",
          [id, tokenHash, ip]
        );
        const linkAtivacao = url.origin + '/#ativar-conta?token=' + encodeURIComponent(rawToken);
        const htmlEmail = gerarTemplateEmail({
          titulo: 'Novo Link de Ativação',
          saudacao: userTarget.nome,
          mensagemPrincipal: 'Um novo link de ativação foi gerado para a sua conta de acesso no <strong>HUB ES+</strong>. Clique no botão abaixo para definir sua senha e ativar sua conta.',
          botaoTexto: 'Ativar Minha Conta',
          botaoUrl: linkAtivacao,
          rodapeAviso: 'Este link é seguro, de uso único e expira em 48 horas.'
        });

        const emailEnviado = await enviarEmailGenericoD1(env, {
          para: userTarget.email,
          assunto: 'Novo Link de Ativação - HUB ES+',
          html: htmlEmail
        });

        await registrarAuditoria(db, {
          usuario_id: usuario.id,
          acao: 'REENVIAR_LINK_ATIVACAO',
          entidade: 'usuarios',
          entidade_id: Number(id),
          descricao: 'Reenvio de link de ativação para ' + userTarget.email + '. (Email enviado: ' + (emailEnviado ? 'SIM' : 'NÃO') + ')',
          ip,
          user_agent: userAgent
        });

        return jsonResponse({
          success: true,
          emailEnviado,
          linkAtivacao,
          message: emailEnviado
            ? 'Novo link de ativação enviado com sucesso para ' + userTarget.email + '!'
            : 'Novo link de ativação gerado com sucesso! Copie o link abaixo para enviar ao colaborador.'
        });
      }

      if (route === '/auditoria/testar-email' && method === 'POST') {
        const body = await getBodyData(request);
        const destinatario = (body.destinatario || usuario.email || 'higor.sdds@gmail.com').trim();
        const brevoKey = (env?.BREVO_API_KEY || '').trim();
        const senderEmail = (env?.BREVO_SENDER_EMAIL || 'higor.sdds@gmail.com').trim();
        const senderName = (env?.BREVO_SENDER_NAME || 'HUB ES+ | SECULT').trim();

        const htmlTeste = gerarTemplateEmail({
          titulo: 'Diagnóstico de Envio de E-mail',
          saudacao: usuario.nome || 'Administrador',
          mensagemPrincipal: 'Este é um e-mail de diagnóstico enviado em tempo real a partir das Cloudflare Pages Functions utilizando a <strong>Brevo API (HTTPS REST)</strong>.<br><br><strong>Detalhes da Operação:</strong><br>• <strong>Provedor:</strong> Brevo API (HTTPS)<br>• <strong>Remetente:</strong> ' + senderName + ' &lt;' + senderEmail + '&gt;<br>• <strong>Destinatário:</strong> ' + destinatario + '<br>• <strong>Timestamp:</strong> ' + new Date().toISOString(),
          botaoTexto: 'Acessar Painel HUB ES+',
          botaoUrl: url.origin,
          rodapeAviso: 'Operação registrada e auditada nos logs de governança institucional do HUB ES+.'
        });

        const emailEnviado = await enviarEmailGenericoD1(env, {
          para: destinatario,
          assunto: 'Teste de Integração de E-mail - HUB ES+ SECULT',
          html: htmlTeste
        });

        await registrarAuditoria(db, {
          usuario_id: usuario.id,
          acao: 'TESTAR_EMAIL',
          entidade: 'configuracao',
          descricao: 'Teste de envio de e-mail para ' + destinatario + '. Resultado: ' + (emailEnviado ? 'SUCESSO' : 'FALHA') + '.',
          ip,
          user_agent: userAgent
        });

        if (!emailEnviado) {
          return jsonResponse({
            success: false,
            provedor: brevoKey ? 'Brevo API' : 'Nenhum provedor configurado',
            remetente: senderEmail,
            destinatario,
            message: 'Falha ao despachar e-mail via Brevo API. Verifique as credenciais no Cloudflare Pages.'
          }, 500);
        }

        return jsonResponse({
          success: true,
          provedor: 'Brevo API (HTTPS)',
          remetente: senderEmail,
          destinatario,
          message: 'E-mail de diagnóstico enviado com sucesso para ' + destinatario + ' via Brevo API!'
        });
      }

      if (route === '/auditoria' && method === 'GET') {
        const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));
        const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10)));
        const offset = (page - 1) * limit;
        const usuario_id = url.searchParams.get('usuario_id');
        const acao = url.searchParams.get('acao');
        const entidade = url.searchParams.get('entidade');
        const data_inicio = url.searchParams.get('data_inicio');
        const data_fim = url.searchParams.get('data_fim');
        const q = url.searchParams.get('q');

        let conds = ['1=1'];
        let params = [];
        if (usuario_id) { conds.push('a.usuario_id = ?'); params.push(usuario_id); }
        if (acao) { conds.push('a.acao LIKE ?'); params.push(`%${acao}%`); }
        if (entidade) { conds.push('a.entidade = ?'); params.push(entidade); }
        if (data_inicio) { conds.push('date(a.created_at) >= ?'); params.push(data_inicio); }
        if (data_fim) { conds.push('date(a.created_at) <= ?'); params.push(data_fim); }
        if (q) {
          conds.push('(a.descricao LIKE ? OR a.acao LIKE ? OR u.nome LIKE ?)');
          params.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }

        const where = conds.join(' AND ');
        const rows = await d1All(
          db,
          `SELECT a.*, u.nome AS usuario_nome, u.email AS usuario_email, u.perfil AS usuario_perfil
           FROM auditoria a
           LEFT JOIN usuarios u ON u.id = a.usuario_id
           WHERE ${where}
           ORDER BY a.created_at DESC LIMIT ? OFFSET ?`,
          [...params, limit, offset]
        );
        const countRow = await d1First(db, `SELECT COUNT(*) AS total FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE ${where}`, params);
        const total = countRow?.total || 0;

        return jsonResponse({
          success: true,
          data: {
            registros: rows,
            paginacao: {
              total,
              page,
              limit,
              totalPages: Math.ceil(total / limit) || 1
            }
          }
        });
      }
    }

    return jsonResponse({
      success: false,
      message: `Recurso ou rota '${method} ${route}' não encontrada.`
    }, 404);
  } catch (err) {
    console.error(`[API D1 ERROR] ${method} ${route}:`, err);
    // Não expõe detalhes internos (SQL, stack) ao cliente; o erro completo fica no log da Function
    return jsonResponse({
      success: false,
      message: 'Erro interno no servidor. Tente novamente em instantes.'
    }, 500);
  }
}

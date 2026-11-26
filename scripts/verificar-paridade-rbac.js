/**
 * HUB ES+ - Verificação de Paridade RBAC entre as 4 camadas de permissões
 *
 *   1. src/middleware/permissions.js  -> ALL_SYSTEM_PERMISSIONS, FIXED_PROFILE_PERMISSIONS, MODULE_PERMISSIONS
 *   2. src/database/seed.js           -> PERMISSOES, PERFIL_PERMISSOES, USUARIOS_TESTE_POR_CARGO
 *   3. assets/js/auth.js              -> FALLBACK_ALL_PERMISSIONS, FALLBACK_PROFILE_PERMISSIONS, CONTAS_TESTE_CARGOS
 *   4. functions/api/[[catchall]].js  -> ALL_SYSTEM_PERMISSIONS, FIXED_PROFILE_PERMISSIONS, MODULE_PERMISSIONS, CONTAS_TESTE_D1
 *
 * Os arquivos NÃO são executados (permissions.js abre pool MySQL, catchall é ESM do
 * Cloudflare e auth.js é script de navegador). Os literais `const NOME = ...;` são
 * extraídos do código-fonte e avaliados isoladamente em uma sandbox `vm`.
 *
 * Uso:   node scripts/verificar-paridade-rbac.js
 * Saída: lista de divergências por cargo; exit code 1 se houver divergência.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

// Os 15 cargos oficiais do HUB ES+ (VISITANTE é modo público sem conta)
const CARGOS = [
  'ADMIN', 'ADMINISTRADOR', 'ADMINISTRACAO', 'GESTOR', 'GESTOR_RH', 'ANALISTA_RH', 'RH',
  'GESTOR_INFRA', 'TECNICO_N3', 'TECNICO_N2', 'TECNICO_N1', 'TECNICO',
  'GESTOR_OPERADOR', 'OPERADOR', 'LIMPEZA'
];

/**
 * Localiza `const NOME =` e devolve o texto da expressão até o `;` de nível 0,
 * respeitando strings, template literals e comentários.
 */
function extrairExpressao(source, nome) {
  const re = new RegExp(`(?:^|\\n)\\s*(?:const|let|var)\\s+${nome}\\s*=`);
  const m = re.exec(source);
  if (!m) return null;
  let i = m.index + m[0].length;
  const inicio = i;
  let depth = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') { i = source.indexOf('\n', i); if (i < 0) break; continue; }
    if (ch === '/' && next === '*') { i = source.indexOf('*/', i + 2) + 2; continue; }
    if (ch === '\'' || ch === '"' || ch === '`') {
      const q = ch; i++;
      while (i < source.length && source[i] !== q) { if (source[i] === '\\') i++; i++; }
      i++; continue;
    }
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') depth--;
    else if (ch === ';' && depth === 0) return source.slice(inicio, i).trim();
    else if (ch === '\n' && depth === 0 && source.slice(inicio, i).trim()) {
      // Declaração sem ponto e vírgula terminada em quebra de linha
      const parcial = source.slice(inicio, i).trim();
      if (!/[,([{=+\-*/]$/.test(parcial)) return parcial;
    }
    i++;
  }
  return null;
}

function carregarConstantes(arquivoRel, nomes, contextoBase = {}) {
  const arquivo = path.join(ROOT, arquivoRel);
  const source = fs.readFileSync(arquivo, 'utf8');
  const ctx = vm.createContext({ ...contextoBase });
  const out = {};
  for (const nome of nomes) {
    const expr = extrairExpressao(source, nome);
    if (expr === null) { out[nome] = undefined; continue; }
    try {
      out[nome] = vm.runInContext(`(${expr})`, ctx, { timeout: 1000 });
      ctx[nome] = out[nome];
    } catch (err) {
      throw new Error(`Falha ao avaliar ${nome} em ${arquivoRel}: ${err.message}`);
    }
  }
  return out;
}

function diff(a = [], b = []) {
  const sa = new Set(a); const sb = new Set(b);
  return {
    faltando: [...sa].filter(x => !sb.has(x)).sort(),
    sobrando: [...sb].filter(x => !sa.has(x)).sort()
  };
}

function verificarParidadeRbac({ silencioso = false } = {}) {
  const log = (...a) => { if (!silencioso) console.log(...a); };
  const divergencias = [];
  const add = (msg) => divergencias.push(msg);

  // 1. Backend Express (fonte de verdade)
  const backend = carregarConstantes('src/middleware/permissions.js',
    ['MODULE_PERMISSIONS', 'ALL_SYSTEM_PERMISSIONS', 'FIXED_PROFILE_PERMISSIONS']);

  // 2. Seed (PERFIL_PERMISSOES pode ser alias de FIXED_PROFILE_PERMISSIONS importado do backend)
  const seed = carregarConstantes('src/database/seed.js',
    ['PERMISSOES', 'PERFIL_PERMISSOES', 'USUARIOS_TESTE_POR_CARGO'],
    { FIXED_PROFILE_PERMISSIONS: backend.FIXED_PROFILE_PERMISSIONS, ALL_SYSTEM_PERMISSIONS: backend.ALL_SYSTEM_PERMISSIONS });

  // 3. Frontend
  const frontend = carregarConstantes('assets/js/auth.js',
    ['FALLBACK_ALL_PERMISSIONS', 'FALLBACK_PROFILE_PERMISSIONS', 'CONTAS_TESTE_CARGOS']);

  // 4. Cloudflare Pages Function (D1)
  const edge = carregarConstantes('functions/api/[[catchall]].js',
    ['MODULE_PERMISSIONS', 'ALL_SYSTEM_PERMISSIONS', 'FIXED_PROFILE_PERMISSIONS', 'CONTAS_TESTE_D1']);

  const fontes = {
    'permissions.js': { all: backend.ALL_SYSTEM_PERMISSIONS, perfis: backend.FIXED_PROFILE_PERMISSIONS },
    'seed.js': { all: (seed.PERMISSOES || []).map(p => p.chave), perfis: seed.PERFIL_PERMISSOES },
    'auth.js (frontend)': { all: frontend.FALLBACK_ALL_PERMISSIONS, perfis: frontend.FALLBACK_PROFILE_PERMISSIONS },
    '[[catchall]].js (D1)': { all: edge.ALL_SYSTEM_PERMISSIONS, perfis: edge.FIXED_PROFILE_PERMISSIONS }
  };

  for (const [nome, f] of Object.entries(fontes)) {
    if (!Array.isArray(f.all)) add(`[${nome}] catálogo de permissões não encontrado.`);
    if (!f.perfis || typeof f.perfis !== 'object') add(`[${nome}] mapa de permissões por perfil não encontrado.`);
  }
  if (divergencias.length) return { ok: false, divergencias };

  const ref = fontes['permissions.js'];

  // Catálogo global
  for (const [nome, f] of Object.entries(fontes)) {
    if (f === ref) continue;
    const d = diff(ref.all, f.all);
    if (d.faltando.length) add(`[catálogo] ${nome} não possui: ${d.faltando.join(', ')}`);
    if (d.sobrando.length) add(`[catálogo] ${nome} possui a mais: ${d.sobrando.join(', ')}`);
    const dup = f.all.filter((x, i) => f.all.indexOf(x) !== i);
    if (dup.length) add(`[catálogo] ${nome} possui chaves duplicadas: ${[...new Set(dup)].join(', ')}`);
  }

  // Perfis (15 cargos)
  for (const cargo of CARGOS) {
    for (const [nome, f] of Object.entries(fontes)) {
      const lista = f.perfis[cargo];
      if (!Array.isArray(lista)) { add(`[${cargo}] ausente em ${nome}`); continue; }
      const foraDoCatalogo = lista.filter(p => !f.all.includes(p));
      if (foraDoCatalogo.length) add(`[${cargo}] ${nome} referencia permissões fora do catálogo: ${foraDoCatalogo.join(', ')}`);
      if (f === ref) continue;
      const d = diff(ref.perfis[cargo], lista);
      if (d.faltando.length) add(`[${cargo}] ${nome} não possui: ${d.faltando.join(', ')}`);
      if (d.sobrando.length) add(`[${cargo}] ${nome} possui a mais: ${d.sobrando.join(', ')}`);
    }
  }

  // Perfis extras (fora dos 15) presentes em alguma fonte
  for (const [nome, f] of Object.entries(fontes)) {
    const extras = Object.keys(f.perfis).filter(p => !CARGOS.includes(p));
    if (extras.length) add(`[perfis] ${nome} define perfis fora dos 15 cargos oficiais: ${extras.join(', ')}`);
  }

  // Regra inegociável: OPERADOR sem compras.*
  for (const [nome, f] of Object.entries(fontes)) {
    const compras = (f.perfis.OPERADOR || []).filter(p => p.startsWith('compras.'));
    if (compras.length) add(`[OPERADOR] ${nome} concede permissões de compras (proibido): ${compras.join(', ')}`);
  }

  // MODULE_PERMISSIONS backend x Function
  if (backend.MODULE_PERMISSIONS && edge.MODULE_PERMISSIONS) {
    const mods = new Set([...Object.keys(backend.MODULE_PERMISSIONS), ...Object.keys(edge.MODULE_PERMISSIONS)]);
    for (const mod of mods) {
      const d = diff(backend.MODULE_PERMISSIONS[mod], edge.MODULE_PERMISSIONS[mod]);
      if (d.faltando.length || d.sobrando.length) {
        add(`[MODULE_PERMISSIONS.${mod}] divergente entre permissions.js e [[catchall]].js (faltando: ${d.faltando.join(', ') || '-'}; a mais: ${d.sobrando.join(', ') || '-'})`);
      }
    }
  }

  // expandImpliedPermissions backend x Function (mesmas regras de implicação)
  const corpoExpand = (rel) => {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
    const i = src.indexOf('function expandImpliedPermissions');
    const f = i >= 0 ? src.indexOf('\n}\n', i) : -1;
    return i >= 0 && f >= 0 ? src.slice(i, f).replace(/\s+/g, ' ') : null;
  };
  const expBackend = corpoExpand('src/middleware/permissions.js');
  const expEdge = corpoExpand('functions/api/[[catchall]].js');
  if (!expBackend || !expEdge) add('[expandImpliedPermissions] função não encontrada em permissions.js ou [[catchall]].js');
  else if (expBackend !== expEdge) add('[expandImpliedPermissions] implementação divergente entre permissions.js e [[catchall]].js');

  // Contas de teste por cargo (seed x login rápido do frontend x Function)
  const contasSeed = Object.fromEntries((seed.USUARIOS_TESTE_POR_CARGO || []).map(c => [c.perfil, c.email]));
  const contasFront = Object.fromEntries((frontend.CONTAS_TESTE_CARGOS || []).map(c => [c.cargo, c.email]));
  const contasEdge = Object.fromEntries((edge.CONTAS_TESTE_D1 || []).map(c => [c.cargo, c.emails || []]));
  for (const cargo of CARGOS) {
    if (!contasSeed[cargo]) add(`[contas-teste] ${cargo} ausente em USUARIOS_TESTE_POR_CARGO (seed.js)`);
    if (!contasFront[cargo]) add(`[contas-teste] ${cargo} ausente em CONTAS_TESTE_CARGOS (auth.js)`);
    if (!contasEdge[cargo]) add(`[contas-teste] ${cargo} ausente em CONTAS_TESTE_D1 ([[catchall]].js)`);
    if (contasSeed[cargo] && contasFront[cargo] && contasSeed[cargo] !== contasFront[cargo]) {
      add(`[contas-teste] ${cargo}: e-mail divergente seed.js (${contasSeed[cargo]}) x auth.js (${contasFront[cargo]})`);
    }
    if (contasSeed[cargo] && contasEdge[cargo] && !contasEdge[cargo].includes(contasSeed[cargo])) {
      add(`[contas-teste] ${cargo}: e-mail ${contasSeed[cargo]} não aceito em CONTAS_TESTE_D1`);
    }
  }

  if (divergencias.length === 0) {
    log(`[RBAC] ✅ Paridade OK: ${CARGOS.length} cargos, ${ref.all.length} permissões, 4 camadas sincronizadas.`);
  } else {
    log(`[RBAC] ❌ ${divergencias.length} divergência(s) encontrada(s):`);
    for (const d of divergencias) log('  - ' + d);
  }
  return { ok: divergencias.length === 0, divergencias };
}

if (require.main === module) {
  try {
    const { ok } = verificarParidadeRbac();
    process.exit(ok ? 0 : 1);
  } catch (err) {
    console.error('[RBAC] ❌ Erro ao verificar paridade:', err.message);
    process.exit(1);
  }
}

module.exports = { verificarParidadeRbac, extrairExpressao, CARGOS };

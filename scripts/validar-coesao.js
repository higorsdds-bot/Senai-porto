/**
 * HUB ES+ - Validação de Coesão (script "npm test")
 *
 * 1. Sintaxe: executa `node --check` em todos os .js do projeto
 *    (ignora node_modules/, dist/, uploads/ e pastas ocultas).
 *    Arquivos ES Module (ex.: functions/api/[[catchall]].js do Cloudflare) são
 *    verificados via stdin com `--input-type=module`, pois o package.json é CommonJS.
 * 2. Paridade RBAC: executa scripts/verificar-paridade-rbac.js (15 cargos x 4 camadas).
 *
 * Não conecta ao banco, não sobe servidor e não instala dependências.
 * Uso: npm test   (ou: node scripts/validar-coesao.js)
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { verificarParidadeRbac } = require('./verificar-paridade-rbac');

const ROOT = path.join(__dirname, '..');
const IGNORAR = new Set(['node_modules', 'dist', 'uploads']);

function listarJs(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || IGNORAR.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listarJs(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.js')) acc.push(full);
  }
  return acc;
}

function ehModuloES(source) {
  return /^\s*(import\s+[\w{*'"]|export\s+(default|async|function|const|let|class|\{))/m.test(source);
}

function checarSintaxe(arquivo) {
  const source = fs.readFileSync(arquivo, 'utf8');
  const res = ehModuloES(source)
    ? spawnSync(process.execPath, ['--input-type=module', '--check'], { input: source, encoding: 'utf8' })
    : spawnSync(process.execPath, ['--check', arquivo], { encoding: 'utf8' });
  return { ok: res.status === 0, erro: (res.stderr || '').trim(), esm: ehModuloES(source) };
}

function main() {
  let falhas = 0;

  console.log('[COESAO] 1/2 Verificando sintaxe dos arquivos JavaScript...');
  const arquivos = listarJs(ROOT).sort();
  for (const arquivo of arquivos) {
    const rel = path.relative(ROOT, arquivo);
    const { ok, erro, esm } = checarSintaxe(arquivo);
    if (!ok) {
      falhas++;
      console.log(`  ❌ ${rel}${esm ? ' (ESM)' : ''}\n     ${erro.split('\n').slice(0, 6).join('\n     ')}`);
    }
  }
  console.log(`[COESAO] ${arquivos.length - falhas}/${arquivos.length} arquivo(s) com sintaxe válida.`);

  console.log('[COESAO] 2/2 Verificando paridade RBAC...');
  try {
    const { ok } = verificarParidadeRbac();
    if (!ok) falhas++;
  } catch (err) {
    falhas++;
    console.log(`  ❌ Erro ao verificar paridade RBAC: ${err.message}`);
  }

  if (falhas > 0) {
    console.log(`[COESAO] ❌ Validação falhou (${falhas} problema(s)).`);
    process.exit(1);
  }
  console.log('[COESAO] ✅ Validação de coesão concluída sem erros.');
}

main();

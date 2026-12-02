/**
 * HUB ES+ - Migração Incremental (aditiva e idempotente):
 * 1. eventos: participantes, setor_id e visibilidade (publico/interno; eventos existentes continuam públicos)
 * 2. compras: status 'em_cotacao', fornecedor, prazo_entrega, anexo da proposta e vínculo da entrada com o estoque
 * 3. limpeza: checklist da vistoria e observações
 * 4. documentos: numero_ato + tabela documentos_numeracao (numeração oficial sequencial por ano)
 *
 * Somente ADD COLUMN / CREATE TABLE / CREATE INDEX e acréscimo de valor ao ENUM de compras.status:
 * nenhum dado existente é alterado ou removido. Pode ser executada várias vezes.
 *
 * Uso: node src/database/migrate-agenda-compras-limpeza-documentos.js
 * Também é aplicada automaticamente na inicialização do servidor (initSchemaExtensions).
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

const COLUNAS = {
  eventos: [
    ['participantes', 'INT NULL'],
    ['setor_id', 'BIGINT NULL'],
    ['visibilidade', "VARCHAR(10) NOT NULL DEFAULT 'publico'"]
  ],
  compras: [
    ['fornecedor', 'VARCHAR(255) NULL'],
    ['prazo_entrega', 'DATE NULL'],
    ['proposta_url', 'VARCHAR(1000) NULL'],
    ['proposta_nome', 'VARCHAR(255) NULL'],
    ['insumo_id', 'BIGINT NULL'],
    ['recebido_por', 'BIGINT NULL'],
    ['recebido_em', 'DATETIME NULL']
  ],
  limpeza: [
    ['checklist', 'TEXT NULL'],
    ['observacoes', 'TEXT NULL']
  ],
  documentos: [
    ['numero_ato', 'VARCHAR(30) NULL']
  ]
};

const STATUS_COMPRAS = ['pendente', 'aprovado', 'entregue', 'cancelado', 'em_cotacao'];

async function colunaExiste(conn, tabela, coluna) {
  const [rows] = await conn.query(`SHOW COLUMNS FROM \`${tabela}\` LIKE ?`, [coluna]);
  return rows.length > 0 ? rows[0] : null;
}

async function indiceExiste(conn, tabela, indice) {
  const [rows] = await conn.query(`SHOW INDEX FROM \`${tabela}\` WHERE Key_name = ?`, [indice]);
  return rows.length > 0;
}

/**
 * Aplica a migração usando uma conexão ou pool do mysql2/promise.
 * @param {{ query: Function }} conn
 * @param {{ log?: Function }} opcoes
 */
async function aplicarMigracao(conn, { log = console.log } = {}) {
  for (const [tabela, colunas] of Object.entries(COLUNAS)) {
    for (const [coluna, definicao] of colunas) {
      if (await colunaExiste(conn, tabela, coluna)) continue;
      await conn.query(`ALTER TABLE \`${tabela}\` ADD COLUMN \`${coluna}\` ${definicao}`);
      log(`[MIGRATE] ✅ ${tabela}.${coluna} adicionada.`);
    }
  }

  // compras.status: acrescenta 'em_cotacao' ao ENUM sem tocar nos valores existentes
  const colStatus = await colunaExiste(conn, 'compras', 'status');
  if (colStatus && /^enum\(/i.test(colStatus.Type) && !colStatus.Type.includes("'em_cotacao'")) {
    await conn.query(
      `ALTER TABLE compras MODIFY COLUMN status ENUM(${STATUS_COMPRAS.map(s => `'${s}'`).join(',')}) NOT NULL DEFAULT 'pendente'`
    );
    log("[MIGRATE] ✅ compras.status aceita 'em_cotacao'.");
  }

  await conn.query(`
    CREATE TABLE IF NOT EXISTS documentos_numeracao (
      tipo          VARCHAR(50) NOT NULL,
      ano           INT NOT NULL,
      ultimo_numero INT NOT NULL DEFAULT 0,
      updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (tipo, ano)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  if (!(await indiceExiste(conn, 'documentos', 'idx_documentos_numero_ato'))) {
    await conn.query('CREATE INDEX idx_documentos_numero_ato ON documentos (numero_ato)');
    log('[MIGRATE] ✅ Índice idx_documentos_numero_ato criado.');
  }
  if (!(await indiceExiste(conn, 'eventos', 'idx_eventos_del_data'))) {
    await conn.query('CREATE INDEX idx_eventos_del_data ON eventos (deleted_at, data)');
    log('[MIGRATE] ✅ Índice idx_eventos_del_data criado.');
  }
}

module.exports = { aplicarMigracao, COLUNAS };

if (require.main === module) {
  const dbConfig = {
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || '4000', 10),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE || 'secult_db',
    connectTimeout: 15000,
    charset: 'utf8mb4'
  };
  if (process.env.DB_SSL === 'true') {
    dbConfig.ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: false };
  }
  (async () => {
    let conn;
    try {
      console.log('[MIGRATE] Agenda, compras, limpeza e documentos: verificando colunas...');
      conn = await mysql.createConnection(dbConfig);
      await aplicarMigracao(conn);
      console.log('[MIGRATE] ✅ Migração incremental concluída.');
      process.exit(0);
    } catch (err) {
      console.error('[MIGRATE] ❌ Erro durante a migração:', err.message);
      process.exit(1);
    } finally {
      if (conn) await conn.end();
    }
  })();
}

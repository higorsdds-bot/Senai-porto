/**
 * HUB ES+ - Migração Incremental (idempotente):
 * Adiciona a coluna `deleted_at` em `usuario_permissoes` para que a revogação
 * de permissões granulares por colaborador passe a ser soft delete
 * (UPDATE ... SET deleted_at = NOW()) em vez de DELETE físico.
 *
 * - Cria a tabela caso ainda não exista (já com deleted_at).
 * - Usa SHOW COLUMNS para só executar o ALTER TABLE quando necessário.
 *
 * Uso: node src/database/migrate-soft-delete-usuario-permissoes.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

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
    console.log('[MIGRATE-SOFT-DELETE-USUARIO-PERMISSOES] Conectando ao banco...');
    conn = await mysql.createConnection(dbConfig);

    // 1. Garante a tabela (ambientes novos) já com a coluna deleted_at
    await conn.query(`
      CREATE TABLE IF NOT EXISTS usuario_permissoes (
        id           BIGINT AUTO_INCREMENT PRIMARY KEY,
        usuario_id   BIGINT NOT NULL,
        permissao_id BIGINT NOT NULL,
        concedida    TINYINT(1) NOT NULL DEFAULT 1,
        deleted_at   DATETIME NULL,
        created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_usr_perm_user (usuario_id),
        INDEX idx_usr_perm_perm (permissao_id),
        FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
        FOREIGN KEY (permissao_id) REFERENCES permissoes(id) ON DELETE CASCADE,
        UNIQUE KEY uk_usuario_permissao (usuario_id, permissao_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 2. Adiciona deleted_at em tabelas já existentes (idempotente)
    const [cols] = await conn.query(`SHOW COLUMNS FROM usuario_permissoes LIKE 'deleted_at'`);
    if (cols.length === 0) {
      await conn.query(`ALTER TABLE usuario_permissoes ADD COLUMN deleted_at DATETIME NULL AFTER concedida`);
      console.log('[MIGRATE-SOFT-DELETE-USUARIO-PERMISSOES] ✅ Coluna usuario_permissoes.deleted_at adicionada.');
    } else {
      console.log('[MIGRATE-SOFT-DELETE-USUARIO-PERMISSOES] Coluna usuario_permissoes.deleted_at já existe. Nada a fazer.');
    }

    console.log('[MIGRATE-SOFT-DELETE-USUARIO-PERMISSOES] ✅ Migração concluída com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('[MIGRATE-SOFT-DELETE-USUARIO-PERMISSOES] ❌ Erro durante a migração:', err.message);
    process.exit(1);
  } finally {
    if (conn) await conn.end();
  }
})();

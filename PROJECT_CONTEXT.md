# HUB ES+ | Plataforma Administrativa Integrada
## Contexto do Projeto e Guia Mestre para Agentes de IA

> **DIRETIVA CRÍTICA PARA TODAS AS IAs:**
> **O PADRÃO ARQUITETURAL E CONVENCIONAL DESTE PROJETO É RIGIDAMENTE DEFINIDO E NÃO DEVE SER ALTERADO.**
> Não migre o frontend para frameworks (React, Vue, Angular, Next, etc.).
> Não migre o backend para TypeScript, NestJS ou ORMs pesados (Prisma, TypeORM, Sequelize).
> Respeite a arquitetura Vanilla JS modular no frontend e Express CommonJS + mysql2 no backend.

---

## 1. Visão Geral do Projeto

O **HUB ES+** é a plataforma integrada de gestão administrativa desenvolvida para atender as operações do centro de inovação e criatividade **HUB ES+** (iniciativa do Governo do Estado do Espírito Santo via **SECULT - Secretaria da Cultura** em parceria técnica com o **SENAI**).

A plataforma centraliza e orquestra 11 áreas operacionais cruciais:
1. **Dashboard Executivo:** Métricas consolidadas, alertas operacionais e atalhos rápidos.
2. **Gestão Documental:** Repositório oficial de normas, termos, atas e relatórios com upload/download.
3. **Controle de Insumos:** Gestão de almoxarifado, estoque mínimo, alertas de reposição e movimentações (Entrada, Saída, Baixa).
4. **Compras & Suprimentos:** Fluxo de requisição, cotação, aprovação e recebimento de mercadorias.
5. **Agenda Inteligente:** Agendamento de salas, laboratórios, estúdios, auditório e eventos públicos.
6. **Ocorrências Técnicas:** Abertura e resolução de chamados de manutenção, com captura de foto via webcam, upload de anexos e status em tempo real.
7. **Central de Comunicação:** Avisos internos, comunicados com prioridade e painel de informes.
8. **Painel de Indicadores:** Gráficos interativos (Chart.js) de ocupação, consumo, SLAs e desempenho operacional.
9. **Controle de Limpeza:** Cronograma, checklists e acompanhamento de higienização de ambientes.
10. **Controle de Equipamentos:** Cadastro patrimonial, rastreamento de localização e manutenções.
11. **Auditoria & Governança (ADMIN, ADMINISTRADOR ou `auditoria.visualizar`):** Monitoramento de usuários online via heartbeat em tempo real, aprovação de novos cadastros (status `PENDENTE`), gestão de status e trilha completa de logs auditados.
12. **Gestão de Advertências Disciplinares:** Registro e acompanhamento formal de medidas disciplinares com trilha de auditoria, onde o **Administrador Geral** (`ADMIN`) atua como a autoridade institucional responsável por **aceitar (homologar)** ou rejeitar as advertências submetidas.

---

## 2. Stack Tecnológica

### Backend
- **Ambiente de Execução:** Node.js (CommonJS, `require` / `module.exports`).
- **Framework Web:** Express.js 5.x.
- **Banco de Dados:** TiDB Cloud (compatível com MySQL 8.0), via driver `mysql2/promise` com pool de conexões escalado para alta concorrência (40 conexões, `maxIdle: 20`, keep-alive ativo).
- **Autenticação:** JSON Web Token (`jsonwebtoken`) com Bearer Token e expiração configurável (padrão: 8h), com cache em memória (TTL 30s) para validação ultra-rápida sem sobrecarga no banco.
- **Segurança & Criptografia:** `bcryptjs` (salt 12 para hashing de senhas), CORS configurado com whitelist.
- **Uploads:** `multer` (com armazenamento em disco `diskStorage` em `uploads/` e limite de 20MB a 25MB).

### Frontend
- **Arquitetura:** Single Page Application (SPA) em **Vanilla JavaScript puro** modular.
- **Gerenciamento de Sessão:** Isolamento por aba com prioridade em `sessionStorage` (fallback em `localStorage`), permitindo testes e operação simultânea de múltiplas contas sem sobrescrita de sessão no F5.
- **Resiliência a Concorrência:** Carregamento assíncrono com `Promise.allSettled` e fallbacks defensivos para sub-recursos.
- **Roteamento:** Hash Routing (`#dashboard`, `#documentos`, `#insumos`, `#compras`, `#agenda`, `#ocorrencias`, `#comunicacao`, `#indicadores`, `#limpeza`, `#equipamentos`, `#auditoria`).
- **Estilização:** Tailwind CSS (via CDN) com paleta de tokens personalizada `hub-*` e CSS customizado para glassmorphism e animações.
- **Modo Escuro / Claro:** Alternância via classe `.dark` no elemento `<html>`, controlada pelo `assets/js/tema.js` com persistência em `localStorage`.
- **Ícones:** Lucide Icons (`data-lucide="nome"`, inicializados via `lucide.createIcons()`).
- **Visualização de Dados:** Chart.js (via CDN).

---

## 3. Estrutura de Diretórios e Arquivos

```text
Senai-porto/
├── .env                              # Variáveis de ambiente locais (credenciais TiDB, JWT, etc.)
├── .env.example                      # Exemplo de configuração das variáveis
├── .gitignore                        # Arquivos ignorados pelo Git (node_modules, .env, uploads/)
├── package.json                      # Dependências e scripts npm
├── server.js                         # Ponto de entrada do servidor Express e montagem das rotas
├── index.html                        # Estrutura base da SPA (Sidebar, Topbar, Main Content, Modais)
├── uploads/                          # Diretório de arquivos enviados (documentos, fotos de ocorrências)
│   ├── ocorrencias/                  # Fotos e anexos de ocorrências
│   ├── documentos/                   # Arquivos da Gestão Documental
│   └── equipamentos/                 # Imagens e notas fiscais de equipamentos
├── assets/                           # Arquivos estáticos do frontend
│   ├── css/
│   │   ├── style.css                 # Estilos customizados, glassmorphism e utilitários
│   │   ├── acessibilidade.css        # Ajustes de acessibilidade
│   │   └── tema-escuro.css           # Estilos e sobrescritas para o tema escuro
│   └── js/
│       ├── config.js                 # Constantes globais (CONFIG), endpoints e chaves de storage
│       ├── tema.js                   # Lógica de alternância de tema Claro/Escuro
│       ├── api.js                    # Camada HTTP client centralizada (ApiService / window.API)
│       ├── auth.js                   # Gerenciamento de sessão, login, heartbeat e RBAC (window.Auth)
│       ├── ui.js                     # Componentes visuais utilitários: Toasts, Modais, Skeletons, Alerts
│       ├── lgpd.js                   # Módulo de conformidade LGPD (frontend)
│       ├── acessibilidade.js         # Recursos de acessibilidade da interface
│       ├── chatbot.js                # Widget do chatbot
│       ├── app.js                    # Roteador SPA (AppRouter / window.Router) e ciclo de vida
│       └── modules/                  # Módulos SPA de cada funcionalidade
│           ├── dashboard.js
│           ├── documentos.js
│           ├── insumos.js
│           ├── compras.js
│           ├── agenda.js
│           ├── ocorrencias.js
│           ├── comunicacao.js
│           ├── indicadores.js
│           ├── limpeza.js
│           ├── equipamentos.js
│           ├── advertencias.js
│           ├── usuarios.js
│           └── auditoria.js
├── functions/
│   └── api/
│       └── [[catchall]].js           # Cloudflare Pages Function: API sobre D1, espelho do backend (RBAC em 4 camadas)
├── dist/                             # Build do frontend para Cloudflare Pages (GERADO por npm run build:pages; não editar à mão)
├── scripts/                          # Utilitários, validação e geração de relatórios
│   ├── build-pages.js                # Gera dist/ (npm run build:pages)
│   ├── validar-coesao.js             # Sintaxe de todos os .js + paridade RBAC (npm test)
│   ├── verificar-paridade-rbac.js    # Paridade RBAC entre as 4 camadas (npm run test:rbac)
│   ├── gerar-pdf-manual-hierarquia.js # Gerador do manual em PDF (PDFKit) (npm run gerar-manual)
│   └── seed-users.js, patch-*.js, gerar_gif_fundo.py  # Scripts auxiliares pontuais
├── tests/                            # Testes teste_*.js, fora do npm test: dois fazem requisições ao deploy de produção (um via TEST_BASE_URL, outro com URL fixa) e um lê arquivos locais
├── _headers, wrangler.toml           # Configuração do Cloudflare Pages/Workers
└── src/                              # Código fonte do backend Express
    ├── config/
    │   └── database.js               # Configuração do pool MySQL2 e teste de conexão TiDB Cloud
    ├── middleware/
    │   ├── auth.js                   # Middleware JWT de autenticação (authMiddleware)
    │   ├── permissions.js            # Middleware de autorização RBAC e cache de permissões
    │   └── auditoria.js              # Helper para inserção assíncrona na tabela auditoria
    ├── database/
    │   ├── schema.sql                # DDL completo das tabelas compatíveis com TiDB/MySQL
    │   ├── seed.js                   # Seed idempotente de permissões, perfis, setores e admin
    │   ├── migrate.js                # Executor da migração do schema.sql
    │   ├── migrate-foto-ocorrencias.js # Migração incremental para coluna foto_url
    │   ├── migrate-auditoria-ocorrencias.js # Migração incremental para status PENDENTE e anexos
    │   ├── migrate-remove-compras-operador.js # Migração para revogação de compras do perfil OPERADOR
    │   ├── migrate-dispensar-cadastro-visitante.js # Migração para dispensar cadastro de perfil VISITANTE
    │   ├── migrate-hierarquia-e-permissoes.js # Migração incremental da hierarquia, setores, usuario_permissoes e níveis N1/N2/N3
    │   ├── migrate-soft-delete-usuario-permissoes.js # Adiciona deleted_at em usuario_permissoes (último passo do npm run migrate)
    │   ├── migrate-fluxo-ativacao-emails.js # Fluxo de ativação por e-mail (incluído no npm run migrate)
    │   ├── migrate-permissoes-comunicados.js # Permissões do módulo de comunicados (incluído no npm run migrate)
    │   ├── migrate-permissao-operador-eventos.js # Permissões de eventos do OPERADOR (incluído no npm run migrate)
    │   ├── migrate-usuario-foto.js   # Foto do usuário (NÃO está no npm run migrate)
    │   ├── migrate-perfil-visitante.js # Legado do perfil VISITANTE (NÃO está no npm run migrate)
    │   ├── migrate-comunicados-advertencias-inventario.js # Comunicados, advertências e inventário (NÃO está no npm run migrate)
    │   ├── schema.d1.sql             # DDL do banco Cloudflare D1 (npm run d1:migrate)
    │   └── seed_users.sql, insert-higor-admin.sql, migrate_equipamentos_patrimonio.sql # Scripts SQL auxiliares
    ├── services/
    │   └── email.js                  # Envio de e-mails transacionais pela API HTTPS da Brevo (ativação, notificações)
    └── routes/                       # Controladores / Routers Express montados sob /api/v1/
        ├── auth.js                   # Login, logout, /me, heartbeat, solicitar-cadastro
        ├── usuarios.js               # CRUD de usuários, alteração de status, senha e permissões granulares
        ├── setores.js                # Listagem e gestão de setores
        ├── limpeza.js                # Rotas de escala e tarefas de limpeza
        ├── compras.js                # Solicitações de compra, aprovação e recebimento
        ├── equipamentos.js           # Gestão de equipamentos e patrimônio
        ├── documentos.js             # Upload, metadados e download de documentos
        ├── ocorrencias.js            # Chamados técnicos com suporte a fotos, anexos, equipamentos e escalonamento N1/N2/N3
        ├── eventos.js                # Agenda e reserva de espaços
        ├── insumos.js                # Almoxarifado e movimentações de estoque
        ├── comunicados.js            # Mural de avisos e comunicados internos
        ├── dashboard.js              # Agrupamento de métricas e KPIs
        ├── publico.js                # Rotas públicas sem autenticação (comunicados e eventos para visitantes)
        ├── advertencias.js           # Registro e homologação de advertências disciplinares
        └── auditoria.js              # Consulta de logs, usuários online e aprovação de cadastros com permissões granulares
```

> O PDF do manual (`MANUAL_HIERARQUIA_E_PERMISSOES_HUB_ES.pdf`) é gerado por `npm run gerar-manual`, não é versionado (ignorado pelo `.gitignore`) e não consta na árvore.

---

## 4. Padrões Inegociáveis de Código

### 4.1 Padrão Backend (Express & Banco de Dados)
1. **Módulos CommonJS:** Sempre use `require(...)` e `module.exports = ...`.
2. **Conexão com Banco:** Use sempre `const { getPool } = require('../config/database');` e execute `const pool = getPool(); const [rows] = await pool.query(sql, params);`.
3. **Soft Delete Mandatório:** NUNCA execute `DELETE FROM tabela WHERE id = ?`. Em vez disso, use:
   ```sql
   UPDATE tabela SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL
   ```
   E em todas as consultas `SELECT`, inclua obrigatoriamente a cláusula `WHERE deleted_at IS NULL`.
4. **Formato Padrão de Resposta da API:**
   - Sucesso:
     ```json
     { "success": true, "data": ... }
     ```
   - Falha / Erro:
     ```json
     { "success": false, "message": "Mensagem amigável em português." }
     ```
   - Erro de Validação:
     ```json
     { "success": false, "message": "Dados inválidos.", "errors": { "campo": "Descrição do erro" } }
     ```
5. **Autenticação e Autorização em Rotas:**
   - Todas as rotas de negócio operacionais devem usar `authMiddleware`.
   - Rotas específicas devem usar `requirePermission('modulo.acao')` ou `requireAnyPermission(...)`.
   - **Exceção de Rotas Públicas:** Endpoints abertos para consulta pública/visitantes residem exclusivamente em `/api/v1/publico/*` (`src/routes/publico.js`), sem `authMiddleware`, estritamente com método `GET` (somente leitura de comunicados e eventos), sem expor dados confidenciais.
   - O usuário autenticado fica disponível em `req.usuario` com `{ id, nome, email, perfil, setor_id, status }`.
6. **Auditoria Obrigatória em Ações de Escrita:**
   - Em operações de criação, alteração sensível, deleção, login/logout e aprovações, invoque `registrarAuditoria`:
     ```javascript
     const { registrarAuditoria, getClientIp } = require('../middleware/auditoria');
     // ...
     await registrarAuditoria({
       usuario_id: req.usuario?.id || null,
       acao: 'CRIAR_OCORRENCIA',
       entidade: 'ocorrencias',
       entidade_id: insertId,
       descricao: `Nova ocorrência no local: ${local}`,
       ip: getClientIp(req),
       user_agent: req.headers['user-agent'] || null
     });
     ```
   - O helper `registrarAuditoria` é resiliente: se falhar, ele apenas loga no console e **não derruba** a requisição do usuário.
7. **Pool de Alta Concorrência e Keep-Alive:**
   - O pool MySQL2 (`src/config/database.js`) é dimensionado com `connectionLimit: 40`, `maxIdle: 20`, `idleTimeout: 60000`, `enableKeepAlive: true` e `keepAliveInitialDelay: 10000`. Isso previne saturação e encerramento prematuro de conexões TCP com o TiDB Cloud mesmo durante picos com múltiplas contas e abas ativas simultaneamente.
8. **Cache em Memória de Autenticação (`_userAuthCache`):**
   - No middleware de autenticação (`src/middleware/auth.js`), os dados do usuário e perfil validados via JWT são armazenados em um cache em memória com TTL de 30 segundos. Isso elimina consultas redundantes de `SELECT ... FROM usuarios` a cada micro-requisição e disparo de heartbeat, acelerando a resposta da API e protegendo o banco contra sobrecargas. A função exportada `clearUserAuthCache(userId)` invalida imediatamente o cache quando o status ou perfil do usuário é modificado.

### 4.2 Padrão Frontend (Vanilla JS SPA)
1. **Estrutura de Módulo:** Todo módulo em `assets/js/modules/` deve ser registrado no objeto global `window` com o sufixo `Module` (ex.: `window.DocumentosModule`, `window.InsumosModule`, `window.AuditoriaModule`).
2. **Contrato do Módulo:**
   - Método obrigatório: `async render(container) { ... }`
   - O container recebido é a `div#main-content`.
   - Sempre exiba um skeleton loader durante carregamento: `container.innerHTML = window.UI.renderTableSkeleton(...)`.
   - Em caso de falha na requisição, renderize um estado de erro amigável usando `window.UI.renderEmptyState(...)`.
3. **Consumo de API:**
   - NUNCA use `fetch()` diretamente dentro dos módulos.
   - Adicione o método na classe `ApiService` em `assets/js/api.js` e consuma através de `window.API.metodo()`.
   - Lembre-se: `window.API.request()` já desembrulha o envelope `{ success: true, data }` e retorna diretamente o conteúdo de `data` para os módulos.
4. **Interação com Usuário (Modais e Notificações):**
   - Não use `alert()` ou `confirm()` nativos do navegador.
   - Use `window.UI.toast({ title, message, type: 'success' | 'error' | 'warning' | 'info' })`.
   - Use `window.UI.confirmModal({ title, message, confirmText, isDanger, onConfirm })`.
   - Use `window.UI.openModal({ title, content, confirmText, onConfirm })`.
5. **Ícones Lucide:**
   - Sempre que renderizar HTML dinamicamente com `<i data-lucide="..."></i>`, invoque `if (window.lucide) window.lucide.createIcons();` após injetar o conteúdo no DOM.
6. **Isolamento de Estado no LocalStorage por Perfil:**
   - NUNCA salve status de leitura de avisos, badges ou notificações em chaves globais estáticas no `localStorage`.
   - Utilize sempre `window.Auth.getUserStorageKey(prefix)` para gerar chaves com escopo do perfil e do usuário logado: `${prefix}_${perfil}_${id}`.
   - Isso garante que a alternância entre contas e perfis diferentes em uma mesma máquina preserve o status de "não lido" e as notificações para cada perfil autorizado.
7. **Isolamento de Sessão por Aba (`sessionStorage` > `localStorage`):**
   - As camadas `assets/js/api.js` e `assets/js/auth.js` priorizam `sessionStorage` na recuperação do token e dos dados do usuário, com fallback para `localStorage`.
   - Ao fazer login, a sessão é gravada em ambos os storages.
   - Isso garante que abas distintas abertas simultaneamente no mesmo navegador possam manter sessões ativas com contas diferentes (ex: Aba 1 = `ADMIN`, Aba 2 = `GESTOR`, Aba 3 = `LIMPEZA`) sem que a última conta sobrescreva as demais ao recarregar com F5.
8. **Resiliência a Concorrência com `Promise.allSettled`:**
   - Em módulos que agregam múltiplos recursos ou sub-recursos auxiliares (ex: `assets/js/modules/agenda.js`, `assets/js/modules/insumos.js`, `assets/js/modules/auditoria.js`), utilize `Promise.allSettled` com fallbacks padrão (`[]` ou valores default). Isso assegura que a indisponibilidade ou latência de um recurso secundário não paralise a exibição da tela principal nem bloqueie modais operacionais.

---

## 5. Modelo de Perfis e Permissões (RBAC) e Hierarquia Setorial

O sistema possui controle de acesso baseado em funções (RBAC) e hierarquia de comando. O catálogo tem **67 permissões** (`ALL_SYSTEM_PERMISSIONS`) e a matriz de cada perfil é mantida em **quatro camadas**, que devem permanecer idênticas:
1. `src/middleware/permissions.js`: `ALL_SYSTEM_PERMISSIONS` e `FIXED_PROFILE_PERMISSIONS` (backend; fonte de verdade em tempo de execução);
2. `src/database/seed.js`: `PERMISSOES` e `PERFIL_PERMISSOES` (gravados em `permissoes` e `perfil_permissoes`);
3. `assets/js/auth.js`: `FALLBACK_ALL_PERMISSIONS` e `FALLBACK_PROFILE_PERMISSIONS` (frontend);
4. `functions/api/[[catchall]].js`: cópia do backend para a API sobre D1 (Cloudflare).

Para os 15 cargos, a matriz fixa (`FIXED_PROFILE_PERMISSIONS`) prevalece sobre `perfil_permissoes`. Permissões extras por usuário ficam em `usuario_permissoes`. O cache de perfis no backend dura 5 minutos e o de permissões extras por usuário dura 1 minuto. A validação é feita com `npm test` (ver seção 6).

### 5.1. Matriz de Perfis e Hierarquia de Comando

| Perfil | Nível Hierárquico | Escopo e Responsabilidades | Comportamento de Acesso |
| :--- | :--- | :--- | :--- |
| **ADMIN** | Nível 1 - Direção Máxima | Autoridade máxima do sistema. Supervisiona Administradores, Gestores e todos os setores. Acesso irrestrito a Auditoria, aprovações e governança de contas. | Bypass total (`hasPermission` retorna `true`). Apenas ADMIN pode criar, promover ou editar contas ADMIN. |
| **ADMINISTRADOR** | Nível 2 - Gestão Executiva | Administrador de operações gerais e governança operacional. Supervisiona módulos e colaboradores de todos os setores. | Acesso amplo a relatórios, cadastros, ocorrências e gestão global. |
| **GESTOR_RH** | Nível 3 - Gestão Setorial | Gestor responsável pelo setor de Recursos Humanos. Supervisiona analistas de RH e colaboradores. | Gestão de equipe, advertências disciplinares, comunicados e relatórios de RH. |
| **GESTOR_INFRA** | Nível 3 - Gestão Setorial | Gestor responsável pela Infraestrutura, Redes e Suporte Técnico. Comanda a equipe de técnicos N1, N2 e N3. | Gestão de ocorrências técnicas, equipamentos, almoxarifado técnico e escalonamento. |
| **GESTOR_OPERADOR** | Nível 3 - Gestão Setorial | Gestor responsável pela coordenação de operadores e atendimento de ponta. Comanda operadores. | Gestão de turnos, escalas, insumos operacionais e eventos. |
| **GESTOR** | Nível 3 - Gestão Geral | Gestor operacional multissetorial (compras, ocorrências, limpeza, insumos, documentos e agenda). | Conjunto amplo de permissões operacionais e de aprovação de compras. |
| **TECNICO_N3** | Nível 4 - Suporte Especialista | Suporte Técnico Nível 3 (Infraestrutura Crítica, Redes, Servidores e Segurança). | Acesso total a ocorrências técnicas, manutenção preventiva e equipamentos. |
| **TECNICO_N2** | Nível 4 - Suporte Laboratório | Suporte Técnico Nível 2 (Bancada, Hardware, Eletrônica e Manutenção Físico-Lógica). | Diagnóstico avançado, pareceres técnicos e encaminhamento N3. |
| **TECNICO_N1** | Nível 4 - Suporte de Campo | Suporte Técnico Nível 1 (Triagem, Atendimento em Campo e Chamados Rápidos). | Abertura, triagem, atendimento inicial e escalonamento para N2/N3. |
| **ANALISTA_RH / RH** | Nível 4 - Operacional RH | Analistas e assistentes de Recursos Humanos. | Acesso setorial de RH, informativos internos, e acesso a documentos caso concedido via permissão granular. |
| **TECNICO** | Nível 4 - Suporte Técnico Geral | Técnico de suporte de campo e TI, sob coordenação do GESTOR_INFRA. | Ocorrências técnicas e equipamentos, conforme a matriz fixa do cargo. |
| **OPERADOR** | Nível 5 - Operacional Ponta | Colaborador operacional. Abertura de ocorrências, consulta de insumos diários e reservas de salas. **Restrição de Compras:** Sem acesso a compras. | Acesso padrão a módulos operacionais e de eventos; compras e dashboard executivo desarmados. |
| **ADMINISTRACAO** | Nível 4 - Administrativo | Setor administrativo com foco em recebimento de pedidos de compra, baixa de insumos e pré-cadastro de colaboradores. | Permissões fixas específicas em `FIXED_PROFILE_PERMISSIONS` (inclui `usuarios.pre_cadastrar`). |
| **LIMPEZA** | Nível 5 - Serviços Gerais | Equipe de higienização com foco em rotinas de limpeza e seus pedidos de insumos. | Acesso a checklists de limpeza e solicitações de materiais de limpeza. |
| **VISITANTE (Modo Público)**| Público / Externo | Modo público sem necessidade de cadastro ou login. | Acesso livre exclusivamente a `#comunicacao` e `#agenda`. Não requer login. |

> **Esquema de níveis adotado (revisão de 26/11/2026):** Nível 1 = direção (ADMIN); Nível 2 = administração executiva (ADMINISTRADOR); Nível 3 = gestores setoriais (GESTOR, GESTOR_RH, GESTOR_INFRA, GESTOR_OPERADOR); Nível 4 = equipe técnica, RH e administrativa; Nível 5 = linha de frente e apoio (OPERADOR, LIMPEZA). Os níveis são documentais: não existem como campo no banco nem no código. Para acesso, vale somente a matriz RBAC.

### 5.2. Permissões Granulares / Adicionais por Usuário (`usuario_permissoes`)
O sistema adota um modelo híbrido de **Herança por Perfil + Concessão Granular Específica**:
- **Baseline por Perfil:** Cada cargo recebe automaticamente o conjunto de páginas e ações do seu perfil (`FIXED_PROFILE_PERMISSIONS` para os 15 cargos; `perfil_permissoes` no banco).
- **Concessão Granular Sob Demanda:** O Administrador pode conceder permissões avulsas a qualquer usuário na tabela `usuario_permissoes` sem alterar seu cargo ou perfil.
- **Caso Prático (RH e Documentos):** Um colaborador com perfil `GESTOR_RH` ou `RH` pode receber pontualmente as permissões `documentos.visualizar` e `documentos.enviar` no modal de edição/aprovação de usuário. Com isso, o menu e a página `#documentos` tornam-se imediatamente acessíveis para ele consultar e anexar folhas, atestados e contratos.
- **Invalidação e Atualização Imediata:** A função `clearUserPermCache(userId)` limpa o cache em memória no instante da concessão, propagando os novos acessos na sessão sem necessidade de logout do colaborador.
- **Revogação por soft delete:** Remover uma permissão extra grava `deleted_at` na linha de `usuario_permissoes` (nunca há `DELETE` físico). Reconceder a mesma permissão reativa a linha (`ON DUPLICATE KEY UPDATE concedida = 1, deleted_at = NULL`). A coluna está definida em `schema.sql` e é adicionada a bases antigas pela migração `migrate-soft-delete-usuario-permissoes.js`.

### 5.3. Fluxo de Suporte Técnico em 3 Níveis (N1 / N2 / N3) e Escalonamento
Para garantir um fluxo profissional de atendimento de chamados técnicos no módulo Ocorrências (`#ocorrencias`):
1. **Triagem e Abertura:** O chamado é aberto por qualquer colaborador e pode ser vinculado diretamente ao equipamento patrimonial defeituoso (`equipamento_id`).
2. **Níveis de Atendimento:**
   - **N1 (Atendimento Básico / Campo):** Triagem rápida, falhas de conectividade de ponta, cabos e periféricos.
   - **N2 (Laboratório / Bancada):** Troca de peças, formatação, diagnóstico de placas, periféricos avançados e testes de hardware.
   - **N3 (Infraestrutura / Redes / Especialista):** Switches centrais, servidores, roteadores, quedas de link, segurança e problemas sistêmicos graves.
3. **Assumir Chamado:** Técnicos autorizados clicam no botão "Assumir Chamado" (`PATCH /api/v1/ocorrencias/:id/assumir`, permissão `ocorrencias.assumir` ou `ocorrencias.editar`), gravando `responsavel_id = req.usuario.id` e mudando o status para `em_andamento`.
4. **Escalonamento Profissional:** Ao transferir o chamado entre níveis (ex: N1 para N2 ou N2 para N3), o sistema registra o **Parecer Técnico Circunstanciado** (`parecer_tecnico`), anexando-o ao chamado e à trilha de auditoria (`ESCALONAR_OCORRENCIA`), com os diagnósticos já realizados e a justificativa da transferência. **Atenção:** o backend ainda aceita escalonamento sem parecer (`PATCH /api/v1/ocorrencias/:id/escalonar`). A obrigatoriedade é um requisito de negócio pendente, registrado em `AUDITORIA.md`, seção K.
5. **Integração com Patrimônio:** A ocorrência vinculada ao equipamento altera automaticamente o estado do ativo para `manutencao` na abertura do chamado. Ao resolver a ocorrência (`status = 'resolvido'`), o backend (Express e Function D1) restaura o equipamento automaticamente para `estado = 'bom'`, alimentando o histórico de manutenções corretivas do ativo no módulo Patrimônio (`#equipamentos`).

### 5.5. Diferenças entre o Backend Express e a Function D1
- **Patrimônio:** notas fiscais, movimentações, histórico e baixa de equipamentos (`/equipamentos/:id/nota-fiscal`, `/movimentar`, `/historico`, `/baixa`) existem **somente** na Function D1 (`functions/api/[[catchall]].js`). `src/routes/equipamentos.js` não tem essas rotas, que portanto não funcionam no ambiente MySQL/TiDB.
- **Fotos:** `GET /equipamentos/:id/foto` (`equipamentos.visualizar`) e `GET /ocorrencias/:id/foto` (`ocorrencias.visualizar`) respondem com `Cache-Control: private`. Na Function D1, as rotas `/foto` e `/nota-fiscal` exigem JWT (Bearer ou `?token=`).
- **Soft delete:** as duas implementações filtram `deleted_at IS NULL`. No Express, excluir uma ocorrência preserva a foto e o anexo em disco.
- **Permissões:** a Function espelha a matriz RBAC (camada 4), mas tem menos checagens por ação (`hasPerm`) do que o Express. Ver pendência em `AUDITORIA.md`, seção K.

### Regras do Modo Público / Visitante
- **Quem é considerado Visitante:** Qualquer pessoa acessando o SPA sem efetuar login (`!estaLogado()`). O cadastro de usuários com o perfil `VISITANTE` foi formalmente dispensado no sistema, eliminando a criação de contas desnecessárias no banco de dados.
- **Módulos Permitidos:** Estritamente **Central de Comunicação** (`#comunicacao`) e **Agenda Inteligente** (`#agenda`), consumindo rotas públicas em `/api/v1/publico/*`.
- **Bloqueio Rígido no Roteador:** O `handleRoute()` em `assets/js/app.js` intercepta imediatamente qualquer tentativa de navegação anônima para as outras 9 rotas (`#dashboard`, `#compras`, `#documentos`, etc.), emitindo um toast explicativo e redirecionando para `#comunicacao`.
- **Visibilidade de Menus:** A sidebar e o menu mobile ocultam automaticamente todos os links para os quais o visitante não possui permissão, exibindo apenas Comunicação e Agenda.

### Fluxo de Cadastro, E-mails e Ativação de Contas
1. **Envio da Solicitação:** Qualquer colaborador pode solicitar cadastro pela tela de login via `POST /api/v1/auth/solicitar-cadastro` OU o perfil **ADMINISTRACAO** pode pré-cadastrar colaboradores diretamente pelo módulo **Cadastrar Colaborador** (`POST /api/v1/usuarios/pre-cadastro`).
2. **Notificação ao Administrador Geral:** Imediatamente após o envio da solicitação (ou pré-cadastro), o sistema dispara um e-mail de notificação para todos os usuários com perfil `ADMIN` ativos (e para `ADMIN_DEFAULT_EMAIL`), informando nome, e-mail, horário e link direto para análise no módulo Auditoria (`#auditoria`).
3. **Bloqueio Rigoroso de Acesso:** Contas com status `PENDENTE`, `AGUARDANDO_ATIVACAO` ou `REJEITADO` recebem HTTP 403 no login; contas `INATIVO` e `BLOQUEADO` recebem HTTP 401. Em todos os casos a mensagem é amigável e explicativa.
4. **Aprovação e Envio de Link Seguro:** Quando o **Administrador Geral** aprova a solicitação (`POST /api/v1/auditoria/solicitacoes/:id/aprovar`), o status da conta passa para `AGUARDANDO_ATIVACAO`. O sistema gera um token de uso único (SHA-256) com validade limitada de 24 horas (`ACTIVATION_TOKEN_EXPIRES_HOURS`) e dispara um e-mail ao solicitante contendo o link exclusivo de ativação (`#ativar-conta?token=...`).
5. **Segurança de Senhas:** Nenhuma senha provisória ou definitiva é enviada por e-mail. O próprio usuário define sua senha pessoal e confidencial na tela de ativação da plataforma.
6. **Conclusão da Ativação:** Ao submeter a senha na rota `POST /api/v1/auth/ativar-conta`, o token é invalidado imediatamente (uso único), o hash bcrypt da senha é armazenado e a conta passa para `ATIVO`, liberando o login normal conforme seu perfil e permissões.
7. **Rejeição com Motivo:** Caso a solicitação seja recusada pelo Administrador (`POST /api/v1/auditoria/solicitacoes/:id/rejeitar`), a conta é marcada como `REJEITADO` (com soft delete), quaisquer tokens são invalidados e um e-mail é enviado ao solicitante contendo a justificativa/motivo informado pela administração.
8. **Proteção Anti-Abuso:** O sistema possui rate limiting em memória para requisições de cadastro, tentativas de ativação e envio de e-mails (máximo de 30 e-mails por hora por destinatário, configurável pela variável `EMAIL_RATE_LIMIT`).
9. **Auditoria Limpa:** Todas as etapas (`SOLICITACAO_CADASTRO`, `PRE_CADASTRO_USUARIO`, `APROVAR_CADASTRO`, `REJEITAR_CADASTRO`, `ATIVACAO_CONTA`) são gravadas na tabela `auditoria`, sem registrar senhas, tokens ou dados sensíveis.

### Regras de Edição de Solicitações e Pedidos de Compra
- **Edição pelo Solicitante:** Qualquer colaborador que enviou uma solicitação de materiais ou compra (`compras`) tem a opção de editar os dados da sua solicitação já pedida enquanto o status estiver como `pendente` (`PUT /api/v1/compras/:id`).
- **Edição Irrestrita com Digitação pelo Administrador:** O perfil Administrador tem acesso a todos os campos editáveis por digitação direta (produto, descrição, quantidade, valor estimado, setor, status e parecer/justificativa administrativa).

### 5.4. Contas de Teste por Cargo e Login Rápido (Ambiente de Testes)
Para facilitar testes internos, homologações de novas funcionalidades e detecção precoce de inconsistências de fluxo entre diferentes perfis, o sistema disponibiliza um painel de **Login Rápido por Cargo (Teste)** diretamente na tela de login (`assets/js/auth.js`).

#### Tabela Oficial de Contas de Teste por Cargo:

| Cargo / Perfil | Nível / Setor | E-mail de Teste | Senha Padrão | Módulo Inicial |
| :--- | :--- | :--- | :--- | :--- |
| **`ADMIN`** | Nível 1 • Direção Máxima | `admin@secult.es.gov.br` | `Admin@Secult2026!` | `#dashboard` |
| **`ADMINISTRADOR`** | Nível 2 • Gestão Executiva | `administrador@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`ADMINISTRACAO`** | Nível 4 • Administrativo & Pedidos | `administracao@secult.es.gov.br` | `Teste@2026!` | `#compras` |
| **`GESTOR`** | Nível 3 • Gestão Operacional Geral | `gestor@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`GESTOR_RH`** | Nível 3 • Gestão de RH | `gestor.rh@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`ANALISTA_RH`** | Nível 4 • Analista de RH | `analista.rh@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`RH`** | Nível 4 • Assistente de RH | `rh@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`GESTOR_INFRA`** | Nível 3 • Gestão de Infra & TI | `gestor.infra@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`TECNICO_N3`** | Nível 4 • Infra Crítica & Servidores | `tecnico.n3@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`TECNICO_N2`** | Nível 4 • Laboratório & Hardware | `tecnico.n2@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`TECNICO_N1`** | Nível 4 • Suporte de Campo / Helpdesk | `tecnico.n1@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`TECNICO`** | Nível 4 • Técnico Geral | `tecnico@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`GESTOR_OPERADOR`** | Nível 3 • Coordenação de Operações | `gestor.operador@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`OPERADOR`** | Nível 5 • Operação de Ponta | `operador@secult.es.gov.br` | `Teste@2026!` | `#dashboard` |
| **`LIMPEZA`** | Nível 5 • Zeladoria & Higiene | `limpeza@secult.es.gov.br` | `Teste@2026!` | `#limpeza` |
| **`VISITANTE`** *(Público)* | Público / Sem Conta (`!estaLogado()`) | *Botão "Continuar como Visitante"* | *Sem senha* | `#comunicacao` / `#agenda` |

#### Mecanismos de Auto-Provisionamento e Resiliência:
1. **Seed Idempotente:** Todas as 15 contas e a matriz de permissões (`PERFIL_PERMISSOES`) são geradas por `src/database/seed.js` e executadas no boot do servidor por `src/config/database.js` (falhas são apenas registradas em log). Atenção: a cada boot, o seed redefine a senha das contas de teste; ver `AUDITORIA.md`, seção K.
2. **Auto-Provisionamento no Login (`src/routes/auth.js`):** Caso o login seja efetuado com qualquer um dos 15 e-mails de teste e a conta ainda não exista no banco (ex.: ambiente recém-criado), o próprio endpoint `POST /api/v1/auth/login` provisiona a conta com `status = 'ATIVO'` na hora.
3. **Rate Limiting Dimensionado:** O rate limit de tentativas de login suporta até 60 requisições a cada 15 minutos, viabilizando a alternância ágil entre contas e a execução de testes automatizados ponta a ponta sem bloqueio acidental.
4. **Listagens Auxiliares Abertas:** `GET /api/v1/usuarios` e `GET /api/v1/setores` respondem com status 200 para qualquer usuário autenticado (`authMiddleware`), garantindo que formulários com `<select>` de responsáveis ou setores não quebrem com erro 403 para cargos operacionais (`OPERADOR`, `LIMPEZA`, `ADMINISTRACAO`).

---

## 6. Procedimentos de Execução e Manutenção

### Comandos de Inicialização
```bash
# Instalação das dependências
npm install

# Execução das migrações e seed inicial
npm run migrate

# Geração do Manual Executivo Oficial em PDF (PDFKit)
npm run gerar-manual

# Build e Deploy no Cloudflare Pages (Frontend SPA Edge)
npm run deploy:pages

# Migração do Banco de Dados no Cloudflare D1 (Serverless Edge SQL)
npm run d1:migrate

# Testes de coesão: sintaxe de todos os .js + paridade RBAC entre as 4 camadas
npm test

# Somente a paridade RBAC (15 cargos x 4 camadas)
npm run test:rbac

# Gera o frontend em dist/ (obrigatório antes do deploy)
npm run build:pages

# Inicialização em modo desenvolvimento
npm run dev

# Inicialização em modo produção
npm start
```

### Variáveis de Ambiente Cruciais (.env)
- `PORT`: Porta do servidor (padrão: 3001).
- `NODE_ENV`: `development` ou `production`.
- `DB_HOST`: Host do TiDB Cloud / MySQL.
- `DB_PORT`: Porta do banco (padrão: 4000 para TiDB Cloud ou 3306 para MySQL local).
- `DB_USERNAME`: Usuário do banco.
- `DB_PASSWORD`: Senha do banco.
- `DB_DATABASE`: Nome do banco (ex.: `secult_db`).
- `DB_SSL`: `true` para conexões seguras com TiDB Cloud (o código liga SSL também quando a variável não está definida).
- `JWT_SECRET`: Chave secreta de assinatura dos tokens JWT.
- `JWT_EXPIRES_IN`: Duração do token (ex.: `8h`).
- `UPLOAD_DIR`: Pasta de uploads no disco (padrão: `uploads`).
- `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`: Envio de e-mails pela API HTTPS da Brevo (valores reais ficam apenas no ambiente).
- `ADMIN_DEFAULT_EMAIL`, `ADMIN_DEFAULT_PASSWORD`, `ADMIN_NOTIFY_EMAIL`: Conta e notificações do Administrador Geral (o padrão de senha existe apenas para ambiente de teste).
- `TEST_CARGO_PASSWORD`: Senha das contas de teste por cargo (padrão do seed: `Teste@2026!`).
- `ACTIVATION_TOKEN_EXPIRES_HOURS`: Validade do link de ativação (padrão: 24).
- `EMAIL_RATE_LIMIT`: Máximo de e-mails por hora por destinatário (padrão: 30).

---

## 7. Regra Fundamental para o Agente de IA

Sempre que receber uma tarefa neste repositório:
1. Abra e consulte este arquivo `PROJECT_CONTEXT.md` e o `SKILLS.md`.
2. Analise os arquivos existentes no módulo que você vai alterar antes de escrever qualquer código.
3. Garanta que novas rotas possuam verificação de autenticação (`authMiddleware`), verificação de permissão (`requirePermission`), registro de auditoria (`registrarAuditoria`) e filtro de `deleted_at IS NULL`.
4. Garanta que novos métodos do frontend fiquem dentro de `assets/js/api.js` e os componentes sigam o padrão de `assets/js/modules/`.
5. Mantenha os comentários explicativos e a linguagem limpa em Português (Brasil).
6. Consulte `AUDITORIA.md` para o histórico completo da auditoria do sistema, matriz de permissões RBAC e plano de correções.

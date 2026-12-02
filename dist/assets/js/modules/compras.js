/**
 * HUB ES+ - Módulo 4: Compras
 * Tabela: compras (id, solicitante_id, setor_id, produto, quantidade, status, fornecedor, prazo_entrega,
 *                  proposta_nome, insumo_id, recebido_por, recebido_em)
 * Ciclo de vida (validado também no backend):
 *   pendente   -> em_cotacao | aprovado | cancelado
 *   em_cotacao -> aprovado | cancelado
 *   aprovado   -> entregue (somente pela entrada) | cancelado
 *   entregue e cancelado são finais. ADMIN/ADMINISTRADOR mantêm a edição administrativa.
 * Na entrada, o pedido pode somar ao estoque de um insumo existente, criar um insumo novo
 * ou não movimentar estoque (serviços).
 */

window.ComprasModule = {
  items: [],
  usuarios: [],
  setores: [],
  searchTerm: '',
  statusFilter: '',
  setorFilter: '',
  currentPage: 1,
  pageSize: 6,

  STATUS_ROTULOS: {
    pendente: 'Pendente',
    em_cotacao: 'Em Cotação',
    aprovado: 'Aprovado',
    entregue: 'Entregue',
    cancelado: 'Cancelado'
  },
  TRANSICOES: {
    pendente: ['em_cotacao', 'aprovado', 'cancelado'],
    em_cotacao: ['aprovado', 'cancelado'],
    aprovado: ['cancelado'],
    entregue: [],
    cancelado: []
  },
  STATUS_FINAIS: ['entregue', 'cancelado'],
  LIMITE_PROPOSTA_BYTES: 1.5 * 1024 * 1024,

  async render(container) {
    container.innerHTML = window.UI.renderTableSkeleton(5, 5);

    try {
      const [comprasRes, setoresRes] = await Promise.allSettled([
        window.API.getCompras(),
        window.Auth.hasPermission('setores.visualizar') ? window.API.getSetores() : Promise.resolve([])
      ]);
      if (comprasRes.status !== 'fulfilled') throw comprasRes.reason;
      this.items = Array.isArray(comprasRes.value) ? comprasRes.value : [];
      this.setores = setoresRes.status === 'fulfilled' && Array.isArray(setoresRes.value) ? setoresRes.value : [];
      this._renderView(container);
    } catch (err) {
      console.error('Erro ao carregar compras:', err);
      container.innerHTML = window.UI.renderEmptyState({
        title: 'Erro de conexão',
        description: 'Não foi possível carregar os pedidos de compra.',
        actionLabel: 'Tentar novamente',
        onActionClick: () => this.render(container)
      });
    }
  },

  _formatarData(valor) {
    const m = String(valor || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  },

  _renderView(container) {
    const ownRequestsOnly = window.Auth.hasPermission('compras.visualizar_proprias') &&
      !window.Auth.hasPermission('compras.visualizar');
    const orderEntryOnly = window.Auth.hasPermission('compras.visualizar_pedidos') &&
      !window.Auth.hasPermission('compras.visualizar');
    const isAdminGeral = window.Auth.isAdmin();
    const canCreate = window.Auth.hasPermission('compras.criar');
    const canApprove = window.Auth.hasPermission('compras.aprovar');
    const canReceive = window.Auth.hasPermission('compras.receber');
    const canEdit = isAdminGeral || window.Auth.hasPermission('compras.editar');
    const canDelete = window.Auth.hasPermission('compras.excluir');
    const currentUserId = window.Auth.getUsuario()?.id;
    const esc = (v) => window.UI.escapeHtml(v == null ? '' : String(v));

    const termo = this.searchTerm.toLowerCase();
    let filtered = this.items.filter(item => {
      const matchText = !termo || (item.produto || '').toLowerCase().includes(termo) || (item.fornecedor || '').toLowerCase().includes(termo);
      const matchStatus = !this.statusFilter || item.status === this.statusFilter;
      const matchSetor = !this.setorFilter || Number(item.setor_id) === Number(this.setorFilter);
      return matchText && matchStatus && matchSetor;
    });

    const totalPages = Math.ceil(filtered.length / this.pageSize) || 1;
    if (this.currentPage > totalPages) this.currentPage = totalPages;
    const startIndex = (this.currentPage - 1) * this.pageSize;
    const paginatedItems = filtered.slice(startIndex, startIndex + this.pageSize);

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Cabeçalho -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 tracking-wide uppercase">
                Suprimentos
              </span>
              <span class="text-xs text-slate-400">• ${this.items.length} pedidos</span>
            </div>
            <h1 class="text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-1">${ownRequestsOnly ? 'Solicitação de Materiais de Consumo' : orderEntryOnly ? 'Entrada em Pedidos de Compra' : 'Gestão de Compras'}</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400 font-medium">${ownRequestsOnly ? 'Solicite materiais e acompanhe o status das suas solicitações.' : orderEntryOnly ? 'Consulte pedidos aprovados e registre a entrada dos materiais no estoque.' : 'Solicitação, cotação com fornecedor, aprovação e entrada no estoque.'}</p>
          </div>
          ${canCreate ? `<button id="btn-nova-compra" class="btn-primary">
            <i data-lucide="plus-circle" class="w-4 h-4"></i>
            ${ownRequestsOnly ? 'Solicitar Material' : isAdminGeral ? 'Gerar Pedido' : 'Nova Solicitação'}
          </button>` : ''}
        </div>

        <!-- Filtros e Busca -->
        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-3">
          <div class="relative w-full lg:w-72">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
            <input
              id="input-busca-compra"
              type="text"
              placeholder="Buscar por produto ou fornecedor..."
              value="${esc(this.searchTerm)}"
              class="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div class="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <select id="select-filtro-status-compra" class="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
              <option value="">Todos os Status</option>
              ${Object.entries(this.STATUS_ROTULOS).map(([valor, rotulo]) => `<option value="${valor}" ${this.statusFilter === valor ? 'selected' : ''}>${rotulo}</option>`).join('')}
            </select>

            ${this.setores.length ? `<select id="select-filtro-setor-compra" class="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">
              <option value="">Todos os Setores</option>
              ${this.setores.map(s => `
                <option value="${s.id}" ${Number(this.setorFilter) === Number(s.id) ? 'selected' : ''}>${esc(s.nome)}</option>
              `).join('')}
            </select>` : ''}
          </div>
        </div>

        <!-- Tabela de Compras -->
        ${filtered.length === 0 ?
          window.UI.renderEmptyState({
            title: 'Nenhuma solicitação de compra',
            description: 'Nenhum pedido atende aos filtros selecionados.',
            actionLabel: canCreate ? 'Criar Solicitação' : null,
            onActionClick: canCreate ? () => this._openFormModal(container) : null
          })
          : `
          <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
            <div class="overflow-x-auto hub-scrollbar">
              <table class="w-full min-w-[720px] text-left text-xs">
                <thead class="bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th class="px-6 py-3.5">ID</th>
                    <th class="px-6 py-3.5">Produto / Cotação</th>
                    ${ownRequestsOnly ? '' : '<th class="px-6 py-3.5">Solicitante</th><th class="px-6 py-3.5">Setor</th>'}
                    <th class="px-6 py-3.5">Status</th>
                    <th class="px-6 py-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                  ${paginatedItems.map(item => {
                    const isOwner = Number(item.solicitante_id) === Number(currentUserId);
                    const finalizado = this.STATUS_FINAIS.includes(item.status);
                    const canEditThisItem = isAdminGeral || (canEdit && !finalizado) || (isOwner && item.status === 'pendente');
                    const podeMudarStatus = canApprove && (this.TRANSICOES[item.status] || []).length > 0;
                    const prazo = this._formatarData(item.prazo_entrega);
                    const temProposta = Number(item.tem_proposta) === 1;

                    return `
                      <tr class="hub-table-row">
                        <td class="px-6 py-4 font-mono font-medium text-slate-400">#${item.id}</td>
                        <td class="px-6 py-4 font-semibold text-slate-800 dark:text-slate-200">
                          <span class="max-w-xs line-clamp-1" title="${esc(item.produto)}">${esc(item.produto)}</span>
                          <span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Qtd: ${Number(item.quantidade || 1)}</span>
                          ${item.valor_estimado ? `<span class="block text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">R$ ${Number(item.valor_estimado).toFixed(2)}</span>` : ''}
                          ${item.fornecedor ? `<span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Fornecedor: ${esc(item.fornecedor)}</span>` : ''}
                          ${prazo ? `<span class="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Prazo de entrega: ${prazo}</span>` : ''}
                          ${temProposta ? `<button type="button" onclick="window.ComprasModule._baixarProposta(${item.id})" class="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline" title="Baixar proposta anexada">
                            <i data-lucide="paperclip" class="w-3 h-3"></i> ${esc(item.proposta_nome || 'Proposta')}
                          </button>` : ''}
                          ${item.status === 'entregue' ? `<span class="block text-[11px] font-medium ${item.insumo_id ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}">${item.insumo_id ? `Estoque: +${Number(item.quantidade || 0)} em ${esc(item.insumo_nome || `insumo #${item.insumo_id}`)}` : 'Recebido sem movimentar estoque'}</span>` : ''}
                        </td>
                        ${ownRequestsOnly ? '' : `<td class="px-6 py-4 text-slate-600 dark:text-slate-300">
                          <div class="flex items-center gap-1.5">
                            <i data-lucide="user" class="w-3.5 h-3.5 text-slate-400"></i>
                            ${esc(item.solicitante_nome || '—')}
                          </div>
                        </td>
                        <td class="px-6 py-4 text-slate-600 dark:text-slate-300">${esc(item.setor_nome || '—')}</td>`}
                        <td class="px-6 py-4">
                          ${window.UI.renderBadge(item.status)}
                        </td>
                        <td class="px-6 py-4 text-right whitespace-nowrap">
                          <div class="flex items-center justify-end gap-1.5">
                            ${canReceive && item.status === 'aprovado' ? `<button onclick="window.ComprasModule._registrarEntrada(document.getElementById('main-content'), ${item.id})" class="btn-action-table action-success" title="Dar entrada no pedido">
                              <i data-lucide="package-check" class="w-4 h-4"></i>
                            </button>` : ''}
                            ${podeMudarStatus ? `<button onclick="window.ComprasModule._openStatusModal(document.getElementById('main-content'), ${item.id})" class="btn-action-table action-primary" title="Mudar Status">
                              <i data-lucide="refresh-cw" class="w-4 h-4"></i>
                            </button>` : ''}
                            ${canEditThisItem ? `<button type="button" onclick="window.ComprasModule._openFormModal(document.getElementById('main-content'), ${item.id})" class="btn-action-table action-edit" title="${isAdminGeral ? 'Digitar / Editar Tudo (Administrador)' : isOwner && item.status === 'pendente' ? 'Editar minha solicitação' : 'Editar Pedido'}">
                              <i data-lucide="edit-3" class="w-4 h-4"></i>
                            </button>` : ''}
                            ${canDelete ? `<button onclick="window.ComprasModule._confirmDelete(document.getElementById('main-content'), ${item.id})" class="btn-action-table action-delete" title="Excluir">
                              <i data-lucide="trash-2" class="w-4 h-4"></i>
                            </button>` : ''}
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- Paginação -->
            <div class="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Exibindo ${startIndex + 1} - ${Math.min(startIndex + this.pageSize, filtered.length)} de ${filtered.length}</span>
              <div class="flex items-center gap-2">
                <button ${this.currentPage <= 1 ? 'disabled class="opacity-40 cursor-not-allowed"' : ''} id="btn-compra-prev" class="btn-secondary py-1 px-3 text-xs">Anterior</button>
                <span class="px-2 font-medium">${this.currentPage} / ${totalPages}</span>
                <button ${this.currentPage >= totalPages ? 'disabled class="opacity-40 cursor-not-allowed"' : ''} id="btn-compra-next" class="btn-secondary py-1 px-3 text-xs">Próxima</button>
              </div>
            </div>
          </div>
        `}
      </div>
    `;

    if (window.lucide) {
      window.lucide.createIcons({ root: container });
    }

    // Eventos
    container.querySelector('#input-busca-compra')?.addEventListener('input', (e) => {
      this.searchTerm = e.target.value;
      this.currentPage = 1;
      this._renderView(container);
    });

    container.querySelector('#select-filtro-status-compra')?.addEventListener('change', (e) => {
      this.statusFilter = e.target.value;
      this.currentPage = 1;
      this._renderView(container);
    });

    container.querySelector('#select-filtro-setor-compra')?.addEventListener('change', (e) => {
      this.setorFilter = e.target.value;
      this.currentPage = 1;
      this._renderView(container);
    });

    container.querySelector('#btn-compra-prev')?.addEventListener('click', () => { this.currentPage--; this._renderView(container); });
    container.querySelector('#btn-compra-next')?.addEventListener('click', () => { this.currentPage++; this._renderView(container); });
    container.querySelector('#btn-nova-compra')?.addEventListener('click', () => this._openFormModal(container));
  },

  _openFormModal(container, editId = null) {
    const isEdit = !!editId;
    const item = isEdit ? this.items.find(i => Number(i.id) === Number(editId)) : null;
    const isAdmin = window.Auth.isAdmin();
    const currentUserId = window.Auth.getUsuario()?.id;
    const isOwner = item && Number(item.solicitante_id) === Number(currentUserId);
    const ownRequestsOnly = window.Auth.hasPermission('compras.visualizar_proprias') &&
      !window.Auth.hasPermission('compras.visualizar');
    const esc = (v) => window.UI.escapeHtml(v == null ? '' : String(v));
    const campo = 'w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100';

    // Status que o administrador pode escolher na edição integral (nunca "entregue": só pela entrada)
    const statusAtual = item?.status || 'pendente';
    const opcoesStatusAdmin = this.STATUS_FINAIS.includes(statusAtual)
      ? [statusAtual]
      : ['pendente', 'em_cotacao', 'aprovado', 'cancelado'];

    const modalContent = `
      <form id="form-compra" class="space-y-4" onsubmit="return false;">
        ${isAdmin ? `
          <div class="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
            <i data-lucide="shield-check" class="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0"></i>
            <span><strong>Modo Administrador:</strong> edição integral do pedido. "Entregue" só é registrado pela entrada no estoque.</span>
          </div>
        ` : isOwner && isEdit ? `
          <div class="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <i data-lucide="edit-3" class="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"></i>
            <span><strong>Edição da sua solicitação:</strong> altere os detalhes do material antes da aprovação.</span>
          </div>
        ` : ''}

        <div>
          <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Produto / Serviço Solicitado *</label>
          <input
            type="text"
            name="produto"
            required
            minlength="3"
            value="${item ? esc(item.produto) : ''}"
            placeholder="Ex: Detergente concentrado, papel toalha ou equipamento"
            class="${campo}"
          />
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Descrição Detalhada</label>
          <textarea name="descricao" rows="2" placeholder="Especificações técnicas, marca de preferência ou detalhes..." class="${campo}">${esc(item?.descricao || '')}</textarea>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Quantidade *</label>
            <input type="number" name="quantidade" min="1" step="1" required value="${item ? Number(item.quantidade) : 1}" class="${campo}">
          </div>
          ${this.setores.length && !ownRequestsOnly ? `<div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Setor de Destino</label>
            <select name="setor_id" class="${campo}">
              <option value="">Meu setor</option>
              ${this.setores.map(s => `<option value="${s.id}" ${item && Number(item.setor_id) === Number(s.id) ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}
            </select>
          </div>` : ''}
        </div>

        ${!ownRequestsOnly ? `
          <!-- COTAÇÃO: fornecedor, prazo e proposta -->
          <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h4 class="text-xs font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
              <i data-lucide="file-search" class="w-3.5 h-3.5 text-violet-600 dark:text-violet-400"></i> Cotação com Fornecedor
            </h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Fornecedor</label>
                <input type="text" name="fornecedor" maxlength="255" value="${esc(item?.fornecedor || '')}" placeholder="Razão social ou nome do fornecedor" class="${campo}">
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Prazo de Entrega</label>
                <input type="date" name="prazo_entrega" value="${esc(String(item?.prazo_entrega || '').slice(0, 10))}" class="${campo}">
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Proposta do Fornecedor (opcional)</label>
              <input type="file" name="proposta" id="input-proposta-compra" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" class="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-violet-50 file:text-violet-700 dark:file:bg-violet-950/50 dark:file:text-violet-300">
              <p class="text-[11px] text-slate-400 dark:text-slate-500 mt-1">PDF ou imagem, até 1,5 MB.${Number(item?.tem_proposta) === 1 ? ` Anexo atual: <strong>${esc(item.proposta_nome || 'proposta')}</strong> (enviar outro arquivo substitui).` : ''}</p>
              ${Number(item?.tem_proposta) === 1 ? `<label class="mt-1 inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300"><input type="checkbox" name="remover_proposta" value="1" class="rounded"> Remover o anexo atual</label>` : ''}
            </div>
          </div>
        ` : ''}

        ${isAdmin ? `
          <!-- CAMPOS EXCLUSIVOS DO ADMINISTRADOR: DIGITAÇÃO COMPLETA -->
          <div class="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h4 class="text-xs font-extrabold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
              <i data-lucide="sliders" class="w-3.5 h-3.5 text-blue-600"></i> Parâmetros Administrativos & Financeiros
            </h4>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Valor Estimado / Cotação (R$)</label>
                <div class="relative">
                  <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">R$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    name="valor_estimado"
                    value="${item?.valor_estimado ? Number(item.valor_estimado).toFixed(2) : ''}"
                    placeholder="0.00"
                    class="${campo} pl-9 font-mono"
                  />
                </div>
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Estágio do Fluxo (Status)</label>
                <select name="status" class="${campo} font-bold" ${this.STATUS_FINAIS.includes(statusAtual) ? 'disabled title="Status final: não pode ser alterado"' : ''}>
                  ${opcoesStatusAdmin.map(st => `<option value="${st}" ${statusAtual === st ? 'selected' : ''}>${this.STATUS_ROTULOS[st]}</option>`).join('')}
                </select>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Justificativa / Parecer Administrativo</label>
              <textarea
                name="justificativa"
                rows="2"
                placeholder="Insira anotações, motivo de aprovação/rejeição ou dados da cotação..."
                class="${campo}"
              >${esc(item?.justificativa || '')}</textarea>
            </div>
          </div>
        ` : ''}
      </form>
    `;

    const tituloModal = isEdit
      ? (isAdmin ? 'Editar Pedido de Compra (Administrador)' : isOwner && item?.status === 'pendente' ? 'Editar Minha Solicitação de Compra' : 'Editar Pedido de Compra')
      : (ownRequestsOnly ? 'Solicitar Material de Consumo' : isAdmin ? 'Gerar Pedido de Compra' : 'Nova Solicitação de Compra');

    const subtituloModal = isEdit
      ? (isAdmin ? 'Edite qualquer dado, valor, status ou parecer administrativo.' : 'Atualize os dados do pedido e da cotação.')
      : 'O registro será vinculado automaticamente ao usuário autenticado.';

    window.UI.openModal({
      title: tituloModal,
      subtitle: subtituloModal,
      contentHtml: modalContent,
      saveLabel: isEdit ? 'Salvar Alterações' : 'Enviar Solicitação',
      maxWidth: 'max-w-xl',
      onSave: async () => {
        const form = document.getElementById('form-compra');
        if (!window.UI.validateForm(form)) return false;

        const formData = new FormData(form);
        const produto = String(formData.get('produto') || '').trim();
        const quantidade = Number(formData.get('quantidade'));
        if (produto.length < 3) {
          window.UI.toast({ title: 'Produto inválido', message: 'Descreva o produto com pelo menos 3 caracteres.', type: 'warning' });
          return false;
        }
        if (!Number.isInteger(quantidade) || quantidade < 1) {
          window.UI.toast({ title: 'Quantidade inválida', message: 'Informe um número inteiro maior que zero.', type: 'warning' });
          return false;
        }

        const payload = {
          produto,
          descricao: formData.get('descricao')?.trim() || null,
          quantidade,
          setor_id: formData.has('setor_id') ? (formData.get('setor_id') ? Number(formData.get('setor_id')) : null) : (item?.setor_id || null)
        };
        if (!ownRequestsOnly) {
          payload.fornecedor = String(formData.get('fornecedor') || '').trim() || null;
          payload.prazo_entrega = formData.get('prazo_entrega') || null;
        }
        if (isAdmin) {
          const valorVal = formData.get('valor_estimado');
          payload.valor_estimado = (valorVal !== null && valorVal !== '') ? Number(valorVal) : null;
          if (formData.get('status')) payload.status = formData.get('status');
          payload.justificativa = formData.get('justificativa')?.trim() || null;
        }

        // Com anexo, envia multipart; sem anexo, JSON
        const arquivo = document.getElementById('input-proposta-compra')?.files?.[0] || null;
        if (arquivo && arquivo.size > this.LIMITE_PROPOSTA_BYTES) {
          window.UI.toast({ title: 'Arquivo muito grande', message: 'A proposta deve ter no máximo 1,5 MB.', type: 'warning' });
          return false;
        }
        let corpo = payload;
        if (arquivo || formData.get('remover_proposta')) {
          corpo = new FormData();
          // Campos vazios seguem como texto vazio para que o backend limpe o valor (ex.: fornecedor)
          Object.entries(payload).forEach(([k, v]) => corpo.append(k, v === null || v === undefined ? '' : v));
          if (arquivo) corpo.append('proposta', arquivo);
          if (formData.get('remover_proposta')) corpo.append('remover_proposta', '1');
        }

        try {
          if (isEdit) {
            await window.API.updateCompra(editId, corpo);
            window.UI.toast({
              title: 'Solicitação Atualizada',
              message: isAdmin ? 'O pedido foi atualizado com sucesso com todos os parâmetros.' : 'Sua solicitação de compra foi atualizada com sucesso!'
            });
          } else {
            await window.API.createCompra(corpo);
            window.UI.toast({ title: 'Solicitação Enviada', message: 'Pedido registrado no fluxo de compras.' });
          }

          await this.render(container);
          return true;
        } catch (err) {
          window.UI.toast({
            title: 'Erro ao Salvar',
            message: err.message || 'Não foi possível salvar a alteração.',
            type: 'error'
          });
          return false;
        }
      }
    });

    if (window.lucide) {
      const modalEl = document.getElementById('hub-modal-container');
      if (modalEl) window.lucide.createIcons({ root: modalEl });
    }
  },

  // Mostra apenas as transições permitidas a partir do status atual
  _openStatusModal(container, id) {
    const item = this.items.find(i => Number(i.id) === Number(id));
    if (!item) return;
    const destinos = this.TRANSICOES[item.status] || [];
    if (!destinos.length) {
      window.UI.toast({ title: 'Status final', message: `O pedido #${id} está ${String(this.STATUS_ROTULOS[item.status] || item.status).toLowerCase()} e não muda mais de status.`, type: 'info' });
      return;
    }
    const descricoes = {
      em_cotacao: 'Buscar propostas de fornecedores antes de aprovar',
      aprovado: 'Liberar a compra para recebimento (entrada)',
      cancelado: 'Encerrar o pedido sem compra'
    };

    const modalContent = `
      <div class="space-y-4">
        <p class="text-xs text-slate-600 dark:text-slate-300">Pedido <strong class="text-slate-800 dark:text-white">#${item.id} • ${window.UI.escapeHtml(item.produto)}</strong></p>
        <p class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">Status atual: ${window.UI.renderBadge(item.status)}</p>
        <div class="space-y-2">
          ${destinos.map(st => `
            <label class="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <input type="radio" name="quick_status" value="${st}" class="mt-0.5 text-blue-600 focus:ring-blue-500">
              <span>
                <span class="block text-xs font-bold text-slate-800 dark:text-slate-100">${this.STATUS_ROTULOS[st]}</span>
                <span class="block text-[11px] text-slate-500 dark:text-slate-400">${descricoes[st] || ''}</span>
              </span>
            </label>
          `).join('')}
        </div>
        ${item.status === 'aprovado' ? '<p class="text-[11px] text-slate-500 dark:text-slate-400">"Entregue" é registrado pelo botão <strong>Dar entrada</strong>, que também atualiza o estoque.</p>' : ''}
      </div>
    `;

    window.UI.openModal({
      title: 'Atualizar Status da Compra',
      contentHtml: modalContent,
      saveLabel: 'Confirmar Status',
      maxWidth: 'max-w-sm',
      onSave: async () => {
        const checked = document.querySelector('input[name="quick_status"]:checked');
        if (!checked) {
          window.UI.toast({ title: 'Atenção', message: 'Selecione um status para continuar.', type: 'warning' });
          return false;
        }
        try {
          await window.API.updateStatusCompra(id, checked.value);
          window.UI.toast({ title: 'Status Atualizado', message: `Pedido #${id} agora está "${this.STATUS_ROTULOS[checked.value]}".`, type: 'success' });
          await this.render(container);
          return true;
        } catch (err) {
          console.error('Erro ao atualizar status da compra:', err);
          window.UI.toast({
            title: 'Erro ao Atualizar',
            message: err.message || 'Não foi possível alterar o status da compra.',
            type: 'error'
          });
          return false;
        }
      }
    });
  },

  // Entrada do pedido aprovado: escolhe o destino no estoque (vincular, criar ou não movimentar)
  async _registrarEntrada(container, id) {
    const item = this.items.find(i => Number(i.id) === Number(id));
    if (!item) return;
    const esc = (v) => window.UI.escapeHtml(v == null ? '' : String(v));
    const campo = 'w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500';

    let insumos = [];
    if (window.Auth.hasPermission('insumos.visualizar')) {
      try {
        const lista = await window.API.getInsumos();
        insumos = Array.isArray(lista) ? lista : [];
      } catch (err) {
        console.warn('Não foi possível carregar os insumos para vincular a entrada:', err);
      }
    }
    const nomeProduto = String(item.produto || '').trim().toLowerCase();
    const sugerido = insumos.find(i => String(i.nome || '').trim().toLowerCase() === nomeProduto);
    const destinoPadrao = sugerido ? 'vincular' : (insumos.length ? 'vincular' : 'criar');

    const opcao = (valor, titulo, descricao) => `
      <label class="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
        <input type="radio" name="destino_estoque" value="${valor}" ${destinoPadrao === valor ? 'checked' : ''} class="mt-0.5 text-emerald-600 focus:ring-emerald-500" ${valor === 'vincular' && !insumos.length ? 'disabled' : ''}>
        <span>
          <span class="block text-xs font-bold text-slate-800 dark:text-slate-100">${titulo}</span>
          <span class="block text-[11px] text-slate-500 dark:text-slate-400">${descricao}</span>
        </span>
      </label>`;

    const modalContent = `
      <div class="space-y-4" id="form-entrada-compra">
        <div class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          Pedido <strong>#${item.id} • ${esc(item.produto)}</strong> — quantidade recebida: <strong>${Number(item.quantidade || 1)}</strong>
        </div>
        <div class="space-y-2">
          ${opcao('vincular', 'Somar a um insumo existente', insumos.length ? 'O saldo do insumo escolhido aumenta e uma movimentação de ENTRADA é registrada.' : 'Nenhum insumo disponível para o seu perfil.')}
          ${opcao('criar', 'Cadastrar como novo insumo', 'Cria o insumo com o saldo recebido e registra a movimentação de ENTRADA.')}
          ${opcao('nenhum', 'Não movimentar estoque', 'Use para serviços ou bens que não entram no controle de insumos.')}
        </div>
        <div id="entrada-bloco-vincular" class="${destinoPadrao === 'vincular' ? '' : 'hidden'}">
          <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Insumo de destino *</label>
          <select id="entrada-insumo-id" class="${campo}">
            <option value="">Selecione o insumo...</option>
            ${insumos.map(i => `<option value="${i.id}" ${sugerido && Number(sugerido.id) === Number(i.id) ? 'selected' : ''}>${esc(i.nome)} (saldo: ${Number(i.quantidade || 0)} ${esc(i.unidade || 'unid')})</option>`).join('')}
          </select>
        </div>
        <div id="entrada-bloco-criar" class="${destinoPadrao === 'criar' ? '' : 'hidden'} grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-3">
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Nome do novo insumo *</label>
            <input id="entrada-novo-nome" type="text" value="${esc(item.produto)}" class="${campo}">
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Unidade</label>
            <input id="entrada-novo-unidade" type="text" value="unid" maxlength="30" class="${campo}">
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Estoque mínimo</label>
            <input id="entrada-novo-minimo" type="number" min="0" step="1" value="1" class="${campo}">
          </div>
        </div>
      </div>
    `;

    window.UI.openModal({
      title: 'Dar Entrada no Pedido',
      subtitle: 'Confirme o recebimento e o destino no estoque',
      contentHtml: modalContent,
      saveLabel: 'Registrar Entrada',
      maxWidth: 'max-w-lg',
      onSave: async () => {
        const destino = document.querySelector('input[name="destino_estoque"]:checked')?.value || 'nenhum';
        const dados = { destino_estoque: destino };
        if (destino === 'vincular') {
          const insumoId = document.getElementById('entrada-insumo-id')?.value;
          if (!insumoId) {
            window.UI.toast({ title: 'Selecione o insumo', message: 'Escolha o insumo que receberá a entrada.', type: 'warning' });
            return false;
          }
          dados.insumo_id = Number(insumoId);
        } else if (destino === 'criar') {
          const nome = String(document.getElementById('entrada-novo-nome')?.value || '').trim();
          if (nome.length < 2) {
            window.UI.toast({ title: 'Nome obrigatório', message: 'Informe o nome do novo insumo.', type: 'warning' });
            return false;
          }
          dados.novo_insumo_nome = nome;
          dados.novo_insumo_unidade = String(document.getElementById('entrada-novo-unidade')?.value || 'unid').trim() || 'unid';
          dados.novo_insumo_estoque_minimo = Math.max(0, parseInt(document.getElementById('entrada-novo-minimo')?.value, 10) || 0);
        }
        try {
          const res = await window.API.registrarEntradaCompra(id, dados);
          const movimentou = res && res.insumo_id;
          window.UI.toast({
            title: 'Entrada registrada',
            message: movimentou
              ? `Pedido #${id} entregue. Estoque atualizado (+${Number(item.quantidade || 0)}${res.nova_quantidade != null ? `; saldo atual: ${res.nova_quantidade}` : ''}).`
              : `Pedido #${id} entregue sem movimentação de estoque.`,
            type: 'success'
          });
          await this.render(container);
          return true;
        } catch (err) {
          window.UI.toast({ title: 'Não foi possível registrar', message: err.message || 'Falha ao registrar a entrada.', type: 'error' });
          return false;
        }
      }
    });

    // Alterna os blocos conforme o destino escolhido
    document.querySelectorAll('input[name="destino_estoque"]').forEach(radio => {
      radio.addEventListener('change', () => {
        const destino = document.querySelector('input[name="destino_estoque"]:checked')?.value;
        document.getElementById('entrada-bloco-vincular')?.classList.toggle('hidden', destino !== 'vincular');
        document.getElementById('entrada-bloco-criar')?.classList.toggle('hidden', destino !== 'criar');
      });
    });
  },

  async _baixarProposta(id) {
    const item = this.items.find(i => Number(i.id) === Number(id));
    try {
      await window.API.downloadPropostaCompra(id, item?.proposta_nome || `proposta_pedido_${id}.pdf`);
    } catch (err) {
      window.UI.toast({ title: 'Falha no download', message: err.message || 'Não foi possível baixar a proposta.', type: 'error' });
    }
  },

  _confirmDelete(container, id) {
    window.UI.confirmModal({
      title: 'Excluir Solicitação?',
      message: 'Tem certeza que deseja cancelar e excluir esta requisição de compra?',
      onConfirm: async () => {
        try {
          await window.API.deleteCompra(id);
        } catch (err) {
          window.UI.toast({ title: 'Não foi possível excluir', message: err?.message || 'Falha ao remover a solicitação.', type: 'error' });
          return;
        }
        window.UI.toast({ title: 'Pedido Removido', message: 'A solicitação foi excluída.', type: 'warning' });
        try { await this.render(container); } catch (_) { }
      }
    });
  }
};

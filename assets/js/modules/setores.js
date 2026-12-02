/**
 * HUB ES+ - Módulo: Gestão de Setores
 * Tabela: setores (id, nome, descricao, deleted_at)
 * Permissões: setores.visualizar (lista), setores.criar, setores.editar, setores.excluir (soft delete).
 * O backend impede nomes duplicados entre setores ativos e a remoção de setores com usuários ativos.
 */

window.SetoresModule = {
  items: [],
  searchTerm: '',

  async render(container) {
    container.innerHTML = window.UI.renderTableSkeleton(5, 4);
    try {
      window.API.clearCache?.('/setores');
      const setores = await window.API.getSetores();
      this.items = Array.isArray(setores) ? setores : [];
      this._renderView(container);
    } catch (err) {
      console.error('[SETORES] Erro ao carregar:', err);
      container.innerHTML = window.UI.renderEmptyState({
        title: 'Erro ao carregar setores',
        description: err.message || 'Falha de comunicação com o servidor.',
        actionLabel: 'Tentar novamente',
        onActionClick: () => this.render(container)
      });
    }
  },

  _renderView(container) {
    const esc = (v) => window.UI.escapeHtml(v == null ? '' : String(v));
    const podeCriar = window.Auth.hasPermission('setores.criar');
    const podeEditar = window.Auth.hasPermission('setores.editar');
    const podeExcluir = window.Auth.hasPermission('setores.excluir');
    const termo = this.searchTerm.toLowerCase().trim();
    const filtrados = this.items.filter(s => !termo ||
      String(s.nome || '').toLowerCase().includes(termo) ||
      String(s.descricao || '').toLowerCase().includes(termo));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 tracking-wide uppercase">Governança</span>
              <span class="text-xs text-slate-400">• ${this.items.length} setores ativos</span>
            </div>
            <h1 class="text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-1">Gestão de Setores</h1>
            <p class="text-xs text-slate-500 dark:text-slate-400 font-medium">Estrutura organizacional usada em usuários, compras, documentos e agenda.</p>
          </div>
          ${podeCriar ? `<button id="btn-novo-setor" class="btn-primary"><i data-lucide="plus-circle" class="w-4 h-4"></i> Novo Setor</button>` : ''}
        </div>

        <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm">
          <div class="relative w-full lg:w-80">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
            <input id="input-busca-setor" type="text" value="${esc(this.searchTerm)}" placeholder="Buscar setor..."
              class="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
          </div>
        </div>

        ${filtrados.length === 0 ? window.UI.renderEmptyState({
          title: 'Nenhum setor encontrado',
          description: termo ? 'Nenhum setor corresponde à busca.' : 'Cadastre o primeiro setor da estrutura.',
          actionLabel: podeCriar ? 'Novo Setor' : null,
          onActionClick: podeCriar ? () => this._abrirFormulario(container) : null
        }) : `
          <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
            <div class="overflow-x-auto hub-scrollbar">
              <table class="w-full min-w-[620px] text-left text-xs">
                <thead class="bg-slate-50/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th class="px-6 py-3.5">ID</th>
                    <th class="px-6 py-3.5">Setor</th>
                    <th class="px-6 py-3.5">Usuários ativos</th>
                    <th class="px-6 py-3.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                  ${filtrados.map(s => `
                    <tr class="hub-table-row">
                      <td class="px-6 py-4 font-mono font-medium text-slate-400">#${Number(s.id)}</td>
                      <td class="px-6 py-4">
                        <span class="block font-semibold text-slate-800 dark:text-slate-100">${esc(s.nome)}</span>
                        ${s.descricao ? `<span class="block text-[11px] text-slate-500 dark:text-slate-400">${esc(s.descricao)}</span>` : ''}
                      </td>
                      <td class="px-6 py-4 text-slate-600 dark:text-slate-300">${s.total_usuarios != null ? Number(s.total_usuarios) : '—'}</td>
                      <td class="px-6 py-4 text-right whitespace-nowrap">
                        <div class="flex items-center justify-end gap-1.5">
                          ${podeEditar ? `<button type="button" onclick="window.SetoresModule._abrirFormulario(document.getElementById('main-content'), ${Number(s.id)})" class="btn-action-table action-edit" title="Editar setor"><i data-lucide="edit-3" class="w-4 h-4"></i></button>` : ''}
                          ${podeExcluir ? `<button type="button" onclick="window.SetoresModule._confirmarRemocao(document.getElementById('main-content'), ${Number(s.id)})" class="btn-action-table action-delete" title="Remover setor"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `}
      </div>
    `;

    if (window.lucide) window.lucide.createIcons({ root: container });

    container.querySelector('#input-busca-setor')?.addEventListener('input', (e) => {
      this.searchTerm = e.target.value;
      this._renderView(container);
      const campo = container.querySelector('#input-busca-setor');
      if (campo) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }
    });
    container.querySelector('#btn-novo-setor')?.addEventListener('click', () => this._abrirFormulario(container));
  },

  _abrirFormulario(container, id = null) {
    const setor = id ? this.items.find(s => Number(s.id) === Number(id)) : null;
    const esc = (v) => window.UI.escapeHtml(v == null ? '' : String(v));
    const campo = 'w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';

    window.UI.openModal({
      title: setor ? 'Editar Setor' : 'Novo Setor',
      subtitle: 'Estrutura organizacional do HUB ES+',
      contentHtml: `
        <form id="form-setor" class="space-y-4" onsubmit="return false;">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Nome do Setor *</label>
            <input type="text" name="nome" required minlength="2" maxlength="150" value="${esc(setor?.nome || '')}" placeholder="Ex: Comunicação e Eventos" class="${campo}">
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Descrição</label>
            <textarea name="descricao" rows="2" placeholder="Atribuições do setor (opcional)" class="${campo}">${esc(setor?.descricao || '')}</textarea>
          </div>
        </form>
      `,
      saveLabel: setor ? 'Salvar Alterações' : 'Cadastrar Setor',
      maxWidth: 'max-w-md',
      onSave: async () => {
        const form = document.getElementById('form-setor');
        if (!window.UI.validateForm(form)) return false;
        const dados = new FormData(form);
        const nome = String(dados.get('nome') || '').trim();
        if (nome.length < 2) {
          window.UI.toast({ title: 'Nome inválido', message: 'O nome do setor deve ter pelo menos 2 caracteres.', type: 'warning' });
          return false;
        }
        const payload = { nome, descricao: String(dados.get('descricao') || '').trim() || null };
        try {
          if (setor) {
            await window.API.updateSetor(setor.id, payload);
            window.UI.toast({ title: 'Setor atualizado', message: `"${nome}" salvo com sucesso.`, type: 'success' });
          } else {
            await window.API.createSetor(payload);
            window.UI.toast({ title: 'Setor criado', message: `"${nome}" adicionado à estrutura.`, type: 'success' });
          }
          await this.render(container);
          return true;
        } catch (err) {
          window.UI.toast({ title: 'Não foi possível salvar', message: err.message || 'Falha ao salvar o setor.', type: 'error' });
          return false;
        }
      }
    });
  },

  _confirmarRemocao(container, id) {
    const setor = this.items.find(s => Number(s.id) === Number(id));
    if (!setor) return;
    window.UI.confirmModal({
      title: 'Remover setor?',
      message: `O setor "${setor.nome}" deixará de aparecer nas listas. Setores com usuários ativos não podem ser removidos.`,
      isDanger: true,
      confirmText: 'Sim, remover',
      onConfirm: async () => {
        try {
          await window.API.deleteSetor(id);
          window.UI.toast({ title: 'Setor removido', message: `"${setor.nome}" foi removido.`, type: 'warning' });
          await this.render(container);
        } catch (err) {
          window.UI.toast({ title: 'Não foi possível remover', message: err.message || 'Falha ao remover o setor.', type: 'error' });
        }
      }
    });
  }
};

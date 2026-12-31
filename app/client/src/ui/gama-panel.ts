// Gaveta/Modal da fila de leads e dossiês clicáveis do Escritório Gama (desktop para Lucas e tela cheia mobile para Nicole).
import {
  GAMA_NICHE_LABELS,
  GAMA_PACKAGES,
  GAMA_PAYMENT_TERMS,
  type DossierClassification,
  type GamaLead,
  type ManualPreviewStatus,
  type MessageDraftKind,
} from '../../../shared/gama-types';
import type { GamaStore } from '../net/gama-store';
import { h, setHidden } from './dom';
import type { GamaFilter } from './gama-bar';

type DetailTab = 'decisao' | 'briefing' | 'previa' | 'proposta' | 'mensagens';

const CLASS_META: Readonly<Record<DossierClassification, { label: string; cls: string }>> = {
  chamar_agora: { label: 'Chamar agora', cls: 'is-now' },
  preparar_antes: { label: 'Preparar antes', cls: 'is-prep' },
  esperar: { label: 'Esperar', cls: 'is-wait' },
  nao_vale_a_pena: { label: 'Não vale a pena', cls: 'is-skip' },
};

const DRAFT_LABELS: Readonly<Record<MessageDraftKind, string>> = {
  permissao: 'Pedido de permissão',
  abordagem_direta: 'Abordagem direta',
  follow_up: 'Follow-up',
};

const PREVIEW_LABELS: Readonly<Record<ManualPreviewStatus, string>> = {
  nao_iniciada: 'Não iniciada',
  em_producao: 'Em produção',
  pronta: 'Pronta',
  ajustando: 'Ajustando',
};

async function copyText(text: string, btn: HTMLButtonElement): Promise<void> {
  const prev = btn.textContent;
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    // Fallback para mobile em rede local / Tailscale sem HTTPS (onde clipboard API é bloqueada).
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch {
      ok = false;
    }
  }
  btn.textContent = ok ? 'Copiado!' : 'Falhou ao copiar';
  setTimeout(() => {
    btn.textContent = prev;
  }, 1500);
}

export class GamaPanel {
  readonly el: HTMLElement;
  private open = false;
  private filter: GamaFilter = 'pendente';
  private cityFilter = '';
  private nicheFilter = '';
  private selectedLeadId: string | null = null;
  private detailTab: DetailTab = 'decisao';
  private banner: { kind: 'error' | 'ok'; text: string } | null = null;
  private body: HTMLElement;
  private titleEl: HTMLElement;

  constructor(private readonly store: GamaStore) {
    this.titleEl = h('h2', { class: 'gama-panel__title', text: 'Fila & Dossiês' });
    const closeBtn = h('button', {
      class: 'gama-panel__close',
      type: 'button',
      text: '×',
      attrs: { 'aria-label': 'Fechar painel de dossiês' },
      on: { click: () => this.close() },
    });
    const header = h('header', { class: 'gama-panel__head' }, this.titleEl, closeBtn);
    this.body = h('div', { class: 'gama-panel__body' });
    this.el = h('aside', { class: 'gama-panel', hidden: true, role: 'dialog', attrs: { 'aria-label': 'Dossiês do Escritório Gama' } }, header, this.body);
  }

  openWithFilter(filter: GamaFilter): void {
    this.filter = filter;
    this.selectedLeadId = null;
    this.banner = null;
    this.open = true;
    setHidden(this.el, false);
    void this.store.refresh();
    this.render();
  }

  openForDossiers(_deskOwner: 'lucas' | 'nicole'): void {
    const pending = this.store.pendingLeads();
    this.filter = 'pendente';
    this.selectedLeadId = pending.length === 1 ? pending[0].id : null;
    this.detailTab = 'decisao';
    this.banner = null;
    this.open = true;
    setHidden(this.el, false);
    void this.store.refresh();
    this.render();
  }

  openLead(leadId: string): void {
    this.selectedLeadId = leadId;
    this.detailTab = 'decisao';
    this.banner = null;
    this.open = true;
    setHidden(this.el, false);
    void this.store.refresh();
    this.render();
  }

  close(): void {
    this.open = false;
    setHidden(this.el, true);
  }

  isOpen(): boolean {
    return this.open;
  }

  render(): void {
    if (!this.open) return;
    this.body.replaceChildren();
    if (this.banner) {
      this.body.append(h('div', { class: `gama-banner is-${this.banner.kind}`, text: this.banner.text }));
    }

    if (this.selectedLeadId) {
      const lead = this.store.getLead(this.selectedLeadId);
      if (lead) {
        this.titleEl.textContent = lead.businessName;
        this.renderDetail(lead);
        return;
      }
      this.selectedLeadId = null;
    }

    this.titleEl.textContent = 'Fila & Dossiês';
    this.renderList();
  }

  private filteredLeads(): GamaLead[] {
    let list = this.store.leads;
    if (this.filter === 'pendente') list = list.filter((l) => l.dossier?.status === 'pendente');
    else if (this.filter === 'lucas') list = list.filter((l) => l.dossier?.status === 'assumido' && l.dossier.owner === 'lucas');
    else if (this.filter === 'nicole') list = list.filter((l) => l.dossier?.status === 'assumido' && l.dossier.owner === 'nicole');
    else if (this.filter === 'followup') list = this.store.overdueFollowUps();

    if (this.cityFilter) list = list.filter((l) => l.city === this.cityFilter);
    if (this.nicheFilter) list = list.filter((l) => l.niche === this.nicheFilter);
    return list;
  }

  private renderList(): void {
    const tabs: ReadonlyArray<readonly [GamaFilter, string]> = [
      ['pendente', 'Pendentes'],
      ['lucas', 'Lucas'],
      ['nicole', 'Nicole'],
      ['followup', 'Follow-ups'],
      ['todos', 'Todos'],
    ];
    const tabBar = h('div', { class: 'gama-tabs' });
    for (const [id, label] of tabs) {
      tabBar.append(
        h('button', {
          class: `gama-tab${this.filter === id ? ' is-active' : ''}`,
          type: 'button',
          text: label,
          on: {
            click: () => {
              this.filter = id;
              this.banner = null;
              this.render();
            },
          },
        }),
      );
    }

    const cities = [...new Set(this.store.leads.map((l) => l.city))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const citySel = h('select', { class: 'gama-select', attrs: { 'aria-label': 'Filtrar por cidade' } }) as HTMLSelectElement;
    citySel.append(h('option', { attrs: { value: '' }, text: 'Todas as cidades' }));
    for (const c of cities) {
      const opt = h('option', { attrs: { value: c }, text: c }) as HTMLOptionElement;
      if (c === this.cityFilter) opt.selected = true;
      citySel.append(opt);
    }
    citySel.addEventListener('change', () => {
      this.cityFilter = citySel.value;
      this.render();
    });

    const nicheSel = h('select', { class: 'gama-select', attrs: { 'aria-label': 'Filtrar por nicho' } }) as HTMLSelectElement;
    nicheSel.append(h('option', { attrs: { value: '' }, text: 'Todos os nichos' }));
    for (const [k, label] of Object.entries(GAMA_NICHE_LABELS)) {
      const opt = h('option', { attrs: { value: k }, text: label }) as HTMLOptionElement;
      if (k === this.nicheFilter) opt.selected = true;
      nicheSel.append(opt);
    }
    nicheSel.addEventListener('change', () => {
      this.nicheFilter = nicheSel.value;
      this.render();
    });

    this.body.append(tabBar, h('div', { class: 'gama-filters' }, citySel, nicheSel));

    const leads = this.filteredLeads();
    if (!leads.length) {
      this.body.append(h('p', { class: 'gama-empty', text: 'Nenhum lead ou dossiê neste filtro.' }));
      return;
    }

    const listEl = h('div', { class: 'gama-lead-list' });
    for (const lead of leads) {
      const cls = lead.decision ? CLASS_META[lead.decision.classification] : null;
      const ownerText =
        lead.dossier?.status === 'assumido' && lead.dossier.owner
          ? `Responsável: ${lead.dossier.owner === 'lucas' ? 'Lucas' : 'Nicole'}`
          : lead.dossier?.status === 'pendente'
            ? 'Aguardando decisão'
            : `Etapa: ${lead.stage}`;

      const card = h(
        'button',
        {
          class: 'gama-lead-card',
          type: 'button',
          on: {
            click: () => {
              this.selectedLeadId = lead.id;
              this.detailTab = 'decisao';
              this.banner = null;
              this.render();
            },
          },
        },
        h(
          'div',
          { class: 'gama-lead-card__top' },
          h('strong', { text: lead.businessName }),
          cls ? h('span', { class: `gama-badge ${cls.cls}`, text: cls.label }) : h('span', { class: 'gama-badge', text: lead.stage }),
        ),
        h('div', { class: 'gama-lead-card__meta', text: `${GAMA_NICHE_LABELS[lead.niche]} · ${lead.city}` }),
        h('div', { class: 'gama-lead-card__owner', text: ownerText }),
      );
      listEl.append(card);
    }
    this.body.append(listEl);
  }

  private renderDetail(lead: GamaLead): void {
    const backBtn = h('button', {
      class: 'gama-link-btn',
      type: 'button',
      text: '← Voltar para a fila',
      on: {
        click: () => {
          this.selectedLeadId = null;
          this.banner = null;
          this.render();
        },
      },
    });
    const cls = lead.decision ? CLASS_META[lead.decision.classification] : null;
    const ownerLabel =
      lead.dossier?.status === 'assumido' && lead.dossier.owner
        ? `Assumido por ${lead.dossier.owner === 'lucas' ? 'Lucas' : 'Nicole'}`
        : lead.dossier?.status === 'pendente'
          ? 'Pendente (aguardando Lucas ou Nicole)'
          : lead.dossier?.status
            ? `Status: ${lead.dossier.status}`
            : `Etapa: ${lead.stage}`;

    this.body.append(
      backBtn,
      h(
        'div',
        { class: 'gama-detail-head' },
        h('div', { class: 'gama-detail-meta', text: `${GAMA_NICHE_LABELS[lead.niche]} · ${lead.city}` }),
        h('div', { class: 'gama-detail-badges' }, cls ? h('span', { class: `gama-badge ${cls.cls}`, text: cls.label }) : '', h('span', { class: 'gama-badge', text: ownerLabel })),
      ),
    );

    // Ações humanas do dossiê
    if (lead.dossier) {
      const canClaim = lead.dossier.status === 'pendente' && !lead.dossier.owner;
      const opName = this.store.operator === 'lucas' ? 'Lucas' : 'Nicole';
      const claimBtn = h('button', {
        class: 'gama-btn gama-btn--primary',
        type: 'button',
        text: canClaim ? `Eu assumo (${opName})` : ownerLabel,
        on: {
          click: async () => {
            const res = await this.store.claim(lead.id);
            this.banner = res.ok
              ? { kind: 'ok', text: `Você assumiu ${lead.businessName}!` }
              : { kind: 'error', text: res.conflict ? `Conflito (409): ${res.error}` : res.error };
            this.render();
          },
        },
      }) as HTMLButtonElement;
      claimBtn.disabled = !canClaim;
      const snoozeBtn = h('button', {
        class: 'gama-btn',
        type: 'button',
        text: 'Adiar (+24h)',
        on: {
          click: async () => {
            const res = await this.store.snooze(lead.id, Date.now() + 86_400_000);
            this.banner = res.ok ? { kind: 'ok', text: 'Dossiê adiado por 24h.' } : { kind: 'error', text: res.error };
            this.render();
          },
        },
      });
      const discardBtn = h('button', {
        class: 'gama-btn gama-btn--danger',
        type: 'button',
        text: 'Descartar',
        on: {
          click: async () => {
            const reason = window.prompt('Motivo do descarte (opcional):') ?? undefined;
            const res = await this.store.discard(lead.id, reason);
            this.banner = res.ok ? { kind: 'ok', text: 'Dossiê descartado.' } : { kind: 'error', text: res.error };
            this.render();
          },
        },
      });
      this.body.append(h('div', { class: 'gama-actions' }, claimBtn, snoozeBtn, discardBtn));
    }

    // Abas internas
    const tabs: ReadonlyArray<readonly [DetailTab, string]> = [
      ['decisao', 'Decisão'],
      ['briefing', 'Briefing'],
      ['previa', 'Prévia'],
      ['proposta', 'Proposta'],
      ['mensagens', 'Mensagens'],
    ];
    const tabBar = h('div', { class: 'gama-tabs' });
    for (const [id, label] of tabs) {
      tabBar.append(
        h('button', {
          class: `gama-tab${this.detailTab === id ? ' is-active' : ''}`,
          type: 'button',
          text: label,
          on: {
            click: () => {
              this.detailTab = id;
              this.render();
            },
          },
        }),
      );
    }
    this.body.append(tabBar);

    const content = h('div', { class: 'gama-tab-content' });
    if (this.detailTab === 'decisao') this.renderDecisionTab(content, lead);
    else if (this.detailTab === 'briefing') this.renderBriefingTab(content, lead);
    else if (this.detailTab === 'previa') this.renderPreviewTab(content, lead);
    else if (this.detailTab === 'proposta') this.renderProposalTab(content, lead);
    else this.renderMessagesTab(content, lead);
    this.body.append(content);
  }

  private kv(label: string, value: string | undefined): HTMLElement {
    return h('div', { class: 'gama-kv' }, h('span', { class: 'gama-kv__k', text: label }), h('span', { class: 'gama-kv__v', text: value || 'a confirmar' }));
  }

  private listBlock(title: string, items: readonly string[] | undefined): HTMLElement {
    const ul = h('ul', { class: 'gama-ul' });
    if (!items?.length) ul.append(h('li', { text: 'a confirmar' }));
    else for (const it of items) ul.append(h('li', { text: it }));
    return h('section', { class: 'gama-sec' }, h('h3', { text: title }), ul);
  }

  private renderDecisionTab(out: HTMLElement, lead: GamaLead): void {
    const d = lead.decision;
    if (!d) {
      out.append(h('p', { class: 'gama-empty', text: 'Decisão final do Analista ainda não registrada.' }));
      return;
    }
    const pkg = GAMA_PACKAGES[d.suggestedPackage];
    out.append(
      this.kv('Motivo da decisão', d.reason),
      this.kv('Pacote sugerido', `${pkg.name} — R$ ${pkg.priceBRL}`),
      this.kv('Melhor canal', d.bestChannel),
      this.kv('Ângulo de abordagem', d.approachAngle),
      this.kv('Mensagem recomendada', d.recommendedMessage),
      this.kv('Trava principal', d.mainBlocker ?? 'Nenhuma registrada'),
      this.kv('Próxima ação', d.nextAction),
      this.listBlock('Dados que ainda faltam', d.missingData),
    );
  }

  private renderBriefingTab(out: HTMLElement, lead: GamaLead): void {
    const b = lead.briefing;
    if (!b) {
      out.append(h('p', { class: 'gama-empty', text: 'Briefing ainda não concluído.' }));
      return;
    }
    out.append(
      this.kv('Público atendido', b.targetAudience),
      this.kv('Endereço', b.address),
      this.kv('Horários', b.hours),
      this.kv('Presença digital', b.digitalPresence),
      this.kv('WhatsApp', b.contacts.whatsapp),
      this.kv('Instagram', b.contacts.instagram),
      this.kv('Telefone', b.contacts.phone),
      this.listBlock('Dados confirmados', b.confirmedData),
      this.listBlock('Dados a confirmar', b.toConfirmData),
      this.listBlock('Serviços e diferenciais', b.servicesAndDifferentials),
      this.listBlock('Fontes', b.sources),
      this.listBlock('Travas ou riscos', b.blockersOrRisks),
    );
  }

  private renderPreviewTab(out: HTMLElement, lead: GamaLead): void {
    const urlInput = h('input', {
      class: 'gama-input',
      type: 'url',
      attrs: { placeholder: 'https://...', value: lead.preview.url ?? '' },
    }) as HTMLInputElement;
    const statusSel = h('select', { class: 'gama-select' }) as HTMLSelectElement;
    for (const [k, label] of Object.entries(PREVIEW_LABELS)) {
      const opt = h('option', { attrs: { value: k }, text: label }) as HTMLOptionElement;
      if (k === lead.preview.status) opt.selected = true;
      statusSel.append(opt);
    }
    const notesEl = h('textarea', {
      class: 'gama-textarea',
      attrs: { rows: '3', placeholder: 'Observações sobre a prévia manual...' },
    }) as HTMLTextAreaElement;
    notesEl.value = lead.preview.notes ?? '';

    const saveBtn = h('button', {
      class: 'gama-btn gama-btn--primary',
      type: 'button',
      text: 'Salvar prévia manual',
      on: {
        click: async () => {
          const res = await this.store.updatePreview(lead.id, {
            url: urlInput.value.trim(),
            status: statusSel.value as ManualPreviewStatus,
            notes: notesEl.value.trim(),
          });
          this.banner = res.ok ? { kind: 'ok', text: 'Prévia manual salva.' } : { kind: 'error', text: res.error };
          this.render();
        },
      },
    });

    out.append(
      h('p', { class: 'gama-note', text: 'Lucas cria as prévias manualmente fora do sistema. Registre o link e o status abaixo.' }),
      h('label', { class: 'gama-field' }, h('span', { text: 'Link da prévia' }), urlInput),
      h('label', { class: 'gama-field' }, h('span', { text: 'Status da prévia' }), statusSel),
      h('label', { class: 'gama-field' }, h('span', { text: 'Observações' }), notesEl),
      h('div', { class: 'gama-actions' }, saveBtn),
    );
    if (lead.preview.url) {
      out.append(
        h('a', {
          class: 'gama-link-btn',
          text: 'Abrir prévia em nova aba ↗',
          attrs: { href: lead.preview.url, target: '_blank', rel: 'noopener noreferrer' },
        }),
      );
    }
  }

  private renderProposalTab(out: HTMLElement, lead: GamaLead): void {
    const p = lead.proposal;
    const dncCheck = h('input', { type: 'checkbox' }) as HTMLInputElement;
    dncCheck.checked = lead.doNotContact;
    dncCheck.addEventListener('change', async () => {
      const res = await this.store.setDoNotContact(lead.id, dncCheck.checked);
      this.banner = res.ok
        ? { kind: 'ok', text: dncCheck.checked ? 'Lead marcado como NÃO CONTATAR.' : 'Flag de não contatar removida.' }
        : { kind: 'error', text: res.error };
      this.render();
    });

    out.append(
      h('p', { class: 'gama-note', text: `Pacotes: LP Essencial R$ 300 · LP Completa R$ 400 · Site R$ 500. ${GAMA_PAYMENT_TERMS}` }),
      h('label', { class: 'gama-check' }, dncCheck, h('span', { text: 'Não contatar este cliente' })),
    );

    if (!p) {
      out.append(h('p', { class: 'gama-empty', text: 'Proposta ainda não preparada.' }));
    } else {
      const copyBtn = h('button', {
        class: 'gama-btn',
        type: 'button',
        text: 'Copiar proposta',
        on: { click: () => void copyText(p.bodyText, copyBtn) },
      }) as HTMLButtonElement;
      out.append(
        this.kv('Pacote', `${GAMA_PACKAGES[p.packageId].name} — R$ ${p.priceBRL}`),
        this.kv('Escopo', p.scope),
        this.kv('Condições', p.paymentTerms),
        this.kv('Prévia', p.previewUrl),
        h('pre', { class: 'gama-pre', text: p.bodyText }),
        copyBtn,
      );
    }

    const hist = h('ul', { class: 'gama-ul' });
    for (const item of [...lead.history].reverse().slice(0, 12)) {
      hist.append(h('li', { text: `${new Date(item.at).toLocaleString('pt-BR')} · ${item.actor}: ${item.detail ?? item.action}` }));
    }
    out.append(h('section', { class: 'gama-sec' }, h('h3', { text: 'Histórico recente' }), hist));
  }

  private renderMessagesTab(out: HTMLElement, lead: GamaLead): void {
    out.append(h('p', { class: 'gama-note', text: 'Nenhuma mensagem é enviada automaticamente. Copie o texto e envie manualmente.' }));
    if (!lead.messages.length) {
      out.append(h('p', { class: 'gama-empty', text: 'Nenhum rascunho de mensagem disponível ainda.' }));
      return;
    }
    for (const m of lead.messages) {
      const copyBtn = h('button', {
        class: 'gama-btn',
        type: 'button',
        text: 'Copiar texto',
        on: { click: () => void copyText(m.text, copyBtn) },
      }) as HTMLButtonElement;
      const sent = m.status === 'enviada_manualmente';
      const markBtn = h('button', {
        class: 'gama-btn gama-btn--primary',
        type: 'button',
        text: sent ? `Enviada por ${m.sentBy === 'nicole' ? 'Nicole' : 'Lucas'}` : 'Marcar como enviada manualmente',
        on: {
          click: async () => {
            const res = await this.store.markMessageSent(lead.id, m.id);
            this.banner = res.ok ? { kind: 'ok', text: 'Mensagem registrada como enviada manualmente.' } : { kind: 'error', text: res.error };
            this.render();
          },
        },
      }) as HTMLButtonElement;
      markBtn.disabled = sent;
      out.append(
        h(
          'section',
          { class: 'gama-draft' },
          h('div', { class: 'gama-draft__head' }, h('strong', { text: DRAFT_LABELS[m.kind] }), h('span', { class: 'gama-badge', text: m.channel })),
          h('pre', { class: 'gama-pre', text: m.text }),
          h('div', { class: 'gama-actions' }, copyBtn, markBtn),
        ),
      );
    }
  }
}

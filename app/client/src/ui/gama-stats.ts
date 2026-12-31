// Popover de estatísticas operacionais reais do Escritório da Gama (substitui o "Meu dia" legado).
import { GAMA_MAX_PENDING_DOSSIERS } from '../../../shared/gama-types';
import type { GamaStore } from '../net/gama-store';
import type { GamaFilter } from './gama-bar';
import { h, iconButton, setText } from './dom';
import { ICONS } from './icons';

const STATS_ICON = `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="2" y="9" width="2.5" height="5" rx="0.5"/><rect x="6.75" y="5" width="2.5" height="9" rx="0.5"/><rect x="11.5" y="2" width="2.5" height="12" rx="0.5"/></svg>`;

export class GamaStatsPopover {
  readonly button: HTMLButtonElement;
  readonly el: HTMLElement;

  private totalVal: HTMLElement;
  private triadosVal: HTMLElement;
  private pendentesVal: HTMLElement;
  private lucasVal: HTMLElement;
  private nicoleVal: HTMLElement;
  private descartadosVal: HTMLElement;
  private followupsVal: HTMLElement;
  private gateText: HTMLElement;

  constructor(
    private readonly store: GamaStore,
    private readonly onOpenFilter: (filter: GamaFilter) => void,
  ) {
    this.button = iconButton(STATS_ICON, 'Estatísticas da Gama', () => this.toggle(), 'ui-btn-gama-stats');
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');

    const mkCard = (label: string) => {
      const val = h('strong', { class: 'gama-stat__val', text: '0' });
      const card = h('div', { class: 'gama-stat' }, h('span', { class: 'gama-stat__lbl', text: label }), val);
      return { card, val };
    };

    const total = mkCard('Leads buscados');
    const triados = mkCard('Triados');
    const pendentes = mkCard('Dossiês pendentes');
    const lucas = mkCard('Assumidos · Lucas');
    const nicole = mkCard('Assumidos · Nicole');
    const descartados = mkCard('Descartados');
    const followups = mkCard('Follow-ups vencidos');

    this.totalVal = total.val;
    this.triadosVal = triados.val;
    this.pendentesVal = pendentes.val;
    this.lucasVal = lucas.val;
    this.nicoleVal = nicole.val;
    this.descartadosVal = descartados.val;
    this.followupsVal = followups.val;
    this.gateText = h('span', { class: 'gama-stats-pop__gate', text: 'Carregando status da busca…' });

    const close = iconButton(ICONS.close, 'Fechar estatísticas', () => this.hide(), 'ui-icon-btn--sm');
    const openQueueBtn = h('button', {
      class: 'gama-btn gama-btn--primary',
      type: 'button',
      text: 'Abrir Fila & Dossiês',
      on: {
        click: () => {
          this.hide();
          this.onOpenFilter('pendente');
        },
      },
    });

    this.el = h(
      'div',
      {
        class: 'ui-popover gama-stats-pop',
        role: 'dialog',
        tabIndex: -1,
        attrs: { 'aria-label': 'Estatísticas da Gama', popover: 'auto' },
      },
      h('div', { class: 'ui-popover__head' }, h('h2', { text: 'Estatísticas da Gama' }), close),
      this.gateText,
      h(
        'div',
        { class: 'gama-stats-grid' },
        total.card,
        triados.card,
        pendentes.card,
        lucas.card,
        nicole.card,
        descartados.card,
        followups.card,
      ),
      h('div', { class: 'gama-stats-pop__foot' }, openQueueBtn),
    );

    this.el.addEventListener('toggle', () => {
      this.button.setAttribute('aria-expanded', String(this.isOpen));
      if (this.isOpen) this.render();
    });
    this.render();
  }

  get isOpen(): boolean {
    try {
      return this.el.matches(':popover-open');
    } catch {
      return this.el.classList.contains('is-open');
    }
  }

  toggle(): void {
    if (this.isOpen) return this.hide();
    const r = this.button.getBoundingClientRect();
    this.el.style.top = `${Math.round(r.bottom + 8)}px`;
    this.el.style.right = `${Math.max(8, Math.round(innerWidth - r.right - 4))}px`;
    if (typeof this.el.showPopover === 'function') this.el.showPopover();
    else this.el.classList.add('is-open');
    this.button.setAttribute('aria-expanded', 'true');
    this.render();
    this.el.focus();
  }

  hide(): void {
    if (typeof this.el.hidePopover === 'function' && this.isOpen) this.el.hidePopover();
    this.el.classList.remove('is-open');
    this.button.setAttribute('aria-expanded', 'false');
  }

  render(): void {
    const leads = this.store.leads;
    const triados = leads.filter((l) => l.stage !== 'busca' || !!l.triage).length;
    const pendentes = this.store.pendingLeads().length;
    const lucas = this.store.ownedBy('lucas').length;
    const nicole = this.store.ownedBy('nicole').length;
    const descartados = leads.filter(
      (l) => l.decision?.classification === 'nao_vale_a_pena' || l.dossier?.status === 'descartado',
    ).length;
    const followups = this.store.overdueFollowUps().length;

    const gate = this.store.gate;
    const max = gate?.maxDossiers ?? GAMA_MAX_PENDING_DOSSIERS;
    setText(this.totalVal, String(leads.length));
    setText(this.triadosVal, String(triados));
    setText(this.pendentesVal, `${pendentes}/${max}`);
    setText(this.lucasVal, String(lucas));
    setText(this.nicoleVal, String(nicole));
    setText(this.descartadosVal, String(descartados));
    setText(this.followupsVal, String(followups));

    if (!gate) {
      setText(this.gateText, 'Aguardando status da busca…');
      this.gateText.className = 'gama-stats-pop__gate';
    } else if (this.store.simulator) {
      if (gate.reason === 'queue_limit') {
        setText(this.gateText, `Simulador · Busca pausada (${gate.pendingDossiers}/${max})`);
        this.gateText.className = 'gama-stats-pop__gate is-limit';
      } else {
        setText(this.gateText, 'Simulador ativo · Dados locais de teste');
        this.gateText.className = 'gama-stats-pop__gate is-on';
      }
    } else if (gate.canSearch) {
      setText(this.gateText, 'Busca ativa · seg–sex 8h–17h (America/Sao_Paulo)');
      this.gateText.className = 'gama-stats-pop__gate is-on';
    } else if (gate.reason === 'queue_limit') {
      setText(this.gateText, `Busca pausada: fila cheia (${gate.pendingDossiers}/${max})`);
      this.gateText.className = 'gama-stats-pop__gate is-limit';
    } else {
      setText(this.gateText, 'Fora da janela comercial (seg–sex 8h–17h)');
      this.gateText.className = 'gama-stats-pop__gate is-off';
    }
  }
}

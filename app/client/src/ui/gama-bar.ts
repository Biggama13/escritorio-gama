// Barra operacional compacta do Escritório Gama: seletor Lucas/Nicole, status da busca e contadores clicáveis.
import { GAMA_MAX_PENDING_DOSSIERS, type GamaOperator } from '../../../shared/gama-types';
import type { GamaStore } from '../net/gama-store';
import { h, setText } from './dom';

export type GamaFilter = 'pendente' | 'lucas' | 'nicole' | 'followup' | 'todos';

export class GamaBar {
  readonly el: HTMLElement;
  private lucasBtn: HTMLButtonElement;
  private nicoleBtn: HTMLButtonElement;
  private gatePill: HTMLElement;
  private pendingVal: HTMLElement;
  private lucasVal: HTMLElement;
  private nicoleVal: HTMLElement;
  private followVal: HTMLElement;
  private followBtn: HTMLButtonElement;

  constructor(
    private readonly store: GamaStore,
    private readonly onOpenFilter: (filter: GamaFilter) => void,
  ) {
    const mkOpBtn = (op: GamaOperator, label: string) => {
      const b = h('button', {
        class: 'gama-op-btn',
        type: 'button',
        text: label,
        on: { click: () => this.store.setOperator(op) },
      }) as HTMLButtonElement;
      return b;
    };
    this.lucasBtn = mkOpBtn('lucas', 'Lucas');
    this.nicoleBtn = mkOpBtn('nicole', 'Nicole');
    const opGroup = h('div', { class: 'gama-op-group', role: 'group', attrs: { 'aria-label': 'Operador ativo' } }, this.lucasBtn, this.nicoleBtn);

    this.gatePill = h('span', { class: 'gama-gate-pill', text: 'Busca' });

    const mkCounter = (label: string, filter: GamaFilter, cls = '') => {
      const val = h('span', { class: 'gama-counter__val', text: '0' });
      const btn = h(
        'button',
        {
          class: `gama-counter ${cls}`.trim(),
          type: 'button',
          on: { click: () => this.onOpenFilter(filter) },
        },
        h('span', { class: 'gama-counter__lbl', text: label }),
        val,
      ) as HTMLButtonElement;
      return { btn, val };
    };

    const pending = mkCounter('Dossiês', 'pendente', 'gama-counter--pending');
    const lucas = mkCounter('Lucas', 'lucas');
    const nicole = mkCounter('Nicole', 'nicole');
    const follow = mkCounter('Follow-ups', 'followup', 'gama-counter--followup');

    this.pendingVal = pending.val;
    this.lucasVal = lucas.val;
    this.nicoleVal = nicole.val;
    this.followVal = follow.val;
    this.followBtn = follow.btn;

    const queueBtn = h('button', {
      class: 'gama-queue-btn',
      type: 'button',
      text: 'Fila & Dossiês',
      on: { click: () => this.onOpenFilter('pendente') },
    });

    this.el = h(
      'div',
      { class: 'gama-bar', role: 'region', attrs: { 'aria-label': 'Operação Gama' } },
      opGroup,
      this.gatePill,
      h('div', { class: 'gama-counters' }, pending.btn, lucas.btn, nicole.btn, follow.btn),
      queueBtn,
    );

    this.render();
  }

  render(): void {
    const op = this.store.operator;
    this.lucasBtn.classList.toggle('is-active', op === 'lucas');
    this.lucasBtn.setAttribute('aria-pressed', String(op === 'lucas'));
    this.nicoleBtn.classList.toggle('is-active', op === 'nicole');
    this.nicoleBtn.setAttribute('aria-pressed', String(op === 'nicole'));

    const gate = this.store.gate;
    if (!gate) {
      setText(this.gatePill, 'Carregando busca…');
      this.gatePill.className = 'gama-gate-pill';
    } else if (this.store.simulator) {
      if (gate.reason === 'queue_limit') {
        setText(this.gatePill, `Simulador · Pausado (${gate.pendingDossiers}/${gate.maxDossiers})`);
        this.gatePill.className = 'gama-gate-pill is-limit';
      } else {
        setText(this.gatePill, 'Simulador ativo');
        this.gatePill.className = 'gama-gate-pill is-on';
      }
    } else if (gate.canSearch) {
      setText(this.gatePill, 'Busca ativa · 8h–17h');
      this.gatePill.className = 'gama-gate-pill is-on';
    } else if (gate.reason === 'queue_limit') {
      setText(this.gatePill, `Pausada: ${gate.pendingDossiers}/${gate.maxDossiers}`);
      this.gatePill.className = 'gama-gate-pill is-limit';
    } else {
      setText(this.gatePill, 'Fora do horário · 8h–17h');
      this.gatePill.className = 'gama-gate-pill is-off';
    }

    const pendingCount = gate?.pendingDossiers ?? this.store.pendingLeads().length;
    setText(this.pendingVal, `${pendingCount}/${gate?.maxDossiers ?? GAMA_MAX_PENDING_DOSSIERS}`);
    setText(this.lucasVal, String(this.store.ownedBy('lucas').length));
    setText(this.nicoleVal, String(this.store.ownedBy('nicole').length));
    const overdue = this.store.overdueFollowUps().length;
    setText(this.followVal, String(overdue));
    this.followBtn.classList.toggle('is-alert', overdue > 0);
  }
}

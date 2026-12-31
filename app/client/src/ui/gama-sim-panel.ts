// Painel de controle do Simulador Local do Escritório Gama (visível apenas no modo ?mock=1 / simulador).
import type { GamaSimulator } from '../../../shared/demo/gama-simulator';
import type { WorldApi } from '../world/api';
import { h } from './dom';

export class GamaSimPanel {
  readonly el: HTMLElement;
  private speedBtns = new Map<1 | 2 | 5, HTMLButtonElement>();
  private pauseBtn: HTMLButtonElement;

  constructor(
    private readonly sim: GamaSimulator,
    private readonly world: WorldApi,
    private readonly onActivity?: (who: string, text: string, icon?: string) => void,
  ) {
    const speedGroup = h('div', { class: 'gama-sim-speeds', role: 'group', attrs: { 'aria-label': 'Velocidade do simulador' } });
    for (const sp of [1, 2, 5] as const) {
      const btn = h('button', {
        class: 'gama-sim-btn',
        type: 'button',
        text: `${sp}×`,
        on: {
          click: () => {
            this.sim.setSpeed(sp);
            this.sim.setPaused(false);
            this.render();
          },
        },
      }) as HTMLButtonElement;
      this.speedBtns.set(sp, btn);
      speedGroup.append(btn);
    }

    this.pauseBtn = h('button', {
      class: 'gama-sim-btn',
      type: 'button',
      text: 'Pausar',
      on: {
        click: () => {
          this.sim.setPaused(!this.sim.paused);
          this.render();
        },
      },
    }) as HTMLButtonElement;

    const mkAction = (label: string, onClick: () => void) =>
      h('button', { class: 'gama-sim-btn', type: 'button', text: label, on: { click: onClick } });

    const flowPairs: ReadonlyArray<readonly ['busca' | 'analista' | 'briefing' | 'propostas' | 'mensagens', 'busca' | 'analista' | 'briefing' | 'propostas' | 'mensagens']> = [
      ['busca', 'analista'],
      ['analista', 'briefing'],
      ['briefing', 'analista'],
      ['analista', 'propostas'],
      ['propostas', 'mensagens'],
    ];
    let pairIdx = 0;

    const actions = h(
      'div',
      { class: 'gama-sim-actions' },
      mkAction('Rodar busca', () => void this.sim.runOneSearchCycle()),
      mkAction('Pacote', () => {
        const [from, to] = flowPairs[pairIdx++ % flowPairs.length];
        this.world.testPacket?.(from, to);
        this.onActivity?.('Simulador', `Pacote enviado: ${from} → ${to}`, '📦');
      }),
      mkAction('Entregar dossiê', () => void this.sim.deliverDossierNow()),
      mkAction('Fila cheia (10/10)', () => {
        this.sim.fillQueueToLimit();
        this.onActivity?.('Simulador', 'Fila preenchida até 10/10 — busca pausada', '⏸️');
      }),
      mkAction('Follow-up vencido', () => {
        void this.sim.simulateOverdueFollowUp();
        this.onActivity?.('Simulador', 'Follow-up vencido simulado', '⏰');
      }),
      mkAction('Beijo', () => {
        void this.world.testAffective?.('kiss');
        this.onActivity?.('Lucas & Nicole', 'Animação: Beijo', '💋');
      }),
      mkAction('Mãos dadas', () => {
        void this.world.testAffective?.('handhold');
        this.onActivity?.('Lucas & Nicole', 'Animação: Mãos dadas', '🤝');
      }),
      mkAction('Flores', () => {
        void this.world.testAffective?.('flowers');
        this.onActivity?.('Lucas & Nicole', 'Animação: Flores', '💐');
      }),
      mkAction('Zerar', () => {
        this.sim.reset();
        this.onActivity?.('Simulador', 'Estado do simulador zerado', '🔄');
      }),
    );

    this.el = h(
      'div',
      { class: 'gama-sim-panel', role: 'region', attrs: { 'aria-label': 'Controles do Simulador Gama' } },
      h('span', { class: 'gama-sim-title', text: 'Simulador Gama' }),
      speedGroup,
      this.pauseBtn,
      actions,
    );
    this.render();
  }

  render(): void {
    for (const [sp, btn] of this.speedBtns) {
      btn.classList.toggle('is-active', this.sim.speed === sp && !this.sim.paused);
    }
    this.pauseBtn.textContent = this.sim.paused ? 'Retomar' : 'Pausar';
    this.pauseBtn.classList.toggle('is-active', this.sim.paused);
  }
}

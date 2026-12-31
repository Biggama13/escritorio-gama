// Gaveta lateral dedicada ao Escritório Gama ao clicar em um dos 5 agentes de IA ou em Lucas/Nicole.
// Substitui a gaveta legada do Habblaud (sem terminal, shells, mandar mensagem, dispensar, subagentes ou vida social).
import { GAMA_MAX_PENDING_DOSSIERS, type GamaAgentKey, type GamaOperator } from '../../../shared/gama-types';
import type { GamaStore } from '../net/gama-store';
import type { WorldApi } from '../world/api';
import { GAMA_RESIDENTS, isGamaHumanId, stationForAgentId } from '../world/sim/gama-residents';
import { createAvatarPlaceholder, updateAvatar } from './avatar';
import { h, setHidden } from './dom';
import type { GamaFilter } from './gama-bar';

const AGENT_RULES: Readonly<Record<GamaAgentKey, string>> = {
  busca: 'Seg–sex, 8h–17h (America/Sao_Paulo), 1 cliente/hora. Pausa automática em 10/10 dossiês pendentes. Sem duplicados.',
  analista: 'Triagem inicial, decisão final (Chamar agora, Preparar antes, Esperar, Não vale a pena) e entrega física de dossiês para Lucas e Nicole.',
  briefing: 'Pesquisa real do comércio separando dados confirmados e "a confirmar". Nunca inventa informações.',
  propostas: 'Pacotes: LP Essencial R$ 300, LP Completa R$ 400, Site R$ 500. Pix 50/50; domínio e hospedagem separados.',
  mensagens: 'Apenas rascunhos (permissão, abordagem direta e follow-up). Nenhum envio automático — sempre manual.',
};

const STATUS_LABEL: Readonly<Record<string, string>> = {
  working: 'Trabalhando',
  waiting: 'Aguardando',
  idle: 'Disponível',
  error: 'Atenção',
};

export interface GamaAgentDrawerHooks {
  onOpenFilter: (filter: GamaFilter) => void;
  onOpenLead: (leadId: string) => void;
  onClose: () => void;
}

export class GamaAgentDrawer {
  readonly el: HTMLElement;
  private agentId: string | null = null;
  private roomId: string | null = null;
  private followingId: string | null = null;
  private body: HTMLElement;
  private titleEl: HTMLElement;

  constructor(
    private readonly store: GamaStore,
    private readonly world: WorldApi,
    private readonly hooks: GamaAgentDrawerHooks,
  ) {
    this.titleEl = h('h2', { class: 'gama-panel__title', text: 'Detalhes' });
    const closeBtn = h('button', {
      class: 'gama-panel__close',
      type: 'button',
      text: '×',
      attrs: { 'aria-label': 'Fechar detalhes' },
      on: {
        click: () => {
          this.hide();
          this.hooks.onClose();
        },
      },
    });
    this.body = h('div', { class: 'gama-panel__body' });
    this.el = h(
      'aside',
      { class: 'gama-panel gama-agent-drawer', hidden: true, role: 'region', attrs: { 'aria-label': 'Detalhes do personagem da Gama' } },
      h('header', { class: 'gama-panel__head' }, this.titleEl, closeBtn),
      this.body,
    );
  }

  show(agentId: string): void {
    this.roomId = null;
    this.agentId = agentId;
    setHidden(this.el, false);
    this.render();
  }

  showRoom(roomId: string): void {
    this.agentId = null;
    this.followingId = null;
    this.roomId = roomId;
    setHidden(this.el, false);
    this.render();
  }

  hide(): void {
    this.agentId = null;
    this.roomId = null;
    this.followingId = null;
    setHidden(this.el, true);
  }

  isOpen(): boolean {
    return this.agentId !== null || this.roomId !== null;
  }

  isFollowing(id?: string): boolean {
    if (id !== undefined) return this.followingId === id;
    return this.followingId !== null;
  }

  toggleFollow(): void {
    if (!this.agentId) return;
    if (this.followingId === this.agentId) {
      this.followingId = null;
      this.world.focusAgent(this.agentId, { follow: false });
    } else {
      this.followingId = this.agentId;
      this.world.focusAgent(this.agentId, { follow: true });
    }
    this.render();
  }

  render(): void {
    if (this.roomId) {
      this.renderRoom(this.roomId);
      return;
    }
    if (!this.agentId) return;
    const profile = GAMA_RESIDENTS.find((r) => r.id === this.agentId);
    if (!profile) {
      this.hide();
      return;
    }

    const runtime = this.world.getAgentRuntime?.(profile.id) ?? null;
    const isHuman = isGamaHumanId(profile.id);
    const station = stationForAgentId(profile.id);
    const gate = this.store.gate;
    const pendingCount = gate?.pendingDossiers ?? this.store.pendingLeads().length;
    const maxCount = gate?.maxDossiers ?? GAMA_MAX_PENDING_DOSSIERS;

    this.titleEl.textContent = profile.name;
    this.body.replaceChildren();

    // Cabeçalho com avatar pixelado + nome + sala + status
    const avatar = createAvatarPlaceholder('lg');
    updateAvatar(avatar, { seed: profile.seed, look: profile.look, kind: 'main', parts: profile.parts }, 'lg');
    const roomName = isHuman ? 'Lucas e Nicole' : 'Operação';

    let statusText = STATUS_LABEL[runtime?.status ?? 'idle'] ?? 'Disponível';
    let statusCls = runtime?.status === 'working' ? 'is-now' : runtime?.status === 'waiting' ? 'is-prep' : '';
    if (isHuman) {
      statusText = 'Operador humano';
      statusCls = 'is-wait';
    } else if (station === 'busca' && gate?.reason === 'queue_limit') {
      statusText = `Pausado: ${pendingCount}/${maxCount}`;
      statusCls = 'is-skip';
    }

    this.body.append(
      h(
        'div',
        { class: 'gama-drawer-hero' },
        avatar,
        h(
          'div',
          { class: 'gama-drawer-hero__info' },
          h('strong', { class: 'gama-drawer-hero__name', text: profile.name }),
          h('div', { class: 'gama-drawer-hero__meta', text: `${profile.role} · Sala ${roomName}` }),
          h('span', { class: `gama-badge ${statusCls}`.trim(), text: statusText }),
        ),
      ),
      h(
        'div',
        { class: 'gama-actions' },
        h('button', {
          class: `gama-btn gama-btn--primary${this.followingId === profile.id ? ' is-active' : ''}`,
          type: 'button',
          text: this.followingId === profile.id ? 'Seguindo' : 'Seguir',
          attrs: { 'aria-pressed': String(this.followingId === profile.id) },
          on: { click: () => this.toggleFollow() },
        }),
        h('button', {
          class: 'gama-btn',
          type: 'button',
          text: 'Centralizar',
          on: { click: () => this.world.focusAgent(profile.id, { follow: this.followingId === profile.id }) },
        }),
      ),
    );

    if (isHuman) {
      const op: GamaOperator = profile.id.endsWith('nicole') ? 'nicole' : 'lucas';
      const ownedCount = this.store.ownedBy(op).length;
      this.body.append(
        h('p', { class: 'gama-note', text: 'Personagem humano decorativo — não é agente de IA. Qualquer um dos dois pode assumir dossiês, aprovar mensagens e acompanhar retornos.' }),
        h(
          'div',
          { class: 'gama-actions' },
          h('button', {
            class: 'gama-btn gama-btn--primary',
            type: 'button',
            text: `Ver assumidos por ${profile.name} (${ownedCount})`,
            on: { click: () => this.hooks.onOpenFilter(op) },
          }),
          h('button', {
            class: 'gama-btn',
            type: 'button',
            text: `Ver dossiês pendentes (${pendingCount}/${maxCount})`,
            on: { click: () => this.hooks.onOpenFilter('pendente') },
          }),
        ),
      );
      return;
    }

    // Seção: Agora
    const agentKey = station as GamaAgentKey;
    const nowText =
      station === 'busca' && gate?.reason === 'queue_limit'
        ? `Busca pausada automaticamente (${pendingCount}/${maxCount} dossiês pendentes).`
        : runtime?.activityText || profile.defaultActivity?.text || 'Aguardando próxima etapa.';

    const recentLead = this.store.leads.find((l) => l.history.some((he) => he.actor === agentKey));
    const nowSection = h(
      'section',
      { class: 'gama-sec gama-kv' },
      h('span', { class: 'gama-kv__k', text: 'Agora' }),
      h('span', { class: 'gama-kv__v', text: nowText }),
    );
    if (recentLead) {
      nowSection.append(
        h(
          'div',
          { class: 'gama-drawer-lead' },
          h('span', { text: `Lead: ${recentLead.businessName}` }),
          h('button', {
            class: 'gama-btn',
            type: 'button',
            text: 'Abrir dossiê',
            on: { click: () => this.hooks.onOpenLead(recentLead.id) },
          }),
        ),
      );
    }

    // Seção: Função e regras fixas
    const ruleText =
      agentKey === 'busca'
        ? `${AGENT_RULES.busca} Fila atual: ${pendingCount}/${maxCount}.`
        : AGENT_RULES[agentKey];

    // Seção: Linha do tempo real ligada ao agente
    const timelineItems = this.store.leads
      .flatMap((l) =>
        l.history
          .filter((he) => he.actor === agentKey)
          .map((he) => ({ at: he.at, text: `${l.businessName}: ${he.detail ?? he.action}` })),
      )
      .sort((a, b) => b.at - a.at)
      .slice(0, 10);

    const tlEl = timelineItems.length
      ? h(
          'ul',
          { class: 'gama-ul' },
          ...timelineItems.map((it) => h('li', { text: `${new Date(it.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${it.text}` })),
        )
      : h('p', { class: 'gama-empty', text: 'Sem eventos recentes.' });

    this.body.append(
      nowSection,
      h('section', { class: 'gama-sec gama-kv' }, h('span', { class: 'gama-kv__k', text: 'Função e regras' }), h('span', { class: 'gama-kv__v', text: ruleText })),
      h('section', { class: 'gama-sec' }, h('h3', { text: 'Linha do tempo' }), tlEl),
    );
  }

  private renderRoom(roomId: string): void {
    const gate = this.store.gate;
    const pendingCount = gate?.pendingDossiers ?? this.store.pendingLeads().length;
    const maxCount = gate?.maxDossiers ?? GAMA_MAX_PENDING_DOSSIERS;
    const overdue = this.store.overdueFollowUps().length;

    const focusBtn = h('button', {
      class: 'gama-btn gama-btn--primary',
      type: 'button',
      text: 'Centralizar sala',
      on: { click: () => this.world.focusRoom(roomId) },
    });

    const mkSelectResident = (id: string, label: string) =>
      h('button', {
        class: 'gama-btn',
        type: 'button',
        text: label,
        on: { click: () => this.world.select({ type: 'agent', id }, { focus: true }) },
      });

    this.body.replaceChildren();

    if (roomId === 'gama:operacao') {
      this.titleEl.textContent = 'Operação';
      const searchStatus =
        gate?.reason === 'queue_limit'
          ? `Busca pausada (${pendingCount}/${maxCount} dossiês pendentes)`
          : gate?.canSearch
            ? `Busca ativa · Fila ${pendingCount}/${maxCount}`
            : this.store.simulator
              ? `Simulador ativo · Fila ${pendingCount}/${maxCount}`
              : `Fora da janela 8h–17h · Fila ${pendingCount}/${maxCount}`;

      const agentResidents = GAMA_RESIDENTS.filter((r) => !isGamaHumanId(r.id));
      this.body.append(
        h('p', { class: 'gama-note', text: 'Sala dos 5 agentes de IA na ordem do fluxo comercial: Busca → Analista → Briefing → Propostas → Mensagens.' }),
        h('div', { class: 'gama-actions' }, focusBtn),
        h('section', { class: 'gama-sec gama-kv' }, h('span', { class: 'gama-kv__k', text: 'Status da fila' }), h('span', { class: 'gama-kv__v', text: searchStatus })),
        h(
          'section',
          { class: 'gama-sec' },
          h('h3', { text: 'Agentes nesta sala' }),
          h('div', { class: 'gama-actions' }, ...agentResidents.map((r) => mkSelectResident(r.id, r.name))),
        ),
      );
      return;
    }

    if (roomId === 'gama:humanos') {
      this.titleEl.textContent = 'Lucas & Nicole';
      const humanResidents = GAMA_RESIDENTS.filter((r) => isGamaHumanId(r.id));
      this.body.append(
        h('p', { class: 'gama-note', text: 'Sala da operação humana. Aqui chegam os dossiês entregues pelo Analista para revisão, "Eu assumo", prévia manual e envio manual das mensagens.' }),
        h(
          'div',
          { class: 'gama-actions' },
          focusBtn,
          h('button', {
            class: 'gama-btn',
            type: 'button',
            text: `Fila & Dossiês (${pendingCount}/${maxCount})`,
            on: { click: () => this.hooks.onOpenFilter('pendente') },
          }),
        ),
        h(
          'section',
          { class: 'gama-sec' },
          h('h3', { text: 'Operadores' }),
          h('div', { class: 'gama-actions' }, ...humanResidents.map((r) => mkSelectResident(r.id, r.name))),
        ),
      );
      return;
    }

    if (roomId === 'gama:infra') {
      this.titleEl.textContent = 'Infra';
      this.body.append(
        h('p', { class: 'gama-note', text: 'Sala dos servidores locais e do Quadro de Fila da operação Gama.' }),
        h(
          'div',
          { class: 'gama-actions' },
          focusBtn,
          h('button', {
            class: 'gama-btn',
            type: 'button',
            text: 'Abrir Fila & Dossiês',
            on: { click: () => this.hooks.onOpenFilter('pendente') },
          }),
        ),
        h('section', { class: 'gama-sec gama-kv' }, h('span', { class: 'gama-kv__k', text: 'Dossiês pendentes' }), h('span', { class: 'gama-kv__v', text: `${pendingCount}/${maxCount}` })),
        h('section', { class: 'gama-sec gama-kv' }, h('span', { class: 'gama-kv__k', text: 'Leads cadastrados' }), h('span', { class: 'gama-kv__v', text: String(this.store.leads.length) })),
        h('section', { class: 'gama-sec gama-kv' }, h('span', { class: 'gama-kv__k', text: 'Follow-ups vencidos' }), h('span', { class: 'gama-kv__v', text: String(overdue) })),
      );
      return;
    }

    const fallbackName = roomId.includes('reception')
      ? 'Recepção'
      : roomId.includes('lounge')
        ? 'Lounge'
        : roomId.includes('bathroom') || roomId.includes('wc')
          ? 'Banheiro'
          : roomId.replace(/^(core|gama):/, '');
    this.titleEl.textContent = fallbackName;
    this.body.append(
      h('p', { class: 'gama-note', text: 'Área comum do Escritório da Gama.' }),
      h('div', { class: 'gama-actions' }, focusBtn),
    );
  }
}

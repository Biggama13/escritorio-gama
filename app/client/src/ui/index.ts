// Interface do Habblaud (painéis DOM sobre o canvas do escritório).
// Recebe o OfficeStore (dados) e o WorldApi (canvas) e monta: barra superior com uso por conta,
// barra lateral, gaveta de detalhes, feed, avisos, configurações, ajuda e estados de carregamento/vazio.
// DOM incremental: os snapshots (até ~5/s) só marcam a UI como "suja"; tudo é reconciliado uma vez por quadro.
import { access, onAccessChange } from '../net/access';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/500.css';
import '@fontsource/pixelify-sans/600.css';
import '@fontsource/pixelify-sans/700.css';
import './styles.css';

import type { OfficeStore } from '../net/store';
import { GamaStore } from '../net/gama-store';
import { GamaBar } from './gama-bar';
import { GamaAgentDrawer } from './gama-drawer';
import { GamaPanel } from './gama-panel';
import { GamaSimPanel } from './gama-sim-panel';
import { GamaStatsPopover } from './gama-stats';
import { isGamaAgentId, isGamaHumanId } from '../world/sim/gama-residents';
import type { Selection, WorldApi } from '../world/api';
import type { PanelName, TerminalRouter, UiComponent, UiContext } from './context';
import { DayLauncher } from './daystats-launcher';
import { ProjectCity } from './project-city';
import { RoomRenamer } from './roomrename';
import { h } from './dom';
import { Drawer } from './drawer';
import { FeedPanel } from './feed';
import { HelpDialog } from './help';
import { HistoryPopover } from './history';
import { Deliveries } from './deliveries';
import { HoverTip } from './hovertip';
import { hasRunningShells } from './model';
import { hasCodexPermission } from './provider';
import { Notifier } from './notify';
import { QuotaToaster } from './quota-watch';
import { ConnectionBanner, EmptyState, Splash } from './overlays';
import { focusPermission, nextPermissionAgent } from './permission';
import { activeDismissals, expandDismissed } from './dismiss';
import { loadPrefs, safeLocalStorage, savePrefs, worldOptionsFrom, type UiPrefs } from './prefs';
import { applyVisualMode } from './visual-mode';
import { SettingsPopover } from './settings';
import { Sidebar } from './sidebar';
import { SoundControl } from './sound';
import { TERMINAL_UNAVAILABLE_HINT, TerminalPanel } from './terminal';
import { PtyPanel } from './pty';
import { TimelapseLauncher } from './timelapse-launcher';
import { Toasts } from './toasts';
import { UpdateToaster } from './version';
import { TopBar } from './topbar';
import { UpdateBanner } from './update';
import { WorldPopups } from './world/world-popups';
import { WorldChip } from './world/world-chip';
import { WorldDialog } from './world/world-dialog';
import { WorldSocialNotifier } from './world/away-summary';
import { worldGate } from './world/world-gate';
import { worldSectionMode } from './world/world-model';
import { SceneSwitch, type CitySceneHost } from './world/scene-switch';
import { worldSource } from '../net/world';
import { FreeArea } from './viewport';
import { tr } from '../../../shared/i18n';

/** Relógio dos tempos relativos ("há 5 s"). */
const CLOCK_MS = 5_000;
/** Relógio do cronômetro dos shells ("12:31") e do prazo dos pedidos do Codex, ligado só enquanto há um dos dois. */
const SHELL_CLOCK_MS = 1_000;
const NARROW_QUERY = '(max-width: 900px)';
/** Celular: o terminal ocupa a tela toda (styles.css), e o escritório atrás dele não precisa ser desenhado. */
const PHONE_QUERY = '(max-width: 600px)';

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
}

export function createUI(root: HTMLElement, store: OfficeStore, world: WorldApi, city?: CitySceneHost): void {
  const storage = safeLocalStorage();
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const colorScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  let prefs: UiPrefs = loadPrefs(storage);
  applyVisualMode(root, prefs.visualMode, themeColor, colorScheme);
  let selection: Selection = world.getSelection();
  let skew = 0;
  const narrowMq = typeof matchMedia === 'function' ? matchMedia(NARROW_QUERY) : null;
  const phoneMq = typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null;
  const panels: Record<PanelName, boolean> = {
    sidebar: false,
    feed: store.mock || narrowMq?.matches ? false : prefs.feedOpen,
  };

  /** Agentes dispensados agora (já com os subagentes deles); refeito a cada quadro em syncDismissed. */
  let dismissed: ReadonlySet<string> = new Set();

  const live = h('div', { class: 'ui-sr', role: 'status', attrs: { 'aria-live': 'polite' } });

  let topbar: TopBar;
  let sidebar: Sidebar;
  let drawer: Drawer;
  let settings: SettingsPopover;
  let worldDialog: WorldDialog;
  let help: HelpDialog;
  let area: FreeArea;
  let timelapse: TimelapseLauncher;
  /** A seleção em curso partiu da UI (lista, feed, aviso...), não de um clique no canvas. */
  let uiSelecting = false;
  /** Botão Mundo e a ida e volta da cidade (só quando app.ts monta a cena). */
  let scene: SceneSwitch | null = null;
  const inCity = () => !!scene?.inCity;

  const ctx: UiContext = {
    store,
    world,
    root,
    get prefs() {
      return prefs;
    },
    updatePrefs(patch) {
      prefs = { ...prefs, ...patch };
      applyVisualMode(root, prefs.visualMode, themeColor, colorScheme);
      savePrefs(storage, prefs);
      world.setOptions(worldOptionsFrom(prefs));
      invalidate();
    },
    get dismissed() {
      return dismissed;
    },
    dismissAgent(id) {
      const a = store.agent(id);
      if (!a || a.kind !== 'main') return;
      // A gaveta ficaria mostrando um agente que não está mais à vista.
      if (selection?.type === 'agent' && selection.id === id) ctx.select(null);
      ctx.updatePrefs({ dismissedAgents: [...prefs.dismissedAgents.filter((d) => d.id !== id), { id, at: ctx.now() }] });
    },
    restoreDismissed() {
      ctx.updatePrefs({ dismissedAgents: [] });
    },
    now: () => timelapse?.replayTime ?? Date.now() + skew,
    account: (id) => store.snapshot?.accounts.find((a) => a.id === id),
    agent: (id) => store.agent(id),
    selection: () => selection,
    select(sel, opts) {
      // Na cidade o escritório (gaveta, terminal) fica escondido: escolher um agente ou sala volta para ele. Antes de
      // tudo: a área livre só mede a gaveta e a barra lateral sem a classe `is-city`.
      scene?.leaveFor(sel);
      if (sel && opts?.focus) area.setIntent(sel);
      else area.clearIntent();
      // A gaveta passa a contar na área livre ANTES do foco: o mundo centraliza já na parte visível.
      const prev = selection;
      selection = sel;
      area.selectingFromUi();
      applyLayout({ refocus: false });
      uiSelecting = true;
      try {
        world.select(sel, opts);
      } catch (err) {
        selection = prev;
        applyLayout();
        throw err;
      } finally {
        uiSelecting = false;
      }
    },
    focusSelection() {
      if (selection) ctx.select(selection, { focus: true });
    },
    camera(action) {
      if (inCity() && city) {
        if (action === 'overview') city.recenter();
        else city.zoomBy(action === 'zoomIn' ? 1.25 : 1 / 1.25);
        return;
      }
      area.clearIntent();
      if (action === 'overview') world.overview();
      else world.zoomBy(action === 'zoomIn' ? 1.25 : 1 / 1.25);
    },
    invalidate: () => invalidate(),
    togglePanel(name, open) {
      const next = open ?? !panels[name];
      if (panels[name] === next) return;
      panels[name] = next;
      if (!ctx.isNarrow()) ctx.updatePrefs(name === 'sidebar' ? { sidebarOpen: next } : { feedOpen: next });
      applyLayout();
      invalidate();
    },
    isPanelOpen: (name) => panels[name],
    isNarrow: () => !!narrowMq?.matches,
    announce(text) {
      live.textContent = '';
      requestAnimationFrame(() => (live.textContent = text));
    },
    focusSearch() {
      if (!panels.sidebar) ctx.togglePanel('sidebar', true);
      requestAnimationFrame(() => sidebar.focusSearch());
    },
    openHelp: (section) => help.open(section),
    toggleSettings: () => settings.toggle(topbar.settingsBtn),
    toggleWorld: () => worldDialog.toggle(topbar.worldBtn),
    openAbout: () => settings.showAbout(topbar.settingsBtn),
    toggleTimelapse() {
      // O terminal mostra a conversa de agora: não combina com o dia reproduzido.
      if (!timelapse.isOpen && terminal.isOpen) terminal.close();
      timelapse.toggle();
    },
    isTimelapseOpen: () => timelapse.isOpen,
  };

  // ---------------------------------------------------------------- componentes
  const sound = new SoundControl(ctx);
  const notifier = new Notifier(ctx, sound.board);
  topbar = new TopBar(ctx);
  sidebar = new Sidebar(ctx);
  // Terminal interativo (Claude Code de verdade, dentro do navegador): abrir, assumir e encerrar sessões.
  const pty = new PtyPanel(ctx);
  const terminal = new TerminalPanel(ctx, pty);
  // Histórico de sessões (terminal): mantido apenas em memória para compatibilidade de rotas/teclas; fora da barra da Gama.
  const history = new HistoryPopover(ctx, terminal);
  // Terminal do agente: o interativo se a sessão roda aqui; senão o de leitura, com "Assumir daqui" para
  // continuar nesta janela (sem o de leitura, o interativo mostra o aviso de "em outro terminal").
  pty.onShow = () => terminal.close();
  // E o contrário: o de leitura aberto por fora do roteador (subagente, Histórico) não fica atrás do interativo.
  terminal.onShow = () => pty.close();
  const router: TerminalRouter = {
    get openAgentId() {
      return pty.isOpen ? pty.agentId : terminal.agentId;
    },
    get available() {
      return pty.enabled || (!!store.snapshot?.meta.terminal && !store.replaying);
    },
    interactive: (id) => !!pty.ptyOf(id),
    get interactiveEnabled() {
      return pty.enabled;
    },
    newSession: (cwd, account) => pty.newSession(cwd, account),
    open(id, opener) {
      const readOnly = !!store.snapshot?.meta.terminal && !store.replaying;
      if (pty.ptyOf(id) || (pty.enabled && !readOnly && ctx.agent(id)?.kind === 'main')) pty.openAgent(id);
      else {
        pty.close();
        terminal.open(id, opener);
      }
    },
    toggle(id, opener) {
      if (router.openAgentId === id) {
        pty.close();
        terminal.close();
      } else router.open(id, opener);
    },
  };
  ctx.terminals = router;
  // Entregas legadas: mantido fora da barra superior da Gama.
  const deliveries = new Deliveries(ctx, terminal);
  // Links com ?agent= / ?delivery= (abrem o agente ou a entrega ao carregar).
  const openLink = (url: URL) => {
    const agent = url.searchParams.get('agent');
    const delivery = url.searchParams.get('delivery');
    if (!agent && !delivery) return;
    const go = () => {
      if (delivery) void deliveries.openById(delivery);
      else if (agent && ctx.agent(agent)) ctx.select({ type: 'agent', id: agent }, { focus: true });
    };
    if (store.snapshot) go();
    else {
      const off = store.on('snapshot', () => {
        off();
        setTimeout(go, 300);
      });
    }
    if (url.search && location.search === url.search) window.history.replaceState(null, '', location.pathname);
  };
  if (typeof location !== 'undefined') openLink(new URL(location.href));
  drawer = new Drawer(ctx, terminal, pty);
  const feed = new FeedPanel(ctx);
  const toasts = new Toasts(ctx);
  const updateToaster = new UpdateToaster(ctx, (n) => toasts.push(n));
  const quotaToaster = new QuotaToaster(ctx, (n) => toasts.push(n));
  // Habblaud World (em desenvolvimento): a janela própria (botão na barra do topo) e os popups de lançamento, só com
  // meta.world ligado. As Configurações só recebem dela a dica do tema em Aparência.
  const hw = worldSource(store);
  worldDialog = new WorldDialog(ctx, hw, topbar.worldBtn);
  settings = new SettingsPopover(ctx, notifier, sound, worldDialog);
  const popups = new WorldPopups(ctx, hw, { openWorld: (screen) => worldDialog.show(screen, topbar.worldBtn), panelOpen: () => settings.isOpen || worldDialog.isOpen });
  // Chip legado do Habblaud World: não exibido na barra superior da Gama.
  const worldChip = new WorldChip(ctx, hw, () => worldDialog.show('home'), (n) => toasts.push(n));
  // "Enquanto você estava fora" ao conectar e o aviso de quem bateu na porta (Fase 5; só pelo próprio computador).
  const worldSocial = new WorldSocialNotifier(ctx, hw, {
    active: () => worldSectionMode(hw.meta(), worldGate(ctx, hw)) === 'active',
    toast: (n) => toasts.push(n),
    openWorld: () => worldDialog.show('home'),
  });
  // Botão Mundo: não exibido na barra superior da Gama.
  if (city) {
    scene = new SceneSwitch(ctx, hw, city, () => {
      const on = inCity();
      root.classList.toggle('is-city', on);
      if (on) {
        if (terminal.isOpen) terminal.close();
        if (pty.isOpen) pty.close();
        if (ctx.isNarrow() && panels.sidebar) ctx.togglePanel('sidebar', false);
      }
      invalidate();
    });
    const sw = scene;
    ctx.visitOwnBuilding = () => {
      if (worldDialog.isOpen) worldDialog.close();
      if (settings.isOpen) settings.hide();
      void sw.visitOwn();
    };
  }
  help = new HelpDialog();
  const day = new DayLauncher(ctx, (el) => root.append(el));
  // Cidade dos projetos: não exibida na barra superior da Gama.
  const projectCity = new ProjectCity(ctx);
  // Botão direito numa sala (lista lateral ou escritório): renomear.
  const renamer = new RoomRenamer(ctx);
  ctx.renameRoom = (id, at) => renamer.open(id, at);
  world.onRoomContextMenu?.((id, at) => renamer.open(id, at));
  const empty = new EmptyState(ctx);
  const banner = new ConnectionBanner(ctx);
  const update = new UpdateBanner(store);
  const tip = new HoverTip(ctx);
  const splash = new Splash(ctx);
  timelapse = new TimelapseLauncher(ctx, (p) => {
    // Mesmas posições de antes: a vinheta atrás da barra do topo, a barra e o selo antes dos avisos.
    root.insertBefore(p.vignette, topbar.el);
    root.insertBefore(p.el, toasts.el);
    root.insertBefore(p.badge, toasts.el);
  });
  const scrim = h('div', { class: 'ui-scrim', attrs: { 'aria-hidden': 'true' }, on: { click: () => ctx.togglePanel('sidebar', false) } });

  // Operação Escritório Gama: seletor Lucas/Nicole, status da busca, fila e dossiê clicável.
  const gamaStore = new GamaStore(store.mock);
  const gamaPanel = new GamaPanel(gamaStore);
  const gamaDrawer = new GamaAgentDrawer(gamaStore, world, {
    onOpenFilter: (filter) => {
      gamaDrawer.hide();
      gamaPanel.openWithFilter(filter);
    },
    onOpenLead: (leadId) => {
      gamaDrawer.hide();
      gamaPanel.openLead(leadId);
    },
    onClose: () => world.select(null),
  });

  root.classList.add('ui-root');
  root.append(topbar.el, sidebar.el, scrim, feed.el, drawer.el, terminal.el, pty.el, toasts.el, banner.el, update.el, popups.el, tip.el, settings.el, worldDialog.el, history.el, deliveries.el, projectCity.el, help.el, renamer.el, live, splash.el);
  area = new FreeArea(world, { root, topbar: topbar.el, sidebar: sidebar.el, drawer: gamaDrawer.el, feed: feed.el }, () => ({
    sidebar: panels.sidebar,
    feed: panels.feed,
    drawer: gamaDrawer.isOpen(),
    narrow: ctx.isNarrow(),
  }));
  drawer.onLayoutChange = () => applyLayout();

  void empty;
  const components: UiComponent[] = [topbar, sidebar, drawer, terminal, pty, history, deliveries, feed, toasts, settings, banner, tip, notifier, splash, timelapse, sound, day, projectCity, updateToaster, quotaToaster, worldDialog, popups, worldChip];
  if (scene) components.push(scene);
  root.append(worldSocial.el);
  components.push(worldSocial);

  const gamaBar = new GamaBar(gamaStore, (filter) => {
    gamaDrawer.hide();
    gamaPanel.openWithFilter(filter);
  });
  const gamaStats = new GamaStatsPopover(gamaStore, (filter) => {
    gamaDrawer.hide();
    gamaPanel.openWithFilter(filter);
  });
  topbar.addPanelButton(gamaStats.button);
  root.append(gamaBar.el, gamaPanel.el, gamaDrawer.el, gamaStats.el);
  let lastOverdueCount = 0;
  gamaStore.onChange(() => {
    gamaBar.render();
    gamaPanel.render();
    gamaDrawer.render();
    gamaStats.render();
    const pending = gamaStore.gate?.pendingDossiers ?? gamaStore.pendingLeads().length;
    const overdue = gamaStore.overdueFollowUps().length;
    notifier.setGamaBadgeCount(pending + overdue);
    if (overdue > lastOverdueCount) {
      const msg = overdue === 1 ? '1 follow-up vencido aguardando contato.' : `${overdue} follow-ups vencidos aguardando contato.`;
      toasts.push({ id: `gama:followup:${overdue}:${Date.now()}`, level: 'alert', text: msg, at: ctx.now() });
      notifier.notifyGama({
        title: 'Escritório da Gama — Follow-up vencido',
        body: msg,
        tag: 'gama-followup',
        sound: 'chime',
        onClick: () => gamaPanel.openWithFilter('followup'),
      });
    }
    lastOverdueCount = overdue;
    if (gamaStore.gate) world.setPendingDossiers?.(gamaStore.gate.pendingDossiers);
  });
  gamaStore.onActivity((who, text, icon) => {
    feed.pushGama({ who, text, icon: icon ?? '📝', roomName: 'Lucas & Nicole' });
  });
  world.onSelect((sel) => {
    drawer.el.hidden = true;
    if (sel?.type === 'agent' && (isGamaAgentId(sel.id) || isGamaHumanId(sel.id))) {
      gamaPanel.close();
      gamaDrawer.show(sel.id);
      applyLayout({ refocus: false });
      world.focusAgent(sel.id, { follow: gamaDrawer.isFollowing(sel.id) });
    } else if (sel?.type === 'room') {
      gamaPanel.close();
      gamaDrawer.showRoom(sel.id);
      applyLayout({ refocus: false });
      world.focusRoom(sel.id);
    } else {
      gamaDrawer.hide();
      applyLayout({ refocus: false });
    }
  });
  world.onDossierClick?.((owner) => gamaPanel.openForDossiers(owner));
  const AGENT_LABEL: Record<string, string> = {
    busca: 'Busca',
    analista: 'Analista',
    briefing: 'Briefing',
    propostas: 'Propostas',
    mensagens: 'Mensagens',
  };
  let lastQueuePaused = false;
  const handleGamaEvent = (ev: import('../../../shared/gama-types').GamaSseEvent) => {
    if (ev.type === 'state_changed') {
      world.setPendingDossiers?.(ev.pendingDossiers);
      const isFull = ev.pendingDossiers >= 10;
      if (isFull && !lastQueuePaused) {
        const msg = `Fila cheia (${ev.pendingDossiers}/10) — busca pausada automaticamente`;
        feed.pushGama({
          who: 'Sistema',
          text: msg,
          icon: '⏸️',
          roomName: 'Operação',
        });
        toasts.push({ id: `gama:full:${Date.now()}`, level: 'alert', text: msg, at: ctx.now() });
        notifier.notifyGama({
          title: 'Escritório da Gama — Fila cheia (10/10)',
          body: 'Busca pausada automaticamente até liberar dossiês.',
          tag: 'gama-queue-full',
          sound: 'chime',
          onClick: () => gamaPanel.openWithFilter('pendente'),
        });
      }
      lastQueuePaused = isFull;
      if (!gamaStore.simulator) void gamaStore.refresh();
    } else if (ev.type === 'agent_event') {
      world.applyGamaAgentEvent?.(ev.agentId, ev.status, ev.text);
      const who = AGENT_LABEL[ev.agentId] ?? ev.agentId;
      const text = ev.text ?? 'Atividade atualizada';
      if (ev.handoffTo) {
        const dest = AGENT_LABEL[ev.handoffTo] ?? ev.handoffTo;
        world.testPacket?.(ev.agentId, ev.handoffTo, ev.text);
        feed.pushGama({
          who,
          text: `Pacote → ${dest}: ${text}`,
          icon: '📦',
          roomName: 'Operação',
          agentId: ev.agentId,
        });
      } else {
        feed.pushGama({
          who,
          text,
          icon: ev.agentId === 'busca' ? '🔎' : ev.agentId === 'analista' ? '⚖️' : ev.agentId === 'briefing' ? '📋' : ev.agentId === 'propostas' ? '💼' : '💬',
          roomName: 'Operação',
          agentId: ev.agentId,
        });
      }
    } else if (ev.type === 'dossier_delivered') {
      world.testDossierDelivery?.({ incrementPending: false, label: ev.businessName });
      world.setPendingDossiers?.(ev.pendingDossiers);
      const msg = `Dossiê entregue em Lucas e Nicole: ${ev.businessName}`;
      feed.pushGama({
        who: 'Analista',
        text: msg,
        icon: '📄',
        roomName: 'Lucas & Nicole',
        agentId: 'analista',
      });
      toasts.push({ id: `gama:dossier:${ev.leadId}:${Date.now()}`, level: 'success', text: msg, at: ctx.now() });
      notifier.notifyGama({
        title: 'Escritório da Gama — Novo dossiê na mesa',
        body: ev.businessName,
        tag: 'gama-dossier',
        sound: 'chime',
        onClick: () => gamaPanel.openWithFilter('pendente'),
      });
      if (!gamaStore.simulator) void gamaStore.refresh();
    }
  };
  store.on('gama', handleGamaEvent);
  gamaStore.onSimEvent(handleGamaEvent);
  let simPanelMounted = false;
  gamaStore.onSimulatorReady((sim) => {
    if (simPanelMounted) return;
    simPanelMounted = true;
    panels.feed = false;
    root.classList.add('has-gama-sim');
    const simPanel = new GamaSimPanel(sim, world, (who, text, icon) => {
      feed.pushGama({ who, text, icon: icon ?? '🧪', roomName: 'Simulador' });
    });
    root.append(simPanel.el);
    invalidate();
  });
  gamaStore.start();

  // ---------------------------------------------------------------- renderização agrupada por quadro
  let rafId = 0;
  let hiddenTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Dispensados (ui/dismiss.ts): larga as dispensas que caducaram (a sessão fez algo novo ou saiu), guarda o que
   * sobrou e avisa o mundo. Roda antes dos painéis, que leem ctx.dismissed.
   */
  function syncDismissed(): void {
    const agents = store.snapshot?.agents ?? [];
    const active = activeDismissals(prefs.dismissedAgents, agents);
    if (active.length !== prefs.dismissedAgents.length) {
      prefs = { ...prefs, dismissedAgents: active };
      savePrefs(storage, prefs);
    }
    dismissed = expandDismissed(active, agents);
    world.setDismissed?.([...dismissed]);
  }

  function renderAll(): void {
    rafId = 0;
    syncDismissed();
    for (const c of components) {
      try {
        c.render();
      } catch (err) {
        console.error('[ui] falha ao renderizar', c.constructor.name, err);
      }
    }
    // O laço do mundo desenhando por trás do terminal em tela cheia trava o celular (o teclado chega com atraso).
    world.setSuspended?.(!!city?.open || (terminal.isOpen && !!phoneMq?.matches));
    // Terminal em janela: o escritório segue à vista, mas a 30 qps (cerca de metade da CPU do desenho).
    world.setFrameCap?.(terminal.isOpen ? 30 : 0);
  }

  function invalidate(): void {
    if (document.hidden) {
      // Com a aba oculta o navegador congela o rAF: mantém só título e alertas em dia.
      hiddenTimer ??= setTimeout(() => {
        hiddenTimer = null;
        notifier.render();
        toasts.render();
      }, 500);
      return;
    }
    if (!rafId) rafId = requestAnimationFrame(renderAll);
  }

  /** Aplica as classes de layout e informa ao mundo a área livre (sem esperar as transições dos painéis). */
  function applyLayout(opts: { refocus?: boolean } = {}): void {
    root.classList.toggle('has-sidebar', panels.sidebar);
    root.classList.toggle('has-feed', panels.feed);
    root.classList.toggle('has-drawer', gamaDrawer.isOpen());
    root.classList.toggle('is-narrow', ctx.isNarrow());
    area.sync(opts);
  }

  // ---------------------------------------------------------------- eventos
  store.on('snapshot', (snap) => {
    // Ao vivo, o "agora" da interface segue o relógio do servidor (o aparelho pode estar adiantado ou atrasado).
    // No timelapse, quem manda é o instante reproduzido pelo player (parado quando pausado).
    if (store.connection === 'open' && !store.replaying) skew = snap.serverTime - Date.now();
    invalidate();
  });
  store.on('connection', () => invalidate());
  onAccessChange(() => invalidate());
  world.onSelect((sel) => {
    const prev = selection;
    selection = sel;
    // Clique no canvas (ou agente que saiu): a gaveta espera a janela do duplo clique antes de mexer na câmera.
    if (!uiSelecting) area.selectionChangedExternally(prev, sel);
    applyLayout(uiSelecting ? { refocus: false } : {});
    invalidate();
  });
  narrowMq?.addEventListener('change', (e) => {
    if (e.matches) {
      panels.sidebar = false;
      panels.feed = false;
    } else {
      panels.sidebar = false;
      panels.feed = prefs.feedOpen;
    }
    applyLayout();
    invalidate();
  });
  phoneMq?.addEventListener('change', () => invalidate());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) invalidate();
  });
  setInterval(() => {
    if (!document.hidden) invalidate();
  }, CLOCK_MS);
  setInterval(() => {
    // Shells rodando (cronômetro) ou pedido do Codex esperando (prazo de segundos).
    if (!document.hidden && (hasRunningShells(store.snapshot) || hasCodexPermission(store.snapshot))) invalidate();
  }, SHELL_CLOCK_MS);

  addEventListener('keydown', (e) => onKey(e));

  function onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // Na cidade os atalhos do escritório ficam desligados: Esc fecha o cartão aberto ou volta ao escritório.
    if (inCity()) {
      if (e.key === 'Escape') {
        if (help.isOpen || settings.isOpen || worldDialog.isOpen || history.isOpen || document.querySelector('dialog[open], :not(dialog)[aria-modal="true"]')) return;
        e.preventDefault();
        if (!city?.escape()) scene?.close();
      } else if (e.key === '?' && !isTypingTarget(e.target) && !help.isOpen) {
        e.preventDefault();
        help.open();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (help.isOpen || settings.isOpen || worldDialog.isOpen || history.isOpen) return; // diálogo/popover tratam o próprio Esc
      // O terminal flutua sobre tudo: fecha primeiro (a busca dele, depois ele; a gaveta continua aberta).
      if (terminal.isOpen) {
        terminal.escape();
        e.preventDefault();
      } else if (ctx.isNarrow() && panels.sidebar) {
        ctx.togglePanel('sidebar', false);
        e.preventDefault();
      } else if (selection) {
        ctx.select(null);
        e.preventDefault();
      }
      return;
    }
    if (isTypingTarget(e.target) || help.isOpen || worldDialog.isOpen) return;
    switch (e.key) {
      case '?':
        e.preventDefault();
        help.open();
        break;
      case 'f':
      case 'F':
        e.preventDefault();
        if (gamaDrawer.isOpen()) gamaDrawer.toggleFollow();
        else if (selection?.type === 'agent') drawer.toggleFollow();
        else ctx.announce(tr('Selecione um personagem para seguir.'));
        break;
      case 'o':
      case 'O':
        e.preventDefault();
        ctx.camera('overview');
        break;
      case ']':
        e.preventDefault();
        ctx.togglePanel('feed');
        break;
    }
    void toggleTerminal;
    void focusPermission;
    void nextPermissionAgent;
    void TERMINAL_UNAVAILABLE_HINT;
  }

  /**
   * Atalho T: abre a janela de terminal do agente selecionado (ver `router`) ou fecha a que estiver aberta.
   */
  function toggleTerminal(): void {
    const id = selection?.type === 'agent' ? selection.id : null;
    if (id !== null && pty.enabled && ctx.agent(id)?.kind === 'main') return router.toggle(id);
    if (id === null && pty.isOpen) return pty.close();
    if (terminal.isOpen && (id === null || terminal.agentId === id)) terminal.close();
    else if (id === null) ctx.announce(tr('Selecione um agente para abrir o terminal.'));
    else if (!store.snapshot?.meta.terminal || !access().terminal) ctx.announce(`${TERMINAL_UNAVAILABLE_HINT}.`);
    else if (!ctx.agent(id)) ctx.announce(tr('O agente já saiu do escritório.'));
    else terminal.open(id);
  }

  // ---------------------------------------------------------------- início
  world.setOptions(worldOptionsFrom(prefs));
  applyLayout();
  renderAll();
}

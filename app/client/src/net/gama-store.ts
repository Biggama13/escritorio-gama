// Store de cliente do Escritório Gama: operador ativo (Lucas/Nicole), leads, gate da busca e ações humanas.
import type {
  GamaLead,
  GamaOperator,
  GamaSseEvent,
  ManualPreviewStatus,
  SearchGateStatus,
} from '../../../shared/gama-types';
import { GamaSimulator } from '../../../shared/demo/gama-simulator';

const OPERATOR_KEY = 'gama:operator';
const POLL_MS = 8_000;

export type GamaActionResult =
  | { ok: true; lead: GamaLead }
  | { ok: false; conflict?: boolean; error: string };

interface StateResponse {
  gate: SearchGateStatus;
  leads: GamaLead[];
  demo?: boolean;
}

interface ActionResponse {
  ok?: boolean;
  lead?: GamaLead;
  gate?: SearchGateStatus;
  error?: string;
  code?: string;
}

function loadOperator(): GamaOperator {
  try {
    const v = localStorage.getItem(OPERATOR_KEY);
    return v === 'nicole' ? 'nicole' : 'lucas';
  } catch {
    return 'lucas';
  }
}

export class GamaStore {
  operator: GamaOperator = loadOperator();
  leads: GamaLead[] = [];
  gate: SearchGateStatus | null = null;
  loading = false;
  lastError: string | null = null;
  simulator: GamaSimulator | null = null;

  private listeners = new Set<() => void>();
  private simListeners = new Set<(ev: GamaSseEvent) => void>();
  private simReadyListeners = new Set<(sim: GamaSimulator) => void>();
  private activityListeners = new Set<(who: string, text: string, icon?: string) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly mock = false) {
    if (mock) this.enableSimulator();
  }

  onSimulatorReady(cb: (sim: GamaSimulator) => void): () => void {
    this.simReadyListeners.add(cb);
    if (this.simulator) cb(this.simulator);
    return () => void this.simReadyListeners.delete(cb);
  }

  enableSimulator(): GamaSimulator {
    if (this.simulator) return this.simulator;
    const sim = new GamaSimulator();
    this.simulator = sim;
    sim.onEvent((ev) => {
      this.syncFromSim();
      for (const cb of this.simListeners) cb(ev);
    });
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => sim.tick(1_000), 1_000);
    this.syncFromSim();
    for (const cb of this.simReadyListeners) cb(sim);
    return sim;
  }

  onSimEvent(cb: (ev: GamaSseEvent) => void): () => void {
    this.simListeners.add(cb);
    return () => void this.simListeners.delete(cb);
  }

  private syncFromSim(): void {
    if (!this.simulator) return;
    this.leads = this.simulator.getLeads();
    this.gate = this.simulator.getGate();
    this.emit();
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  onActivity(cb: (who: string, text: string, icon?: string) => void): () => void {
    this.activityListeners.add(cb);
    return () => void this.activityListeners.delete(cb);
  }

  private emitActivity(text: string, icon = '📝'): void {
    const who = this.operator === 'nicole' ? 'Nicole' : 'Lucas';
    for (const cb of this.activityListeners) cb(who, text, icon);
  }

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  setOperator(op: GamaOperator): void {
    if (this.operator === op) return;
    this.operator = op;
    try {
      localStorage.setItem(OPERATOR_KEY, op);
    } catch {
      // ignora em modo privado sem storage
    }
    this.emit();
  }

  start(): void {
    if (this.simulator) {
      this.syncFromSim();
      if (!this.timer) {
        this.timer = setInterval(() => this.simulator!.tick(1_000), 1_000);
      }
      return;
    }
    void this.refresh();
    if (!this.timer) {
      this.timer = setInterval(() => void this.refresh(), POLL_MS);
    }
  }

  destroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.listeners.clear();
    this.simListeners.clear();
  }

  async refresh(): Promise<void> {
    if (this.mock || this.simulator) return;
    this.loading = true;
    try {
      const res = await fetch('/api/gama/ui/state', { credentials: 'same-origin' });
      if (!res.ok) {
        this.lastError = `Erro ${res.status} ao carregar dossiês`;
        return;
      }
      const data = (await res.json()) as StateResponse;
      if (data.demo && !this.simulator) {
        this.enableSimulator();
        return;
      }
      this.gate = data.gate;
      this.leads = Array.isArray(data.leads) ? data.leads : [];
      this.lastError = null;
    } catch {
      this.lastError = 'Falha ao conectar com o servidor';
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  getLead(id: string): GamaLead | undefined {
    return this.leads.find((l) => l.id === id);
  }

  pendingLeads(): GamaLead[] {
    return this.leads.filter((l) => l.dossier?.status === 'pendente');
  }

  ownedBy(op: GamaOperator): GamaLead[] {
    return this.leads.filter((l) => l.dossier?.status === 'assumido' && l.dossier.owner === op);
  }

  overdueFollowUps(now = Date.now()): GamaLead[] {
    return this.leads.filter((l) => !l.doNotContact && typeof l.followUpAt === 'number' && l.followUpAt <= now);
  }

  private async postAction(url: string, body: Record<string, unknown>): Promise<GamaActionResult> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operator: this.operator, ...body }),
      });
      const data = (await res.json().catch(() => ({}))) as ActionResponse;
      if (res.status === 409) {
        void this.refresh();
        return { ok: false, conflict: true, error: data.error ?? 'Este dossiê já foi assumido por outro operador.' };
      }
      if (!res.ok || !data.lead) {
        return { ok: false, error: data.error ?? `Erro HTTP ${res.status}` };
      }
      this.upsertLead(data.lead);
      if (data.gate) this.gate = data.gate;
      this.emit();
      return { ok: true, lead: data.lead };
    } catch {
      return { ok: false, error: 'Erro de conexão com o servidor.' };
    }
  }

  private upsertLead(lead: GamaLead): void {
    const idx = this.leads.findIndex((l) => l.id === lead.id);
    if (idx >= 0) this.leads[idx] = lead;
    else this.leads.unshift(lead);
  }

  async claim(leadId: string): Promise<GamaActionResult> {
    const res = this.simulator
      ? this.simulator.claimDossier(leadId, this.operator)
      : await this.postAction(`/api/gama/ui/leads/${encodeURIComponent(leadId)}/claim`, {});
    if (res.ok) this.emitActivity(`Assumiu ${res.lead.businessName}`, '🤝');
    return res;
  }

  async snooze(leadId: string, until?: number): Promise<GamaActionResult> {
    const res = this.simulator
      ? this.simulator.snoozeDossier(leadId, this.operator, until)
      : await this.postAction(`/api/gama/ui/leads/${encodeURIComponent(leadId)}/snooze`, until ? { until } : {});
    if (res.ok) this.emitActivity(`Adiou ${res.lead.businessName}`, '⏰');
    return res;
  }

  async discard(leadId: string, reason?: string): Promise<GamaActionResult> {
    const res = this.simulator
      ? this.simulator.discardDossier(leadId, this.operator, reason)
      : await this.postAction(`/api/gama/ui/leads/${encodeURIComponent(leadId)}/discard`, reason ? { reason } : {});
    if (res.ok) this.emitActivity(`Descartou ${res.lead.businessName}`, '🗑️');
    return res;
  }

  async updatePreview(
    leadId: string,
    patch: { url?: string; status?: ManualPreviewStatus; notes?: string },
  ): Promise<GamaActionResult> {
    const res = this.simulator
      ? this.simulator.updatePreview(leadId, patch, this.operator)
      : await this.postAction(`/api/gama/ui/leads/${encodeURIComponent(leadId)}/preview`, patch);
    if (res.ok) this.emitActivity(`Atualizou prévia de ${res.lead.businessName}`, '🌐');
    return res;
  }

  async markMessageSent(leadId: string, msgId: string): Promise<GamaActionResult> {
    const res = this.simulator
      ? this.simulator.markMessageSent(leadId, msgId, this.operator)
      : await this.postAction(
          `/api/gama/ui/leads/${encodeURIComponent(leadId)}/messages/${encodeURIComponent(msgId)}/sent`,
          {},
        );
    if (res.ok) this.emitActivity(`Registrou envio manual para ${res.lead.businessName}`, '✅');
    return res;
  }

  async setDoNotContact(leadId: string, value: boolean): Promise<GamaActionResult> {
    const res = this.simulator
      ? this.simulator.setDoNotContact(leadId, value, this.operator)
      : await this.postAction(`/api/gama/ui/leads/${encodeURIComponent(leadId)}/do-not-contact`, { value });
    if (res.ok) {
      this.emitActivity(
        value ? `Marcou "não contatar" em ${res.lead.businessName}` : `Removeu "não contatar" de ${res.lead.businessName}`,
        '🚫',
      );
    }
    return res;
  }
}

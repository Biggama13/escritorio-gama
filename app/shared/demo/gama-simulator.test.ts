import { describe, expect, it } from 'vitest';
import { GAMA_MAX_PENDING_DOSSIERS, GAMA_NICHES, type GamaSseEvent } from '../gama-types';
import { GamaSimulator } from './gama-simulator';

const T0 = Date.parse('2026-12-28T12:00:00Z');

describe('GamaSimulator (modo simulador local)', () => {
  it('executa ciclo completo automático: busca -> triagem -> briefing -> dossiê -> proposta -> mensagens', () => {
    const sim = new GamaSimulator();
    const events: GamaSseEvent[] = [];
    sim.onEvent((ev) => events.push(ev));

    sim.setSpeed(5);
    // 6 ciclos (cada um avança com tick >= 4500ms * speed)
    for (let i = 0; i < 6; i++) sim.tick(1_000, T0 + i * 1_000);

    const leads = sim.getLeads();
    expect(leads).toHaveLength(1);
    const lead = leads[0];
    expect(lead.stage).toBe('mensagens');
    expect(lead.triage?.worthBriefing).toBe(true);
    expect(lead.briefing?.toConfirmData.length).toBeGreaterThan(0);
    expect(lead.dossier?.status).toBe('pendente');
    expect(lead.proposal?.priceBRL).toBeGreaterThanOrEqual(300);
    expect(lead.messages.every((m) => m.status === 'rascunho')).toBe(true);
    expect(events.some((e) => e.type === 'dossier_delivered')).toBe(true);
  });

  it('cobre os 6 nichos e as 5 cidades principais da Baixada Santista ao preencher a fila', () => {
    const sim = new GamaSimulator();
    sim.fillQueueToLimit(T0);
    expect(sim.countPendingDossiers()).toBe(GAMA_MAX_PENDING_DOSSIERS);
    const gate = sim.getGate(T0);
    expect(gate.canSearch).toBe(false);
    expect(gate.reason).toBe('queue_limit');

    const cities = new Set(sim.getLeads().map((l) => l.city));
    const niches = new Set(sim.getLeads().map((l) => l.niche));
    expect(cities.size).toBeGreaterThanOrEqual(4);
    expect(niches.size).toBe(GAMA_NICHES.length);
  });

  it('ações humanas offline: claim atômico (409 no segundo), prévia, follow-up vencido e reset', () => {
    const sim = new GamaSimulator();
    const delivered = sim.deliverDossierNow(T0)!;
    expect(delivered).not.toBeNull();
    expect(sim.countPendingDossiers()).toBe(1);

    const c1 = sim.claimDossier(delivered.id, 'lucas', T0);
    expect(c1.ok).toBe(true);
    expect(sim.countPendingDossiers()).toBe(0);

    const c2 = sim.claimDossier(delivered.id, 'nicole', T0 + 100);
    expect(c2.ok).toBe(false);
    if (!c2.ok) {
      expect(c2.status).toBe(409);
      expect(c2.conflict).toBe(true);
    }

    const prev = sim.updatePreview(delivered.id, { url: 'https://previa.test', status: 'pronta' }, 'lucas', T0 + 200);
    expect(prev.ok).toBe(true);

    const overdue = sim.simulateOverdueFollowUp(T0 + 500);
    expect(overdue.followUpAt).toBeLessThan(T0 + 500);

    sim.reset(T0 + 1000);
    expect(sim.getLeads()).toHaveLength(0);
    expect(sim.countPendingDossiers()).toBe(0);
  });
});

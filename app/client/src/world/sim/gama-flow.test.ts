import { describe, expect, it } from 'vitest';
import type { OfficeSnapshot } from '../../../../shared/types';
import type { Appearance, ArtModule, RoomTheme } from '../../art/api';
import { DEFAULT_WORLD_OPTIONS } from '../api';
import { dossierPileState, packetPosition } from './gama-flow';
import { GAMA_AGENT_IDS } from './gama-residents';
import { Sim } from './sim';

const theme: RoomTheme = {
  carpet: '#4f6d8f',
  carpet2: '#486685',
  wall: { base: '#e6e2da', trim: '#9a8f80', pattern: 'plain' },
  accent: '#3f7fd8',
  deskVariant: 'wood',
  chairVariant: 'black',
};

const baseAppearance: Appearance = {
  skin: '#f0c8a0',
  hair: '#3a2a20',
  hairStyle: 'short',
  eyes: '#222',
  top: '#3f7fd8',
  topAccent: '#fff',
  topStyle: 'tshirt',
  bottom: '#333',
  shoes: '#111',
  accessory: 'none',
  accessoryColor: '#000',
  lanyard: null,
  look: 'm',
};

const art = {
  appearanceFromSeed: (_seed: number, opts?: { parts?: Partial<Appearance> }) => ({
    ...baseAppearance,
    ...(opts?.parts ?? {}),
  }),
  roomTheme: () => theme,
} as unknown as ArtModule;

const T0 = 1_700_000_000_000;

function snap(rev = 1): OfficeSnapshot {
  return {
    rev,
    serverTime: T0,
    rooms: [],
    agents: [],
    accounts: [],
    meta: { demo: false, sources: [], startedAt: T0, version: 't' },
  };
}

describe('fluxo visual do Escritório Gama', () => {
  it('dossierPileState mapeia 0..10 dossiês pendentes para os 5 estados visuais (0..4)', () => {
    expect(dossierPileState(-1)).toBe(0);
    expect(dossierPileState(0)).toBe(0);
    expect(dossierPileState(1)).toBe(1);
    expect(dossierPileState(2)).toBe(1);
    expect(dossierPileState(3)).toBe(2);
    expect(dossierPileState(5)).toBe(2);
    expect(dossierPileState(6)).toBe(3);
    expect(dossierPileState(8)).toBe(3);
    expect(dossierPileState(9)).toBe(4);
    expect(dossierPileState(10)).toBe(4);
    expect(dossierPileState(15)).toBe(4);
  });

  it('setPendingDossiers aplica clamp entre 0 e 10', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    sim.setPendingDossiers(12);
    expect(sim.gamaFlow.pendingDossiers).toBe(10);
    sim.setPendingDossiers(-3);
    expect(sim.gamaFlow.pendingDossiers).toBe(0);
    sim.setPendingDossiers(4.9);
    expect(sim.gamaFlow.pendingDossiers).toBe(4);
  });

  it('pacote animado nasce, percorre a rota entre mesas e desaparece ao chegar', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    const clock = { now: T0 };
    sim.applySnapshot(snap(), clock.now);

    expect(sim.triggerPacket('busca', 'analista', 'Lead Novo')).toBe(true);
    expect(sim.gamaFlow.packets).toHaveLength(1);
    const startPos = packetPosition(sim.gamaFlow.packets[0]);

    clock.now += 200;
    sim.update(0.2, clock.now);
    expect(sim.gamaFlow.packets).toHaveLength(1);
    const midPos = packetPosition(sim.gamaFlow.packets[0]);
    expect(Math.hypot(midPos.x - startPos.x, midPos.y - startPos.y)).toBeGreaterThan(2);

    for (let i = 0; i < 60; i++) {
      clock.now += 100;
      sim.update(0.1, clock.now);
      if (!sim.gamaFlow.packets.length) break;
    }
    expect(sim.gamaFlow.packets).toHaveLength(0);
  });

  it('Analista caminha com papéis até Lucas e Nicole, incrementa a pilha e retorna à própria mesa', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    const clock = { now: T0 };
    sim.applySnapshot(snap(), clock.now);
    const analista = sim.chars.get(GAMA_AGENT_IDS.analista)!;
    const lucasDrop = sim.building.spots.find((s) => s.kind === 'dossier' && s.station === 'lucas')!;
    const nicoleDrop = sim.building.spots.find((s) => s.kind === 'dossier' && s.station === 'nicole')!;

    expect(sim.gamaFlow.pendingDossiers).toBe(0);
    expect(sim.triggerDossierDelivery(clock.now, { incrementPending: true })).toBe(true);
    expect(sim.gamaFlow.delivering).toBe(true);

    let sawPapers = false;
    let visitedLucas = false;
    let visitedNicole = false;

    for (let i = 0; i < 30 * 45; i++) {
      clock.now += 1000 / 30;
      sim.update(1 / 30, clock.now);
      if (analista.held === 'papers') sawPapers = true;
      if (analista.tx === lucasDrop.tx && analista.ty === lucasDrop.ty) visitedLucas = true;
      if (analista.tx === nicoleDrop.tx && analista.ty === nicoleDrop.ty) visitedNicole = true;
      if (!sim.gamaFlow.delivering) break;
    }

    expect(sawPapers).toBe(true);
    expect(visitedLucas).toBe(true);
    expect(visitedNicole).toBe(true);
    expect(sim.gamaFlow.pendingDossiers).toBe(1);
    expect(analista.atSpot).toBe(analista.homeSpot);
  });
});

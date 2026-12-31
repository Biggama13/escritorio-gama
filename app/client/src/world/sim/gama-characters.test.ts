import { describe, expect, it } from 'vitest';
import type { AgentInfo, OfficeSnapshot } from '../../../../shared/types';
import type { Appearance, ArtModule, RoomTheme } from '../../art/api';
import { DEFAULT_WORLD_OPTIONS } from '../api';
import { GAMA_AGENT_STATIONS, GAMA_HUMANOS_ID, GAMA_OPERACAO_ID } from '../layout/gama';
import { AFFECTIVE_KINDS } from './gama-couple';
import { GAMA_AGENT_IDS, GAMA_LUCAS_ID, GAMA_NICOLE_ID, GAMA_RESIDENTS } from './gama-residents';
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

function snap(agents: AgentInfo[] = [], rev = 1): OfficeSnapshot {
  return {
    rev,
    serverTime: T0,
    rooms: [],
    agents,
    accounts: [],
    meta: { demo: false, sources: [], startedAt: T0, version: 't' },
  };
}

function run(sim: Sim, clock: { now: number }, seconds: number, until?: () => boolean): void {
  const steps = Math.round(seconds * 30);
  for (let i = 0; i < steps; i++) {
    clock.now += 1000 / 30;
    sim.update(1 / 30, clock.now);
    if (until?.()) return;
  }
}

describe('residentes do Escritório Gama', () => {
  it('nasce com os 7 residentes (5 agentes + Lucas + Nicole) sentados nas suas mesas exatas', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    sim.applySnapshot(snap(), T0);

    expect(sim.chars.size).toBe(7);

    for (const station of GAMA_AGENT_STATIONS) {
      const ch = sim.chars.get(GAMA_AGENT_IDS[station])!;
      expect(ch, station).toBeDefined();
      expect(ch.roomId).toBe(GAMA_OPERACAO_ID);
      const spot = sim.spots.get(ch.homeSpot)!;
      expect(spot.station).toBe(station);
      expect(ch.atSpot).toBe(spot.id);
    }

    const lucas = sim.chars.get(GAMA_LUCAS_ID)!;
    const nicole = sim.chars.get(GAMA_NICOLE_ID)!;
    expect(lucas.roomId).toBe(GAMA_HUMANOS_ID);
    expect(nicole.roomId).toBe(GAMA_HUMANOS_ID);
    expect(sim.spots.get(lucas.homeSpot)!.station).toBe('lucas');
    expect(sim.spots.get(nicole.homeSpot)!.station).toBe('nicole');
    expect(lucas.atSpot).toBe(lucas.homeSpot);
    expect(nicole.atSpot).toBe(nicole.homeSpot);
  });

  it('aparências de Lucas e Nicole seguem a referência visual da Gama', () => {
    const lucas = GAMA_RESIDENTS.find((r) => r.id === GAMA_LUCAS_ID)!;
    const nicole = GAMA_RESIDENTS.find((r) => r.id === GAMA_NICOLE_ID)!;

    expect(lucas.parts.hairStyle).toBe('curly');
    expect(lucas.parts.facialHair).toBe('beard');
    expect(lucas.parts.topStyle).toBe('hoodie');
    expect(lucas.parts.top).toBe('#6e1f2f');

    expect(nicole.parts.hairStyle).toBe('long');
    expect(nicole.parts.accessory).toBe('glasses');
    expect(nicole.parts.topStyle).toBe('blouse');
    expect(nicole.parts.top).toBe('#1f232c');
    expect(nicole.parts.bottom).toBe('#6e4c36');
  });

  it('animações ambiente de Lucas e Nicole nunca os deixam de costas, e Nicole usa celular', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'lively' }), null, { gama: true });
    const clock = { now: T0 };
    sim.applySnapshot(snap(), clock.now);
    const lucas = sim.chars.get(GAMA_LUCAS_ID)!;
    const nicole = sim.chars.get(GAMA_NICOLE_ID)!;

    let nicoleSawPhone = false;
    for (let i = 0; i < 40; i++) {
      lucas.queue.length = 0;
      nicole.queue.length = 0;
      sim.gamaCouple.planAmbient(lucas, clock.now);
      sim.gamaCouple.planAmbient(nicole, clock.now);
      const lStep = lucas.queue[0];
      const nStep = nicole.queue[0];
      if (lStep?.t === 'act') expect(lStep.dir).not.toBe('up');
      if (nStep?.t === 'act') {
        expect(nStep.dir).not.toBe('up');
        if (nStep.held === 'phone') nicoleSawPhone = true;
      }
    }
    expect(nicoleSawPhone).toBe(true);
  });

  it('as 3 animações afetivas (kiss, handhold, flowers) disparam, emitem hearts e retornam às mesas', () => {
    for (const kind of AFFECTIVE_KINDS) {
      const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
      const clock = { now: T0 };
      sim.applySnapshot(snap(), clock.now);
      const lucas = sim.chars.get(GAMA_LUCAS_ID)!;
      const nicole = sim.chars.get(GAMA_NICOLE_ID)!;

      let sawHearts = false;
      let sawFlowers = false;

      expect(sim.triggerAffective(kind, clock.now)).toBe(true);
      expect(sim.gamaCouple.active).toBe(kind);

      const maxSteps = 30 * 40;
      for (let i = 0; i < maxSteps; i++) {
        clock.now += 1000 / 30;
        sim.update(1 / 30, clock.now);
        if (sim.effects.some((e) => e.kind === 'hearts')) sawHearts = true;
        if (lucas.held === 'flowers' || nicole.held === 'flowers') sawFlowers = true;
        sim.effects.length = 0;
        if (sim.gamaCouple.active === null) break;
      }

      expect(sawHearts, `${kind} deve emitir hearts`).toBe(true);
      if (kind === 'flowers') expect(sawFlowers, 'flowers deve usar held flowers').toBe(true);
      expect(lucas.atSpot, `${kind}: Lucas deve voltar para mesa`).toBe(lucas.homeSpot);
      expect(nicole.atSpot, `${kind}: Nicole deve voltar para mesa`).toBe(nicole.homeSpot);
    }
  });

  it('atualiza status/atividade de um agente Gama vindo do snapshot sem duplicar personagem', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    sim.applySnapshot(snap(), T0);
    const busca = sim.chars.get(GAMA_AGENT_IDS.busca)!;
    const incoming: AgentInfo = {
      ...busca.info,
      status: 'working',
      activity: { id: 'ext-1', kind: 'search', icon: '🔎', text: 'Buscando barbearias em Santos', at: T0 + 1000 },
    };
    sim.applySnapshot(snap([incoming], 2), T0 + 1000);

    expect(sim.chars.size).toBe(7);
    expect(sim.chars.get(GAMA_AGENT_IDS.busca)!.info.status).toBe('working');
    expect(sim.chars.get(GAMA_AGENT_IDS.busca)!.info.activity?.text).toBe('Buscando barbearias em Santos');
  });
});

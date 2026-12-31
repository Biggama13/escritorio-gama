import { describe, expect, it } from 'vitest';
import type { Appearance, ArtModule, RoomTheme } from '../../art/api';
import { DEFAULT_WORLD_OPTIONS } from '../api';
import { CORRIDOR_Y, SOUTH_Y } from '../constants';
import { PathFinder } from '../path/astar';
import { Sim } from '../sim/sim';
import { assembleBuilding, coreAreas } from './building';
import { RECEPTION_ID } from './core';
import { columnsFor } from './geometry';
import {
  GAMA_AGENT_STATIONS,
  GAMA_HUMAN_STATIONS,
  GAMA_HUMANOS_ID,
  GAMA_INFRA_ID,
  GAMA_OPERACAO_ID,
  GAMA_ROOMS,
  gamaRoomInfos,
  isGamaRoomId,
  layoutGamaRoom,
} from './gama';
import type { AreaLayout, SpotDef } from './types';

const theme: RoomTheme = {
  carpet: '#4f6d8f',
  carpet2: '#486685',
  wall: { base: '#e6e2da', trim: '#9a8f80', pattern: 'plain' },
  accent: '#3f7fd8',
  deskVariant: 'wood',
  chairVariant: 'black',
};

const rooms = (): AreaLayout[] => GAMA_ROOMS.map((r, slot) => layoutGamaRoom({ id: r.id, slot, seed: r.seed }, theme));
const slots = GAMA_ROOMS.map((_, i) => i);
const building = () => assembleBuilding(columnsFor(slots), rooms());

describe('layout fixo do Escritório Gama', () => {
  it('três salas fixas nas vagas 0, 1 e 2: operação e infra ao norte, Lucas e Nicole ao sul', () => {
    const [op, hum, infra] = rooms();
    expect(op.id).toBe(GAMA_OPERACAO_ID);
    expect(hum.id).toBe(GAMA_HUMANOS_ID);
    expect(infra.id).toBe(GAMA_INFRA_ID);
    expect(op.side).toBe('north');
    expect(hum.side).toBe('south');
    expect(infra.side).toBe('north');
    // Operação e Lucas/Nicole ficam na mesma coluna, frente a frente no corredor
    expect(op.rect.x).toBe(hum.rect.x);
    expect(op.rect.y + op.rect.h).toBe(CORRIDOR_Y);
    expect(hum.rect.y).toBe(SOUTH_Y);
    expect(columnsFor(slots)).toBe(4);
  });

  it('os cinco agentes têm mesa, na ordem do fluxo (da esquerda para a direita)', () => {
    const op = rooms()[0];
    const desks = op.spots.filter((s) => s.kind === 'desk');
    expect(desks.map((s) => s.station)).toEqual([...GAMA_AGENT_STATIONS]);
    const xs = desks.map((s) => s.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(new Set(desks.map((s) => s.rank)).size).toBe(5);
    expect(desks.every((s) => s.seated && s.deskId)).toBe(true);
  });

  it('Lucas e Nicole: mesas de frente para a câmera, cada um com a pilha de dossiês; Nicole com o celular', () => {
    const hum = rooms()[1];
    const desks = hum.spots.filter((s) => s.kind === 'desk');
    expect(desks.map((s) => s.station)).toEqual([...GAMA_HUMAN_STATIONS]);
    expect(desks.every((s) => s.dir === 'down' && s.side === 'N')).toBe(true);
    expect(hum.furniture.filter((f) => f.kind === 'dossier_pile')).toHaveLength(2);
    expect(hum.furniture.filter((f) => f.kind === 'phone_stand')).toHaveLength(1);
    const drops = hum.spots.filter((s) => s.kind === 'dossier');
    expect(drops.map((s) => s.station).sort()).toEqual(['lucas', 'nicole']);
  });

  it('a infra tem racks e o quadro de fila', () => {
    const infra = rooms()[2];
    expect(infra.furniture.filter((f) => f.kind === 'server_rack').length).toBeGreaterThanOrEqual(6);
    expect(infra.wallItems.some((w) => w.kind === 'queue_board')).toBe(true);
  });

  it('cada sala tem placa, interruptor e porta para o corredor', () => {
    for (const room of rooms()) {
      expect(room.signId).toBeDefined();
      expect(room.spots.some((s) => s.kind === 'switch')).toBe(true);
      expect(room.door).toBeDefined();
    }
  });

  it('ids de posto não se repetem e as salas são reconhecidas pelo prefixo', () => {
    const all = rooms().flatMap((r) => r.spots.filter((s) => s.station).map((s) => `${s.kind}:${s.station}`));
    expect(new Set(all).size).toBe(all.length);
    expect(GAMA_ROOMS.every((r) => isGamaRoomId(r.id))).toBe(true);
    expect(isGamaRoomId('/Users/dev/projeto')).toBe(false);
  });

  it('gamaRoomInfos: slots negativos, para as fixas serem criadas antes de qualquer outra sala', () => {
    const infos = gamaRoomInfos(1);
    expect(infos.map((i) => i.id)).toEqual(GAMA_ROOMS.map((r) => r.id));
    expect(infos.every((i) => i.slot < 0)).toBe(true);
    expect([...infos].sort((a, b) => a.slot - b.slot).map((i) => i.id)).toEqual(GAMA_ROOMS.map((r) => r.id));
  });
});

describe('caminhabilidade do prédio da Gama', () => {
  const b = building();
  const reception = coreAreas().find((a) => a.id === RECEPTION_ID)!;
  const elevator = reception.spots.find((s) => s.kind === 'elevator')!;
  const reach = b.grid.reachableFrom(elevator.tx, elevator.ty);
  const reachable = (x: number, y: number) => reach[y * b.grid.w + x] === 1;

  it('todos os spots (mesas, pilhas, racks, descanso) são alcançáveis a partir do elevador', () => {
    expect(b.spots.filter((s) => !reachable(s.tx, s.ty)).map((s) => s.id)).toEqual([]);
  });

  it('o interior inteiro de cada sala é alcançável e as portas conectam ao corredor', () => {
    for (const room of b.rooms) {
      const door = room.door!;
      for (let x = door.x; x < door.x + door.w; x++) {
        for (let y = door.y; y < door.y + door.h; y++) expect(b.grid.walkable(x, y)).toBe(true);
        const outside = room.side === 'north' ? door.y + door.h : door.y - 1;
        expect(outside >= CORRIDOR_Y && outside < SOUTH_Y).toBe(true);
        expect(reachable(x, outside)).toBe(true);
      }
      const r = room.rect;
      for (let y = r.y + 2; y < r.y + 11; y++) for (let x = r.x + 1; x < r.x + 15; x++) if (b.grid.walkable(x, y)) expect(reachable(x, y)).toBe(true);
    }
  });

  it('A* liga cada mesa a todas as outras, às pilhas de dossiê, ao descanso e à infra', () => {
    const finder = new PathFinder(b.grid);
    const out: number[] = [];
    const desks = b.spots.filter((s) => s.kind === 'desk');
    expect(desks).toHaveLength(GAMA_AGENT_STATIONS.length + GAMA_HUMAN_STATIONS.length);
    const targets: SpotDef[] = [
      ...desks,
      ...b.spots.filter((s) => s.kind === 'dossier' || s.kind === 'sofa' || s.kind === 'coffee' || s.kind === 'stool'),
    ];
    for (const from of desks) {
      for (const to of targets) {
        if (from.id === to.id) continue;
        expect(finder.find(from.tx, from.ty, to.tx, to.ty, out), `${from.station} → ${to.id}`).toBe(true);
      }
    }
  });

  it('o Analista chega às duas pilhas de dossiê sem sair do corredor por outro caminho curto demais', () => {
    const finder = new PathFinder(b.grid);
    const out: number[] = [];
    const analista = b.spots.find((s) => s.kind === 'desk' && s.station === 'analista')!;
    for (const who of GAMA_HUMAN_STATIONS) {
      const drop = b.spots.find((s) => s.kind === 'dossier' && s.station === who)!;
      expect(finder.find(analista.tx, analista.ty, drop.tx, drop.ty, out)).toBe(true);
      // desce da Operação, atravessa o corredor e entra na sala dos dois
      expect(out.length / 2).toBeGreaterThan(8);
      const ys = out.filter((_, i) => i % 2 === 1);
      expect(ys.some((y) => y >= CORRIDOR_Y && y < SOUTH_Y)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- simulação em modo Gama

const appearance: Appearance = {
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
const art = { appearanceFromSeed: () => appearance, roomTheme: () => theme } as unknown as ArtModule;
const T0 = 1_700_000_000_000;

function emptySnap(rev: number) {
  return {
    rev,
    serverTime: T0,
    rooms: [],
    agents: [],
    accounts: [],
    meta: { demo: false, sources: [], startedAt: T0, version: 't' },
  };
}

describe('Sim em modo Gama', () => {
  it('cria as três salas fixas, prontas e acesas, mesmo com o snapshot vazio', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    sim.applySnapshot(emptySnap(1), T0);
    expect([...sim.rooms.keys()]).toEqual([...GAMA_ROOMS.map((r) => r.id)]);
    expect(sim.rooms.get(GAMA_OPERACAO_ID)!.slot).toBe(0);
    expect(sim.rooms.get(GAMA_HUMANOS_ID)!.slot).toBe(1);
    expect(sim.rooms.get(GAMA_INFRA_ID)!.slot).toBe(2);
    for (const r of sim.rooms.values()) {
      expect(r.phase).toBe('ready');
      expect(r.lightOn).toBe(true);
    }
    expect(sim.building.cols).toBe(4);
  });

  it('as salas fixas não são desmontadas, mesmo sem ninguém e depois de muito tempo', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null, { gama: true });
    let now = T0;
    sim.applySnapshot(emptySnap(1), now);
    for (let i = 0; i < 30 * 90; i++) {
      now += 1000 / 30;
      sim.update(1 / 30, now);
      if (i % 300 === 0) sim.applySnapshot(emptySnap(2 + i), now);
    }
    expect(sim.rooms.size).toBe(3);
    for (const r of sim.rooms.values()) {
      expect(r.phase).toBe('ready');
      expect(r.lightOn).toBe(true);
    }
    expect(sim.building.cols).toBe(4);
  });

  it('sem o modo Gama o comportamento de sempre continua: nenhuma sala fixa', () => {
    const sim = new Sim(art, () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), null);
    sim.applySnapshot(emptySnap(1), T0);
    expect(sim.rooms.size).toBe(0);
  });
});

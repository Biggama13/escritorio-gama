// Mapa fixo do Escritório Gama: no lugar das salas de projeto que chegam e saem, três salas sempre presentes ao lado do
// núcleo do prédio (recepção, banheiros, copa e lounge, que seguem como descanso):
//
//   slot 0 (norte)  Operação        os cinco agentes em fila, na ordem do fluxo: Busca → Analista → Briefing → Propostas → Mensagens
//   slot 1 (sul)    Lucas e Nicole  as duas mesas, de frente para a câmera, com a pilha de dossiês de cada um e o celular da Nicole
//   slot 2 (norte)  Infra           racks do Muse AI, quadro de fila e mesa de operações
//
// As salas ficam frente a frente no corredor (a Operação ao norte e a dos dois ao sul, na mesma coluna), então o pacote de
// dados e o Analista com o dossiê só atravessam o corredor. Cada mesa leva um `station` (id fixo) nos spots, para as fases
// seguintes (personagens e animações de fluxo) acharem o lugar de cada um sem depender da ordem dos assentos.
import type { RoomInfo } from '../../../../shared/types';
import { type Dir, type RoomTheme, type WallStyle } from '../../art/api';
import { DOOR_W, DOOR_X, TILE } from '../constants';
import { AreaBuilder, type SpotOpts } from './builder';
import { slotRect, slotSide } from './geometry';
import type { AreaLayout, SpotDef, SpotKind } from './types';
import type { RoomInput } from './room';

export const GAMA_OPERACAO_ID = 'gama:operacao';
export const GAMA_HUMANOS_ID = 'gama:humanos';
export const GAMA_INFRA_ID = 'gama:infra';

/** Salas fixas, na ordem das vagas do prédio (0, 1, 2). */
export const GAMA_ROOMS = [
  { id: GAMA_OPERACAO_ID, name: 'Operação', seed: 0x6a3a01 },
  { id: GAMA_HUMANOS_ID, name: 'Lucas e Nicole', seed: 0x6a3a02 },
  { id: GAMA_INFRA_ID, name: 'Infra', seed: 0x6a3a03 },
] as const;

/** Os cinco postos de IA, na ordem do fluxo visual principal (da esquerda para a direita na sala Operação). */
export const GAMA_AGENT_STATIONS = ['busca', 'analista', 'briefing', 'propostas', 'mensagens'] as const;
export type GamaAgentStation = (typeof GAMA_AGENT_STATIONS)[number];
/** Os dois humanos (decorativos): cada um com a sua mesa. */
export const GAMA_HUMAN_STATIONS = ['lucas', 'nicole'] as const;
export type GamaHumanStation = (typeof GAMA_HUMAN_STATIONS)[number];
export type GamaStation = GamaAgentStation | GamaHumanStation;

export function isGamaRoomId(id: string): boolean {
  return id.startsWith('gama:');
}

/**
 * As salas fixas como o snapshot as descreveria. Os slots são negativos de propósito: o simulador cria as salas na ordem
 * do slot, então estas vêm antes de qualquer outra e ficam com as vagas 0, 1 e 2 do prédio.
 */
export function gamaRoomInfos(createdAt: number): RoomInfo[] {
  return GAMA_ROOMS.map((r, i) => ({ id: r.id, name: r.name, path: r.id, slot: i - GAMA_ROOMS.length, seed: r.seed, createdAt }));
}

const PALETTE = {
  ops: { wall: { base: '#e3e9f1', trim: '#7d8fa8', pattern: 'plain' } satisfies WallStyle, tint: '#3d6ea8' },
  humans: { wall: { base: '#efe6e4', trim: '#a07a80', pattern: 'plain' } satisfies WallStyle, tint: '#8a3b4a' },
  infra: { wall: { base: '#dde6e8', trim: '#6f8f96', pattern: 'plain' } satisfies WallStyle, tint: '#3f7f86' },
};

/** Cor de cada posto de IA: tapete sob a mesa e cadeira, para os cinco se distinguirem de longe. */
const STATION_COLOR: Record<GamaAgentStation, { rug: string; chair: string }> = {
  busca: { rug: '#3d6ea8', chair: 'blue' },
  analista: { rug: '#c47f3f', chair: 'red' },
  briefing: { rug: '#5b8f6a', chair: 'green' },
  propostas: { rug: '#8a5ba8', chair: 'gray' },
  mensagens: { rug: '#b24a58', chair: 'black' },
};

const PLANTS_TALL = ['palm', 'ficus', 'monstera', 'bonsai'] as const;

/** Escolhe o layout fixo pelo id da sala. */
export function layoutGamaRoom(room: RoomInput, _theme?: RoomTheme): AreaLayout {
  switch (room.id) {
    case GAMA_OPERACAO_ID:
      return layoutOperacao(room);
    case GAMA_HUMANOS_ID:
      return layoutHumanos(room);
    case GAMA_INFRA_ID:
      return layoutInfra(room);
    default:
      throw new Error(`sala Gama desconhecida: ${room.id}`);
  }
}

interface Shell {
  b: AreaBuilder;
  north: boolean;
  spot(kind: SpotKind, lx: number, ly: number, dir: Dir, o?: SpotOpts): SpotDef;
}

/** Piso, paredes, porta para o corredor, caminhabilidade e interruptor: igual às salas de projeto, no estilo da sala. */
function shell(room: RoomInput, p: { wall: WallStyle; tint: string }): Shell {
  const rect = slotRect(room.slot);
  const north = slotSide(room.slot) === 'north';
  const b = new AreaBuilder(room.id, 'room', rect);
  const area = b.area;
  area.side = north ? 'north' : 'south';
  const door = { lx: DOOR_X, w: DOOR_W };
  b.floor('marble', 0, 0, 16, 12, room.seed);
  area.floorTint = p.tint;
  b.rug(DOOR_X - 0.25, north ? 9.5 : 2, DOOR_W + 0.5, 1.25, p.tint, room.seed + 1);
  if (north) {
    b.face(0.5, 15, p.wall);
    b.south(0.5, 15, 11, p.wall, [door]);
  } else {
    b.face(0.5, 15, p.wall, [door]);
    b.south(0.5, 15, 11, { ...p.wall, exterior: true });
    b.wall('door_frame', DOOR_X + DOOR_W / 2, undefined, { order: 0.05 });
  }
  b.cap(0, 0, 0.5, 12, p.wall);
  b.cap(15.5, 0, 0.5, 12, p.wall);
  b.walk(1, 2, 14, 9);
  area.door = north ? { x: rect.x + DOOR_X, y: rect.y + 11, w: DOOR_W, h: 1 } : { x: rect.x + DOOR_X, y: rect.y, w: DOOR_W, h: 2 };
  b.walk(area.door.x - rect.x, area.door.y - rect.y, area.door.w, area.door.h);
  // interruptor ao lado da porta
  if (north) {
    b.wall('light_switch', DOOR_X - 0.5, 'on', { ly: 12, on: 'south', order: 0.8 });
    b.spot('switch', DOOR_X - 1, 10, 'down', { dy: -1 });
  } else {
    b.wall('light_switch', DOOR_X - 0.5, 'on', { order: 0.8 });
    b.spot('switch', DOOR_X - 1, 2, 'up', { dy: -3 });
  }
  return { b, north, spot: (kind, lx, ly, dir, o) => b.spot(kind, lx, ly, dir, o) };
}

/** Sombreamento da luz apagada (as salas ao norte deixam a mureta sul clara) e fechamento do layout. */
function finish(sh: Shell): AreaLayout {
  const area = sh.b.build();
  const r = area.rect;
  const p = { x: r.x * TILE, y: r.y * TILE, w: r.w * TILE, h: r.h * TILE };
  area.shade = sh.north ? { x: p.x, y: p.y, w: p.w, h: p.h - TILE } : p;
  return area;
}

/** Posições (colunas locais da mesa de 2 tiles) dos cinco postos: 1, 4, 7, 10, 13, com um tile de vão entre elas. */
const STATION_X = [1, 4, 7, 10, 13] as const;

function layoutOperacao(room: RoomInput): AreaLayout {
  const sh = shell(room, PALETTE.ops);
  const b = sh.b;
  b.area.signId = b.wall('sign', 8, undefined, { order: 0.95 });
  b.wall('queue_board', 3, undefined, { order: 0.6 });
  b.wall('clock', 11, undefined, { order: 0.7 });
  b.wall('window', 13.5, undefined, { order: 0.4 });

  // esteira do fluxo: uma faixa clara à frente das mesas, por onde o pacote de dados e o Analista passam
  b.rug(1, 7, 14, 1.4, '#9db8d6', room.seed + 2);
  GAMA_AGENT_STATIONS.forEach((station, i) => {
    const x = STATION_X[i];
    const c = STATION_COLOR[station];
    b.rug(x - 0.25, 4.2, 2.5, 2.8, c.rug, room.seed + 10 + i);
    const desk = b.furn('desk', x, 4, 'white', { order: 0.4 + i * 0.01, seat: `S${i}` });
    b.seat('desk', 'office_chair', x, 5, 'up', c.chair, { dx: TILE / 2, deskId: desk, rank: i, side: 'S', station, order: 0.6 + i * 0.01 });
  });

  // apoio nos cantos de baixo: impressora (saída de papéis), arquivo, plantas e lixeira
  b.furn('plant_tall', 1, 10, PLANTS_TALL[0], { order: 0.2 });
  b.furn('printer', 3, 10, undefined, { order: 0.21 });
  b.furn('filing_cabinet', 4, 10, undefined, { order: 0.22 });
  b.furn('trash_bin', 11, 10, undefined, { order: 0.23 });
  b.furn('plant_small', 12, 10, 'fern', { order: 0.24 });
  b.furn('plant_tall', 14, 10, PLANTS_TALL[1], { order: 0.25 });
  b.furn('plant_tall', 1, 2, PLANTS_TALL[2], { order: 0.26 });
  b.furn('plant_tall', 14, 2, PLANTS_TALL[3], { order: 0.27 });
  sh.spot('stand', 6, 9, 'up', { dy: -2 });
  sh.spot('stand', 10, 9, 'up', { dy: -2 });
  return finish(sh);
}

function layoutHumanos(room: RoomInput): AreaLayout {
  const sh = shell(room, PALETTE.humans);
  const b = sh.b;
  b.area.signId = b.wall('sign', 11, undefined, { order: 0.95 });
  b.wall('whiteboard', 3, undefined, { order: 0.6 });
  b.wall('clock', 14, undefined, { order: 0.7 });

  b.rug(3, 3, 10, 4.2, '#8a3b4a', room.seed + 2);
  // Mesas de frente para a câmera (desk_back + cadeira virada para baixo): o rosto, o cabelo e a barba/óculos aparecem.
  const desk = (station: GamaHumanStation, x: number, variant: string, chair: string, rank: number) => {
    const d = b.furn('desk_back', x, 5, variant, { order: 0.35 + rank * 0.05, seat: `N${rank}` });
    b.seat('desk', 'office_chair_front', x, 4, 'down', chair, { dx: TILE / 2, deskId: d, rank, side: 'N', station, order: 0.55 + rank * 0.03 });
  };
  desk('lucas', 4, 'dark', 'red', 0);
  desk('nicole', 10, 'white', 'gray', 1);
  // Pilhas de dossiês nas faces internas das duas mesas; o Analista entrega no vão do meio (colunas 7 e 8).
  b.furn('dossier_pile', 6, 5, undefined, { order: 0.45 });
  b.furn('dossier_pile', 9, 5, undefined, { order: 0.46 });
  sh.spot('dossier', 7, 5, 'left', { station: 'lucas', group: 'dossier:lucas' });
  sh.spot('dossier', 8, 5, 'right', { station: 'nicole', group: 'dossier:nicole' });
  // O celular da Nicole, em destaque, na lateral externa da mesa dela.
  b.furn('phone_stand', 12, 5, undefined, { order: 0.47 });
  b.furn('floor_lamp', 3, 5, undefined, { order: 0.3 });

  // cantinho do casal: poltronas e mesinha de centro (também serve de ponto de descanso)
  b.rug(2.5, 8.2, 6, 2.4, '#d7c8a8', room.seed + 3);
  b.seat('armchair', 'armchair', 3, 9, 'right', 'right', { order: 0.62 });
  b.furn('coffee_table', 4, 9, undefined, { order: 0.6 });
  b.seat('armchair', 'armchair', 6, 9, 'left', 'left', { order: 0.63 });
  b.furn('bookshelf', 11, 2, undefined, { order: 0.25 });
  b.furn('plant_tall', 14, 2, PLANTS_TALL[1], { order: 0.2 });
  b.furn('plant_tall', 14, 10, PLANTS_TALL[2], { order: 0.21 });
  b.furn('plant_small', 12, 10, 'flower', { order: 0.22 });
  sh.spot('stand', 9, 9, 'up', { dy: -2 });
  sh.spot('stand', 12, 8, 'up', { dy: -2 });
  return finish(sh);
}

function layoutInfra(room: RoomInput): AreaLayout {
  const sh = shell(room, PALETTE.infra);
  const b = sh.b;
  b.area.signId = b.wall('sign', 3.5, undefined, { order: 0.95 });
  // Quadro de fila: 10 vagas (estado = dossiês pendentes; o quadro dinâmico vem na fase do fluxo).
  b.wall('queue_board', 8, undefined, { order: 0.6 });
  b.wall('clock', 11.5, undefined, { order: 0.7 });
  b.wall('window', 13.75, undefined, { order: 0.4 });

  // racks em dois bancos junto à parede, com o quadro de fila no vão do meio
  for (const x of [2, 3, 4, 5, 10, 11, 12, 13]) b.furn('server_rack', x, 2, undefined, { order: 0.2 + x * 0.005 });
  b.rug(5.5, 3.6, 5, 5.2, '#3f7f86', room.seed + 2);
  b.furn('meeting_table', 6, 5, undefined, { order: 0.45 });
  b.seat('stool', 'stool', 6, 4, 'down', undefined, { order: 0.65 });
  b.seat('stool', 'stool', 8, 4, 'down', undefined, { order: 0.66 });
  b.seat('stool', 'stool', 6, 7, 'up', undefined, { order: 0.67 });
  b.seat('stool', 'stool', 8, 7, 'up', undefined, { order: 0.68 });
  b.furn('printer', 1, 7, undefined, { order: 0.3 });
  b.furn('binder_shelf', 1, 8, undefined, { order: 0.31 });
  b.furn('binder_shelf', 14, 7, undefined, { order: 0.32 });
  b.furn('filing_cabinet', 14, 8, undefined, { order: 0.33 });
  b.furn('plant_tall', 1, 10, PLANTS_TALL[0], { order: 0.2 });
  b.furn('plant_tall', 14, 10, PLANTS_TALL[1], { order: 0.21 });
  b.furn('trash_bin', 4, 10, undefined, { order: 0.22 });
  sh.spot('stand', 3, 8, 'right');
  sh.spot('stand', 12, 8, 'left');
  return finish(sh);
}

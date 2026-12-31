// Comportamento ambiente de Lucas e Nicole (sempre com o rosto visível na cadeira)
// e as 3 animações afetivas aleatórias do casal: beijo, andar de mãos dadas e entrega de flores.
import type { Dir, HeldItem, Pose } from '../../art/api';
import { CORRIDOR_Y } from '../constants';
import { GAMA_HUMANOS_ID } from '../layout/gama';
import type { Character } from './character';
import { GAMA_LUCAS_ID, GAMA_NICOLE_ID } from './gama-residents';
import type { Sim } from './sim';

export type AffectiveKind = 'kiss' | 'handhold' | 'flowers';
export const AFFECTIVE_KINDS: readonly AffectiveKind[] = ['kiss', 'handhold', 'flowers'];

interface AmbientChoice {
  pose: Pose;
  dir: Dir;
  held?: HeldItem;
  weight: number;
}

// Nunca usar dir 'up' — Lucas e Nicole ficam de frente/perfil para manter rosto, cabelo e óculos/barba visíveis.
const LUCAS_AMBIENT: readonly AmbientChoice[] = [
  { pose: 'type', dir: 'down', weight: 35 },
  { pose: 'sit', dir: 'down', weight: 25 },
  { pose: 'sit', dir: 'right', weight: 25 },
  { pose: 'sit', dir: 'left', weight: 15 },
];

const NICOLE_AMBIENT: readonly AmbientChoice[] = [
  { pose: 'read', dir: 'down', held: 'phone', weight: 40 },
  { pose: 'read', dir: 'right', held: 'phone', weight: 15 },
  { pose: 'type', dir: 'down', weight: 15 },
  { pose: 'read', dir: 'left', held: 'papers', weight: 15 },
  { pose: 'sit', dir: 'left', weight: 15 },
];

const MIN_INTERVAL_MS = 50_000;
const MAX_INTERVAL_MS = 110_000;
const MAX_BUSY_MS = 25_000;

function pickWeighted<T extends { weight: number }>(rng: () => number, items: readonly T[]): T {
  let total = 0;
  for (const it of items) total += it.weight;
  let r = rng() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it;
  }
  return items[0];
}

function between(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

export class GamaCouple {
  active: AffectiveKind | null = null;
  private nextAt = 0;
  private busyUntil = 0;
  private seq = 0;

  constructor(private readonly sim: Sim) {}

  /** Animação ambiente na própria mesa, garantindo que rosto/cabelo/acessórios fiquem visíveis. */
  planAmbient(ch: Character, _now: number): boolean {
    if (this.active) return false;
    const isNicole = ch.id === GAMA_NICOLE_ID;
    const choice = pickWeighted(ch.rng, isNicole ? NICOLE_AMBIENT : LUCAS_AMBIENT);
    const ms = between(ch.rng, 2_500, 6_000);
    ch.queue.push({
      t: 'act',
      pose: choice.pose,
      dir: choice.dir,
      held: choice.held ?? 'none',
      seated: true,
      ms,
    });
    return true;
  }

  update(now: number): void {
    const lucas = this.sim.chars.get(GAMA_LUCAS_ID);
    const nicole = this.sim.chars.get(GAMA_NICOLE_ID);
    if (!lucas || !nicole) return;

    if (this.active) {
      const done =
        (!lucas.step && !lucas.queue.length && !nicole.step && !nicole.queue.length) ||
        now >= this.busyUntil;
      if (done) {
        this.active = null;
        this.nextAt = now + between(lucas.rng, MIN_INTERVAL_MS, MAX_INTERVAL_MS);
      }
      return;
    }

    if (!this.nextAt) {
      this.nextAt = now + between(lucas.rng, MIN_INTERVAL_MS, MAX_INTERVAL_MS);
      return;
    }

    if (now >= this.nextAt && lucas.atSpot === lucas.homeSpot && nicole.atSpot === nicole.homeSpot) {
      const kind = AFFECTIVE_KINDS[this.seq++ % AFFECTIVE_KINDS.length];
      this.trigger(kind, now);
    }
  }

  trigger(kind: AffectiveKind, now: number): boolean {
    const lucas = this.sim.chars.get(GAMA_LUCAS_ID);
    const nicole = this.sim.chars.get(GAMA_NICOLE_ID);
    if (!lucas || !nicole) return false;

    const lHome = this.sim.spots.get(lucas.homeSpot);
    const nHome = this.sim.spots.get(nicole.homeSpot);
    if (!lHome || !nHome) return false;

    this.sim.clearPlan(lucas);
    this.sim.clearPlan(nicole);
    this.active = kind;
    this.busyUntil = now + MAX_BUSY_MS;

    const emitHearts = (at: number, targetId: string) => {
      this.sim.emitEffect({ kind: 'hearts', charId: targetId, at });
    };

    if (kind === 'kiss') {
      const drop = this.findSpot('dossier', 'nicole') ?? this.walkableNear(nHome.tx - 1, nHome.ty);
      if (lucas.atSpot) lucas.queue.push({ t: 'exit' });
      lucas.queue.push(
        { t: 'go', tx: drop.tx, ty: drop.ty, dir: 'right' },
        {
          t: 'do',
          fn: () => {
            emitHearts(this.sim.now, GAMA_LUCAS_ID);
            emitHearts(this.sim.now, GAMA_NICOLE_ID);
            lucas.sayText = '❤️';
            lucas.sayAt = this.sim.now;
            lucas.sayUntil = this.sim.now + 2_400;
            nicole.sayText = '❤️';
            nicole.sayAt = this.sim.now;
            nicole.sayUntil = this.sim.now + 2_400;
          },
        },
        { t: 'act', pose: 'stand', dir: 'right', ms: 2_400 },
        { t: 'go', tx: lHome.tx, ty: lHome.ty, fx: lHome.x, fy: lHome.y, dir: 'down' },
        { t: 'enter', spot: lHome.id },
      );
      if (nicole.atSpot && nicole.atSpot !== nHome.id) nicole.queue.push({ t: 'exit' });
      if (nicole.atSpot !== nHome.id) {
        nicole.queue.push(
          { t: 'go', tx: nHome.tx, ty: nHome.ty, fx: nHome.x, fy: nHome.y, dir: 'left' },
          { t: 'enter', spot: nHome.id },
        );
      }
      nicole.queue.push(
        { t: 'act', pose: 'sit', dir: 'left', seated: true, ms: 3_600 },
        { t: 'act', pose: 'sit', dir: 'down', seated: true, ms: 1_200 },
      );
      return true;
    }

    if (kind === 'flowers') {
      const drop = this.findSpot('dossier', 'nicole') ?? this.walkableNear(nHome.tx - 1, nHome.ty);
      if (lucas.atSpot) lucas.queue.push({ t: 'exit' });
      lucas.queue.push(
        { t: 'go', tx: drop.tx, ty: drop.ty, dir: 'right', held: 'flowers' },
        { t: 'act', pose: 'stand', dir: 'right', held: 'flowers', ms: 1_800 },
        {
          t: 'do',
          fn: () => {
            emitHearts(this.sim.now, GAMA_LUCAS_ID);
            emitHearts(this.sim.now, GAMA_NICOLE_ID);
            nicole.sayText = '💐';
            nicole.sayAt = this.sim.now;
            nicole.sayUntil = this.sim.now + 2_800;
          },
        },
        { t: 'act', pose: 'stand', dir: 'right', held: 'none', ms: 900 },
        { t: 'go', tx: lHome.tx, ty: lHome.ty, fx: lHome.x, fy: lHome.y, dir: 'down' },
        { t: 'enter', spot: lHome.id },
      );
      if (nicole.atSpot && nicole.atSpot !== nHome.id) nicole.queue.push({ t: 'exit' });
      if (nicole.atSpot !== nHome.id) {
        nicole.queue.push(
          { t: 'go', tx: nHome.tx, ty: nHome.ty, fx: nHome.x, fy: nHome.y, dir: 'left' },
          { t: 'enter', spot: nHome.id },
        );
      }
      nicole.queue.push(
        { t: 'act', pose: 'sit', dir: 'left', seated: true, ms: 2_600 },
        { t: 'act', pose: 'cheer', dir: 'left', seated: true, ms: 1_800 },
        { t: 'act', pose: 'sit', dir: 'down', held: 'flowers', seated: true, ms: 3_500 },
      );
      return true;
    }

    // handhold: caminhar lado a lado até o corredor, parar com corações e voltar às mesas
    const room = this.sim.rooms.get(GAMA_HUMANOS_ID);
    const doorX = room?.layout.door ? room.layout.door.x : lHome.tx + 2;
    const midY = room ? room.layout.rect.y + 3 : lHome.ty;
    const meetL = this.walkableNear(doorX, midY);
    const meetN = this.walkableNear(doorX + 1, midY);
    const walkL = this.walkableNear(doorX, CORRIDOR_Y + 2);
    const walkN = this.walkableNear(doorX + 1, CORRIDOR_Y + 2);

    if (lucas.atSpot) lucas.queue.push({ t: 'exit' });
    if (nicole.atSpot) nicole.queue.push({ t: 'exit' });

    lucas.queue.push(
      { t: 'go', tx: meetL.tx, ty: meetL.ty, dir: 'right' },
      { t: 'go', tx: walkL.tx, ty: walkL.ty, dir: 'down' },
      {
        t: 'do',
        fn: () => {
          emitHearts(this.sim.now, GAMA_LUCAS_ID);
          emitHearts(this.sim.now, GAMA_NICOLE_ID);
          lucas.sayText = '💑';
          lucas.sayAt = this.sim.now;
          lucas.sayUntil = this.sim.now + 2_200;
          nicole.sayText = '💑';
          nicole.sayAt = this.sim.now;
          nicole.sayUntil = this.sim.now + 2_200;
        },
      },
      { t: 'act', pose: 'stand', dir: 'right', ms: 2_200 },
      { t: 'go', tx: meetL.tx, ty: meetL.ty, dir: 'down' },
      { t: 'go', tx: lHome.tx, ty: lHome.ty, fx: lHome.x, fy: lHome.y, dir: 'down' },
      { t: 'enter', spot: lHome.id },
    );

    nicole.queue.push(
      { t: 'go', tx: meetN.tx, ty: meetN.ty, dir: 'left' },
      { t: 'go', tx: walkN.tx, ty: walkN.ty, dir: 'down' },
      { t: 'act', pose: 'stand', dir: 'left', ms: 2_200 },
      { t: 'go', tx: meetN.tx, ty: meetN.ty, dir: 'down' },
      { t: 'go', tx: nHome.tx, ty: nHome.ty, fx: nHome.x, fy: nHome.y, dir: 'down' },
      { t: 'enter', spot: nHome.id },
    );
    return true;
  }

  private findSpot(kind: 'dossier', station: string): { tx: number; ty: number } | null {
    const s = this.sim.building.spots.find((p) => p.kind === kind && p.station === station);
    return s ? { tx: s.tx, ty: s.ty } : null;
  }

  private walkableNear(tx: number, ty: number): { tx: number; ty: number } {
    if (this.sim.building.grid.walkable(tx, ty)) return { tx, ty };
    const n = this.sim.building.grid.nearestWalkable(tx, ty, 6);
    return n ? { tx: n.x, ty: n.y } : { tx, ty };
  }
}

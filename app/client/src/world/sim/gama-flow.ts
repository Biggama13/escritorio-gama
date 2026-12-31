// Animações de fluxo do Escritório Gama:
// 1. Pacote de dados luminoso percorrendo o corredor entre mesas das estações de IA.
// 2. Entrega física do dossiê pelo Analista carregando papéis até as mesas de Lucas e Nicole.
// 3. Estado visual da pilha de dossiês (0..4) e do quadro de fila (0..10).
import { GAMA_MAX_PENDING_DOSSIERS } from '../../../../shared/gama-types';
import { FOOT_DX, FOOT_DY, TILE } from '../constants';
import type { GamaAgentStation } from '../layout/gama';
import { GAMA_AGENT_IDS, GAMA_LUCAS_ID, GAMA_NICOLE_ID } from './gama-residents';
import type { Sim } from './sim';

export interface DataPacket {
  id: number;
  from: GamaAgentStation;
  to: GamaAgentStation;
  waypoints: { x: number; y: number }[];
  /** Distância acumulada percorrida ao longo da rota (px). */
  distance: number;
  /** Comprimento total da rota (px). */
  totalLength: number;
  /** Velocidade em px/s. */
  speed: number;
  label?: string;
  color: string;
}

const STATION_PACKET_COLOR: Readonly<Record<GamaAgentStation, string>> = {
  busca: '#5da0f0',
  analista: '#f2b14e',
  briefing: '#60c482',
  propostas: '#b382df',
  mensagens: '#eb6e7e',
};

/** Converte quantidade de dossiês pendentes (0..10) para o estado visual da pilha (0..4). */
export function dossierPileState(pendingDossiers: number): number {
  const n = Math.max(0, Math.floor(pendingDossiers));
  if (n === 0) return 0;
  if (n <= 2) return 1;
  if (n <= 5) return 2;
  if (n <= 8) return 3;
  return 4;
}

/** Posição atual (px de mundo) de um pacote em trânsito. */
export function packetPosition(p: DataPacket): { x: number; y: number } {
  const pts = p.waypoints;
  if (!pts.length) return { x: 0, y: 0 };
  if (pts.length === 1 || p.distance <= 0) return pts[0];
  let rem = p.distance;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg <= 1e-4) continue;
    if (rem <= seg) {
      const t = rem / seg;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    rem -= seg;
  }
  return pts[pts.length - 1];
}

function polylineLength(pts: readonly { x: number; y: number }[]): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return len;
}

export class GamaFlow {
  pendingDossiers = 0;
  readonly packets: DataPacket[] = [];
  delivering = false;
  private seq = 1;

  constructor(private readonly sim: Sim) {}

  setPendingDossiers(count: number): void {
    this.pendingDossiers = Math.max(0, Math.min(GAMA_MAX_PENDING_DOSSIERS, Math.floor(count)));
  }

  /** Dispara um pacote luminoso entre duas estações da sala Operação pelo corredor/faixa frontal. */
  sendPacket(from: GamaAgentStation, to: GamaAgentStation, label?: string): boolean {
    const fromSpot = this.sim.building.spots.find((s) => s.kind === 'desk' && s.station === from);
    const toSpot = this.sim.building.spots.find((s) => s.kind === 'desk' && s.station === to);
    if (!fromSpot || !toSpot) return false;

    const startPx = { x: fromSpot.x, y: fromSpot.y + 4 };
    const endPx = { x: toSpot.x, y: toSpot.y + 4 };
    const aisleFrom = { tx: fromSpot.tx, ty: fromSpot.ty + 2 };
    const aisleTo = { tx: toSpot.tx, ty: toSpot.ty + 2 };

    const waypoints: { x: number; y: number }[] = [startPx];
    const path: number[] = [];
    const found =
      this.sim.building.grid.walkable(aisleFrom.tx, aisleFrom.ty) &&
      this.sim.building.grid.walkable(aisleTo.tx, aisleTo.ty) &&
      this.sim.finder.find(aisleFrom.tx, aisleFrom.ty, aisleTo.tx, aisleTo.ty, path);

    if (found && path.length >= 2) {
      waypoints.push({ x: aisleFrom.tx * TILE + FOOT_DX, y: aisleFrom.ty * TILE + FOOT_DY });
      for (let i = 0; i < path.length; i += 2) {
        waypoints.push({ x: path[i] * TILE + FOOT_DX, y: path[i + 1] * TILE + FOOT_DY });
      }
    } else {
      const midY = Math.max(startPx.y, endPx.y) + 28;
      waypoints.push({ x: startPx.x, y: midY }, { x: endPx.x, y: midY });
    }
    waypoints.push(endPx);

    const totalLength = polylineLength(waypoints);
    this.packets.push({
      id: this.seq++,
      from,
      to,
      waypoints,
      distance: 0,
      totalLength,
      speed: 96,
      label,
      color: STATION_PACKET_COLOR[from],
    });
    return true;
  }

  /**
   * O Analista levanta da mesa carregando papéis, caminha até a mesa de Lucas,
   * depois até a mesa de Nicole, incrementa a pilha (opcional) e retorna à própria mesa.
   */
  deliverDossier(now: number, opts?: { incrementPending?: boolean; label?: string }): boolean {
    const analista = this.sim.chars.get(GAMA_AGENT_IDS.analista);
    if (!analista) return false;
    const aHome = this.sim.spots.get(analista.homeSpot);
    const lucasDrop = this.sim.building.spots.find((s) => s.kind === 'dossier' && s.station === 'lucas');
    const nicoleDrop = this.sim.building.spots.find((s) => s.kind === 'dossier' && s.station === 'nicole');
    if (!aHome || !lucasDrop || !nicoleDrop) return false;

    const lucas = this.sim.chars.get(GAMA_LUCAS_ID);
    const nicole = this.sim.chars.get(GAMA_NICOLE_ID);
    const inc = opts?.incrementPending !== false;

    this.sim.clearPlan(analista);
    this.delivering = true;
    analista.sayText = opts?.label ? `📄 ${opts.label}` : '📄 Dossiê!';
    analista.sayAt = now;
    analista.sayUntil = now + 2_600;

    if (analista.atSpot) analista.queue.push({ t: 'exit' });
    analista.queue.push(
      { t: 'go', tx: lucasDrop.tx, ty: lucasDrop.ty, dir: 'left', held: 'papers' },
      {
        t: 'do',
        fn: () => {
          if (lucas && lucas.atSpot === lucas.homeSpot) {
            lucas.dir = 'right';
            this.sim.emitEffect({ kind: 'sparkle', charId: GAMA_LUCAS_ID, at: this.sim.now });
          }
        },
      },
      { t: 'act', pose: 'stand', dir: 'left', held: 'papers', ms: 900 },
      { t: 'go', tx: nicoleDrop.tx, ty: nicoleDrop.ty, dir: 'right', held: 'papers' },
      {
        t: 'do',
        fn: () => {
          if (inc) this.setPendingDossiers(this.pendingDossiers + 1);
          if (nicole && nicole.atSpot === nicole.homeSpot) {
            nicole.dir = 'left';
            this.sim.emitEffect({ kind: 'sparkle', charId: GAMA_NICOLE_ID, at: this.sim.now });
          }
        },
      },
      { t: 'act', pose: 'stand', dir: 'right', held: 'none', ms: 900 },
      { t: 'go', tx: aHome.tx, ty: aHome.ty, fx: aHome.x, fy: aHome.y, dir: aHome.dir },
      { t: 'enter', spot: aHome.id },
      {
        t: 'do',
        fn: () => {
          this.delivering = false;
        },
      },
    );
    return true;
  }

  update(dt: number): void {
    const d = Math.max(0, dt);
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const p = this.packets[i];
      p.distance += p.speed * d;
      if (p.distance >= p.totalLength) {
        this.packets.splice(i, 1);
      }
    }
  }
}

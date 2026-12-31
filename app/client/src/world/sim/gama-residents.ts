// Residentes fixos do Escritório Gama (puro, sem DOM): os 5 agentes de IA na sala Operação
// e os dois humanos decorativos (Lucas e Nicole) na sala Lucas e Nicole.
import type { AppearanceParts } from '../../../../shared/appearance';
import type { Activity, AgentInfo } from '../../../../shared/types';
import { GAMA_HUMANOS_ID, GAMA_OPERACAO_ID, type GamaAgentStation, type GamaStation } from '../layout/gama';

export const GAMA_AGENT_IDS: Readonly<Record<GamaAgentStation, string>> = {
  busca: 'gama:agent:busca',
  analista: 'gama:agent:analista',
  briefing: 'gama:agent:briefing',
  propostas: 'gama:agent:propostas',
  mensagens: 'gama:agent:mensagens',
};

export const GAMA_LUCAS_ID = 'gama:human:lucas';
export const GAMA_NICOLE_ID = 'gama:human:nicole';

export function isGamaHumanId(id: string): boolean {
  return id === GAMA_LUCAS_ID || id === GAMA_NICOLE_ID;
}

export function isGamaAgentId(id: string): boolean {
  return id.startsWith('gama:agent:');
}

const ID_TO_STATION: Readonly<Record<string, GamaStation>> = {
  [GAMA_AGENT_IDS.busca]: 'busca',
  [GAMA_AGENT_IDS.analista]: 'analista',
  [GAMA_AGENT_IDS.briefing]: 'briefing',
  [GAMA_AGENT_IDS.propostas]: 'propostas',
  [GAMA_AGENT_IDS.mensagens]: 'mensagens',
  [GAMA_LUCAS_ID]: 'lucas',
  [GAMA_NICOLE_ID]: 'nicole',
};

export function stationForAgentId(id: string): GamaStation | null {
  return ID_TO_STATION[id] ?? null;
}

export interface GamaResidentProfile {
  id: string;
  station: GamaStation;
  roomId: string;
  name: string;
  role: string;
  look: 'm' | 'f';
  seed: number;
  parts: AppearanceParts;
  human?: true;
  defaultActivity?: Omit<Activity, 'id' | 'at'>;
}

export const GAMA_RESIDENTS: readonly GamaResidentProfile[] = [
  {
    id: GAMA_LUCAS_ID,
    station: 'lucas',
    roomId: GAMA_HUMANOS_ID,
    name: 'Lucas',
    role: 'Gama (Humano)',
    look: 'm',
    seed: 0x6a3a10,
    human: true,
    parts: {
      skin: '#f0c4a0',
      hairStyle: 'curly',
      hair: '#241b17',
      eyes: '#3b2c22',
      facialHair: 'beard',
      topStyle: 'hoodie',
      top: '#6e1f2f',
      topAccent: '#8e3244',
      bottomStyle: 'pants',
      bottom: '#262b36',
      shoes: '#e2e6ee',
      accessory: 'none',
    },
  },
  {
    id: GAMA_NICOLE_ID,
    station: 'nicole',
    roomId: GAMA_HUMANOS_ID,
    name: 'Nicole',
    role: 'Gama (Humana)',
    look: 'f',
    seed: 0x6a3a11,
    human: true,
    parts: {
      skin: '#f2cab0',
      hairStyle: 'long',
      hair: '#5a3a26',
      eyes: '#3b2c22',
      facialHair: 'none',
      topStyle: 'blouse',
      top: '#1f232c',
      topAccent: '#394050',
      bottomStyle: 'pants',
      bottom: '#6e4c36',
      shoes: '#242730',
      accessory: 'glasses',
      accessoryColor: '#2a2d36',
    },
  },
  {
    id: GAMA_AGENT_IDS.busca,
    station: 'busca',
    roomId: GAMA_OPERACAO_ID,
    name: 'Busca',
    role: 'Busca de clientes',
    look: 'm',
    seed: 0x6a3a21,
    parts: {
      skin: '#d9a67e',
      hairStyle: 'short',
      hair: '#2b221e',
      topStyle: 'polo',
      top: '#3d6ea8',
      topAccent: '#6896cc',
      bottomStyle: 'pants',
      bottom: '#2e3440',
      shoes: '#222630',
      accessory: 'none',
    },
    defaultActivity: { kind: 'search', icon: '🔎', text: 'Aguardando busca em Santos' },
  },
  {
    id: GAMA_AGENT_IDS.analista,
    station: 'analista',
    roomId: GAMA_OPERACAO_ID,
    name: 'Analista',
    role: 'Triagem e decisão',
    look: 'f',
    seed: 0x6a3a22,
    parts: {
      skin: '#ecc19f',
      hairStyle: 'bob',
      hair: '#3a241b',
      topStyle: 'sweater',
      top: '#c47f3f',
      topAccent: '#e2a666',
      bottomStyle: 'pants',
      bottom: '#323846',
      shoes: '#2a2e38',
      accessory: 'glasses',
      accessoryColor: '#3a322d',
    },
    defaultActivity: { kind: 'think', icon: '📋', text: 'Pronto para triagem' },
  },
  {
    id: GAMA_AGENT_IDS.briefing,
    station: 'briefing',
    roomId: GAMA_OPERACAO_ID,
    name: 'Briefing',
    role: 'Pesquisa e briefing',
    look: 'f',
    seed: 0x6a3a23,
    parts: {
      skin: '#c68c64',
      hairStyle: 'ponytail',
      hair: '#1e1917',
      topStyle: 'blouse',
      top: '#4c8c62',
      topAccent: '#74b389',
      bottomStyle: 'pants',
      bottom: '#3b3e4a',
      shoes: '#282c36',
      accessory: 'none',
    },
    defaultActivity: { kind: 'read', icon: '📖', text: 'Pronto para pesquisar' },
  },
  {
    id: GAMA_AGENT_IDS.propostas,
    station: 'propostas',
    roomId: GAMA_OPERACAO_ID,
    name: 'Propostas',
    role: 'Propostas e retornos',
    look: 'm',
    seed: 0x6a3a24,
    parts: {
      skin: '#f0c8a5',
      hairStyle: 'side_part',
      hair: '#4a3525',
      topStyle: 'shirt_tie',
      top: '#7d56a0',
      topAccent: '#b08bd1',
      bottomStyle: 'pants',
      bottom: '#262b36',
      shoes: '#1d212b',
      accessory: 'none',
    },
    defaultActivity: { kind: 'write', icon: '📝', text: 'Aguardando briefing' },
  },
  {
    id: GAMA_AGENT_IDS.mensagens,
    station: 'mensagens',
    roomId: GAMA_OPERACAO_ID,
    name: 'Mensagens',
    role: 'Rascunhos de mensagens',
    look: 'f',
    seed: 0x6a3a25,
    parts: {
      skin: '#e5b28b',
      hairStyle: 'wavy',
      hair: '#4a2c22',
      topStyle: 'tshirt',
      top: '#b24a58',
      topAccent: '#d97684',
      bottomStyle: 'pants',
      bottom: '#2e3440',
      shoes: '#e2e4ea',
      accessory: 'none',
    },
    defaultActivity: { kind: 'communicate', icon: '💬', text: 'Pronto para rascunhos' },
  },
];

function makeBaseAgent(p: GamaResidentProfile, now: number): AgentInfo {
  const activity: Activity | undefined = p.defaultActivity
    ? { id: `${p.id}:init`, at: now, ...p.defaultActivity }
    : undefined;
  return {
    id: p.id,
    kind: 'main',
    provider: 'external',
    roomId: p.roomId,
    name: p.name,
    look: p.look,
    role: p.role,
    sessionId: p.id,
    account: p.human ? 'gama' : 'muse',
    status: 'idle',
    activity,
    recent: activity ? [activity] : [],
    tasks: [],
    startedAt: now,
    lastEventAt: now,
    statusSince: now,
    stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 },
    seed: p.seed,
    parts: p.parts,
  };
}

/**
 * Garante que os 7 residentes (Lucas, Nicole e os 5 agentes de IA) estejam sempre presentes no snapshot do modo Gama.
 * Eventos vindos do servidor para `gama:agent:<station>` mesclam status/atividade sem duplicar nem tirar o personagem da sua mesa.
 */
export function gamaResidentAgents(now: number, incoming: readonly AgentInfo[]): AgentInfo[] {
  const byId = new Map<string, AgentInfo>();
  const others: AgentInfo[] = [];
  for (const a of incoming) {
    if (isGamaAgentId(a.id)) byId.set(a.id, a);
    else if (isGamaHumanId(a.id)) continue;
    else others.push(a);
  }
  const residents = GAMA_RESIDENTS.map((p): AgentInfo => {
    const base = makeBaseAgent(p, now);
    if (p.human) return base;
    const ext = byId.get(p.id);
    if (!ext) return base;
    return {
      ...base,
      ...ext,
      id: p.id,
      roomId: p.roomId,
      name: ext.name || p.name,
      role: ext.role || p.role,
      look: p.look,
      seed: p.seed,
      parts: ext.parts ?? p.parts,
    };
  });
  return [...residents, ...others];
}

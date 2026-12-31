// Contratos de domínio do Escritório Gama (código puro: sem APIs de Node nem de DOM).
// Fonte de verdade compartilhada entre servidor (regras, repositório, API Muse AI) e cliente (UI e simulador).

/** Fuso horário fixo da janela comercial da Gama (seg–sex, 8h–17h). */
export const GAMA_TIMEZONE = 'America/Sao_Paulo' as const;

/** Limite de dossiês com status `pendente` antes de pausar novas buscas automaticamente. */
export const GAMA_MAX_PENDING_DOSSIERS = 10 as const;

/** Janela comercial da busca: segunda a sexta, das 8h às 17h (1 cliente novo por hora). */
export const GAMA_BUSINESS_HOURS = {
  startHour: 8,
  endHour: 17,
  weekdays: [1, 2, 3, 4, 5] as const,
} as const;

export const GAMA_NICHES = [
  'barbearia',
  'podologia',
  'advocacia',
  'academia_personal',
  'loja_local',
  'clinica_estetica_odonto',
] as const;
export type GamaNiche = (typeof GAMA_NICHES)[number];

export const GAMA_NICHE_LABELS: Readonly<Record<GamaNiche, string>> = {
  barbearia: 'Barbearias e barbeiros',
  podologia: 'Podologia e podólogas',
  advocacia: 'Advocacia e advogados',
  academia_personal: 'Academia e personal trainers',
  loja_local: 'Lojas locais',
  clinica_estetica_odonto: 'Clínicas estéticas e odontológicas',
};

/** Ordem de expansão geográfica a partir de Santos. */
export const GAMA_CITIES_EXPANSION = [
  'Santos',
  'São Vicente',
  'Praia Grande',
  'Cubatão',
  'Guarujá',
  'Bertioga',
  'Mongaguá',
  'Itanhaém',
  'Peruíbe',
] as const;

export type GamaPackageId = 'lp_essencial' | 'lp_completa' | 'site';

export interface GamaPackageInfo {
  id: GamaPackageId;
  name: string;
  priceBRL: number;
}

export const GAMA_PACKAGES: Readonly<Record<GamaPackageId, GamaPackageInfo>> = {
  lp_essencial: { id: 'lp_essencial', name: 'LP Essencial', priceBRL: 300 },
  lp_completa: { id: 'lp_completa', name: 'LP Completa', priceBRL: 400 },
  site: { id: 'site', name: 'Site', priceBRL: 500 },
};

export const GAMA_PAYMENT_TERMS =
  '50% de entrada e 50% na entrega via Pix. Domínio e hospedagem são separados e antecipados.' as const;

export type GamaOperator = 'lucas' | 'nicole';
export type GamaAgentKey = 'busca' | 'analista' | 'briefing' | 'propostas' | 'mensagens';

export type DigitalPresence = 'sem_site' | 'apenas_instagram' | 'apenas_linktree' | 'outro';

export interface LeadContacts {
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  linktree?: string;
}

export interface TriageResult {
  activeBusiness: boolean;
  usableContact: boolean;
  realOpportunity: boolean;
  obviousBlocker?: string;
  worthBriefing: boolean;
  notes?: string;
  evaluatedAt: number;
}

export interface BriefingData {
  businessName: string;
  niche: GamaNiche;
  city: string;
  servicesAndDifferentials: string[];
  targetAudience: string;
  address?: string;
  hours?: string;
  contacts: {
    phone?: string;
    whatsapp?: string;
    instagram?: string;
    other?: string[];
  };
  digitalPresence: string;
  realAssets: {
    photos?: string[];
    logo?: string;
    testimonials?: string[];
  };
  opportunitySignals: string[];
  problemsFound: string[];
  recommendedPackage: GamaPackageId;
  sources: string[];
  confirmedData: string[];
  /** Informações ainda não confirmadas — nada deve ser inventado. */
  toConfirmData: string[];
  blockersOrRisks: string[];
  completedAt: number;
}

export type ManualPreviewStatus = 'nao_iniciada' | 'em_producao' | 'pronta' | 'ajustando';

export interface ManualPreview {
  url?: string;
  status: ManualPreviewStatus;
  notes?: string;
  updatedAt: number;
  updatedBy?: GamaOperator;
}

export type DossierClassification = 'chamar_agora' | 'preparar_antes' | 'esperar' | 'nao_vale_a_pena';
export type DossierStatus = 'pendente' | 'assumido' | 'adiado' | 'descartado';

export interface AnalystDecision {
  classification: DossierClassification;
  reason: string;
  suggestedPackage: GamaPackageId;
  bestChannel: string;
  approachAngle: string;
  recommendedMessage: string;
  missingData: string[];
  mainBlocker?: string;
  nextAction: string;
  decidedAt: number;
}

export interface DossierState {
  status: DossierStatus;
  owner: GamaOperator | null;
  claimedAt?: number;
  snoozeUntil?: number;
  discardReason?: string;
  updatedAt: number;
}

export interface ProposalRecord {
  packageId: GamaPackageId;
  scope: string;
  priceBRL: number;
  paymentTerms: string;
  previewUrl?: string;
  bodyText: string;
  createdAt: number;
  nextAction?: string;
  followUpAt?: number;
  doNotContact?: boolean;
}

export type MessageDraftKind = 'permissao' | 'abordagem_direta' | 'follow_up';
export type MessageDraftStatus = 'rascunho' | 'aprovada' | 'enviada_manualmente';

export interface MessageDraft {
  id: string;
  kind: MessageDraftKind;
  channel: string;
  text: string;
  status: MessageDraftStatus;
  createdAt: number;
  updatedAt: number;
  sentManuallyAt?: number;
  sentBy?: GamaOperator;
}

export interface LeadHistoryEntry {
  at: number;
  actor: GamaOperator | GamaAgentKey | 'system';
  action: string;
  detail?: string;
}

export type LeadStage = 'busca' | 'triagem' | 'briefing' | 'dossie' | 'proposta' | 'mensagens' | 'encerrado';

export interface GamaLead {
  id: string;
  dedupeKeys: string[];
  businessName: string;
  niche: GamaNiche;
  city: string;
  presence: DigitalPresence;
  contacts: LeadContacts;
  sourceUrl?: string;
  notes?: string;
  stage: LeadStage;
  triage?: TriageResult;
  briefing?: BriefingData;
  preview: ManualPreview;
  decision?: AnalystDecision;
  dossier?: DossierState;
  proposal?: ProposalRecord;
  messages: MessageDraft[];
  doNotContact: boolean;
  followUpAt?: number;
  history: LeadHistoryEntry[];
  createdAt: number;
  updatedAt: number;
}

export type SearchPauseReason = 'queue_limit' | 'outside_business_hours';

export interface SearchGateSummaryItem {
  city: string;
  niche: GamaNiche;
  totalLeads: number;
  pendingDossiers: number;
}

export interface SearchGateStatus {
  canSearch: boolean;
  reason?: SearchPauseReason;
  timezone: typeof GAMA_TIMEZONE;
  pendingDossiers: number;
  maxDossiers: typeof GAMA_MAX_PENDING_DOSSIERS;
  currentCity: string;
  niches: readonly GamaNiche[];
  summaryByCityNiche: SearchGateSummaryItem[];
}

export interface DuplicateCheckInput {
  businessName: string;
  city: string;
  instagram?: string;
  whatsapp?: string;
  phone?: string;
}

export interface DuplicateCheckResult {
  duplicate: boolean;
  existingLeadId?: string;
  reason?: string;
}

export type ClaimDossierResult =
  | { ok: true; lead: GamaLead }
  | { ok: false; status: 404; code: 'not_found'; error: string }
  | { ok: false; status: 409; code: 'conflict'; error: string; owner: GamaOperator | null; dossierStatus: DossierStatus };

export type GamaAgentEventStatus = 'working' | 'idle' | 'waiting' | 'error';

/** Eventos em tempo real transmitidos via SSE (`event: gama`). */
export type GamaSseEvent =
  | { type: 'state_changed'; leadId?: string; pendingDossiers: number; at: number }
  | {
      type: 'agent_event';
      agentId: GamaAgentKey;
      status: GamaAgentEventStatus;
      text?: string;
      handoffTo?: GamaAgentKey;
      at: number;
    }
  | {
      type: 'dossier_delivered';
      leadId: string;
      businessName: string;
      pendingDossiers: number;
      at: number;
    };

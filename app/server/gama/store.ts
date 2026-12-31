// Interface de repositório (GamaRepository) e implementação local atômica em JSON.
// Desacopla o domínio do armazenamento para facilitar uma futura migração para banco online (ex.: Postgres/Supabase).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  GAMA_CITIES_EXPANSION,
  GAMA_MAX_PENDING_DOSSIERS,
  type AnalystDecision,
  type BriefingData,
  type ClaimDossierResult,
  type DigitalPresence,
  type DossierStatus,
  type DuplicateCheckInput,
  type DuplicateCheckResult,
  type GamaLead,
  type GamaNiche,
  type GamaOperator,
  type LeadContacts,
  type LeadHistoryEntry,
  type LeadStage,
  type ManualPreview,
  type MessageDraft,
  type ProposalRecord,
  type SearchGateStatus,
  type TriageResult,
} from '../../shared/gama-types';
import { buildDedupeKeys, computeSearchGate, isPendingDossier, normalizeText } from './rules';

export interface CreateLeadInput {
  businessName: string;
  niche: GamaNiche;
  city: string;
  presence: DigitalPresence;
  contacts: LeadContacts;
  sourceUrl?: string;
  notes?: string;
}

export type CreateLeadResult =
  | { ok: true; lead: GamaLead }
  | { ok: false; status: 409; code: 'duplicate'; error: string; existingLeadId: string }
  | { ok: false; status: 429; code: 'queue_limit'; error: string; pendingDossiers: number };

export interface LeadFilter {
  stage?: LeadStage;
  city?: string;
  niche?: GamaNiche;
  dossierStatus?: DossierStatus;
  owner?: GamaOperator | null;
}

/** Contrato de persistência do Escritório Gama (local JSON agora; trocável por SQLite/Postgres/Supabase). */
export interface GamaRepository {
  load(): void;
  getLead(id: string): GamaLead | undefined;
  listLeads(filter?: LeadFilter): GamaLead[];
  checkDuplicate(input: DuplicateCheckInput): DuplicateCheckResult;
  countPendingDossiers(): number;
  getSearchGate(nowMs?: number): SearchGateStatus;
  createLead(input: CreateLeadInput, opts?: { enforceQueueLimit?: boolean; now?: number }): CreateLeadResult;
  saveTriage(leadId: string, triage: TriageResult, now?: number): GamaLead | undefined;
  saveBriefing(leadId: string, briefing: BriefingData, now?: number): GamaLead | undefined;
  saveDecision(leadId: string, decision: AnalystDecision, now?: number): GamaLead | undefined;
  /** Operação atômica: retorna 409 Conflict se outro operador já tiver assumido o dossiê. */
  claimDossier(leadId: string, operator: GamaOperator, now?: number): ClaimDossierResult;
  snoozeDossier(leadId: string, operator: GamaOperator, until?: number, now?: number): GamaLead | undefined;
  discardDossier(leadId: string, operator: GamaOperator, reason?: string, now?: number): GamaLead | undefined;
  updatePreview(leadId: string, preview: Partial<ManualPreview>, operator: GamaOperator, now?: number): GamaLead | undefined;
  saveProposal(leadId: string, proposal: ProposalRecord, now?: number): GamaLead | undefined;
  saveMessages(leadId: string, drafts: MessageDraft[], now?: number): GamaLead | undefined;
  markMessageSentManually(leadId: string, msgId: string, operator: GamaOperator, now?: number): GamaLead | undefined;
  setDoNotContact(leadId: string, value: boolean, operator: GamaOperator, now?: number): GamaLead | undefined;
  appendHistory(leadId: string, entry: LeadHistoryEntry): GamaLead | undefined;
  flush(): void;
}

interface StoreFile {
  version: 1;
  leads: GamaLead[];
}

export interface LocalJsonGamaRepositoryOptions {
  now?: () => number;
  currentCity?: string;
}

function clone<T>(v: T): T {
  return structuredClone(v);
}

export class LocalJsonGamaRepository implements GamaRepository {
  private leads = new Map<string, GamaLead>();
  private readonly now: () => number;
  private readonly currentCity: string;

  /** `file` null = somente em memória (útil para testes). */
  constructor(
    private readonly file: string | null,
    opts: LocalJsonGamaRepositoryOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.currentCity = opts.currentCity ?? GAMA_CITIES_EXPANSION[0];
  }

  load(): void {
    this.leads.clear();
    if (!this.file || !existsSync(this.file)) return;
    const raw = readFileSync(this.file, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreFile>;
    if (!Array.isArray(parsed.leads)) return;
    for (const lead of parsed.leads) {
      if (lead && typeof lead.id === 'string') {
        this.leads.set(lead.id, clone(lead));
      }
    }
  }

  flush(): void {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp.${process.pid}`;
    const payload: StoreFile = { version: 1, leads: [...this.leads.values()] };
    writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    renameSync(tmp, this.file);
  }

  getLead(id: string): GamaLead | undefined {
    const lead = this.leads.get(id);
    return lead ? clone(lead) : undefined;
  }

  listLeads(filter: LeadFilter = {}): GamaLead[] {
    const cityNorm = filter.city ? normalizeText(filter.city) : undefined;
    const out: GamaLead[] = [];
    for (const lead of this.leads.values()) {
      if (filter.stage && lead.stage !== filter.stage) continue;
      if (cityNorm && normalizeText(lead.city) !== cityNorm) continue;
      if (filter.niche && lead.niche !== filter.niche) continue;
      if (filter.dossierStatus && lead.dossier?.status !== filter.dossierStatus) continue;
      if (filter.owner !== undefined && (lead.dossier?.owner ?? null) !== filter.owner) continue;
      out.push(clone(lead));
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  checkDuplicate(input: DuplicateCheckInput): DuplicateCheckResult {
    const keys = buildDedupeKeys(input);
    if (!keys.length) return { duplicate: false };
    for (const lead of this.leads.values()) {
      for (const k of keys) {
        if (lead.dedupeKeys.includes(k)) {
          const reason = k.startsWith('ig:')
            ? 'Instagram já cadastrado'
            : k.startsWith('phone:')
              ? 'Telefone/WhatsApp já cadastrado'
              : 'Nome e cidade já cadastrados';
          return { duplicate: true, existingLeadId: lead.id, reason };
        }
      }
    }
    return { duplicate: false };
  }

  countPendingDossiers(): number {
    let count = 0;
    for (const lead of this.leads.values()) {
      if (isPendingDossier(lead)) count++;
    }
    return count;
  }

  getSearchGate(nowMs = this.now()): SearchGateStatus {
    return computeSearchGate([...this.leads.values()], nowMs, this.currentCity);
  }

  createLead(input: CreateLeadInput, opts: { enforceQueueLimit?: boolean; now?: number } = {}): CreateLeadResult {
    const dup = this.checkDuplicate({
      businessName: input.businessName,
      city: input.city,
      instagram: input.contacts.instagram,
      whatsapp: input.contacts.whatsapp,
      phone: input.contacts.phone,
    });
    if (dup.duplicate && dup.existingLeadId) {
      return {
        ok: false,
        status: 409,
        code: 'duplicate',
        error: dup.reason ?? 'Lead duplicado',
        existingLeadId: dup.existingLeadId,
      };
    }

    if (opts.enforceQueueLimit !== false) {
      const pending = this.countPendingDossiers();
      if (pending >= GAMA_MAX_PENDING_DOSSIERS) {
        return {
          ok: false,
          status: 429,
          code: 'queue_limit',
          error: `Fila cheia: ${pending}/${GAMA_MAX_PENDING_DOSSIERS} dossiês pendentes aguardando decisão.`,
          pendingDossiers: pending,
        };
      }
    }

    const now = opts.now ?? this.now();
    const id = randomUUID();
    const dedupeKeys = buildDedupeKeys({
      businessName: input.businessName,
      city: input.city,
      instagram: input.contacts.instagram,
      whatsapp: input.contacts.whatsapp,
      phone: input.contacts.phone,
    });

    const lead: GamaLead = {
      id,
      dedupeKeys,
      businessName: input.businessName.trim(),
      niche: input.niche,
      city: input.city.trim(),
      presence: input.presence,
      contacts: { ...input.contacts },
      ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
      stage: 'busca',
      preview: { status: 'nao_iniciada', updatedAt: now },
      messages: [],
      doNotContact: false,
      history: [{ at: now, actor: 'busca', action: 'lead_created', detail: `${input.businessName} (${input.city})` }],
      createdAt: now,
      updatedAt: now,
    };

    this.leads.set(id, lead);
    this.flush();
    return { ok: true, lead: clone(lead) };
  }

  saveTriage(leadId: string, triage: TriageResult, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.triage = clone(triage);
    lead.stage = triage.worthBriefing ? 'triagem' : 'encerrado';
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: 'analista',
      action: 'triage_saved',
      detail: triage.worthBriefing ? 'Aprovado para briefing' : 'Descartado na triagem',
    });
    this.flush();
    return clone(lead);
  }

  saveBriefing(leadId: string, briefing: BriefingData, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.briefing = clone(briefing);
    lead.stage = 'briefing';
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: 'briefing',
      action: 'briefing_saved',
      detail: `${briefing.confirmedData.length} confirmados, ${briefing.toConfirmData.length} a confirmar`,
    });
    this.flush();
    return clone(lead);
  }

  saveDecision(leadId: string, decision: AnalystDecision, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.decision = clone(decision);
    lead.dossier = {
      status: 'pendente',
      owner: null,
      updatedAt: now,
    };
    lead.stage = 'dossie';
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: 'analista',
      action: 'decision_saved',
      detail: decision.classification,
    });
    this.flush();
    return clone(lead);
  }

  claimDossier(leadId: string, operator: GamaOperator, now = this.now()): ClaimDossierResult {
    const lead = this.leads.get(leadId);
    if (!lead || !lead.dossier) {
      return { ok: false, status: 404, code: 'not_found', error: 'Dossiê não encontrado.' };
    }
    if (lead.dossier.status !== 'pendente' || lead.dossier.owner !== null) {
      return {
        ok: false,
        status: 409,
        code: 'conflict',
        error: lead.dossier.owner
          ? `Este dossiê já foi assumido por ${lead.dossier.owner}.`
          : `Este dossiê não está pendente (status atual: ${lead.dossier.status}).`,
        owner: lead.dossier.owner,
        dossierStatus: lead.dossier.status,
      };
    }
    lead.dossier = {
      ...lead.dossier,
      status: 'assumido',
      owner: operator,
      claimedAt: now,
      updatedAt: now,
    };
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: operator,
      action: 'dossier_claimed',
      detail: `Assumido por ${operator}`,
    });
    this.flush();
    return { ok: true, lead: clone(lead) };
  }

  snoozeDossier(leadId: string, operator: GamaOperator, until?: number, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead || !lead.dossier) return undefined;
    lead.dossier = {
      ...lead.dossier,
      status: 'adiado',
      snoozeUntil: until,
      updatedAt: now,
    };
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: operator,
      action: 'dossier_snoozed',
      detail: until ? `Adiado até ${new Date(until).toISOString()}` : 'Adiado',
    });
    this.flush();
    return clone(lead);
  }

  discardDossier(leadId: string, operator: GamaOperator, reason?: string, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead || !lead.dossier) return undefined;
    lead.dossier = {
      ...lead.dossier,
      status: 'descartado',
      discardReason: reason,
      updatedAt: now,
    };
    lead.stage = 'encerrado';
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: operator,
      action: 'dossier_discarded',
      detail: reason ?? 'Descartado',
    });
    this.flush();
    return clone(lead);
  }

  updatePreview(leadId: string, preview: Partial<ManualPreview>, operator: GamaOperator, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.preview = {
      ...lead.preview,
      ...preview,
      updatedAt: now,
      updatedBy: operator,
    };
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: operator,
      action: 'preview_updated',
      detail: `${lead.preview.status}${lead.preview.url ? ` (${lead.preview.url})` : ''}`,
    });
    this.flush();
    return clone(lead);
  }

  saveProposal(leadId: string, proposal: ProposalRecord, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.proposal = clone(proposal);
    if (proposal.followUpAt !== undefined) lead.followUpAt = proposal.followUpAt;
    if (proposal.doNotContact !== undefined) lead.doNotContact = proposal.doNotContact;
    lead.stage = 'proposta';
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: 'propostas',
      action: 'proposal_saved',
      detail: `${proposal.packageId} - R$ ${proposal.priceBRL}`,
    });
    this.flush();
    return clone(lead);
  }

  saveMessages(leadId: string, drafts: MessageDraft[], now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.messages = clone(drafts);
    lead.stage = 'mensagens';
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: 'mensagens',
      action: 'messages_saved',
      detail: `${drafts.length} rascunho(s)`,
    });
    this.flush();
    return clone(lead);
  }

  markMessageSentManually(leadId: string, msgId: string, operator: GamaOperator, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    const msg = lead.messages.find((m) => m.id === msgId);
    if (!msg) return undefined;
    msg.status = 'enviada_manualmente';
    msg.sentManuallyAt = now;
    msg.sentBy = operator;
    msg.updatedAt = now;
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: operator,
      action: 'message_sent_manually',
      detail: `${msg.kind} (${msg.channel})`,
    });
    this.flush();
    return clone(lead);
  }

  setDoNotContact(leadId: string, value: boolean, operator: GamaOperator, now = this.now()): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.doNotContact = value;
    if (lead.proposal) lead.proposal.doNotContact = value;
    lead.updatedAt = now;
    lead.history.push({
      at: now,
      actor: operator,
      action: 'do_not_contact_changed',
      detail: value ? 'Marcado como não contatar' : 'Liberado para contato',
    });
    this.flush();
    return clone(lead);
  }

  appendHistory(leadId: string, entry: LeadHistoryEntry): GamaLead | undefined {
    const lead = this.leads.get(leadId);
    if (!lead) return undefined;
    lead.history.push(clone(entry));
    lead.updatedAt = entry.at;
    this.flush();
    return clone(lead);
  }
}

// Rotas operacionais humanas do Escritório Gama (/api/gama/ui/*).
// Protegidas pela trava de acesso da porta: loopback na porta local ou sessão autenticada (login + HTTPS) na porta remota.
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  GAMA_NICHES,
  GAMA_PACKAGES,
  GAMA_PAYMENT_TERMS,
  type AnalystDecision,
  type BriefingData,
  type DigitalPresence,
  type DossierClassification,
  type DossierStatus,
  type GamaAgentEventStatus,
  type GamaAgentKey,
  type GamaNiche,
  type GamaOperator,
  type GamaPackageId,
  type GamaSseEvent,
  type LeadStage,
  type ManualPreviewStatus,
  type MessageDraft,
  type MessageDraftKind,
  type ProposalRecord,
  type TriageResult,
} from '../../shared/gama-types';
import { HttpError, readJson, sendJson } from '../http/app';
import type { GamaRepository } from './store';

const VALID_OPERATORS = new Set<string>(['lucas', 'nicole']);
const VALID_PREVIEW_STATUS = new Set<string>(['nao_iniciada', 'em_producao', 'pronta', 'ajustando']);

const CLAIM_RE = /^\/api\/gama\/ui\/leads\/([^/]+)\/claim$/;
const SNOOZE_RE = /^\/api\/gama\/ui\/leads\/([^/]+)\/snooze$/;
const DISCARD_RE = /^\/api\/gama\/ui\/leads\/([^/]+)\/discard$/;
const PREVIEW_RE = /^\/api\/gama\/ui\/leads\/([^/]+)\/preview$/;
const DNC_RE = /^\/api\/gama\/ui\/leads\/([^/]+)\/do-not-contact$/;
const MSG_SENT_RE = /^\/api\/gama\/ui\/leads\/([^/]+)\/messages\/([^/]+)\/sent$/;

function asRecord(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'esperado objeto JSON');
  return v as Record<string, unknown>;
}

function parseOperator(raw: unknown): GamaOperator {
  if (typeof raw !== 'string' || !VALID_OPERATORS.has(raw)) {
    throw new HttpError(400, 'operator deve ser "lucas" ou "nicole"');
  }
  return raw as GamaOperator;
}

export interface GamaUiRouteOptions {
  onChange?: () => void;
  demo?: boolean;
}

export type GamaUiHandler = (req: IncomingMessage, res: ServerResponse, url: URL, allowed: boolean) => boolean;

export function createGamaUiRoutes(repo: GamaRepository, opts: GamaUiRouteOptions = {}): GamaUiHandler {
  const handleAsync = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const path = url.pathname;
    const method = req.method ?? 'GET';

    if (path === '/api/gama/ui/state' && method === 'GET') {
      sendJson(res, 200, { gate: repo.getSearchGate(), leads: repo.listLeads(), demo: !!opts.demo });
      return;
    }

    const claim = CLAIM_RE.exec(path);
    if (claim && method === 'POST') {
      const leadId = decodeURIComponent(claim[1]);
      const body = asRecord(await readJson(req));
      const operator = parseOperator(body.operator);
      const result = repo.claimDossier(leadId, operator);
      if (!result.ok) {
        sendJson(res, result.status, {
          error: result.error,
          code: result.code,
          ...(result.code === 'conflict' ? { owner: result.owner, dossierStatus: result.dossierStatus } : {}),
        });
        return;
      }
      opts.onChange?.();
      sendJson(res, 200, { ok: true, lead: result.lead, gate: repo.getSearchGate() });
      return;
    }

    const snooze = SNOOZE_RE.exec(path);
    if (snooze && method === 'POST') {
      const leadId = decodeURIComponent(snooze[1]);
      const body = asRecord(await readJson(req));
      const operator = parseOperator(body.operator);
      const until = typeof body.until === 'number' && Number.isFinite(body.until) ? body.until : undefined;
      const lead = repo.snoozeDossier(leadId, operator, until);
      if (!lead) {
        sendJson(res, 404, { error: 'Dossiê não encontrado.' });
        return;
      }
      opts.onChange?.();
      sendJson(res, 200, { ok: true, lead, gate: repo.getSearchGate() });
      return;
    }

    const discard = DISCARD_RE.exec(path);
    if (discard && method === 'POST') {
      const leadId = decodeURIComponent(discard[1]);
      const body = asRecord(await readJson(req));
      const operator = parseOperator(body.operator);
      const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 300) : undefined;
      const lead = repo.discardDossier(leadId, operator, reason);
      if (!lead) {
        sendJson(res, 404, { error: 'Dossiê não encontrado.' });
        return;
      }
      opts.onChange?.();
      sendJson(res, 200, { ok: true, lead, gate: repo.getSearchGate() });
      return;
    }

    const preview = PREVIEW_RE.exec(path);
    if (preview && method === 'POST') {
      const leadId = decodeURIComponent(preview[1]);
      const body = asRecord(await readJson(req));
      const operator = parseOperator(body.operator);
      const patch: { url?: string; status?: ManualPreviewStatus; notes?: string } = {};
      if (body.url !== undefined) {
        if (typeof body.url !== 'string') throw new HttpError(400, 'url deve ser texto');
        patch.url = body.url.trim().slice(0, 1000) || undefined;
      }
      if (body.status !== undefined) {
        if (typeof body.status !== 'string' || !VALID_PREVIEW_STATUS.has(body.status)) {
          throw new HttpError(400, 'status de prévia inválido');
        }
        patch.status = body.status as ManualPreviewStatus;
      }
      if (body.notes !== undefined) {
        if (typeof body.notes !== 'string') throw new HttpError(400, 'notes deve ser texto');
        patch.notes = body.notes.trim().slice(0, 2000) || undefined;
      }
      const lead = repo.updatePreview(leadId, patch, operator);
      if (!lead) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      opts.onChange?.();
      sendJson(res, 200, { ok: true, lead, gate: repo.getSearchGate() });
      return;
    }

    const dnc = DNC_RE.exec(path);
    if (dnc && method === 'POST') {
      const leadId = decodeURIComponent(dnc[1]);
      const body = asRecord(await readJson(req));
      const operator = parseOperator(body.operator);
      if (typeof body.value !== 'boolean') throw new HttpError(400, 'value deve ser boolean');
      const lead = repo.setDoNotContact(leadId, body.value, operator);
      if (!lead) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      opts.onChange?.();
      sendJson(res, 200, { ok: true, lead, gate: repo.getSearchGate() });
      return;
    }

    const msgSent = MSG_SENT_RE.exec(path);
    if (msgSent && method === 'POST') {
      const leadId = decodeURIComponent(msgSent[1]);
      const msgId = decodeURIComponent(msgSent[2]);
      const body = asRecord(await readJson(req));
      const operator = parseOperator(body.operator);
      const lead = repo.markMessageSentManually(leadId, msgId, operator);
      if (!lead) {
        sendJson(res, 404, { error: 'Lead ou rascunho de mensagem não encontrado.' });
        return;
      }
      opts.onChange?.();
      sendJson(res, 200, { ok: true, lead, gate: repo.getSearchGate() });
      return;
    }

    sendJson(res, 404, { error: 'rota Gama desconhecida' });
  };

  return (req, res, url, allowed) => {
    if (!url.pathname.startsWith('/api/gama/ui/')) return false;
    if (!allowed) {
      req.resume();
      sendJson(res, 403, { error: 'acesso restrito ao escritório local ou remoto autenticado' });
      return true;
    }
    void handleAsync(req, res, url).catch((err) => {
      if (res.headersSent) return;
      if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
      else sendJson(res, 500, { error: 'erro interno' });
    });
    return true;
  };
}

// ------------------------------------------------------------------ Rotas locais dos agentes (/api/gama/*)

const VALID_AGENTS = new Set<string>(['busca', 'analista', 'briefing', 'propostas', 'mensagens']);
const VALID_AGENT_STATUS = new Set<string>(['working', 'idle', 'waiting', 'error']);
const VALID_NICHES = new Set<string>(GAMA_NICHES);
const VALID_PRESENCE = new Set<string>(['sem_site', 'apenas_instagram', 'apenas_linktree', 'outro']);
const VALID_PACKAGES = new Set<string>(['lp_essencial', 'lp_completa', 'site']);
const VALID_CLASSIFICATIONS = new Set<string>(['chamar_agora', 'preparar_antes', 'esperar', 'nao_vale_a_pena']);
const VALID_DRAFT_KINDS = new Set<string>(['permissao', 'abordagem_direta', 'follow_up']);

const AGENT_EVENT_RE = /^\/api\/gama\/agents\/([^/]+)\/event$/;
const LEAD_BY_ID_RE = /^\/api\/gama\/leads\/([^/]+)$/;
const LEAD_TRIAGE_RE = /^\/api\/gama\/leads\/([^/]+)\/triage$/;
const LEAD_BRIEFING_RE = /^\/api\/gama\/leads\/([^/]+)\/briefing$/;
const LEAD_DECISION_RE = /^\/api\/gama\/leads\/([^/]+)\/decision$/;
const LEAD_PROPOSAL_RE = /^\/api\/gama\/leads\/([^/]+)\/proposal$/;
const LEAD_MESSAGES_RE = /^\/api\/gama\/leads\/([^/]+)\/messages$/;

function reqStr(r: Record<string, unknown>, key: string, max = 500): string {
  const v = r[key];
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `${key} é obrigatório (texto)`);
  const s = v.trim();
  if (s.length > max) throw new HttpError(400, `${key} excede ${max} caracteres`);
  return s;
}

function optStr(r: Record<string, unknown>, key: string, max = 500): string | undefined {
  const v = r[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new HttpError(400, `${key} deve ser texto`);
  const s = v.trim();
  if (!s) return undefined;
  if (s.length > max) throw new HttpError(400, `${key} excede ${max} caracteres`);
  return s;
}

function optStrList(r: Record<string, unknown>, key: string): string[] {
  const v = r[key];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
    throw new HttpError(400, `${key} deve ser um array de textos`);
  }
  return v.map((x) => x.trim()).filter(Boolean).slice(0, 100);
}

function optBool(r: Record<string, unknown>, key: string, fallback = false): boolean {
  const v = r[key];
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') throw new HttpError(400, `${key} deve ser boolean`);
  return v;
}

function checkBearerToken(req: IncomingMessage, expected: string | undefined): boolean {
  if (!expected) return true;
  const auth = req.headers.authorization ?? '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface GamaAgentRouteOptions {
  emit?: (ev: GamaSseEvent) => void;
  apiToken?: string;
  now?: () => number;
}

export function createGamaAgentRoutes(repo: GamaRepository, opts: GamaAgentRouteOptions = {}): GamaUiHandler {
  const now = opts.now ?? Date.now;
  const emit = opts.emit ?? (() => {});

  const handleAsync = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const path = url.pathname;
    const method = req.method ?? 'GET';

    // 1. Gate da busca (sem despejar todas as chaves de leads)
    if (path === '/api/gama/search/gate' && method === 'GET') {
      sendJson(res, 200, repo.getSearchGate(now()));
      return;
    }

    // 2. Checagem pontual de duplicidade
    if (path === '/api/gama/leads/check-duplicate' && method === 'POST') {
      const body = asRecord(await readJson(req));
      const result = repo.checkDuplicate({
        businessName: reqStr(body, 'businessName', 200),
        city: reqStr(body, 'city', 120),
        instagram: optStr(body, 'instagram', 300),
        whatsapp: optStr(body, 'whatsapp', 60),
        phone: optStr(body, 'phone', 60),
      });
      sendJson(res, 200, result);
      return;
    }

    // 3. Listagem de leads (com filtros opcionais)
    if (path === '/api/gama/leads' && method === 'GET') {
      const stage = url.searchParams.get('stage') as LeadStage | null;
      const city = url.searchParams.get('city') ?? undefined;
      const niche = url.searchParams.get('niche') as GamaNiche | null;
      const dossierStatus = url.searchParams.get('dossierStatus') as DossierStatus | null;
      const ownerParam = url.searchParams.get('owner');
      const owner = ownerParam === 'lucas' || ownerParam === 'nicole' ? ownerParam : ownerParam === 'null' ? null : undefined;
      const leads = repo.listLeads({
        ...(stage ? { stage } : {}),
        ...(city ? { city } : {}),
        ...(niche && VALID_NICHES.has(niche) ? { niche } : {}),
        ...(dossierStatus ? { dossierStatus } : {}),
        ...(owner !== undefined ? { owner } : {}),
      });
      sendJson(res, 200, { leads, gate: repo.getSearchGate(now()) });
      return;
    }

    // 4. Criar candidato (Busca) — respeita deduplicação (409) e trava 10/10 (429)
    if (path === '/api/gama/leads' && method === 'POST') {
      const body = asRecord(await readJson(req));
      const businessName = reqStr(body, 'businessName', 200);
      const niche = reqStr(body, 'niche', 60);
      if (!VALID_NICHES.has(niche)) throw new HttpError(400, `niche inválido: ${niche}`);
      const city = reqStr(body, 'city', 120);
      const presence = optStr(body, 'presence', 40) ?? 'sem_site';
      if (!VALID_PRESENCE.has(presence)) throw new HttpError(400, `presence inválido: ${presence}`);
      const rawContacts = body.contacts && typeof body.contacts === 'object' && !Array.isArray(body.contacts)
        ? (body.contacts as Record<string, unknown>)
        : {};
      const contacts = {
        phone: optStr(rawContacts, 'phone', 60),
        whatsapp: optStr(rawContacts, 'whatsapp', 60),
        instagram: optStr(rawContacts, 'instagram', 300),
        linktree: optStr(rawContacts, 'linktree', 500),
      };
      const t = now();
      const created = repo.createLead(
        {
          businessName,
          niche: niche as GamaNiche,
          city,
          presence: presence as DigitalPresence,
          contacts,
          sourceUrl: optStr(body, 'sourceUrl', 500),
          notes: optStr(body, 'notes', 2000),
        },
        { enforceQueueLimit: true, now: t },
      );
      if (!created.ok) {
        sendJson(res, created.status, created);
        return;
      }
      const gate = repo.getSearchGate(t);
      emit({ type: 'state_changed', leadId: created.lead.id, pendingDossiers: gate.pendingDossiers, at: t });
      emit({
        type: 'agent_event',
        agentId: 'busca',
        status: 'idle',
        text: `Encontrado: ${created.lead.businessName}`.slice(0, 120),
        handoffTo: 'analista',
        at: t,
      });
      sendJson(res, 201, { ok: true, lead: created.lead, gate });
      return;
    }

    // 5. Evento de agente + pacote animado no corredor
    const agentEv = AGENT_EVENT_RE.exec(path);
    if (agentEv && method === 'POST') {
      const agentId = decodeURIComponent(agentEv[1]);
      if (!VALID_AGENTS.has(agentId)) throw new HttpError(400, `agentId inválido: ${agentId}`);
      const body = asRecord(await readJson(req));
      const status = reqStr(body, 'status', 20);
      if (!VALID_AGENT_STATUS.has(status)) throw new HttpError(400, `status inválido: ${status}`);
      const text = optStr(body, 'text', 120);
      const handoffTo = optStr(body, 'handoffTo', 40);
      if (handoffTo && !VALID_AGENTS.has(handoffTo)) throw new HttpError(400, `handoffTo inválido: ${handoffTo}`);
      emit({
        type: 'agent_event',
        agentId: agentId as GamaAgentKey,
        status: status as GamaAgentEventStatus,
        ...(text ? { text } : {}),
        ...(handoffTo ? { handoffTo: handoffTo as GamaAgentKey } : {}),
        at: now(),
      });
      sendJson(res, 200, { ok: true });
      return;
    }

    // 6. Consultar lead por ID
    const byId = LEAD_BY_ID_RE.exec(path);
    if (byId && method === 'GET') {
      const lead = repo.getLead(decodeURIComponent(byId[1]));
      if (!lead) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      sendJson(res, 200, { lead });
      return;
    }

    // 7. Triagem do Analista
    const triageMatch = LEAD_TRIAGE_RE.exec(path);
    if (triageMatch && method === 'POST') {
      const leadId = decodeURIComponent(triageMatch[1]);
      const body = asRecord(await readJson(req));
      const t = now();
      const triage: TriageResult = {
        activeBusiness: optBool(body, 'activeBusiness', true),
        usableContact: optBool(body, 'usableContact', true),
        realOpportunity: optBool(body, 'realOpportunity', true),
        obviousBlocker: optStr(body, 'obviousBlocker', 500),
        worthBriefing: optBool(body, 'worthBriefing', true),
        notes: optStr(body, 'notes', 2000),
        evaluatedAt: t,
      };
      const lead = repo.saveTriage(leadId, triage, t);
      if (!lead) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      const gate = repo.getSearchGate(t);
      emit({ type: 'state_changed', leadId, pendingDossiers: gate.pendingDossiers, at: t });
      if (triage.worthBriefing) {
        emit({ type: 'agent_event', agentId: 'analista', status: 'idle', text: `Triagem OK: ${lead.businessName}`.slice(0, 120), handoffTo: 'briefing', at: t });
      }
      sendJson(res, 200, { ok: true, lead, gate });
      return;
    }

    // 8. Briefing (preserva separação entre confirmedData e toConfirmData)
    const briefingMatch = LEAD_BRIEFING_RE.exec(path);
    if (briefingMatch && method === 'POST') {
      const leadId = decodeURIComponent(briefingMatch[1]);
      const existing = repo.getLead(leadId);
      if (!existing) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      const body = asRecord(await readJson(req));
      const rawPkg = optStr(body, 'recommendedPackage', 40) ?? 'lp_completa';
      if (!VALID_PACKAGES.has(rawPkg)) throw new HttpError(400, `recommendedPackage inválido: ${rawPkg}`);
      const rawContacts = body.contacts && typeof body.contacts === 'object' && !Array.isArray(body.contacts)
        ? (body.contacts as Record<string, unknown>)
        : {};
      const rawAssets = body.realAssets && typeof body.realAssets === 'object' && !Array.isArray(body.realAssets)
        ? (body.realAssets as Record<string, unknown>)
        : {};
      const t = now();
      const briefing: BriefingData = {
        businessName: optStr(body, 'businessName', 200) ?? existing.businessName,
        niche: (optStr(body, 'niche', 60) as GamaNiche | undefined) ?? existing.niche,
        city: optStr(body, 'city', 120) ?? existing.city,
        servicesAndDifferentials: optStrList(body, 'servicesAndDifferentials'),
        targetAudience: optStr(body, 'targetAudience', 500) ?? 'a confirmar',
        address: optStr(body, 'address', 500),
        hours: optStr(body, 'hours', 300),
        contacts: {
          phone: optStr(rawContacts, 'phone', 60) ?? existing.contacts.phone,
          whatsapp: optStr(rawContacts, 'whatsapp', 60) ?? existing.contacts.whatsapp,
          instagram: optStr(rawContacts, 'instagram', 300) ?? existing.contacts.instagram,
          other: optStrList(rawContacts, 'other'),
        },
        digitalPresence: optStr(body, 'digitalPresence', 500) ?? existing.presence,
        realAssets: {
          photos: optStrList(rawAssets, 'photos'),
          logo: optStr(rawAssets, 'logo', 500),
          testimonials: optStrList(rawAssets, 'testimonials'),
        },
        opportunitySignals: optStrList(body, 'opportunitySignals'),
        problemsFound: optStrList(body, 'problemsFound'),
        recommendedPackage: rawPkg as GamaPackageId,
        sources: optStrList(body, 'sources'),
        confirmedData: optStrList(body, 'confirmedData'),
        toConfirmData: optStrList(body, 'toConfirmData'),
        blockersOrRisks: optStrList(body, 'blockersOrRisks'),
        completedAt: t,
      };
      const lead = repo.saveBriefing(leadId, briefing, t);
      const gate = repo.getSearchGate(t);
      emit({ type: 'state_changed', leadId, pendingDossiers: gate.pendingDossiers, at: t });
      emit({ type: 'agent_event', agentId: 'briefing', status: 'idle', text: `Briefing pronto: ${existing.businessName}`.slice(0, 120), handoffTo: 'analista', at: t });
      sendJson(res, 200, { ok: true, lead, gate });
      return;
    }

    // 9. Decisão final do Analista -> cria dossiê pendente e dispara entrega física em Lucas e Nicole
    const decisionMatch = LEAD_DECISION_RE.exec(path);
    if (decisionMatch && method === 'POST') {
      const leadId = decodeURIComponent(decisionMatch[1]);
      const body = asRecord(await readJson(req));
      const classification = reqStr(body, 'classification', 40);
      if (!VALID_CLASSIFICATIONS.has(classification)) throw new HttpError(400, `classification inválida: ${classification}`);
      const suggestedPackage = reqStr(body, 'suggestedPackage', 40);
      if (!VALID_PACKAGES.has(suggestedPackage)) throw new HttpError(400, `suggestedPackage inválido: ${suggestedPackage}`);
      const t = now();
      const decision: AnalystDecision = {
        classification: classification as DossierClassification,
        reason: reqStr(body, 'reason', 1500),
        suggestedPackage: suggestedPackage as GamaPackageId,
        bestChannel: reqStr(body, 'bestChannel', 120),
        approachAngle: reqStr(body, 'approachAngle', 1000),
        recommendedMessage: reqStr(body, 'recommendedMessage', 2000),
        missingData: optStrList(body, 'missingData'),
        mainBlocker: optStr(body, 'mainBlocker', 500),
        nextAction: reqStr(body, 'nextAction', 500),
        decidedAt: t,
      };
      const lead = repo.saveDecision(leadId, decision, t);
      if (!lead) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      const gate = repo.getSearchGate(t);
      emit({
        type: 'dossier_delivered',
        leadId,
        businessName: lead.businessName,
        pendingDossiers: gate.pendingDossiers,
        at: t,
      });
      sendJson(res, 200, { ok: true, lead, gate });
      return;
    }

    // 10. Proposta e retornos
    const proposalMatch = LEAD_PROPOSAL_RE.exec(path);
    if (proposalMatch && method === 'POST') {
      const leadId = decodeURIComponent(proposalMatch[1]);
      const existing = repo.getLead(leadId);
      if (!existing) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      const body = asRecord(await readJson(req));
      const packageId = reqStr(body, 'packageId', 40);
      if (!VALID_PACKAGES.has(packageId)) throw new HttpError(400, `packageId inválido: ${packageId}`);
      const pkg = GAMA_PACKAGES[packageId as GamaPackageId];
      const t = now();
      const proposal: ProposalRecord = {
        packageId: packageId as GamaPackageId,
        scope: reqStr(body, 'scope', 2000),
        priceBRL: typeof body.priceBRL === 'number' && Number.isFinite(body.priceBRL) ? body.priceBRL : pkg.priceBRL,
        paymentTerms: optStr(body, 'paymentTerms', 500) ?? GAMA_PAYMENT_TERMS,
        previewUrl: optStr(body, 'previewUrl', 1000) ?? existing.preview.url,
        bodyText: reqStr(body, 'bodyText', 8000),
        createdAt: t,
        nextAction: optStr(body, 'nextAction', 500),
        followUpAt: typeof body.followUpAt === 'number' && Number.isFinite(body.followUpAt) ? body.followUpAt : undefined,
        doNotContact: typeof body.doNotContact === 'boolean' ? body.doNotContact : undefined,
      };
      const lead = repo.saveProposal(leadId, proposal, t);
      const gate = repo.getSearchGate(t);
      emit({ type: 'state_changed', leadId, pendingDossiers: gate.pendingDossiers, at: t });
      emit({ type: 'agent_event', agentId: 'propostas', status: 'idle', text: `Proposta pronta: ${existing.businessName}`.slice(0, 120), handoffTo: 'mensagens', at: t });
      sendJson(res, 200, { ok: true, lead, gate });
      return;
    }

    // 11. Mensagens (estritamente rascunhos — nunca envio automático)
    const msgMatch = LEAD_MESSAGES_RE.exec(path);
    if (msgMatch && method === 'POST') {
      const leadId = decodeURIComponent(msgMatch[1]);
      const body = asRecord(await readJson(req));
      if (!Array.isArray(body.drafts) || body.drafts.length === 0) {
        throw new HttpError(400, 'drafts deve ser um array não vazio de rascunhos');
      }
      const t = now();
      const drafts: MessageDraft[] = body.drafts.slice(0, 20).map((raw) => {
        const d = asRecord(raw);
        const kind = reqStr(d, 'kind', 40);
        if (!VALID_DRAFT_KINDS.has(kind)) throw new HttpError(400, `kind inválido: ${kind}`);
        return {
          id: optStr(d, 'id', 100) ?? randomUUID(),
          kind: kind as MessageDraftKind,
          channel: optStr(d, 'channel', 80) ?? 'WhatsApp',
          text: reqStr(d, 'text', 4000),
          // Regra obrigatória: nenhum envio automático. Sempre salvo como rascunho.
          status: 'rascunho',
          createdAt: t,
          updatedAt: t,
        };
      });
      const lead = repo.saveMessages(leadId, drafts, t);
      if (!lead) {
        sendJson(res, 404, { error: 'Lead não encontrado.' });
        return;
      }
      const gate = repo.getSearchGate(t);
      emit({ type: 'state_changed', leadId, pendingDossiers: gate.pendingDossiers, at: t });
      emit({ type: 'agent_event', agentId: 'mensagens', status: 'idle', text: `${drafts.length} rascunho(s) salvo(s)`.slice(0, 120), at: t });
      sendJson(res, 200, { ok: true, lead, gate });
      return;
    }

    sendJson(res, 404, { error: 'rota Gama desconhecida' });
  };

  return (req, res, url, allowed) => {
    if (!url.pathname.startsWith('/api/gama/') || url.pathname.startsWith('/api/gama/ui/')) return false;
    if (!allowed) {
      req.resume();
      sendJson(res, 403, { error: 'acesso permitido apenas localmente (localhost)' });
      return true;
    }
    if (!checkBearerToken(req, opts.apiToken)) {
      req.resume();
      sendJson(res, 401, { error: 'token GAMA_API_TOKEN inválido ou ausente' });
      return true;
    }
    void handleAsync(req, res, url).catch((err) => {
      if (res.headersSent) return;
      if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
      else sendJson(res, 500, { error: 'erro interno' });
    });
    return true;
  };
}

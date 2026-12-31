// Simulador local do Escritório Gama (puro: sem APIs de Node nem de DOM).
// Permite testar visualmente todo o funil da Gama na Baixada Santista (100% offline),
// incluindo pacotes no corredor, entrega física do Analista, trava de 10/10 dossiês e follow-ups vencidos.
import {
  GAMA_BUSINESS_HOURS,
  GAMA_MAX_PENDING_DOSSIERS,
  GAMA_NICHES,
  GAMA_PACKAGES,
  GAMA_PAYMENT_TERMS,
  GAMA_TIMEZONE,
  type AnalystDecision,
  type BriefingData,
  type DigitalPresence,
  type DossierClassification,
  type GamaLead,
  type GamaNiche,
  type GamaOperator,
  type GamaPackageId,
  type GamaSseEvent,
  type ManualPreviewStatus,
  type SearchGateStatus,
  type SearchGateSummaryItem,
} from '../gama-types';

interface SampleBusiness {
  businessName: string;
  niche: GamaNiche;
  city: string;
  presence: DigitalPresence;
  instagram?: string;
  whatsapp: string;
  address: string;
  services: string[];
  classification: DossierClassification;
  pkg: GamaPackageId;
}

const SAMPLE_CATALOG: readonly SampleBusiness[] = [
  {
    businessName: 'Barbearia Canal 3',
    niche: 'barbearia',
    city: 'Santos',
    presence: 'apenas_instagram',
    instagram: '@barbeariacanal3',
    whatsapp: '(13) 99101-1001',
    address: 'Av. Washington Luís, 210 - Gonzaga',
    services: ['Corte degradê', 'Barba completa', 'Sobrancelha'],
    classification: 'chamar_agora',
    pkg: 'lp_completa',
  },
  {
    businessName: 'Podologia Pé Leve',
    niche: 'podologia',
    city: 'Santos',
    presence: 'apenas_linktree',
    instagram: '@podologiapeleve',
    whatsapp: '(13) 99102-1002',
    address: 'Rua Tolentino Filgueiras, 85 - Gonzaga',
    services: ['Podologia clínica', 'Unha encravada', 'Hidratação'],
    classification: 'chamar_agora',
    pkg: 'lp_completa',
  },
  {
    businessName: 'Mendes & Rocha Advocacia',
    niche: 'advocacia',
    city: 'Santos',
    presence: 'sem_site',
    whatsapp: '(13) 99103-1003',
    address: 'Av. Ana Costa, 412 - Campo Grande',
    services: ['Direito trabalhista', 'Direito do consumidor', 'Contratos'],
    classification: 'preparar_antes',
    pkg: 'site',
  },
  {
    businessName: 'Studio Forma Personal',
    niche: 'academia_personal',
    city: 'São Vicente',
    presence: 'apenas_instagram',
    instagram: '@studioformapersonal',
    whatsapp: '(13) 99104-1004',
    address: 'Rua Frei Gaspar, 520 - Centro',
    services: ['Treino funcional', 'Avaliação física', 'Consultoria'],
    classification: 'chamar_agora',
    pkg: 'lp_essencial',
  },
  {
    businessName: 'Loja Brisa Caiçara',
    niche: 'loja_local',
    city: 'Praia Grande',
    presence: 'apenas_instagram',
    instagram: '@brisacaicara.pg',
    whatsapp: '(13) 99105-1005',
    address: 'Av. Presidente Costa e Silva, 390 - Boqueirão',
    services: ['Moda praia', 'Acessórios locais', 'Entrega na região'],
    classification: 'preparar_antes',
    pkg: 'lp_completa',
  },
  {
    businessName: 'Clínica Odonto Sorriso',
    niche: 'clinica_estetica_odonto',
    city: 'Cubatão',
    presence: 'sem_site',
    whatsapp: '(13) 99106-1006',
    address: 'Av. Nove de Abril, 1480 - Centro',
    services: ['Limpeza dental', 'Clareamento', 'Avaliação ortodôntica'],
    classification: 'chamar_agora',
    pkg: 'site',
  },
  {
    businessName: 'Barbearia Enseada Classic',
    niche: 'barbearia',
    city: 'Guarujá',
    presence: 'apenas_linktree',
    instagram: '@enseadaclassic',
    whatsapp: '(13) 99107-1007',
    address: 'Av. Dom Pedro I, 640 - Enseada',
    services: ['Corte clássico', 'Barboterapia', 'Combo pai e filho'],
    classification: 'esperar',
    pkg: 'lp_essencial',
  },
  {
    businessName: 'Estética Bela Mare',
    niche: 'clinica_estetica_odonto',
    city: 'Santos',
    presence: 'apenas_instagram',
    instagram: '@esteticabelamare',
    whatsapp: '(13) 99108-1008',
    address: 'Av. Conselheiro Nébias, 710 - Boqueirão',
    services: ['Limpeza de pele', 'Drenagem linfática', 'Design de sobrancelha'],
    classification: 'chamar_agora',
    pkg: 'lp_completa',
  },
  {
    businessName: 'Podologia Costa Azul',
    niche: 'podologia',
    city: 'Praia Grande',
    presence: 'sem_site',
    whatsapp: '(13) 99109-1009',
    address: 'Av. Mal. Mallet, 290 - Canto do Forte',
    services: ['Tratamento de micoses', 'Podologia preventiva'],
    classification: 'preparar_antes',
    pkg: 'lp_essencial',
  },
  {
    businessName: 'Advocacia Litoral Sul',
    niche: 'advocacia',
    city: 'São Vicente',
    presence: 'apenas_instagram',
    instagram: '@advocacialitoralsul',
    whatsapp: '(13) 99110-1010',
    address: 'Rua João Ramalho, 315 - Centro',
    services: ['Direito previdenciário', 'Direito de família'],
    classification: 'chamar_agora',
    pkg: 'site',
  },
  {
    businessName: 'Iron Fit Box',
    niche: 'academia_personal',
    city: 'Guarujá',
    presence: 'apenas_instagram',
    instagram: '@ironfitboxguaruja',
    whatsapp: '(13) 99111-1011',
    address: 'Rua Montenegro, 128 - Pitangueiras',
    services: ['Musculação', 'Treino em grupo', 'Avaliação trimestral'],
    classification: 'chamar_agora',
    pkg: 'lp_completa',
  },
  {
    businessName: 'Papelaria Ponta da Praia',
    niche: 'loja_local',
    city: 'Santos',
    presence: 'sem_site',
    whatsapp: '(13) 99112-1012',
    address: 'Av. Almirante Saldanha da Gama, 42',
    services: ['Material escolar', 'Impressões', 'Presentes'],
    classification: 'nao_vale_a_pena',
    pkg: 'lp_essencial',
  },
];

export type SimActionResult =
  | { ok: true; lead: GamaLead }
  | { ok: false; status: 404 | 409; conflict?: boolean; error: string };

const STEP_INTERVAL_MS = 4_500;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export class GamaSimulator {
  leads: GamaLead[] = [];
  speed: 1 | 2 | 5 = 1;
  paused = false;

  private seq = 1;
  private catalogIdx = 0;
  private elapsedMs = 0;
  private listeners = new Set<(ev: GamaSseEvent) => void>();

  onEvent(cb: (ev: GamaSseEvent) => void): () => void {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  private emit(ev: GamaSseEvent): void {
    for (const cb of this.listeners) cb(ev);
  }

  setSpeed(speed: 1 | 2 | 5): void {
    this.speed = speed;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  getLeads(): GamaLead[] {
    return this.leads.map(clone);
  }

  countPendingDossiers(): number {
    let n = 0;
    for (const l of this.leads) if (l.dossier?.status === 'pendente') n++;
    return n;
  }

  getGate(_nowMs = Date.now()): SearchGateStatus {
    const pendingDossiers = this.countPendingDossiers();
    const map = new Map<string, SearchGateSummaryItem>();
    for (const l of this.leads) {
      const k = `${l.city}|${l.niche}`;
      const cur = map.get(k);
      const pend = l.dossier?.status === 'pendente' ? 1 : 0;
      if (cur) {
        cur.totalLeads++;
        cur.pendingDossiers += pend;
      } else {
        map.set(k, { city: l.city, niche: l.niche, totalLeads: 1, pendingDossiers: pend });
      }
    }
    const summaryByCityNiche = [...map.values()];
    if (pendingDossiers >= GAMA_MAX_PENDING_DOSSIERS) {
      return {
        canSearch: false,
        reason: 'queue_limit',
        timezone: GAMA_TIMEZONE,
        pendingDossiers,
        maxDossiers: GAMA_MAX_PENDING_DOSSIERS,
        currentCity: 'Santos',
        niches: GAMA_NICHES,
        summaryByCityNiche,
      };
    }
    return {
      canSearch: true,
      timezone: GAMA_TIMEZONE,
      pendingDossiers,
      maxDossiers: GAMA_MAX_PENDING_DOSSIERS,
      currentCity: 'Santos',
      niches: GAMA_NICHES,
      summaryByCityNiche,
    };
  }

  /** Avança o ciclo automático do simulador conforme velocidade e pausa. */
  tick(dtMs: number, now = Date.now()): void {
    if (this.paused) return;
    this.elapsedMs += Math.max(0, dtMs) * this.speed;
    if (this.elapsedMs < STEP_INTERVAL_MS) return;
    this.elapsedMs = 0;
    this.advanceCycle(now);
  }

  /** Avança um lead em andamento ou inicia uma nova busca se a fila permitir (< 10 pendentes). */
  advanceCycle(now = Date.now()): void {
    const active = this.leads.find((l) => l.stage === 'busca' || l.stage === 'triagem' || l.stage === 'briefing' || l.stage === 'dossie' || l.stage === 'proposta');
    if (active) {
      this.advanceLead(active, now);
      return;
    }
    if (this.countPendingDossiers() < GAMA_MAX_PENDING_DOSSIERS) {
      this.runOneSearchCycle(now);
    }
  }

  private nextSample(): SampleBusiness {
    const sample = SAMPLE_CATALOG[this.catalogIdx % SAMPLE_CATALOG.length];
    this.catalogIdx++;
    return sample;
  }

  /** Cria 1 lead simulado e dispara pacote Busca -> Analista. */
  runOneSearchCycle(now = Date.now()): GamaLead | null {
    if (this.countPendingDossiers() >= GAMA_MAX_PENDING_DOSSIERS) {
      this.emit({ type: 'agent_event', agentId: 'busca', status: 'waiting', text: 'Busca pausada: fila 10/10', at: now });
      this.emit({ type: 'state_changed', pendingDossiers: this.countPendingDossiers(), at: now });
      return null;
    }
    const s = this.nextSample();
    const id = `sim-${this.seq++}`;
    const round = Math.ceil(this.catalogIdx / SAMPLE_CATALOG.length);
    const name = round > 1 ? `${s.businessName} #${round}` : s.businessName;
    const lead: GamaLead = {
      id,
      dedupeKeys: [`name:${s.city.toLowerCase()}:${name.toLowerCase()}`],
      businessName: name,
      niche: s.niche,
      city: s.city,
      presence: s.presence,
      contacts: { whatsapp: s.whatsapp, instagram: s.instagram },
      stage: 'busca',
      preview: { status: 'nao_iniciada', updatedAt: now },
      messages: [],
      doNotContact: false,
      history: [{ at: now, actor: 'busca', action: 'lead_created', detail: `${name} (${s.city})` }],
      createdAt: now,
      updatedAt: now,
    };
    this.leads.unshift(lead);
    this.emit({ type: 'state_changed', leadId: id, pendingDossiers: this.countPendingDossiers(), at: now });
    this.emit({ type: 'agent_event', agentId: 'busca', status: 'working', text: `Encontrado: ${name}`, handoffTo: 'analista', at: now });
    return clone(lead);
  }

  private advanceLead(lead: GamaLead, now: number): void {
    const sample = SAMPLE_CATALOG.find((x) => lead.businessName.startsWith(x.businessName)) ?? SAMPLE_CATALOG[0];
    if (lead.stage === 'busca') {
      lead.triage = {
        activeBusiness: true,
        usableContact: true,
        realOpportunity: true,
        worthBriefing: true,
        notes: 'Perfil ativo e sem site próprio.',
        evaluatedAt: now,
      };
      lead.stage = 'triagem';
      lead.updatedAt = now;
      lead.history.push({ at: now, actor: 'analista', action: 'triage_saved', detail: 'Aprovado para briefing' });
      this.emit({ type: 'state_changed', leadId: lead.id, pendingDossiers: this.countPendingDossiers(), at: now });
      this.emit({ type: 'agent_event', agentId: 'analista', status: 'working', text: `Triagem OK: ${lead.businessName}`, handoffTo: 'briefing', at: now });
      return;
    }

    if (lead.stage === 'triagem') {
      lead.briefing = this.buildBriefing(lead, sample, now);
      lead.stage = 'briefing';
      lead.updatedAt = now;
      lead.history.push({ at: now, actor: 'briefing', action: 'briefing_saved', detail: 'Briefing concluído' });
      this.emit({ type: 'state_changed', leadId: lead.id, pendingDossiers: this.countPendingDossiers(), at: now });
      this.emit({ type: 'agent_event', agentId: 'briefing', status: 'working', text: `Briefing pronto: ${lead.businessName}`, handoffTo: 'analista', at: now });
      return;
    }

    if (lead.stage === 'briefing') {
      lead.decision = this.buildDecision(sample, now);
      lead.dossier = { status: 'pendente', owner: null, updatedAt: now };
      lead.stage = 'dossie';
      lead.updatedAt = now;
      lead.history.push({ at: now, actor: 'analista', action: 'decision_saved', detail: lead.decision.classification });
      this.emit({
        type: 'dossier_delivered',
        leadId: lead.id,
        businessName: lead.businessName,
        pendingDossiers: this.countPendingDossiers(),
        at: now,
      });
      return;
    }

    if (lead.stage === 'dossie') {
      const pkg = GAMA_PACKAGES[sample.pkg];
      lead.proposal = {
        packageId: sample.pkg,
        scope: `${pkg.name} com apresentação dos serviços, fotos e botão direto para WhatsApp.`,
        priceBRL: pkg.priceBRL,
        paymentTerms: GAMA_PAYMENT_TERMS,
        previewUrl: lead.preview.url,
        bodyText: `Proposta Gama — ${lead.businessName}\nPacote: ${pkg.name} (R$ ${pkg.priceBRL})\n${GAMA_PAYMENT_TERMS}`,
        createdAt: now,
      };
      lead.stage = 'proposta';
      lead.updatedAt = now;
      lead.history.push({ at: now, actor: 'propostas', action: 'proposal_saved', detail: `${pkg.name} - R$ ${pkg.priceBRL}` });
      this.emit({ type: 'state_changed', leadId: lead.id, pendingDossiers: this.countPendingDossiers(), at: now });
      this.emit({ type: 'agent_event', agentId: 'propostas', status: 'idle', text: `Proposta: ${lead.businessName}`, handoffTo: 'mensagens', at: now });
      return;
    }

    if (lead.stage === 'proposta') {
      lead.messages = [
        {
          id: `${lead.id}-m1`,
          kind: 'permissao',
          channel: 'WhatsApp',
          text: `Olá! Tudo bem? Vi o trabalho da ${lead.businessName} em ${lead.city} e preparei uma ideia de site. Posso te enviar?`,
          status: 'rascunho',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: `${lead.id}-m2`,
          kind: 'abordagem_direta',
          channel: 'WhatsApp',
          text: `Oi! Sou da Gama Sites. Montamos uma proposta de ${GAMA_PACKAGES[sample.pkg].name} (R$ ${GAMA_PACKAGES[sample.pkg].priceBRL}) para a ${lead.businessName}.`,
          status: 'rascunho',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: `${lead.id}-m3`,
          kind: 'follow_up',
          channel: 'WhatsApp',
          text: `Olá! Passando rapidamente para saber se conseguiu avaliar a proposta da ${lead.businessName}.`,
          status: 'rascunho',
          createdAt: now,
          updatedAt: now,
        },
      ];
      lead.stage = 'mensagens';
      lead.updatedAt = now;
      lead.history.push({ at: now, actor: 'mensagens', action: 'messages_saved', detail: '3 rascunhos prontos' });
      this.emit({ type: 'state_changed', leadId: lead.id, pendingDossiers: this.countPendingDossiers(), at: now });
      this.emit({ type: 'agent_event', agentId: 'mensagens', status: 'idle', text: `Rascunhos prontos`, at: now });
    }
  }

  /** Cria e entrega imediatamente um dossiê completo nas mesas de Lucas e Nicole. */
  deliverDossierNow(now = Date.now()): GamaLead | null {
    if (this.countPendingDossiers() >= GAMA_MAX_PENDING_DOSSIERS) {
      this.emit({ type: 'agent_event', agentId: 'analista', status: 'waiting', text: 'Fila cheia (10/10)', at: now });
      this.emit({ type: 'state_changed', pendingDossiers: this.countPendingDossiers(), at: now });
      return null;
    }
    const s = this.nextSample();
    const id = `sim-${this.seq++}`;
    const round = Math.ceil(this.catalogIdx / SAMPLE_CATALOG.length);
    const name = round > 1 ? `${s.businessName} #${round}` : s.businessName;
    const lead: GamaLead = {
      id,
      dedupeKeys: [`name:${s.city.toLowerCase()}:${name.toLowerCase()}`],
      businessName: name,
      niche: s.niche,
      city: s.city,
      presence: s.presence,
      contacts: { whatsapp: s.whatsapp, instagram: s.instagram },
      stage: 'mensagens',
      triage: {
        activeBusiness: true,
        usableContact: true,
        realOpportunity: true,
        worthBriefing: true,
        evaluatedAt: now,
      },
      preview: { status: 'nao_iniciada', updatedAt: now },
      messages: [
        {
          id: `${id}-m1`,
          kind: 'permissao',
          channel: 'WhatsApp',
          text: `Olá! Posso te mostrar uma ideia de site para a ${name}?`,
          status: 'rascunho',
          createdAt: now,
          updatedAt: now,
        },
      ],
      doNotContact: false,
      history: [{ at: now, actor: 'analista', action: 'decision_saved', detail: s.classification }],
      createdAt: now,
      updatedAt: now,
    };
    lead.briefing = this.buildBriefing(lead, s, now);
    lead.decision = this.buildDecision(s, now);
    lead.dossier = { status: 'pendente', owner: null, updatedAt: now };
    lead.proposal = {
      packageId: s.pkg,
      scope: `${GAMA_PACKAGES[s.pkg].name} com foco em conversão local em ${s.city}.`,
      priceBRL: GAMA_PACKAGES[s.pkg].priceBRL,
      paymentTerms: GAMA_PAYMENT_TERMS,
      bodyText: `Proposta Gama — ${name}\n${GAMA_PACKAGES[s.pkg].name} · R$ ${GAMA_PACKAGES[s.pkg].priceBRL}\n${GAMA_PAYMENT_TERMS}`,
      createdAt: now,
    };
    this.leads.unshift(lead);
    this.emit({
      type: 'dossier_delivered',
      leadId: lead.id,
      businessName: lead.businessName,
      pendingDossiers: this.countPendingDossiers(),
      at: now,
    });
    return clone(lead);
  }

  /** Preenche a fila até 10/10 dossiês pendentes para validar a pausa automática da busca. */
  fillQueueToLimit(now = Date.now()): void {
    while (this.countPendingDossiers() < GAMA_MAX_PENDING_DOSSIERS) {
      const s = this.nextSample();
      const id = `sim-${this.seq++}`;
      const round = Math.ceil(this.catalogIdx / SAMPLE_CATALOG.length);
      const name = round > 1 ? `${s.businessName} #${round}` : s.businessName;
      const lead: GamaLead = {
        id,
        dedupeKeys: [`name:${s.city.toLowerCase()}:${name.toLowerCase()}`],
        businessName: name,
        niche: s.niche,
        city: s.city,
        presence: s.presence,
        contacts: { whatsapp: s.whatsapp, instagram: s.instagram },
        stage: 'dossie',
        preview: { status: 'nao_iniciada', updatedAt: now },
        decision: this.buildDecision(s, now),
        dossier: { status: 'pendente', owner: null, updatedAt: now },
        messages: [],
        doNotContact: false,
        history: [{ at: now, actor: 'analista', action: 'decision_saved', detail: s.classification }],
        createdAt: now,
        updatedAt: now,
      };
      this.leads.unshift(lead);
    }
    this.emit({ type: 'state_changed', pendingDossiers: this.countPendingDossiers(), at: now });
  }

  /** Simula um follow-up vencido há 1 hora para destacar o contador na barra. */
  simulateOverdueFollowUp(now = Date.now()): GamaLead {
    const s = this.nextSample();
    const id = `sim-${this.seq++}`;
    const round = Math.ceil(this.catalogIdx / SAMPLE_CATALOG.length);
    const name = round > 1 ? `${s.businessName} #${round}` : s.businessName;
    const target: GamaLead = {
      id,
      dedupeKeys: [`name:${s.city.toLowerCase()}:${name.toLowerCase()}`],
      businessName: name,
      niche: s.niche,
      city: s.city,
      presence: s.presence,
      contacts: { whatsapp: s.whatsapp, instagram: s.instagram },
      stage: 'mensagens',
      triage: { activeBusiness: true, usableContact: true, realOpportunity: true, worthBriefing: true, evaluatedAt: now },
      preview: { status: 'nao_iniciada', updatedAt: now },
      decision: this.buildDecision(s, now),
      dossier: { status: 'assumido', owner: 'nicole', claimedAt: now - 86_400_000, updatedAt: now },
      followUpAt: now - 3_600_000,
      messages: [
        {
          id: `${id}-m1`,
          kind: 'follow_up',
          channel: 'WhatsApp',
          text: `Olá! Passando para saber se conseguiu avaliar a proposta da ${name}.`,
          status: 'rascunho',
          createdAt: now,
          updatedAt: now,
        },
      ],
      doNotContact: false,
      history: [{ at: now, actor: 'system', action: 'followup_overdue', detail: 'Follow-up vencido (simulação)' }],
      createdAt: now,
      updatedAt: now,
    };
    target.briefing = this.buildBriefing(target, s, now);
    this.leads.unshift(target);
    this.emit({ type: 'state_changed', leadId: target.id, pendingDossiers: this.countPendingDossiers(), at: now });
    return clone(target);
  }

  reset(now = Date.now()): void {
    this.leads = [];
    this.catalogIdx = 0;
    this.elapsedMs = 0;
    for (const agentId of ['busca', 'analista', 'briefing', 'propostas', 'mensagens'] as const) {
      this.emit({ type: 'agent_event', agentId, status: 'idle', text: '', at: now });
    }
    this.emit({ type: 'state_changed', pendingDossiers: 0, at: now });
  }

  // ---- Ações humanas locais (modo ?mock=1 100% offline)

  claimDossier(leadId: string, operator: GamaOperator, now = Date.now()): SimActionResult {
    const lead = this.leads.find((l) => l.id === leadId);
    if (!lead || !lead.dossier) return { ok: false, status: 404, error: 'Dossiê não encontrado.' };
    if (lead.dossier.status !== 'pendente' || lead.dossier.owner !== null) {
      return {
        ok: false,
        status: 409,
        conflict: true,
        error: `Este dossiê já foi assumido por ${lead.dossier.owner ?? 'outro operador'}.`,
      };
    }
    lead.dossier = { ...lead.dossier, status: 'assumido', owner: operator, claimedAt: now, updatedAt: now };
    lead.updatedAt = now;
    lead.history.push({ at: now, actor: operator, action: 'dossier_claimed', detail: `Assumido por ${operator}` });
    this.emit({ type: 'state_changed', leadId, pendingDossiers: this.countPendingDossiers(), at: now });
    return { ok: true, lead: clone(lead) };
  }

  snoozeDossier(leadId: string, operator: GamaOperator, until?: number, now = Date.now()): SimActionResult {
    const lead = this.leads.find((l) => l.id === leadId);
    if (!lead || !lead.dossier) return { ok: false, status: 404, error: 'Dossiê não encontrado.' };
    lead.dossier = { ...lead.dossier, status: 'adiado', snoozeUntil: until, updatedAt: now };
    lead.updatedAt = now;
    lead.history.push({ at: now, actor: operator, action: 'dossier_snoozed', detail: 'Adiado' });
    this.emit({ type: 'state_changed', leadId, pendingDossiers: this.countPendingDossiers(), at: now });
    return { ok: true, lead: clone(lead) };
  }

  discardDossier(leadId: string, operator: GamaOperator, reason?: string, now = Date.now()): SimActionResult {
    const lead = this.leads.find((l) => l.id === leadId);
    if (!lead || !lead.dossier) return { ok: false, status: 404, error: 'Dossiê não encontrado.' };
    lead.dossier = { ...lead.dossier, status: 'descartado', discardReason: reason, updatedAt: now };
    lead.stage = 'encerrado';
    lead.updatedAt = now;
    lead.history.push({ at: now, actor: operator, action: 'dossier_discarded', detail: reason ?? 'Descartado' });
    this.emit({ type: 'state_changed', leadId, pendingDossiers: this.countPendingDossiers(), at: now });
    return { ok: true, lead: clone(lead) };
  }

  updatePreview(
    leadId: string,
    patch: { url?: string; status?: ManualPreviewStatus; notes?: string },
    operator: GamaOperator,
    now = Date.now(),
  ): SimActionResult {
    const lead = this.leads.find((l) => l.id === leadId);
    if (!lead) return { ok: false, status: 404, error: 'Lead não encontrado.' };
    lead.preview = { ...lead.preview, ...patch, updatedAt: now, updatedBy: operator };
    lead.updatedAt = now;
    lead.history.push({ at: now, actor: operator, action: 'preview_updated', detail: lead.preview.status });
    this.emit({ type: 'state_changed', leadId, pendingDossiers: this.countPendingDossiers(), at: now });
    return { ok: true, lead: clone(lead) };
  }

  markMessageSent(leadId: string, msgId: string, operator: GamaOperator, now = Date.now()): SimActionResult {
    const lead = this.leads.find((l) => l.id === leadId);
    const msg = lead?.messages.find((m) => m.id === msgId);
    if (!lead || !msg) return { ok: false, status: 404, error: 'Rascunho não encontrado.' };
    msg.status = 'enviada_manualmente';
    msg.sentManuallyAt = now;
    msg.sentBy = operator;
    msg.updatedAt = now;
    lead.updatedAt = now;
    lead.history.push({ at: now, actor: operator, action: 'message_sent_manually', detail: msg.kind });
    this.emit({ type: 'state_changed', leadId, pendingDossiers: this.countPendingDossiers(), at: now });
    return { ok: true, lead: clone(lead) };
  }

  setDoNotContact(leadId: string, value: boolean, operator: GamaOperator, now = Date.now()): SimActionResult {
    const lead = this.leads.find((l) => l.id === leadId);
    if (!lead) return { ok: false, status: 404, error: 'Lead não encontrado.' };
    lead.doNotContact = value;
    lead.updatedAt = now;
    lead.history.push({ at: now, actor: operator, action: 'do_not_contact_changed', detail: value ? 'Não contatar' : 'Liberado' });
    this.emit({ type: 'state_changed', leadId, pendingDossiers: this.countPendingDossiers(), at: now });
    return { ok: true, lead: clone(lead) };
  }

  private buildBriefing(lead: GamaLead, s: SampleBusiness, now: number): BriefingData {
    return {
      businessName: lead.businessName,
      niche: s.niche,
      city: s.city,
      servicesAndDifferentials: s.services,
      targetAudience: `Clientes locais em ${s.city}`,
      address: s.address,
      hours: `${GAMA_BUSINESS_HOURS.startHour}h–${GAMA_BUSINESS_HOURS.endHour}h (a confirmar fins de semana)`,
      contacts: { whatsapp: s.whatsapp, instagram: s.instagram },
      digitalPresence: s.presence === 'apenas_instagram' ? 'Apenas Instagram' : s.presence === 'apenas_linktree' ? 'Apenas Linktree' : 'Sem site',
      realAssets: {},
      opportunitySignals: ['Negócio ativo na região sem site próprio'],
      problemsFound: ['Falta página profissional com botão direto para WhatsApp'],
      recommendedPackage: s.pkg,
      sources: ['Simulador Baixada Santista'],
      confirmedData: ['Nome', 'Cidade', 'WhatsApp'],
      toConfirmData: ['Horário de fim de semana', 'Fotos reais', 'Depoimentos'],
      blockersOrRisks: [],
      completedAt: now,
    };
  }

  private buildDecision(s: SampleBusiness, now: number): AnalystDecision {
    return {
      classification: s.classification,
      reason: `Comércio local de ${s.city} sem site profissional.`,
      suggestedPackage: s.pkg,
      bestChannel: 'WhatsApp',
      approachAngle: 'Mostrar estrutura rápida e profissional com foco em contatos pelo WhatsApp.',
      recommendedMessage: `Olá! Tudo bem? Vi a ${s.businessName} em ${s.city} e preparei uma ideia de site.`,
      missingData: ['Horário de fim de semana'],
      nextAction: 'Lucas criar prévia manual ou abordar com pedido de permissão',
      decidedAt: now,
    };
  }
}

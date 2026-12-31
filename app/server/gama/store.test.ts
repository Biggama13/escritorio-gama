import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GAMA_MAX_PENDING_DOSSIERS,
  GAMA_PACKAGES,
  GAMA_PAYMENT_TERMS,
  GAMA_TIMEZONE,
  type AnalystDecision,
  type BriefingData,
} from '../../shared/gama-types';
import { isBusinessHoursSaoPaulo } from './rules';
import { LocalJsonGamaRepository } from './store';

// America/Sao_Paulo = UTC-3
const MON_0800_BRT = Date.parse('2026-12-28T11:00:00Z');
const MON_0759_BRT = Date.parse('2026-12-28T10:59:00Z');
const FRI_1659_BRT = Date.parse('2026-12-25T19:59:00Z');
const FRI_1700_BRT = Date.parse('2026-12-25T20:00:00Z');
const SAT_1000_BRT = Date.parse('2026-12-26T13:00:00Z');
const SUN_1400_BRT = Date.parse('2026-12-27T17:00:00Z');

const sampleDecision = (at = MON_0800_BRT): AnalystDecision => ({
  classification: 'chamar_agora',
  reason: 'Negócio ativo sem site, usando apenas Instagram.',
  suggestedPackage: 'lp_completa',
  bestChannel: 'WhatsApp',
  approachAngle: 'Agendamento mais rápido e catálogo de serviços.',
  recommendedMessage: 'Olá! Posso mostrar uma prévia de site para vocês?',
  missingData: ['horário aos domingos'],
  nextAction: 'Lucas criar prévia manual',
  decidedAt: at,
});

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('janela comercial America/Sao_Paulo', () => {
  it('respeita seg–sex das 8h às 17h no fuso America/Sao_Paulo', () => {
    expect(isBusinessHoursSaoPaulo(MON_0800_BRT)).toBe(true);
    expect(isBusinessHoursSaoPaulo(FRI_1659_BRT)).toBe(true);
    expect(isBusinessHoursSaoPaulo(FRI_1700_BRT)).toBe(false);
    expect(isBusinessHoursSaoPaulo(MON_0759_BRT)).toBe(false);
    expect(isBusinessHoursSaoPaulo(SAT_1000_BRT)).toBe(false);
    expect(isBusinessHoursSaoPaulo(SUN_1400_BRT)).toBe(false);
  });
});

describe('deduplicação e criação de leads', () => {
  it('bloqueia duplicados por nome+cidade, Instagram e telefone/WhatsApp', () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0800_BRT });
    const first = repo.createLead({
      businessName: 'Barbearia São José',
      niche: 'barbearia',
      city: 'Santos',
      presence: 'apenas_instagram',
      contacts: { instagram: '@barbearia_saojose', whatsapp: '(13) 99999-1234' },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const dupName = repo.checkDuplicate({ businessName: 'barbearia sao jose', city: 'santos' });
    expect(dupName.duplicate).toBe(true);
    expect(dupName.existingLeadId).toBe(first.lead.id);

    const dupIg = repo.createLead({
      businessName: 'Outro Nome',
      niche: 'barbearia',
      city: 'São Vicente',
      presence: 'apenas_instagram',
      contacts: { instagram: 'https://www.instagram.com/barbearia_saojose/?hl=pt-br' },
    });
    expect(dupIg.ok).toBe(false);
    if (!dupIg.ok) expect(dupIg.status).toBe(409);

    const dupPhone = repo.checkDuplicate({ businessName: 'Diferente', city: 'Praia Grande', phone: '13999991234' });
    expect(dupPhone.duplicate).toBe(true);

    // Mesmo nome em outra cidade sem contato repetido é permitido
    const otherCity = repo.createLead({
      businessName: 'Barbearia São José',
      niche: 'barbearia',
      city: 'Praia Grande',
      presence: 'sem_site',
      contacts: { phone: '(13) 98888-0000' },
    });
    expect(otherCity.ok).toBe(true);
  });
});

describe('fila de 10 dossiês pendentes e atribuição atômica', () => {
  it('pausa busca em 10 dossiês pendentes e libera quando um deixa de estar pendente', () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0800_BRT });
    const ids: string[] = [];

    for (let i = 0; i < GAMA_MAX_PENDING_DOSSIERS; i++) {
      const r = repo.createLead({
        businessName: `Comércio ${i}`,
        niche: i % 2 === 0 ? 'barbearia' : 'podologia',
        city: 'Santos',
        presence: 'sem_site',
        contacts: { whatsapp: `139999900${String(i).padStart(2, '0')}` },
      });
      expect(r.ok).toBe(true);
      if (r.ok) {
        ids.push(r.lead.id);
        repo.saveDecision(r.lead.id, sampleDecision());
      }
    }

    expect(repo.countPendingDossiers()).toBe(10);
    const gateFull = repo.getSearchGate(MON_0800_BRT);
    expect(gateFull.canSearch).toBe(false);
    expect(gateFull.reason).toBe('queue_limit');
    expect(gateFull.timezone).toBe(GAMA_TIMEZONE);
    expect(gateFull.summaryByCityNiche).toEqual([
      { city: 'Santos', niche: 'barbearia', totalLeads: 5, pendingDossiers: 5 },
      { city: 'Santos', niche: 'podologia', totalLeads: 5, pendingDossiers: 5 },
    ]);

    const blocked = repo.createLead({
      businessName: 'Comércio Extra',
      niche: 'loja_local',
      city: 'Santos',
      presence: 'sem_site',
      contacts: { whatsapp: '13999998888' },
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(429);
      expect(blocked.code).toBe('queue_limit');
    }

    // Ao assumir, adiar ou descartar, o dossiê deixa de contar como `pendente`
    const claim = repo.claimDossier(ids[0], 'lucas');
    expect(claim.ok).toBe(true);
    expect(repo.countPendingDossiers()).toBe(9);
    expect(repo.getSearchGate(MON_0800_BRT).canSearch).toBe(true);
    expect(repo.getSearchGate(SAT_1000_BRT).reason).toBe('outside_business_hours');

    // Testar adiar e descartar também não contam
    repo.snoozeDossier(ids[1], 'nicole', MON_0800_BRT + 86_400_000);
    repo.discardDossier(ids[2], 'lucas', 'Sem contato válido');
    expect(repo.countPendingDossiers()).toBe(7);
  });

  it('claimDossier é atômico e retorna 409 Conflict se outro operador já assumiu', () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0800_BRT });
    const missing = repo.claimDossier('nao-existe', 'lucas');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(404);

    const created = repo.createLead({
      businessName: 'Clínica Sol',
      niche: 'clinica_estetica_odonto',
      city: 'Santos',
      presence: 'apenas_linktree',
      contacts: { instagram: '@clinicasol' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    repo.saveDecision(created.lead.id, sampleDecision());

    const firstClaim = repo.claimDossier(created.lead.id, 'lucas');
    expect(firstClaim.ok).toBe(true);
    if (firstClaim.ok) {
      expect(firstClaim.lead.dossier?.owner).toBe('lucas');
      expect(firstClaim.lead.dossier?.status).toBe('assumido');
    }

    const secondClaim = repo.claimDossier(created.lead.id, 'nicole');
    expect(secondClaim.ok).toBe(false);
    if (!secondClaim.ok) {
      expect(secondClaim.status).toBe(409);
      expect(secondClaim.code).toBe('conflict');
      if (secondClaim.code === 'conflict') {
        expect(secondClaim.owner).toBe('lucas');
        expect(secondClaim.dossierStatus).toBe('assumido');
      }
    }
  });
});

describe('persistência atômica em disco', () => {
  it('salva e recarrega o pipeline completo em arquivo JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gama-store-'));
    tempDirs.push(dir);
    const file = join(dir, 'leads.json');

    const repo1 = new LocalJsonGamaRepository(file, { now: () => MON_0800_BRT });
    const created = repo1.createLead({
      businessName: 'Studio Podologia Praia',
      niche: 'podologia',
      city: 'Santos',
      presence: 'apenas_instagram',
      contacts: { instagram: '@studiopodologiapraia', whatsapp: '13991112222' },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.lead.id;

    repo1.saveTriage(id, {
      activeBusiness: true,
      usableContact: true,
      realOpportunity: true,
      worthBriefing: true,
      evaluatedAt: MON_0800_BRT,
    });

    const briefing: BriefingData = {
      businessName: 'Studio Podologia Praia',
      niche: 'podologia',
      city: 'Santos',
      servicesAndDifferentials: ['Podologia clínica'],
      targetAudience: 'Moradores de Santos',
      contacts: { instagram: '@studiopodologiapraia', whatsapp: '13991112222' },
      digitalPresence: 'Apenas Instagram',
      realAssets: { photos: ['https://example.com/foto1.jpg'] },
      opportunitySignals: ['Posta com frequência'],
      problemsFound: ['Sem página de agendamento'],
      recommendedPackage: 'lp_completa',
      sources: ['Instagram'],
      confirmedData: ['Nome e WhatsApp'],
      toConfirmData: ['Horário de sábado'],
      blockersOrRisks: [],
      completedAt: MON_0800_BRT,
    };
    repo1.saveBriefing(id, briefing);
    repo1.saveDecision(id, sampleDecision());
    repo1.claimDossier(id, 'nicole');
    repo1.updatePreview(id, { url: 'https://previa.gama.test/podologia', status: 'pronta' }, 'lucas');
    repo1.saveProposal(id, {
      packageId: 'lp_completa',
      scope: 'Landing page completa',
      priceBRL: GAMA_PACKAGES.lp_completa.priceBRL,
      paymentTerms: GAMA_PAYMENT_TERMS,
      previewUrl: 'https://previa.gama.test/podologia',
      bodyText: 'Proposta comercial...',
      createdAt: MON_0800_BRT,
    });
    repo1.saveMessages(id, [
      {
        id: 'm1',
        kind: 'permissao',
        channel: 'WhatsApp',
        text: 'Olá, posso enviar uma prévia?',
        status: 'rascunho',
        createdAt: MON_0800_BRT,
        updatedAt: MON_0800_BRT,
      },
    ]);

    const repo2 = new LocalJsonGamaRepository(file, { now: () => MON_0800_BRT });
    repo2.load();
    const loaded = repo2.getLead(id)!;
    expect(loaded).toBeDefined();
    expect(loaded.dossier?.owner).toBe('nicole');
    expect(loaded.preview.url).toBe('https://previa.gama.test/podologia');
    expect(loaded.preview.status).toBe('pronta');
    expect(loaded.proposal?.priceBRL).toBe(400);
    expect(loaded.messages).toHaveLength(1);
    expect(loaded.briefing?.toConfirmData).toEqual(['Horário de sábado']);
    expect(loaded.history.length).toBeGreaterThanOrEqual(7);
  });
});

import http from 'node:http';
import { describe, expect, it } from 'vitest';
import type { GamaSseEvent } from '../../shared/gama-types';
import { createGamaAgentRoutes } from './http';
import { LocalJsonGamaRepository } from './store';

const MON_0900_BRT = Date.parse('2026-12-28T12:00:00Z');

async function callAgentRoute(
  handler: ReturnType<typeof createGamaAgentRoutes>,
  method: string,
  path: string,
  opts: { body?: unknown; allowed?: boolean; headers?: Record<string, string> } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!handler(req, res, url, opts.allowed ?? true)) {
        res.writeHead(404);
        res.end();
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('invalid addr'));
        return;
      }
      const payload = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
      const req = http.request(
        {
          host: '127.0.0.1',
          port: addr.port,
          path,
          method,
          headers: {
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
            ...(opts.headers ?? {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            server.close();
            resolve({
              status: res.statusCode ?? 0,
              json: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>,
            });
          });
        },
      );
      req.on('error', (err) => {
        server.close();
        reject(err);
      });
      if (payload) req.write(payload);
      req.end();
    });
  });
}

describe('rotas locais /api/gama/* para agentes do Muse', () => {
  it('executa o fluxo completo e emite eventos SSE em tempo real', async () => {
    const events: GamaSseEvent[] = [];
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0900_BRT });
    const handler = createGamaAgentRoutes(repo, { emit: (ev) => events.push(ev), now: () => MON_0900_BRT });

    const gate = await callAgentRoute(handler, 'GET', '/api/gama/search/gate');
    expect(gate.status).toBe(200);
    expect(gate.json.canSearch).toBe(true);
    expect(gate.json.timezone).toBe('America/Sao_Paulo');
    expect('existingKeys' in gate.json).toBe(false);

    // Criar lead
    const created = await callAgentRoute(handler, 'POST', '/api/gama/leads', {
      body: {
        businessName: 'Barbearia Canal 3',
        niche: 'barbearia',
        city: 'Santos',
        presence: 'apenas_instagram',
        contacts: { instagram: '@barbeariacanal3', whatsapp: '13999991111' },
      },
    });
    expect(created.status).toBe(201);
    const leadId = (created.json.lead as { id: string }).id;

    // Duplicado -> 409
    const dupCheck = await callAgentRoute(handler, 'POST', '/api/gama/leads/check-duplicate', {
      body: { businessName: 'barbearia canal 3', city: 'santos' },
    });
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.json.duplicate).toBe(true);
    const dupCreate = await callAgentRoute(handler, 'POST', '/api/gama/leads', {
      body: {
        businessName: 'Barbearia Canal 3',
        niche: 'barbearia',
        city: 'Santos',
        presence: 'sem_site',
        contacts: {},
      },
    });
    expect(dupCreate.status).toBe(409);

    // Evento de agente com pacote no corredor
    const evRes = await callAgentRoute(handler, 'POST', '/api/gama/agents/analista/event', {
      body: { status: 'working', text: 'Analisando lead', handoffTo: 'briefing' },
    });
    expect(evRes.status).toBe(200);
    expect(events.some((e) => e.type === 'agent_event' && e.agentId === 'analista' && e.handoffTo === 'briefing')).toBe(true);

    // Triagem
    const triage = await callAgentRoute(handler, 'POST', `/api/gama/leads/${leadId}/triage`, {
      body: { activeBusiness: true, usableContact: true, realOpportunity: true, worthBriefing: true },
    });
    expect(triage.status).toBe(200);

    // Briefing (preserva confirmedData e toConfirmData)
    const briefing = await callAgentRoute(handler, 'POST', `/api/gama/leads/${leadId}/briefing`, {
      body: {
        servicesAndDifferentials: ['Corte e barba'],
        targetAudience: 'Público masculino',
        recommendedPackage: 'lp_completa',
        confirmedData: ['Instagram ativo'],
        toConfirmData: ['Horário de domingo'],
      },
    });
    expect(briefing.status).toBe(200);
    const savedBriefing = (briefing.json.lead as { briefing: { confirmedData: string[]; toConfirmData: string[] } }).briefing;
    expect(savedBriefing.confirmedData).toEqual(['Instagram ativo']);
    expect(savedBriefing.toConfirmData).toEqual(['Horário de domingo']);

    // Decisão -> cria dossiê pendente e emite dossier_delivered
    const decision = await callAgentRoute(handler, 'POST', `/api/gama/leads/${leadId}/decision`, {
      body: {
        classification: 'chamar_agora',
        reason: 'Sem site',
        suggestedPackage: 'lp_completa',
        bestChannel: 'WhatsApp',
        approachAngle: 'Agendamento',
        recommendedMessage: 'Olá!',
        nextAction: 'Lucas criar prévia manual',
      },
    });
    expect(decision.status).toBe(200);
    expect(events.some((e) => e.type === 'dossier_delivered' && e.leadId === leadId && e.pendingDossiers === 1)).toBe(true);

    // Proposta (preenche preço e condições padrão da Gama)
    const proposal = await callAgentRoute(handler, 'POST', `/api/gama/leads/${leadId}/proposal`, {
      body: { packageId: 'lp_completa', scope: 'LP completa', bodyText: 'Texto da proposta' },
    });
    expect(proposal.status).toBe(200);
    expect((proposal.json.lead as { proposal: { priceBRL: number } }).proposal.priceBRL).toBe(400);

    // Mensagens -> força status: 'rascunho'
    const messages = await callAgentRoute(handler, 'POST', `/api/gama/leads/${leadId}/messages`, {
      body: {
        drafts: [{ kind: 'permissao', channel: 'WhatsApp', text: 'Oi!', status: 'enviada_manualmente' }],
      },
    });
    expect(messages.status).toBe(200);
    expect(((messages.json.lead as { messages: Array<{ status: string }> }).messages)[0].status).toBe('rascunho');

    // Leitura por ID e listagem
    const getOne = await callAgentRoute(handler, 'GET', `/api/gama/leads/${leadId}`);
    expect(getOne.status).toBe(200);
    const getAll = await callAgentRoute(handler, 'GET', '/api/gama/leads?city=Santos&niche=barbearia');
    expect(getAll.status).toBe(200);
    expect((getAll.json.leads as unknown[]).length).toBe(1);
  });

  it('bloqueia criação quando fila está em 10/10 dossiês pendentes (429)', async () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0900_BRT });
    const handler = createGamaAgentRoutes(repo, { now: () => MON_0900_BRT });

    for (let i = 0; i < 10; i++) {
      const c = repo.createLead({
        businessName: `Lead ${i}`,
        niche: 'loja_local',
        city: 'Santos',
        presence: 'sem_site',
        contacts: { whatsapp: `139888800${String(i).padStart(2, '0')}` },
      });
      if (c.ok) {
        repo.saveDecision(c.lead.id, {
          classification: 'esperar',
          reason: 'Teste',
          suggestedPackage: 'lp_essencial',
          bestChannel: 'WhatsApp',
          approachAngle: 'Direto',
          recommendedMessage: 'Olá',
          missingData: [],
          nextAction: 'Revisar',
          decidedAt: MON_0900_BRT,
        });
      }
    }

    const res = await callAgentRoute(handler, 'POST', '/api/gama/leads', {
      body: {
        businessName: 'Lead 11',
        niche: 'barbearia',
        city: 'Santos',
        presence: 'sem_site',
        contacts: { whatsapp: '13977776666' },
      },
    });
    expect(res.status).toBe(429);
    expect(res.json.code).toBe('queue_limit');
  });

  it('exige Bearer token apenas quando GAMA_API_TOKEN estiver configurado', async () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0900_BRT });
    const handler = createGamaAgentRoutes(repo, { apiToken: 'segredo-gama', now: () => MON_0900_BRT });

    const noToken = await callAgentRoute(handler, 'GET', '/api/gama/search/gate');
    expect(noToken.status).toBe(401);

    const wrongToken = await callAgentRoute(handler, 'GET', '/api/gama/search/gate', {
      headers: { Authorization: 'Bearer errado' },
    });
    expect(wrongToken.status).toBe(401);

    const okToken = await callAgentRoute(handler, 'GET', '/api/gama/search/gate', {
      headers: { Authorization: 'Bearer segredo-gama' },
    });
    expect(okToken.status).toBe(200);
  });

  it('valida campos obrigatórios (400) e acesso não local (403)', async () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0900_BRT });
    const handler = createGamaAgentRoutes(repo, { now: () => MON_0900_BRT });

    const forbidden = await callAgentRoute(handler, 'GET', '/api/gama/search/gate', { allowed: false });
    expect(forbidden.status).toBe(403);

    const badAgent = await callAgentRoute(handler, 'POST', '/api/gama/agents/invalido/event', {
      body: { status: 'working' },
    });
    expect(badAgent.status).toBe(400);

    const badLead = await callAgentRoute(handler, 'POST', '/api/gama/leads', {
      body: { businessName: 'Sem nicho', city: 'Santos' },
    });
    expect(badLead.status).toBe(400);
  });
});

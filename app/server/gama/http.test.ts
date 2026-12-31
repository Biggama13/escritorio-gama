import http from 'node:http';
import { describe, expect, it } from 'vitest';
import type { AnalystDecision } from '../../shared/gama-types';
import { createGamaUiRoutes } from './http';
import { LocalJsonGamaRepository } from './store';

const MON_0900_BRT = Date.parse('2026-12-28T12:00:00Z');

const sampleDecision: AnalystDecision = {
  classification: 'chamar_agora',
  reason: 'Sem site',
  suggestedPackage: 'lp_essencial',
  bestChannel: 'WhatsApp',
  approachAngle: 'Agendamento',
  recommendedMessage: 'Olá!',
  missingData: [],
  nextAction: 'Lucas criar prévia',
  decidedAt: MON_0900_BRT,
};

async function callRoute(
  handler: ReturnType<typeof createGamaUiRoutes>,
  method: string,
  path: string,
  body?: unknown,
  allowed = true,
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!handler(req, res, url, allowed)) {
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
      const payload = body !== undefined ? JSON.stringify(body) : undefined;
      const req = http.request(
        {
          host: '127.0.0.1',
          port: addr.port,
          path,
          method,
          headers: payload
            ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
            : {},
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

describe('rotas operacionais /api/gama/ui/*', () => {
  it('bloqueia com 403 quando acesso não é permitido (sem login remoto/loopback)', async () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0900_BRT });
    const handler = createGamaUiRoutes(repo);
    const res = await callRoute(handler, 'GET', '/api/gama/ui/state', undefined, false);
    expect(res.status).toBe(403);
  });

  it('executa claim atômico (409 no segundo), prévia manual, mensagem enviada, adiar e descartar', async () => {
    const repo = new LocalJsonGamaRepository(null, { now: () => MON_0900_BRT });
    const handler = createGamaUiRoutes(repo);
    const c1 = repo.createLead({
      businessName: 'Barbearia Central',
      niche: 'barbearia',
      city: 'Santos',
      presence: 'sem_site',
      contacts: { whatsapp: '13999990001' },
    });
    const c2 = repo.createLead({
      businessName: 'Podologia Gonzaga',
      niche: 'podologia',
      city: 'Santos',
      presence: 'apenas_instagram',
      contacts: { instagram: '@podologiagonzaga' },
    });
    if (!c1.ok || !c2.ok) throw new Error('setup failed');
    repo.saveDecision(c1.lead.id, sampleDecision);
    repo.saveDecision(c2.lead.id, sampleDecision);
    repo.saveMessages(c1.lead.id, [
      {
        id: 'msg-1',
        kind: 'permissao',
        channel: 'WhatsApp',
        text: 'Posso enviar uma prévia?',
        status: 'rascunho',
        createdAt: MON_0900_BRT,
        updatedAt: MON_0900_BRT,
      },
    ]);

    const state = await callRoute(handler, 'GET', '/api/gama/ui/state');
    expect(state.status).toBe(200);
    expect((state.json.gate as { pendingDossiers: number }).pendingDossiers).toBe(2);

    const claim1 = await callRoute(handler, 'POST', `/api/gama/ui/leads/${c1.lead.id}/claim`, { operator: 'lucas' });
    expect(claim1.status).toBe(200);
    expect((claim1.json.gate as { pendingDossiers: number }).pendingDossiers).toBe(1);

    const claim2 = await callRoute(handler, 'POST', `/api/gama/ui/leads/${c1.lead.id}/claim`, { operator: 'nicole' });
    expect(claim2.status).toBe(409);
    expect(claim2.json.code).toBe('conflict');
    expect(claim2.json.owner).toBe('lucas');

    const prev = await callRoute(handler, 'POST', `/api/gama/ui/leads/${c1.lead.id}/preview`, {
      operator: 'lucas',
      url: 'https://previa.test/barbearia',
      status: 'pronta',
    });
    expect(prev.status).toBe(200);
    expect(((prev.json.lead as { preview: { url: string } }).preview).url).toBe('https://previa.test/barbearia');

    const sent = await callRoute(handler, 'POST', `/api/gama/ui/leads/${c1.lead.id}/messages/msg-1/sent`, {
      operator: 'nicole',
    });
    expect(sent.status).toBe(200);
    expect(((sent.json.lead as { messages: Array<{ status: string }> }).messages)[0].status).toBe('enviada_manualmente');

    const snooze = await callRoute(handler, 'POST', `/api/gama/ui/leads/${c2.lead.id}/snooze`, {
      operator: 'nicole',
      until: MON_0900_BRT + 86_400_000,
    });
    expect(snooze.status).toBe(200);
    expect((snooze.json.gate as { pendingDossiers: number }).pendingDossiers).toBe(0);

    const discard = await callRoute(handler, 'POST', `/api/gama/ui/leads/${c2.lead.id}/discard`, {
      operator: 'lucas',
      reason: 'Fora do perfil',
    });
    expect(discard.status).toBe(200);
    expect(((discard.json.lead as { dossier: { status: string } }).dossier).status).toBe('descartado');
  });
});

#!/usr/bin/env node
// Helper CLI local (zero dependências) para agentes do Muse acionarem as rotas /api/gama/* do Escritório Gama.
// Uso:
//   npm run gama:call -- GET /api/gama/search/gate
//   npm run gama:call -- POST /api/gama/agents/busca/event '{"status":"working","text":"Buscando em Santos"}'
//   echo '{"businessName":"Barbearia X","city":"Santos"}' | node scripts/gama-emit.mjs POST /api/gama/leads/check-duplicate -
//
// Variáveis opcionais:
//   GAMA_URL        (padrão: http://127.0.0.1:4747)
//   GAMA_API_TOKEN  (opcional: enviado em Authorization: Bearer <token>)

const base = (process.env.GAMA_URL || 'http://127.0.0.1:4747').replace(/\/+$/, '');
const token = process.env.GAMA_API_TOKEN?.trim();
const [methodRaw, pathRaw, bodyArg] = process.argv.slice(2);

if (!methodRaw || !pathRaw) {
  console.error('Uso: node scripts/gama-emit.mjs <METHOD> <PATH> [JSON_BODY|-]');
  process.exit(1);
}

const method = methodRaw.toUpperCase();
const path = pathRaw.startsWith('/') ? pathRaw : `/${pathRaw}`;
const url = `${base}${path}`;

let body;
if (bodyArg !== undefined) {
  if (bodyArg === '-') {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    body = Buffer.concat(chunks).toString('utf8').trim();
  } else {
    body = bodyArg;
  }
}

const headers = {};
if (token) headers.Authorization = `Bearer ${token}`;
if (body !== undefined && body !== '') headers['Content-Type'] = 'application/json';

try {
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined && body !== '' ? body : undefined,
  });
  const text = await res.text();
  try {
    console.log(JSON.stringify(JSON.parse(text), null, 2));
  } catch {
    console.log(text);
  }
  process.exit(res.ok ? 0 : 1);
} catch (err) {
  console.error(`Falha ao chamar ${method} ${url}:`, err instanceof Error ? err.message : String(err));
  process.exit(1);
}

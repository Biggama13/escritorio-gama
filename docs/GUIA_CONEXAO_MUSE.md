# Guia de Conexão Local — Muse AI ↔ Escritório Gama

Este documento foi escrito para ser lido diretamente pelo **Muse AI** ao receber este projeto para rodar localmente e conectar os 5 agentes (`busca`, `analista`, `briefing`, `propostas`, `mensagens`) ao escritório em pixel art via `localhost`.

---

## 1. Como subir o servidor localmente

```bash
cd app
npm install
npm run dev
```

- Interface visual (para Lucas e Nicole): **http://localhost:4747**
- Base da API local dos agentes: **`http://localhost:4747/api/gama`**
- Persistência automática: `<dataDir>/gama/leads.json` (criada automaticamente).
- Tempo real: toda chamada nas rotas abaixo atualiza o `leads.json` e dispara eventos **SSE (`event: gama`)** instantâneos para os navegadores abertos (balão de atividade, pacote animado no corredor, entrega física do Analista com papéis e atualização das pilhas/quadro de fila).

> **Token opcional:** por padrão as rotas `/api/gama/*` aceitam chamadas locais (`127.0.0.1` / `localhost`). Se a variável de ambiente `GAMA_API_TOKEN` for definida, envie `Authorization: Bearer <token>` em todas as requisições.

### Helper de terminal opcional (`npm run gama:call`)

Em vez de montar `curl`, qualquer agente pode chamar pelo terminal dentro de `app/`:

```bash
npm run gama:call -- GET /api/gama/search/gate
npm run gama:call -- POST /api/gama/agents/busca/event '{"status":"working","text":"Buscando barbearias em Santos"}'
```

---

## 2. Regras Obrigatórias da Gama

1. **Janela comercial:** segunda a sexta, das **8h às 17h** no fuso **`America/Sao_Paulo`** (1 cliente novo por hora).
2. **Trava de 10 dossiês:** sempre consulte `GET /api/gama/search/gate` antes de buscar. O limite de **10** conta apenas dossiês com status **`pendente`**. Quando `canSearch: false`, **não** cadastre novos leads (`POST /api/gama/leads` retorna `429 queue_limit`).
3. **Sem duplicados:** sempre valide com `POST /api/gama/leads/check-duplicate` antes de criar um lead.
4. **Zero invenção de dados:** no briefing, separe explicitamente `confirmedData` (confirmados) e `toConfirmData` (a confirmar). Nunca invente serviços, depoimentos, fotos, contatos ou resultados.
5. **Prévia manual:** não existe agente de prévia. Lucas cria as prévias manualmente fora do sistema e registra o link + status na ficha (`lead.preview`).
6. **Sem envio automático:** `POST /api/gama/leads/:id/messages` salva **estritamente rascunhos** (`status: "rascunho"`). Nenhuma mensagem é enviada e nenhuma prévia é publicada automaticamente.
7. **Pacotes oficiais:**
   - `lp_essencial`: **R$ 300**
   - `lp_completa`: **R$ 400**
   - `site`: **R$ 500**
   - Pagamento padrão: **50% de entrada e 50% na entrega via Pix. Domínio e hospedagem são separados e antecipados.**

---

## 3. Fluxo e Endpoints (`http://localhost:4747/api/gama`)

### 3.1. Consultar trava da busca (fazer primeiro)
`GET /api/gama/search/gate`

Retorna se pode buscar, motivo da pausa (`queue_limit` ou `outside_business_hours`), contador `pendingDossiers` / `maxDossiers: 10`, cidade atual, nichos e resumo `summaryByCityNiche` (sem despejar todas as chaves de leads).

### 3.2. Checar duplicidade pontual
`POST /api/gama/leads/check-duplicate`
```json
{
  "businessName": "Barbearia São José",
  "city": "Santos",
  "instagram": "@barbearia_saojose",
  "whatsapp": "(13) 99999-1234"
}
```
Resposta: `{ "duplicate": true | false, "existingLeadId": "...", "reason": "..." }`

### 3.3. Atualizar status/balão do agente e animar pacote no corredor
`POST /api/gama/agents/:agentId/event`
- `:agentId`: `"busca"` | `"analista"` | `"briefing"` | `"propostas"` | `"mensagens"`
- `status`: `"working"` | `"idle"` | `"waiting"` | `"error"`
- `handoffTo` (opcional): outra estação para animar o pacote luminoso no corredor.
```json
{
  "status": "working",
  "text": "Buscando barbearias em Santos",
  "handoffTo": "analista"
}
```

### 3.4. Criar candidato (Agente de Busca)
`POST /api/gama/leads`
```json
{
  "businessName": "Barbearia São José",
  "niche": "barbearia",
  "city": "Santos",
  "presence": "apenas_instagram",
  "contacts": {
    "instagram": "@barbearia_saojose",
    "whatsapp": "13999991234"
  },
  "sourceUrl": "https://instagram.com/barbearia_saojose"
}
```
Nichos válidos: `barbearia`, `podologia`, `advocacia`, `academia_personal`, `loja_local`, `clinica_estetica_odonto`.
Retorna `201` (sucesso + anima pacote `busca → analista`), `409` (duplicado) ou `429` (fila 10/10 cheia).

### 3.5. Triagem (Agente Analista)
`POST /api/gama/leads/:id/triage`
```json
{
  "activeBusiness": true,
  "usableContact": true,
  "realOpportunity": true,
  "worthBriefing": true,
  "notes": "Posta semanalmente e não possui site."
}
```
Se `worthBriefing: true`, anima pacote `analista → briefing`.

### 3.6. Briefing (Agente de Briefing)
`POST /api/gama/leads/:id/briefing`
```json
{
  "servicesAndDifferentials": ["Corte masculino", "Barba completa"],
  "targetAudience": "Homens de 20 a 45 anos em Santos",
  "address": "Rua Exemplo, 123 - Gonzaga",
  "hours": "Ter-Sáb 9h às 20h",
  "digitalPresence": "Apenas Instagram",
  "realAssets": { "photos": ["https://..."] },
  "opportunitySignals": ["Perfil ativo sem página de agendamento"],
  "problemsFound": ["Link da bio vai direto para WhatsApp sem tabela de preços"],
  "recommendedPackage": "lp_completa",
  "sources": ["Instagram"],
  "confirmedData": ["Nome", "Instagram", "WhatsApp"],
  "toConfirmData": ["Horário de domingo", "Depoimentos reais"],
  "blockersOrRisks": []
}
```
Anima pacote `briefing → analista`.

### 3.7. Decisão final do Analista (entrega física do dossiê!)
`POST /api/gama/leads/:id/decision`
```json
{
  "classification": "chamar_agora",
  "reason": "Negócio ativo sem site e com boa oportunidade de agendamento.",
  "suggestedPackage": "lp_completa",
  "bestChannel": "WhatsApp",
  "approachAngle": "Facilitar agendamento e apresentar serviços com visual profissional.",
  "recommendedMessage": "Olá! Notei que vocês ainda não têm site...",
  "missingData": ["Horário de domingo"],
  "nextAction": "Lucas criar prévia manual"
}
```
`classification`: `chamar_agora` | `preparar_antes` | `esperar` | `nao_vale_a_pena`.
Cria o dossiê com status `pendente` e **faz o Analista caminhar fisicamente carregando papéis até as mesas de Lucas e Nicole**.

### 3.8. Ler estado atualizado (quem assumiu, link de prévia manual, `doNotContact`)
- `GET /api/gama/leads` (aceita `?stage=&city=&niche=&dossierStatus=&owner=`)
- `GET /api/gama/leads/:id`

### 3.9. Proposta e retornos (Agente de Propostas)
`POST /api/gama/leads/:id/proposal`
```json
{
  "packageId": "lp_completa",
  "scope": "Landing page completa com serviços, fotos, mapa e botão WhatsApp",
  "bodyText": "Proposta Gama | LP Completa (R$ 400) — 50% entrada / 50% entrega via Pix...",
  "nextAction": "Aguardar aprovação da abordagem"
}
```
`priceBRL` e `paymentTerms` são preenchidos automaticamente com a tabela oficial se omitidos. Anima pacote `propostas → mensagens`.

### 3.10. Rascunhos de mensagens (Agente de Mensagens)
`POST /api/gama/leads/:id/messages`
```json
{
  "drafts": [
    {
      "kind": "permissao",
      "channel": "WhatsApp",
      "text": "Olá! Tudo bem? Fiz uma ideia de página para a Barbearia São José, posso te mandar?"
    },
    {
      "kind": "follow_up",
      "channel": "WhatsApp",
      "text": "Oi! Passando para saber se conseguiu dar uma olhada na prévia."
    }
  ]
}
```
`kind`: `permissao` | `abordagem_direta` | `follow_up`. Todos são salvos **forçadamente** como `status: "rascunho"`.

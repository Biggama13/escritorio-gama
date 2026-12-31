# Plano de Transformação — Habblaud → Escritório Gama

Este documento propõe um plano em fases para transformar a base atual em `app/` (baseada no repositório **Habblaud**) no **Escritório Gama** (da **Gama | Sites e Soluções Digitais**), conforme especificado em [`docs/referencias/referencia-escritorio-gama.md`](./referencias/referencia-escritorio-gama.md).

---

## 1. Premissas Arquiteturais

1. **Reaproveitamento máximo do motor do Habblaud**
   - Mantemos o motor 2D top-down em pixel art (HTML5 Canvas 2D + sprites procedurais em `client/src/art/`), o pathfinding A* (`client/src/world/path/astar.ts`), o loop de simulação (`client/src/world/sim/`), o ciclo dia/noite, o áudio sintetizado, o layout responsivo para celular e o transporte em tempo real via **SSE (`GET /api/stream`)**.
2. **Agentes reais operados externamente pelo Muse AI**
   - O Escritório Gama **não** executa os LLMs internamente. Os 5 agentes de IA (**Busca**, **Analista**, **Briefing**, **Propostas** e **Mensagens**) serão operados externamente no **Muse AI**, comunicando-se com o servidor do Escritório Gama por meio de **webhooks/API REST autenticada** (evoluindo a estrutura já existente de `POST /api/external/events`).
   - O servidor do Escritório Gama atua como **fonte de verdade do estado operacional** (leads, dossiês, fila de aprovação, limite de 10 pendentes, prévia manual do Lucas e decisões de Lucas/Nicole) e **orquestrador visual** em tempo real para o navegador.
3. **Operação humana 100% manual no envio e na prévia**
   - Nenhuma mensagem é enviada automaticamente e nenhuma prévia é publicada automaticamente.
   - **Lucas** cria as prévias manualmente fora do sistema e registra o link + status na ficha do cliente.
   - **Lucas** e **Nicole** são personagens humanos decorativos/residentes no mapa e operadores iguais no sistema: ambos recebem os mesmos dossiês e usam o botão **"Eu assumo"** para definir quem fica responsável.
4. **Modo Simulador Local**
   - Teremos um **Simulador Gama** (evolução do `DemoSimulator` existente em `shared/demo/simulator.ts`) que roda localmente sem Muse AI, permitindo testar visualmente todo o escritório, o fluxo entre mesas, a entrega de dossiês pelo Analista, o limite de 10 dossiês e as animações afetivas de Lucas e Nicole.

---

## 2. Mapeamento: O que Muda do Habblaud para o Escritório Gama

| Aspecto | Habblaud (Original) | Escritório Gama (Alvo) |
| --- | --- | --- |
| **Propósito** | Monitorar sessões locais de Claude Code, Codex, Grok e OpenCode | Visualizar e operar o funil comercial da Gama com agentes no Muse AI |
| **Salas / Mapa** | Dinâmico (1 sala por pasta/projeto Git, cresce/encolhe) | **Mapa fixo** da Gama: mesas dos 5 agentes em fluxo, mesas de Lucas e Nicole, quadro de fila, racks e sala de descanso |
| **Agentes** | Sessões dinâmicas que chegam/saem pelo elevador | **5 agentes fixos** (`Busca`, `Analista`, `Briefing`, `Propostas`, `Mensagens`) sempre residentes no escritório |
| **Humanos no mapa** | Não existem (exceto visitante no Habblaud World) | **Lucas** e **Nicole** como personagens humanos decorativos com visual próprio, animações ambiente e 3 animações afetivas |
| **Interação no mapa** | Clicar no agente abre terminal/permissões/estatísticas de código | Clicar nos **papéis/dossiês** nas mesas de Lucas/Nicole abre o dossiê clicável (`Eu assumo`, `Adiar`, `Descartar`, link de prévia) |
| **Entrada de eventos** | Watchers de arquivos locais (`~/.claude`, `~/.codex`) + `POST /api/external/events` | **API Gama (`/api/gama/*`)** recebendo webhooks do **Muse AI** + **Modo Simulador Local** |
| **Foco mobile** | Visualização e aprovação de permissões | **Essencial para Nicole**, que trabalha pelo celular (ver dossiês, assumir cliente, copiar rascunhos de mensagens) |

---

## 3. Plano de Implementação em Fases

### Fase 0 — Preparação, Limpeza e Identidade Visual
**Objetivo:** Transformar a base do `app/` em um ponto de partida limpo para o Escritório Gama, sem quebrar o build nem os testes essenciais.

- **Identidade e branding:** atualizar título, meta tags, manifest PWA, textos da interface (`shared/i18n.ts` / PT-BR como padrão principal) e identidade visual da **Gama | Sites e Soluções Digitais**.
- **Desativação/limpeza de módulos fora de escopo:**
  - Desabilitar por padrão (e posteriormente remover) watchers de arquivos locais de coding agents (`ClaudeWatcher`, `CodexSource`, `GrokSource`, `OpenCodeSource`), `PtyManager`, `Habblaud World` (`server/world/`, `client/src/world/city/`), `Usage` de contas Claude/Codex e `GitHub FX`.
  - Preservar `Hub` (SSE), `Office` (modelo em memória), `DayStats` / `Timeline` (úteis para acompanhar o dia da Gama), `Push` / `Remote` (úteis para Nicole acessar pelo celular) e o motor de `client/src/world/` + `client/src/art/`.
- **Critério de conclusão:** `npm run dev` e `npm run build` funcionam com a tela limpa da marca Gama e sem erros de watchers inexistentes.

---

### Fase 1 — Mapa Fixo do Escritório Gama
**Objetivo:** Substituir o prédio dinâmico por salas de projeto pelo layout fixo e funcional do Escritório Gama.

- **Novo construtor de layout** em `client/src/world/layout/`:
  - **Área de Operação dos Agentes (Fluxo Principal):** 5 estações identificadas e conectadas por corredor na ordem:
    1. **Busca**
    2. **Analista**
    3. **Briefing**
    4. **Propostas**
    5. **Mensagens**
  - **Área Humana (Lucas e Nicole):** duas mesas próprias próximas uma da outra:
    - **Mesa do Lucas:** computador, teclado, caneca e **pilha de dossiês** (spot clicável).
    - **Mesa da Nicole:** computador, **celular em destaque** (elemento visual próprio em `client/src/art/furniture/`), teclado e **pilha de dossiês** (spot clicável).
  - **Infraestrutura e Ambiente:**
    - **Quadro de Fila** na parede (indicador visual de quantos dossiês aguardam decisão até o limite de 10).
    - **Racks de servidores** (com LEDs animados indicando integração ativa com o Muse AI).
    - **Corredores** claros ligando as mesas dos agentes às mesas de Lucas e Nicole.
    - **Sala de descanso / Copa** (sofá, café, bebedouro) reaproveitando os móveis e spots sociais do Habblaud para quando agentes estiverem ociosos.
- **Critério de conclusão:** O mapa renderiza 100% em pixel art top-down com grade de caminhabilidade (`WalkGrid`) validada pelo A* entre todas as mesas e áreas comuns.

---

### Fase 2 — Personagens: Lucas, Nicole e os 5 Agentes + Animações Especiais
**Objetivo:** Dar vida aos personagens com fidelidade visual à referência da Gama.

- **Os 5 Agentes de IA fixos:**
  - Aparências distintas (definidas via `AppearanceParts` fixas), crachás/etiquetas por função (`Busca`, `Analista`, `Briefing`, `Propostas`, `Mensagens`) e balões de atividade adaptados ao negócio (ex.: *Buscando barbearias em Santos*, *Fazendo triagem*, *Montando briefing*, *Preparando proposta LP Completa*).
- **Lucas Gama (personagem humano decorativo):**
  - `AppearanceParts` + ajustes no renderer (`client/src/art/character/render.ts` e `hair.ts`) para: cabelo curto escuro cacheado, barba escura, moletom vinho/bordô, calça escura, tênis claro/escuro com detalhe claro.
  - Animações ambiente: digitar no computador, balançar levemente o corpo, girar na cadeira, olhar para os papéis quando um dossiê chega, olhar ocasionalmente para Nicole ou para o Analista.
- **Nicole (personagem humana decorativa):**
  - `AppearanceParts` + ajustes no renderer para: cabelo longo castanho, óculos redondos, blusa preta, calça marrom, tênis/sapato escuro.
  - Animações ambiente: digitar no computador, **mexer no celular**, organizar papéis, girar na cadeira, olhar para os dossiês quando o Analista entrega, olhar ocasionalmente para Lucas ou para o Analista.
- **Regra de visibilidade facial:**
  - Posicionar as mesas ou alternar periodicamente o `facing` (frente/perfil/3-quartos na cadeira) para que Lucas e Nicole **não fiquem sempre de costas**, mantendo rosto, cabelo cacheado/barba (Lucas) e cabelo longo/óculos redondos (Nicole) claramente reconhecíveis.
- **3 Animações afetivas aleatórias (casal):**
  - Criar um agendador discreto em `client/src/world/sim/` que dispara ocasionalmente (em momentos tranquilos, sem atrapalhar entregas de dossiê):
    1. **Dar beijo** (um vai até o outro, animação de beijo + partícula de coração).
    2. **Andar de mãos dadas pelo escritório** (caminhada sincronizada pelo corredor/sala de descanso e retorno às mesas).
    3. **Lucas entregar flores para Nicole** (Lucas pega/carrega o sprite de flores, caminha até Nicole, entrega com reação dela + coração).
- **Atalho/botão leve de teste (validação imediata):**
  - Expor um botão discreto em modo dev (ou atalho de teclado / comando no console como `window.gama.testAffective(...)`) para disparar manualmente cada uma das 3 animações afetivas (*Beijo*, *Mãos dadas*, *Flores*) já ao fim desta fase, sem esperar a Fase 6.
- **Critério de conclusão:** Os 7 personagens aparecem corretamente no mapa, com animações ambiente e as 3 animações afetivas acionáveis (tanto aleatoriamente quanto via botão/atalho leve de teste).

---

### Fase 3A — Modelo de Domínio (`shared/gama-types.ts`), Regras de Negócio e Persistência
**Objetivo:** Implementar os contratos de domínio, a camada de repositório desacoplada e as regras de negócio da Gama no servidor.

- **Contratos de domínio (`shared/gama-types.ts`):**
  - **Nichos e expansão geográfica:** enumeração dos 6 nichos (Barbearias, Podologia, Advocacia, Academia/Personal, Lojas locais, Clínicas estéticas/odontológicas) e ordem de expansão (Santos → São Vicente → Praia Grande → Cubatão → Guarujá → demais cidades da Baixada Santista).
  - **Lead & Deduplicação:** identificador único (nome normalizado + cidade + Instagram/WhatsApp/telefone) para impedir duplicados.
  - **Triagem do Analista:** checklist booleano/justificado (negócio ativo, canal utilizável, oportunidade real, impedimentos, vale briefing).
  - **Briefing:** todos os campos da referência, distinguindo explicitamente **dados confirmados**, **dados "a confirmar"**, **fontes** e **travas/riscos** (sem invenção).
  - **Prévia Manual (Lucas):** `{ url?: string; status: 'nao_iniciada' | 'em_producao' | 'pronta' | 'ajustando'; notes?: string; updatedAt?: number }`.
  - **Decisão Final e Dossiê:** classificação (`chamar_agora` | `preparar_antes` | `esperar` | `nao_vale_a_pena`), motivo, pacote sugerido, melhor canal, ângulo, mensagem recomendada, dados faltantes, trava principal, próxima ação, responsável (`lucas` | `nicole` | `null`), status (`pendente` | `assumido` | `adiado` | `descartado`).
  - **Propostas e Retornos:** tabela de pacotes da Gama (`LP Essencial R$ 300`, `LP Completa R$ 400`, `Site R$ 500`), pagamento padrão (`50% entrada / 50% entrega via Pix`, domínio e hospedagem separados e antecipados), datas de retorno, follow-ups vencidos, flag `nao_contatar` e histórico de decisões.
  - **Mensagens:** rascunhos tipados (`permissao` | `abordagem_direta` | `follow_up`), com status manual (`rascunho` | `aprovada` | `enviada_manualmente`).
- **Interface de Repositório e Persistência (`server/gama/store.ts`):**
  - Definir a interface **`GamaRepository`** (ex.: `getLead`, `listLeads`, `createLead`, `checkDuplicate`, `countPendingDossiers`, `claimDossier`, `updateLead`, `appendHistory`) para desacoplar o domínio do mecanismo de armazenamento.
  - Implementação inicial local (`LocalJsonGamaRepository` ou SQLite em `~/.escritorio-gama/` / `./data/` com escrita atômica), pronta para futura troca por banco online (ex.: Postgres/Supabase) implementando a mesma interface `GamaRepository`.
- **Regras de negócio críticas no servidor:**
  - **Teto de 10 dossiês pendentes:** a contagem para pausa automática considera **apenas dossiês com status `pendente`** (leads já `assumido`, `adiado` ou `descartado` não ocupam vaga). Ao atingir **10**, marcar `searchPausedReason = 'queue_limit'` e refletir no quadro de fila e na API para o Muse AI.
  - **Atribuição atômica ("Eu assumo"):** a operação `claimDossier` deve ser **atômica no servidor** (verificando e gravando em operação única). Se outro operador já tiver assumido o dossiê, o servidor deve recusar e retornar **`409 Conflict`**.
  - **Janela comercial fixa em `America/Sao_Paulo`:** calcular o indicador de horário ativo da busca sempre no fuso **`America/Sao_Paulo`** (segunda a sexta, das 8h às 17h, 1 cliente/hora), independente do fuso da máquina/container onde o servidor estiver rodando.
- **Critério de conclusão:** Regras de domínio, interface `GamaRepository`, persistência local atômica, pausa em 10 dossiês `pendente`, `409 Conflict` em conflito de "Eu assumo" e janela `America/Sao_Paulo` cobertos por testes unitários.

---

### Fase 3B — Animações de Fluxo no Mapa (Corredor, Entrega e Pilha)
**Objetivo:** Representar visualmente no Canvas a passagem de bastão entre agentes e a entrega física dos dossiês para Lucas e Nicole.

- **Animações de fluxo no Canvas (`client/src/world/render/` e `sim/`):**
  - **Pacote de dados animado no corredor:** sempre que uma etapa conclui (`Busca → Analista`, `Analista → Briefing`, `Briefing → Analista`, `Analista → Propostas`, `Propostas → Mensagens`), uma entidade visual de pacote luminoso/envelope percorre o caminho do corredor entre a mesa de origem e a de destino.
  - **Entrega física do dossiê pelo Analista:** ao concluir a decisão final, o personagem **Analista** levanta da mesa carregando papéis (`held: 'papers'`), caminha pelo corredor até a mesa do **Lucas** (deposita o dossiê, Lucas olha para os papéis), caminha até a mesa da **Nicole** (deposita o dossiê, Nicole olha para os papéis) e retorna à sua mesa.
  - **Pilha de dossiês dinâmica:** o sprite da pilha de papéis nas mesas de Lucas e Nicole cresce/diminui conforme a quantidade de dossiês com status `pendente` (com indicador de badge numérico e hover clicável).
- **Atalho/botão leve de teste (validação imediata):**
  - Expor um botão discreto em modo dev (ou atalho de teclado / comando no console como `window.gama.testFlow(...)`) para disparar o pacote animado no corredor e a caminhada de entrega de dossiê do Analista já ao fim desta fase, sem esperar a Fase 6.
- **Critério de conclusão:** Via comando/botão leve de teste ou evento do servidor, o pacote percorre o corredor entre mesas e o Analista entrega fisicamente os papéis nas mesas de Lucas e Nicole.

---

### Fase 4 — Interface Operacional de Lucas e Nicole
**Objetivo:** Substituir os painéis de programação do Habblaud pela interface real de trabalho da Gama, otimizada para desktop (Lucas) e celular (Nicole).

- **Seletor de operador ativo:** alternador simples na barra superior (**Lucas** / **Nicole**, salvo no `localStorage` do dispositivo — Lucas deixa em "Lucas" no PC, Nicole deixa em "Nicole" no celular).
- **Topbar operacional:**
  - Status da busca (`Ativa`, `Pausada: 10/10 dossiês`, `Fora do horário 8h–17h`).
  - Contadores clicáveis: **Dossiês pendentes (X/10)**, **Assumidos por Lucas**, **Assumidos por Nicole**, **Follow-ups vencidos**, **Status Muse AI**.
- **Drawer / Modal de Dossiê Clicável** (aberto ao clicar na pilha de papéis nas mesas de Lucas/Nicole ou na barra lateral):
  - Cabeçalho com nome do comércio, nicho, cidade, selo de classificação (`Chamar agora`, `Preparar antes`, `Esperar`, `Não vale a pena`) e responsável atual.
  - **Ações de decisão:**
    - Botão de destaque **"Eu assumo"** (atribui o lead ao operador ativo — Lucas ou Nicole — de forma atômica no servidor; se o outro operador já tiver assumido antes, a API retorna `409 Conflict` e a UI atualiza o estado exibindo quem assumiu, evitando duplicidade).
    - Botões **"Adiar"** (com data opcional) e **"Descartar"** (com motivo rápido).
  - **Abas internas organizadas:**
    1. **Decisão do Analista:** motivo, pacote sugerido, melhor canal, ângulo, mensagem recomendada, dados faltantes, trava principal, próxima ação.
    2. **Briefing:** dados confirmados vs. "a confirmar", contatos, Instagram/Linktree, fotos/depoimentos localizados e fontes.
    3. **Prévia Manual (Lucas):** campo editável para colar o **link da prévia** e selecionar o **status** (`Não iniciada`, `Em produção`, `Pronta`, `Ajustando`).
    4. **Proposta & Retornos:** resumo do pacote (R$ 300 / R$ 400 / R$ 500 + condições Pix 50/50 + domínio/hospedagem separados), texto pronto para copiar, agendamento de retorno, marcação de "Não contatar" e histórico.
    5. **Mensagens (Rascunhos):** abas para *Pedido de permissão*, *Abordagem direta* e *Follow-up*, com botão **"Copiar texto"** e **"Marcar como enviada manualmente"**.
- **Painel lateral (Sidebar):** lista filtrável por etapa do funil, cidade, nicho e responsável (`Pendentes`, `Lucas`, `Nicole`, `Follow-up vencido`).
- **Feed inferior:** linha do tempo em tempo real dos eventos dos agentes e decisões humanas.
- **Critério de conclusão:** Lucas (no PC) e Nicole (no celular) conseguem abrir qualquer dossiê clicando nos papéis da mesa, assumir leads sem conflito, registrar link de prévia e copiar rascunhos de mensagens.

---

### Fase 5 — API de Integração com o Muse AI (Webhooks & Contratos)
**Objetivo:** Conectar os agentes reais executados externamente no **Muse AI** ao Escritório Gama de forma segura, idempotente e bem documentada.

- **Autenticação e segurança:**
  - Token de API configurável via variável de ambiente (`GAMA_API_TOKEN`) aceito em `Authorization: Bearer <token>` para as rotas de integração do **Muse AI** (`/api/gama/agents/*`, `/api/gama/leads/*`, `/api/gama/search/*`).
  - **Proteção das rotas operacionais de Lucas e Nicole:** todas as ações humanas (assumir dossiê, adiar, descartar, salvar prévia manual, marcar mensagem como enviada, etc.) ficam restritas ao acesso local (`localhost`/loopback) ou, quando o acesso remoto estiver habilitado (ex.: Nicole no celular via `http/remote.ts`), **obrigatoriamente protegidas por sessão autenticada (login + HTTPS)** — nunca expostas abertamente na rede.
  - Suporte a CORS/tunnel (ex.: Cloudflare Tunnel, Tailscale ou VPS) documentado para expor apenas as rotas necessárias ao Muse AI com `GAMA_API_TOKEN`.
- **Endpoints de entrada (Muse AI → Escritório Gama):**
  - `POST /api/gama/agents/:agentId/event` — atualiza status do agente (`working`, `idle`, `waiting`, `error`), balão de atividade em tempo real e opcionalmente dispara a animação de pacote no corredor (`handoffTo`).
  - `POST /api/gama/leads/check-duplicate` — verificação pontual de duplicidade enviada pelo agente de Busca (recebe `{ nome, cidade, instagram?, whatsapp?, telefone? }` e retorna `{ duplicate: boolean, existingLeadId?, reason? }`), evitando trafegar listas completas.
  - `POST /api/gama/leads` — cria candidato encontrado pelo agente de **Busca** (com checagem automática de duplicados e recusa controlada caso a fila de dossiês com status `pendente` já esteja em `10/10`).
  - `POST /api/gama/leads/:id/triage` — registra avaliação de **Triagem** do Analista.
  - `POST /api/gama/leads/:id/briefing` — salva o **Briefing** completo (com validação de schema para garantir separação de dados confirmados e "a confirmar").
  - `POST /api/gama/leads/:id/decision` — salva a **Decisão Final** do Analista, cria o dossiê com status `pendente` e dispara a animação do Analista entregando os papéis nas mesas de Lucas e Nicole.
  - `POST /api/gama/leads/:id/proposal` — registra proposta preparada e agenda de follow-up.
  - `POST /api/gama/leads/:id/messages` — registra rascunhos de mensagens preparados.
- **Endpoints de consulta e retorno (Muse AI ← Escritório Gama):**
  - `GET /api/gama/search/gate` — endpoint único para o agente de Busca do Muse AI consultar antes de rodar (sem retornar chaves ilimitadas de leads): retorna `{ canSearch: boolean, reason?, timezone: 'America/Sao_Paulo', pendingDossiers: number, maxDossiers: 10, currentCity: string, niches: string[], summaryByCityNiche: Array<{ city: string, niche: string, totalLeads: number, pendingDossiers: number }> }`.
  - `GET /api/gama/leads/:id` — permite ao Muse AI ler o estado atualizado (quem assumiu, link da prévia manual do Lucas, etapa atual, flag `nao_contatar`).
  - **Webhooks de saída opcionais (`GAMA_MUSE_WEBHOOK_URL`):** quando Lucas ou Nicole assumem um dossiê, salvam o link da prévia ou solicitam nova proposta/mensagem, o servidor pode disparar um `POST` assíncrono para o Muse AI continuar o fluxo automaticamente.
- **Critério de conclusão:** Todos os endpoints validados com testes de integração + guia `docs/INTEGRACAO_MUSE_AI.md` com exemplos de payloads JSON e `curl`.

---

### Fase 6 — Modo Simulador Local (Visual e Interativo)
**Objetivo:** Permitir testar e demonstrar todo o Escritório Gama localmente sem depender do Muse AI.

- **Simulador Gama (`shared/demo/gama-simulator.ts`):**
  - Acionável por `npm run demo` (servidor em modo simulador) ou `?mock=1` no navegador.
  - Base de dados fictícia realista da Baixada Santista (comércios nos 6 nichos em Santos, São Vicente, Praia Grande, Cubatão e Guarujá).
  - Executa ciclos automáticos completos: `Busca → pacote no corredor → Triagem → pacote → Briefing → pacote → Decisão Final → Analista caminha com papéis até Lucas e Nicole → dossiê clicável aparece nas mesas → Propostas → Mensagens`.
- **Painel de Controle do Simulador (visível apenas no modo demo/simulador):**
  - Controle de velocidade (`1x`, `2x`, `5x`, pausar/retomar).
  - Botões de ação rápida para validar cenários:
    - *"Rodar 1 ciclo de busca agora"*
    - *"Entregar dossiê nas mesas agora"*
    - *"Simular fila cheia (10/10 dossiês)"*
    - *"Testar animação: Beijo"* / *"Mãos dadas"* / *"Flores"*
    - *"Simular follow-up vencido"*
- **Critério de conclusão:** É possível validar toda a experiência visual, animações e fluxo de cliques de Lucas e Nicole 100% offline.

---

### Fase 7 — Polimento, Testes e Operação Real
**Objetivo:** Garantir estabilidade no dia a dia da Gama.

- **Testes automatizados (Vitest):**
  - Regras de negócio (deduplicação, pausa em 10 dossiês, exclusividade do "Eu assumo", bloqueio de envio automático).
  - Contratos da API do Muse AI (validação de payloads, autenticação e idempotência).
  - Layout e pathfinding (garantir que nenhum móvel bloqueie o trajeto do Analista até as mesas de Lucas e Nicole).
- **Experiência Mobile para Nicole:**
  - Validar abertura de dossiês, botão "Eu assumo" e cópia de mensagens no celular (via acesso local/Tailscale ou porta remota HTTPS já suportada pelo Habblaud).
- **Notificações:**
  - Alertas opcionais (som discreto / notificação de navegador ou push) quando um novo dossiê `Chamar agora` chegar à mesa ou quando um follow-up vencer.

---

## 4. Ordem Sugerida de Execução

```mermaid
flowchart LR
  F0["Fase 0: Limpeza e Marca Gama"] --> F1["Fase 1: Mapa Fixo da Gama"]
  F1 --> F2["Fase 2: Lucas, Nicole e 5 Agentes"]
  F2 --> F3A["Fase 3A: Dominio, GamaRepository e Regras"]
  F3A --> F3B["Fase 3B: Animacoes de Fluxo no Mapa"]
  F3B --> F4["Fase 4: UI de Dossies, Previa e Mensagens"]
  F4 --> F5["Fase 5: API / Webhooks Muse AI"]
  F4 --> F6["Fase 6: Modo Simulador Local"]
  F5 --> F7["Fase 7: Testes, Mobile e Operacao"]
  F6 --> F7
```

> **Dica de execução:** A **Fase 6 (Modo Simulador Local)** pode ser desenvolvida em paralelo com a **Fase 4** e a **Fase 5**, para que cada nova tela e animação seja validada visualmente imediatamente sem precisar aguardar os fluxos externos do Muse AI.

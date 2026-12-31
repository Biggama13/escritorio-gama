// Ajuda ("?"): guia rápido e prático do Escritório da Gama.
import type { HelpSection } from './context';
import { h, iconButton } from './dom';
import { ICONS } from './icons';

const AGENTS_FLOW: readonly [string, string, string][] = [
  ['🔎', 'Busca', 'Procura comércios elegíveis na cidade e respeita a janela 8h–17h e o teto de 10/10 dossiês pendentes.'],
  ['⚖️', 'Analista', 'Faz triagem, descarta duplicatas/inválidos, gera decisão ("Chamar agora") e entrega os papéis a Lucas e Nicole.'],
  ['📋', 'Briefing', 'Reúne dados públicos confirmados separados claramente do que ainda está "a confirmar".'],
  ['💼', 'Propostas', 'Monta o pacote sugerido (LP Essencial R$ 300, LP Completa R$ 400 ou Site R$ 500) com Pix 50/50.'],
  ['💬', 'Mensagens', 'Escreve apenas rascunhos para revisão. Nunca envia mensagens automaticamente.'],
];

const RULES: readonly string[] = [
  'Janela de busca: segunda a sexta, das 8h às 17h (horário de America/Sao_Paulo).',
  'Trava da fila: a busca pausa automaticamente ao atingir 10/10 dossiês pendentes.',
  'Pacotes Gama: LP Essencial R$ 300 · LP Completa R$ 400 · Site R$ 500 (Pix 50/50; domínio e hospedagem à parte).',
  'Envio sempre manual: revise e copie o rascunho em Fila & Dossiês antes de mandar pelo WhatsApp/Instagram.',
];

const SHORTCUTS: readonly [string[], string][] = [
  [['O'], 'Centralizar visão do escritório'],
  [[']'], 'Abrir ou fechar o feed de Atividade'],
  [['F'], 'Seguir o personagem selecionado'],
  [['?'], 'Abrir esta ajuda'],
  [['Esc'], 'Fechar painel ou limpar seleção'],
  [['←', '↑', '→', '↓'], 'Mover a câmera (também W A S D)'],
  [['+', '−'], 'Aproximar e afastar o zoom'],
];

function keys(list: readonly string[]): HTMLElement {
  return h('span', { class: 'ui-keys' }, ...list.map((k) => h('kbd', { class: 'ui-kbd', text: k })));
}

export class HelpDialog {
  readonly el: HTMLDialogElement;

  constructor() {
    const close = iconButton(ICONS.close, 'Fechar ajuda', () => this.el.close(), 'ui-icon-btn--sm');

    const flowList = h(
      'ul',
      { class: 'ui-shell-legend' },
      ...AGENTS_FLOW.map(([icon, name, desc]) =>
        h(
          'li',
          {},
          h('span', { class: 'ui-icon-legend__icon', text: icon, attrs: { 'aria-hidden': 'true' } }),
          h('span', {}, h('strong', { text: `${name}: ` }), desc),
        ),
      ),
    );

    const rulesList = h(
      'ul',
      { class: 'ui-help__list' },
      ...RULES.map((text) => h('li', { text })),
    );

    const shortcuts = h(
      'dl',
      { class: 'ui-shortcuts' },
      ...SHORTCUTS.flatMap(([k, text]) => [h('dt', {}, keys(k)), h('dd', { text })]),
    );

    this.el = h(
      'dialog',
      { class: 'ui-dialog ui-help', attrs: { 'aria-labelledby': 'ui-help-title' } },
      h('div', { class: 'ui-dialog__head' }, h('h2', { text: 'Guia do Escritório da Gama', attrs: { id: 'ui-help-title' } }), close),
      h(
        'div',
        { class: 'ui-dialog__body' },
        h(
          'section',
          { class: 'ui-help__intro' },
          h('p', {
            text: 'Escritório virtual da Gama | Sites e Soluções Digitais. Os 5 agentes de IA preparam os dossiês na sala Operação, e Lucas e Nicole assumem e atendem os comércios na sala Lucas & Nicole.',
          }),
        ),
        h('section', {}, h('h3', { text: 'Fluxo dos 5 agentes (Busca → Mensagens)' }), flowList),
        h(
          'section',
          {},
          h('h3', { text: 'Como Lucas (PC) e Nicole (celular) operam' }),
          h(
            'ul',
            { class: 'ui-help__list' },
            h('li', { text: 'Selecione quem está operando (Lucas ou Nicole) na barra superior da Gama.' }),
            h('li', { text: 'Clique nas pilhas de papéis nas mesas ou no botão "Fila & Dossiês" para ver os pendentes.' }),
            h('li', { text: 'Clique em "Eu assumo" para reservar o dossiê (operação atômica: impede que os dois chamem o mesmo comércio).' }),
            h('li', { text: 'Lucas registra manualmente o link da prévia quando estiver pronta.' }),
            h('li', { text: 'Na aba de mensagens, copie o rascunho e faça o envio manualmente; depois marque como enviado.' }),
          ),
        ),
        h('section', {}, h('h3', { text: 'Regras fixas da Gama' }), rulesList),
        h(
          'section',
          { class: 'ui-help__shell' },
          h('h3', { text: 'Atalhos de câmera e navegação' }),
          h(
            'ul',
            { class: 'ui-help__list' },
            h('li', { text: 'Arraste o escritório para mover a câmera e use a rolagem do mouse (ou pinça) para dar zoom.' }),
            h('li', { text: 'Clique em um personagem para ver o status atual e a linha do tempo recente.' }),
          ),
          shortcuts,
        ),
      ),
    );

    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.el.close();
    });
  }

  get isOpen(): boolean {
    return this.el.open;
  }

  open(_section?: HelpSection): void {
    if (!this.el.open) this.el.showModal();
  }
}

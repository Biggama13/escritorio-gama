// Notificações (opt-in): Notification do navegador para alertas com a aba oculta, sons de aviso
// (sino de "precisa de você", estalo de conclusão; pela mesa de som da UI) e o contador no título da
// aba quando há agentes esperando você.
import type { Notice } from '../../../shared/types';
import type { SoundBoard } from '../audio/board';
import type { UiComponent, UiContext } from './context';
import { tr } from '../../../shared/i18n';

const BASE_TITLE = 'Escritório da Gama';

export type NotificationState = 'unsupported' | 'default' | 'granted' | 'denied';

export function notificationState(): NotificationState {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export class Notifier implements UiComponent {
  private lastTitle = '';
  private gamaBadgeCount = 0;

  constructor(
    private ctx: UiContext,
    private sounds: SoundBoard,
  ) {
    ctx.store.on('notice', (n) => this.onNotice(n));
  }

  /** Define o contador de pendências reais da Gama (dossiês pendentes + follow-ups vencidos) no título da aba. */
  setGamaBadgeCount(count: number): void {
    const next = Math.max(0, Math.floor(count));
    if (next === this.gamaBadgeCount) return;
    this.gamaBadgeCount = next;
    this.render();
  }

  /** Dispara aviso real do Escritório da Gama (som + notificação do navegador quando permitida). */
  notifyGama(opts: { title: string; body: string; tag: string; sound?: 'chime' | 'pop'; onClick?: () => void }): void {
    this.sounds.play(opts.sound ?? 'chime');
    if (this.ctx.prefs.browserNotifications && notificationState() === 'granted') {
      try {
        const notification = new Notification(opts.title, {
          body: opts.body,
          tag: opts.tag,
          icon: '/assets/brand/favicon-32.png',
        });
        notification.onclick = () => {
          window.focus();
          opts.onClick?.();
          notification.close();
        };
      } catch {
        // Alguns navegadores só permitem notificações via service worker; o toast continua aparecendo.
      }
    }
  }

  /** Pede permissão de notificação ao ligar a opção. Devolve o estado final. */
  async enableBrowserNotifications(): Promise<NotificationState> {
    const state = notificationState();
    if (state === 'unsupported' || state === 'denied' || state === 'granted') return state;
    try {
      return await Notification.requestPermission();
    } catch {
      return notificationState();
    }
  }

  render(): void {
    const title = this.gamaBadgeCount > 0 ? `(${this.gamaBadgeCount}) ${BASE_TITLE}` : BASE_TITLE;
    if (title !== this.lastTitle) {
      this.lastTitle = title;
      document.title = title;
    }
  }

  private onNotice(n: Notice): void {
    const prefs = this.ctx.prefs;
    // o sino toca mesmo com a aba oculta (é ele que chama você de volta); o estalo, só com ela à vista
    if (n.level === 'alert') this.sounds.play('chime');
    else if (n.level === 'success') this.sounds.play('pop');
    if (n.level === 'alert' && prefs.browserNotifications && document.hidden && notificationState() === 'granted') {
      try {
        const notification = new Notification(tr('Escritório da Gama — precisa de você'), {
          body: n.text,
          tag: n.agentId ?? n.id,
          icon: '/assets/brand/favicon-32.png',
        });
        notification.onclick = () => {
          window.focus();
          if (n.agentId && this.ctx.agent(n.agentId)) this.ctx.select({ type: 'agent', id: n.agentId }, { focus: true });
          notification.close();
        };
      } catch {
        // Alguns navegadores só permitem notificações via service worker; o toast continua aparecendo.
      }
    }
  }
}

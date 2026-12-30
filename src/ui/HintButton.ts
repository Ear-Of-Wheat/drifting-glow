export interface HintButtonCallbacks {
  onRequestHint: () => void;
  onOpenJournal: () => void;
  onToggleMute: () => boolean;
}

/**
 * 左上角精致风灯提示按钮 + 手账/音效快捷栏
 * 点击风灯后由外部统一在画面底部正中以无框独立文字柔和浮现提示。
 */
export class HintButton {
  private readonly root: HTMLDivElement;
  private readonly hintBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;

  constructor(host: HTMLElement, private readonly callbacks: HintButtonCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'hud-top-bar hidden';
    this.root.innerHTML = `
      <div class="hud-controls">
        <button type="button" class="hud-icon-btn" data-role="hint" title="风灯微光提示">
          <span class="hud-btn-icon" aria-hidden="true">🏮</span>
          <span class="hud-btn-label">微光提示</span>
        </button>
        <span class="hud-sep" aria-hidden="true">✦</span>
        <button type="button" class="hud-icon-btn" data-role="journal" title="翻开浮屿风物手账">
          <span class="hud-btn-icon" aria-hidden="true">📖</span>
          <span class="hud-btn-label">手账</span>
        </button>
        <span class="hud-sep" aria-hidden="true">✦</span>
        <button type="button" class="hud-icon-btn active" data-role="mute" aria-pressed="false" title="切换环境音乐">
          <span class="hud-btn-icon" aria-hidden="true">♪</span>
          <span class="hud-btn-label">音乐</span>
        </button>
      </div>
    `;

    this.hintBtn = this.root.querySelector('[data-role="hint"]') as HTMLButtonElement;
    this.muteBtn = this.root.querySelector('[data-role="mute"]') as HTMLButtonElement;

    this.hintBtn.addEventListener('click', () => {
      this.callbacks.onRequestHint();
    });

    this.root.querySelector('[data-role="journal"]')?.addEventListener('click', () => {
      this.callbacks.onOpenJournal();
    });

    this.muteBtn.addEventListener('click', () => {
      const isMuted = this.callbacks.onToggleMute();
      this.muteBtn.classList.toggle('muted', isMuted);
      this.muteBtn.classList.toggle('active', !isMuted);
      this.muteBtn.setAttribute('aria-pressed', String(isMuted));
      this.muteBtn.innerHTML = isMuted
        ? '<span class="hud-btn-icon" aria-hidden="true">🔇</span><span class="hud-btn-label">音乐</span>'
        : '<span class="hud-btn-icon" aria-hidden="true">♪</span><span class="hud-btn-label">音乐</span>';
    });

    host.appendChild(this.root);
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }
}

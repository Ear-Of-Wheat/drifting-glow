import { assetUrl } from '../scenes/assetPath';

export interface KeepsakeData {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly assetPath: string;
  readonly journalEntryId?: string;
  readonly objectPosition?: string;
  readonly contain?: boolean;
}

/**
 * 《拾遗画片弹窗》（KeepsakeCardOverlay）
 * 拍立得 / 绘本画片质感：全屏柔和毛玻璃柔焦背景 + 居中奶白水彩纸卡片。
 */
export class KeepsakeCardOverlay {
  private readonly backdrop: HTMLDivElement;
  private readonly imgEl: HTMLImageElement;
  private readonly labelEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly descEl: HTMLParagraphElement;
  private isOpen = false;
  private onCloseCallback: (() => void) | null = null;

  constructor(host: HTMLElement) {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'keepsake-backdrop hidden';
    this.backdrop.innerHTML = `
      <article class="keepsake-card" role="dialog" aria-modal="true" aria-label="拾遗画片">
        <div class="keepsake-art-frame">
          <img class="keepsake-art-img" alt="" />
        </div>
        <div class="keepsake-meta">
          <div class="keepsake-label"></div>
          <h2 class="keepsake-title"></h2>
        </div>
        <p class="keepsake-desc"></p>
        <div class="keepsake-divider"></div>
        <button type="button" class="keepsake-close-btn" data-action="close">合上</button>
      </article>
    `;

    this.imgEl = this.backdrop.querySelector('.keepsake-art-img') as HTMLImageElement;
    this.labelEl = this.backdrop.querySelector('.keepsake-label') as HTMLDivElement;
    this.titleEl = this.backdrop.querySelector('.keepsake-title') as HTMLHeadingElement;
    this.descEl = this.backdrop.querySelector('.keepsake-desc') as HTMLParagraphElement;

    this.backdrop.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.close();
    });

    this.backdrop.addEventListener('click', event => {
      if (event.target === this.backdrop) {
        this.close();
      }
    });

    host.appendChild(this.backdrop);
  }

  get visible(): boolean {
    return this.isOpen;
  }

  show(data: KeepsakeData, onClose?: () => void): void {
    this.onCloseCallback = onClose ?? null;
    this.imgEl.src = assetUrl(data.assetPath);
    this.imgEl.alt = data.title;
    this.imgEl.classList.toggle('contain', Boolean(data.contain));
    this.imgEl.style.objectPosition = data.objectPosition ?? 'center center';
    this.labelEl.textContent = data.label;
    this.titleEl.textContent = data.title;
    this.descEl.textContent = data.description;

    this.isOpen = true;
    this.backdrop.classList.remove('hidden');
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.backdrop.classList.add('hidden');
    const cb = this.onCloseCallback;
    this.onCloseCallback = null;
    cb?.();
  }
}

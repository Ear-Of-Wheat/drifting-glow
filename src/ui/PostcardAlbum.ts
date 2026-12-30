import type { JournalStore } from '../core/JournalStore';
import { assetUrl } from '../scenes/assetPath';

interface GalleryPostcardItem {
  readonly id: string;
  readonly title: string;
  readonly image: string;
  readonly poem: string;
}

const FIVE_POSTCARDS: readonly GalleryPostcardItem[] = [
  {
    id: 'act1',
    title: '第一幕 · 青草旧驿',
    image: 'assets/scenes/act1/postcard_act1.jpg',
    poem: '云桥在初春的风里铺开，风灯替草坡记下了第一程微光。',
  },
  {
    id: 'act2',
    title: '第二幕 · 雨檐书屋',
    image: 'assets/scenes/act2/postcard_act2.jpg',
    poem: '雨收了，纸灯小舟沿着云水向远方轻轻漂去。',
  },
  {
    id: 'act3',
    title: '第三幕 · 暮云车站',
    image: 'assets/scenes/act3/postcard_act3.jpg',
    poem: '晚霞沉入云海，18:45 的晚班云轨正驶向漫天星光。',
  },
  {
    id: 'act4',
    title: '第四幕 · 观星旧台',
    image: 'assets/scenes/act4/postcard_act4.jpg',
    poem: '三层星环连起远方浮屿，夜空会替你照亮归途。',
  },
  {
    id: 'finale',
    title: '终幕 · 微光归屿',
    image: 'assets/scenes/finale/postcard_finale.jpg',
    poem: '天亮了，愿你带着这一路拾起的微光，继续温柔前行。',
  },
];

export class PostcardAlbum {
  private readonly root: HTMLDivElement;
  private readonly cards: HTMLDivElement;

  constructor(
    host: HTMLElement,
    private readonly store: JournalStore,
    private readonly openCard: (id: string) => void,
    private readonly onReturnHome?: () => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop hidden';
    this.root.innerHTML = `
      <section class="postcard-album" role="dialog" aria-modal="true" aria-labelledby="postcard-album-heading">
        <button class="chapter-library-close" type="button" aria-label="合上明信片册">×</button>
        <h2 id="postcard-album-heading">✦ 回望五幕明信片</h2>
        <div class="postcard-album-gallery"></div>
        ${
          onReturnHome
            ? '<div class="postcard-album-footer"><button type="button" class="glow-btn" data-action="album-home">返回主页</button></div>'
            : ''
        }
      </section>`;
    this.cards = this.root.querySelector<HTMLDivElement>('.postcard-album-gallery')!;
    this.root.querySelector('.chapter-library-close')?.addEventListener('click', () => this.close());
    this.root.querySelector('[data-action="album-home"]')?.addEventListener('click', () => {
      this.close();
      this.onReturnHome?.();
    });
    this.root.addEventListener('click', event => {
      if (event.target === this.root) this.close();
    });
    host.appendChild(this.root);
  }

  open(showAllPreview = false): void {
    this.cards.replaceChildren();
    const unlockedSet = new Set(this.store.getUnlockedPostcardIds());
    const finaleUnlocked = unlockedSet.has('finale') || showAllPreview;

    for (const item of FIVE_POSTCARDS) {
      const unlocked = finaleUnlocked || unlockedSet.has(item.id);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `postcard-gallery-card${unlocked ? '' : ' locked'}`;
      card.disabled = !unlocked;
      card.innerHTML = unlocked
        ? `
          <img class="postcard-gallery-thumb" src="${assetUrl(item.image)}" alt="${item.title}" />
          <div class="postcard-gallery-title">${item.title}</div>
          <div class="postcard-gallery-poem">${item.poem}</div>
        `
        : `
          <div class="postcard-gallery-placeholder" aria-hidden="true">✦</div>
          <div class="postcard-gallery-title">${item.title}</div>
          <div class="postcard-gallery-poem">走完这一幕，明信片就会寄到这里。</div>
        `;
      if (unlocked) {
        card.addEventListener('click', () => {
          this.close();
          this.openCard(item.id);
        });
      }
      this.cards.append(card);
    }

    this.root.classList.remove('hidden');
    this.root.querySelector('button')?.focus();
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  close(): void {
    this.root.classList.add('hidden');
  }
}

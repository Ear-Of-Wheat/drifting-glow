import type { AudioManager } from '../audio/AudioManager';
import type { JournalStore } from '../core/JournalStore';
import type { JournalEntry, JournalEntryType } from '../core/types';
import { assetUrl } from '../scenes/assetPath';
import type { KeepsakeData } from './KeepsakeCardOverlay';

const TAB_LABELS: { type: JournalEntryType; label: string }[] = [
  { type: 'sketch', label: '风物素描' },
  { type: 'memory', label: '记忆残页' },
  { type: 'sound', label: '声音标本' },
];

/** 场景长卷复用为缩略图时的局部焦点裁剪位置 */
const ENTRY_THUMB_FOCUS: Record<string, { objectPosition?: string; contain?: boolean }> = {
  sketch_postbox: { objectPosition: '71% 56%' },         // 第一幕：聚焦爬山虎旧邮亭
  sketch_broken_bridge: { objectPosition: '62% 54%' },   // 第一幕：聚焦断桥石拱门
  sound_meadow_wind: { objectPosition: '18% 72%' },      // 第一幕：聚焦蒲公英青草坡
  sound_skylark: { contain: true },                      // 第一幕：小云雀巢透明插画
  act2_sketch_bookshop: { objectPosition: '36% 52%' },   // 第二幕：聚焦雨檐旧书屋
  act2_sketch_paper_boat: { objectPosition: '92% 66%' }, // 第二幕：聚焦临雨渡口纸灯小舟
  act2_sound_roof_rain: { objectPosition: '50% 45%' },   // 第二幕：青瓦听雨
  act2_sound_tea_stove: { objectPosition: '28% 78%' },   // 第二幕：室内泥炉温茶
};

export interface JournalChapterSource {
  readonly id: string;
  readonly tabLabel: string;
  readonly shortName: string;
  readonly store: JournalStore;
  readonly keepsakes: readonly KeepsakeData[];
  readonly fallbackIllustration: string;
  readonly entryAssetOverrides?: Readonly<Record<string, string>>;
}

export interface JournalUICallbacks {
  onInspectKeepsake?: (keepsake: KeepsakeData) => void;
}

interface AggregatedEntry {
  readonly chapter: JournalChapterSource;
  readonly entry: JournalEntry;
  readonly keepsake?: KeepsakeData;
}

/**
 * 全游戏共享《浮屿风物手账》图鉴 UI（JournalUI）
 * 自动跨幕汇总所有已配置的幕次存档，支持“全部 / 分幕”轻盈切换与分类筛选。
 */
export class JournalUI {
  private readonly backdrop: HTMLDivElement;
  private readonly progressEl: HTMLDivElement;
  private readonly volumeTabsEl: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly gridEl: HTMLDivElement;
  private readonly keepsakeByKey = new Map<string, KeepsakeData>();
  private activeChapterId: 'all' | string = 'all';
  private activeTab: JournalEntryType = 'sketch';
  private isOpen = false;

  constructor(
    host: HTMLElement,
    private readonly sources: readonly JournalChapterSource[],
    private readonly audio: AudioManager,
    private readonly callbacks: JournalUICallbacks = {},
  ) {
    for (const source of this.sources) {
      for (const ks of source.keepsakes) {
        if (ks.journalEntryId) {
          this.keepsakeByKey.set(`${source.id}:${ks.journalEntryId}`, ks);
        }
      }
    }

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop hidden';
    this.backdrop.innerHTML = `
      <div class="journal-book" role="dialog" aria-modal="true" aria-label="浮屿风物手账">
        <div class="journal-header">
          <div class="journal-title-group">
            <h2>✦ 浮屿风物手账</h2>
            <div class="journal-progress"></div>
          </div>
          <button type="button" class="glow-btn" data-action="close">合上手账</button>
        </div>
        <div class="journal-volume-tabs" role="tablist" aria-label="幕次分卷"></div>
        <div class="journal-tabs" role="tablist" aria-label="图鉴分类"></div>
        <div class="journal-scroll-area">
          <div class="journal-grid"></div>
          <footer class="journal-credits-footer">
            <strong>✦ 特别鸣谢 · 首批同行旅人 ✦</strong>
            <span>tomato · 桂苑秋 · 执笔绘山河 · Rx · 麦芽糖加菲 · 库拉拉拉拉 · 。 · 寒烟 · 宋瑾</span>
          </footer>
        </div>
      </div>
    `;

    this.progressEl = this.backdrop.querySelector('.journal-progress') as HTMLDivElement;
    this.volumeTabsEl = this.backdrop.querySelector('.journal-volume-tabs') as HTMLDivElement;
    this.tabsEl = this.backdrop.querySelector('.journal-tabs') as HTMLDivElement;
    this.gridEl = this.backdrop.querySelector('.journal-grid') as HTMLDivElement;

    this.backdrop.querySelector('[data-action="close"]')?.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', event => {
      if (event.target === this.backdrop) this.close();
    });

    host.appendChild(this.backdrop);
    this.render();
  }

  open(chapterFilter: 'all' | string = 'all'): void {
    this.audio.unlock();
    this.audio.playPageFlip();
    if (chapterFilter === 'all' || this.sources.some(s => s.id === chapterFilter)) {
      this.activeChapterId = chapterFilter;
    } else {
      this.activeChapterId = 'all';
    }
    this.isOpen = true;
    this.render();
    this.backdrop.classList.remove('hidden');
  }

  close(): void {
    this.isOpen = false;
    this.backdrop.classList.add('hidden');
  }

  get visible(): boolean {
    return this.isOpen;
  }

  refreshIfOpen(): void {
    if (this.isOpen) {
      this.render();
    }
  }

  private getActiveSources(): readonly JournalChapterSource[] {
    if (this.activeChapterId === 'all') return this.sources;
    return this.sources.filter(s => s.id === this.activeChapterId);
  }

  private collectEntries(
    sources: readonly JournalChapterSource[],
    type?: JournalEntryType,
  ): AggregatedEntry[] {
    const list: AggregatedEntry[] = [];
    for (const chapter of sources) {
      for (const entry of chapter.store.getEntries(type)) {
        list.push({
          chapter,
          entry,
          keepsake: this.keepsakeByKey.get(`${chapter.id}:${entry.id}`),
        });
      }
    }
    return list;
  }

  private countProgress(entries: readonly AggregatedEntry[]): { unlocked: number; total: number } {
    let unlocked = 0;
    for (const item of entries) {
      if (item.entry.unlocked) unlocked += 1;
    }
    return { unlocked, total: entries.length };
  }

  private render(): void {
    const allGlobal = this.collectEntries(this.sources);
    const globalProgress = this.countProgress(allGlobal);
    const activeSources = this.getActiveSources();
    const activeEntries = this.collectEntries(activeSources, this.activeTab);
    const activeTabProgress = this.countProgress(activeEntries);

    this.progressEl.textContent = `全图鉴收集进度 ${globalProgress.unlocked} / ${globalProgress.total} · 当前视图 ${activeTabProgress.unlocked} / ${activeTabProgress.total}`;

    // 1. 幕次分卷筛选栏（全部 / 第一幕 / 第二幕 ...）
    this.volumeTabsEl.innerHTML = '';
    const volumeOptions: { id: 'all' | string; label: string; progress: { unlocked: number; total: number } }[] = [
      { id: 'all', label: '全部', progress: globalProgress },
      ...this.sources.map(source => ({
        id: source.id,
        label: source.tabLabel,
        progress: this.countProgress(this.collectEntries([source])),
      })),
    ];

    for (const opt of volumeOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.setAttribute('aria-selected', String(opt.id === this.activeChapterId));
      btn.className = `journal-volume-tab${opt.id === this.activeChapterId ? ' active' : ''}`;
      btn.textContent = `${opt.label} (${opt.progress.unlocked}/${opt.progress.total})`;
      btn.addEventListener('click', () => {
        if (this.activeChapterId === opt.id) return;
        this.audio.playPageFlip();
        this.activeChapterId = opt.id;
        this.render();
      });
      this.volumeTabsEl.appendChild(btn);
    }

    // 2. 分类标签栏（风物素描 / 记忆残页 / 声音标本）
    this.tabsEl.innerHTML = '';
    for (const tab of TAB_LABELS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.setAttribute('aria-selected', String(tab.type === this.activeTab));
      btn.className = `journal-tab${tab.type === this.activeTab ? ' active' : ''}`;
      const p = this.countProgress(this.collectEntries(activeSources, tab.type));
      btn.textContent = `${tab.label} (${p.unlocked}/${p.total})`;
      btn.addEventListener('click', () => {
        if (this.activeTab === tab.type) return;
        this.audio.playPageFlip();
        this.activeTab = tab.type;
        this.render();
      });
      this.tabsEl.appendChild(btn);
    }

    // 3. 卡片网格（“全部”视图下已解锁优先展示，未解锁紧随其后；单幕视图保持原序）
    const ordered = this.activeChapterId === 'all'
      ? [...activeEntries].sort((a, b) => Number(b.entry.unlocked) - Number(a.entry.unlocked))
      : activeEntries;

    this.gridEl.innerHTML = '';
    for (const { chapter, entry, keepsake } of ordered) {
      const card = document.createElement('article');
      const thumbPath =
        entry.assetPath ??
        keepsake?.assetPath ??
        chapter.entryAssetOverrides?.[entry.id] ??
        chapter.fallbackIllustration;
      const inspectable = entry.unlocked && Boolean(keepsake || thumbPath);
      card.className = `journal-entry-card${entry.unlocked ? '' : ' locked'}${inspectable ? ' inspectable' : ''}`;

      const typeLabel = TAB_LABELS.find(t => t.type === entry.type)?.label ?? '';
      const badgeText = entry.unlocked && keepsake
        ? keepsake.label
        : `✦ ${chapter.shortName} · ${typeLabel}`;
      const focus = ENTRY_THUMB_FOCUS[entry.id];
      const imgStyle = focus?.objectPosition ? ` style="object-position: ${focus.objectPosition};"` : '';
      const imgClass = `journal-entry-thumb${focus?.contain ? ' contain' : ''}`;

      const mediaHtml = entry.unlocked
        ? `<div class="journal-thumb-frame"><img class="${imgClass}" src="${assetUrl(thumbPath)}" alt="${entry.title}"${imgStyle} /></div>`
        : `<div class="journal-thumb-placeholder" aria-hidden="true"><span>✦</span></div>`;

      card.innerHTML = `
        ${mediaHtml}
        <div class="journal-entry-badge">${badgeText}</div>
        <h3>${entry.unlocked ? entry.title : '未拾遗的微光'}</h3>
        <p>${entry.unlocked ? entry.description : `沿着${chapter.shortName}慢慢走，或许会在风里遇见它。`}</p>
      `;

      if (inspectable && this.callbacks.onInspectKeepsake) {
        const keepsakeData: KeepsakeData = keepsake ?? {
          id: entry.id,
          label: `${chapter.shortName} · ${typeLabel}`,
          title: entry.title,
          description: entry.description,
          assetPath: thumbPath,
          journalEntryId: entry.id,
          objectPosition: focus?.objectPosition,
          contain: focus?.contain,
        };
        card.addEventListener('click', event => {
          const target = event.target as HTMLElement | null;
          if (target?.closest('button')) return;
          this.audio.playPageFlip();
          this.callbacks.onInspectKeepsake?.(keepsakeData);
        });
      }

      if (entry.unlocked && entry.type === 'sound') {
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'glow-btn';
        playBtn.textContent = '♪ 聆听标本';
        playBtn.addEventListener('click', () => {
          this.audio.playSpecimen(entry.id);
        });
        card.appendChild(playBtn);
      }

      this.gridEl.appendChild(card);
    }
  }
}

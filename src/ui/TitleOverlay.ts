import { chapters, type Chapter } from '../data/chapters';
import { assetUrl } from '../scenes/assetPath';

type OpenChapter = Extract<Chapter, { status: 'open' }>;

interface TitleOverlayCallbacks {
  onEnter: (chapter: OpenChapter, resume: boolean) => void;
  canContinue: (actId: OpenChapter['progressId']) => boolean;
  isUnlocked: (actId: OpenChapter['progressId']) => boolean;
  onOpenJournal: (chapter: Chapter) => void;
  onOpenPostcards: () => void;
}

export class TitleOverlay {
  private readonly root: HTMLDivElement;
  private readonly covers: HTMLImageElement[];
  private readonly panels: HTMLElement[];
  private readonly tabs: HTMLButtonElement[];
  private index = 0;
  private leavingTimer: number | null = null;

  constructor(host: HTMLElement, private readonly callbacks: TitleOverlayCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'chapter-home hidden';
    this.root.dataset.theme = chapters[0]?.theme ?? 'light';
    this.root.inert = true;
    this.root.innerHTML = `
      <div class="chapter-covers" aria-hidden="true">
        ${chapters.map(chapter => `<img class="chapter-cover ${chapter.status}" data-chapter="${chapter.id}" alt="">`).join('')}
      </div>
      <div class="chapter-sky" aria-hidden="true"></div>
      <nav class="chapter-library" aria-label="旅途收藏">
        <button type="button" data-library="journal">浮屿手账</button>
        <button type="button" data-library="postcards">明信片册</button>
      </nav>
      ${chapters.map(chapter => `
        <section class="chapter-panel" id="chapter-panel-${chapter.id}" data-theme="${chapter.theme}" role="tabpanel" aria-labelledby="chapter-tab-${chapter.id}" aria-hidden="true" inert>
          <div class="chapter-heading">
            <h1>${chapter.title}</h1>
            <div class="chapter-english" lang="en">${chapter.english}</div>
          </div>
          <div class="chapter-actions">
            ${chapter.status === 'open' ? `
              <div class="chapter-open-actions">
                <button type="button" class="chapter-enter" data-enter="start">${chapter.startLabel}</button>
                <button type="button" class="chapter-resume" data-enter="resume" hidden>继续旅程</button>
              </div>
              ${chapter.lockedHint ? `
                <div class="chapter-locked-wrap" hidden>
                  <button type="button" class="chapter-preparing tone-${chapter.capsuleTone ?? 'dark'}" data-locked-capsule>
                    ${chapter.lockedHint}
                  </button>
                  ${chapter.prerequisiteText ? `<div class="chapter-prereq tone-${chapter.capsuleTone ?? 'dark'}">${chapter.prerequisiteText}</div>` : ''}
                </div>
              ` : ''}
            ` : `<p class="chapter-preparing">${chapter.hint}</p>`}
          </div>
        </section>
      `).join('')}
      <div class="chapter-mist" aria-hidden="true"></div>
      <div class="chapter-tabs" role="tablist" aria-label="章节选择">
        ${chapters.map(chapter => `<button type="button" class="chapter-tab ${chapter.status}"
          id="chapter-tab-${chapter.id}" role="tab" aria-controls="chapter-panel-${chapter.id}">
          <span class="chapter-star" aria-hidden="true">✦</span><span class="chapter-tab-name">${chapter.label}</span>
        </button>`).join('')}
      </div>
    `;
    this.covers = Array.from(this.root.querySelectorAll('.chapter-cover'));
    this.panels = Array.from(this.root.querySelectorAll('.chapter-panel'));
    this.tabs = Array.from(this.root.querySelectorAll('.chapter-tab'));
    this.covers.forEach((image, index) => {
      image.src = assetUrl(chapters[index].cover);
      image.style.objectPosition = chapters[index].focus;
    });
    this.panels.forEach((panel, index) => {
      panel.querySelectorAll<HTMLButtonElement>('[data-enter]').forEach(button => {
        button.addEventListener('click', () => {
          const chapter = chapters[index];
          if (
            chapter.status === 'open' &&
            index === this.index &&
            callbacks.isUnlocked(chapter.progressId)
          ) {
            callbacks.onEnter(chapter, button.dataset.enter === 'resume');
          }
        });
      });
      const capsule = panel.querySelector<HTMLButtonElement>('[data-locked-capsule]');
      capsule?.addEventListener('click', () => {
        capsule.classList.remove('nudged');
        void capsule.offsetWidth;
        capsule.classList.add('nudged');
      });
    });
    this.tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => this.select(index));
      tab.addEventListener('keydown', event => {
        const steps: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: this.tabs.length - 1 };
        const next = steps[event.key];
        if (next === undefined) return;
        event.preventDefault();
        this.select((next + this.tabs.length) % this.tabs.length);
        this.tabs[this.index].focus();
      });
    });
    this.root.querySelector('[data-library="journal"]')?.addEventListener('click', () => callbacks.onOpenJournal(chapters[this.index]));
    this.root.querySelector('[data-library="postcards"]')?.addEventListener('click', callbacks.onOpenPostcards);
    this.select(0, true);
    host.appendChild(this.root);
  }

  selectChapter(id: string): void {
    const index = chapters.findIndex(chapter => chapter.id === id);
    if (index >= 0) this.select(index);
  }

  show(): void {
    this.refreshResume();
    this.root.inert = false;
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.inert = true;
    this.root.classList.add('hidden');
  }

  private select(index: number, immediate = false): void {
    const previousIndex = this.index;
    const isSwitch = !immediate && previousIndex !== index;
    this.index = index;

    if (this.leavingTimer !== null) {
      window.clearTimeout(this.leavingTimer);
      this.leavingTimer = null;
    }

    const activeChapter = chapters[index];
    this.root.dataset.theme = activeChapter.theme;

    // 双层无闪白交叉淡入淡出：旧封面稳住底层（leaving），新封面在顶层丝滑淡入（selected）
    this.covers.forEach((cover, i) => {
      cover.classList.remove('leaving', 'selected');
      if (isSwitch && i === previousIndex) {
        cover.classList.add('leaving');
      }
      if (i === index) {
        if (isSwitch) {
          void cover.offsetWidth;
        }
        cover.classList.add('selected');
      }
    });

    if (isSwitch) {
      this.leavingTimer = window.setTimeout(() => {
        this.covers[previousIndex]?.classList.remove('leaving');
        this.leavingTimer = null;
      }, 720);
    }

    this.tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      this.panels[i].inert = !selected;
      this.panels[i].setAttribute('aria-hidden', String(!selected));
      this.panels[i].classList.toggle('selected', selected);
    });
    this.refreshResume();
  }

  private refreshResume(): void {
    chapters.forEach((ch, i) => {
      const unlocked = ch.status === 'open' && this.callbacks.isUnlocked(ch.progressId);
      const panel = this.panels[i];
      const openActions = panel.querySelector<HTMLElement>('.chapter-open-actions');
      const lockedWrap = panel.querySelector<HTMLElement>('.chapter-locked-wrap');
      if (openActions && lockedWrap) {
        openActions.hidden = !unlocked;
        lockedWrap.hidden = unlocked;
      }
      this.tabs[i].classList.toggle('locked', !unlocked);
    });

    const chapter = chapters[this.index];
    const button = this.panels[this.index].querySelector<HTMLButtonElement>('[data-enter="resume"]');
    if (chapter.status === 'open' && button) {
      const unlocked = this.callbacks.isUnlocked(chapter.progressId);
      button.hidden = !unlocked || !this.callbacks.canContinue(chapter.progressId);
    }
  }
}

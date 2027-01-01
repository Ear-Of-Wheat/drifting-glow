import type { Act2PuzzleEngine } from '../core/Act2PuzzleEngine';
import type { Act2PuzzleEvent, Act2Symbol } from '../core/types';
import { assetUrl } from '../scenes/assetPath';
import act2 from '../data/act2.json';

const SYMBOLS: Record<Act2Symbol, string> = { rain: '雨滴', tea: '茶盏', book: '书卷', lantern: '星灯' };

/** Bookshop puzzles share the same engine instance as the chapter checkpoint. */
export class Act2PuzzlePanel {
  private readonly dialog = document.createElement('dialog');
  private readonly glass: HTMLButtonElement;
  private readonly meter: HTMLProgressElement;
  private readonly clue: HTMLOListElement;
  private readonly note: HTMLParagraphElement;
  private readonly slots: HTMLButtonElement[];
  private selectedSlot: number | null = null;
  private brush: { id: number; x: number; y: number } | null = null;
  private drag: { id: number; from: number; x: number; y: number } | null = null;
  private consumedDrag = false;

  constructor(host: HTMLElement, private readonly engine: Act2PuzzleEngine,
    private readonly onChange: (events: readonly Act2PuzzleEvent[]) => void) {
    this.dialog.className = 'act2-puzzle';
    this.dialog.setAttribute('aria-labelledby', 'act2-puzzle-heading');
    this.dialog.innerHTML = `
      <button type="button" class="act2-puzzle-close" aria-label="关闭机关">×</button>
      <h2 id="act2-puzzle-heading"></h2>
      <section data-puzzle="window">
        <p>按住风灯，在蒙雾玻璃上来回擦拭。</p>
        <button type="button" class="act2-glass" aria-label="用风灯擦窗，也可用方向键擦拭">
          <span class="act2-window-fog"></span><span class="act2-wipe-light" aria-hidden="true">✦</span>
        </button>
        <progress aria-label="雾窗擦拭进度" max="1" value="0"></progress>
        <ol class="act2-window-clue" aria-label="显影符号顺序" aria-live="polite" hidden></ol>
      </section>
      <section data-puzzle="books" hidden>
        <p class="act2-book-note" aria-live="polite"></p>
        <div class="act2-book-grid">
          ${[0, 1, 2, 3].map(index => `<button type="button" class="act2-book-slot" data-slot="${index}"><img alt="" draggable="false"><span></span></button>`).join('')}
        </div>
      </section>`;
    this.glass = this.dialog.querySelector('.act2-glass')!;
    this.glass.style.backgroundImage = `url("${assetUrl(act2.assets.indoor)}")`;
    this.meter = this.dialog.querySelector('progress')!;
    this.clue = this.dialog.querySelector('.act2-window-clue')!;
    this.note = this.dialog.querySelector('.act2-book-note')!;
    this.slots = [...this.dialog.querySelectorAll<HTMLButtonElement>('.act2-book-slot')];
    this.dialog.querySelector('.act2-puzzle-close')!.addEventListener('click', () => this.close());
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
    this.bindWindow();
    this.bindBooks();
    host.append(this.dialog);
  }

  get visible(): boolean { return this.dialog.open; }

  open(kind: 'window' | 'books'): void {
    this.endWipe();
    this.dialog.querySelector('h2')!.textContent = kind === 'window' ? '风灯拭窗' : '旧书归位';
    for (const section of this.dialog.querySelectorAll<HTMLElement>('[data-puzzle]')) {
      section.hidden = section.dataset.puzzle !== kind;
    }
    this.selectedSlot = null;
    this.render();
    if (!this.dialog.open) this.dialog.showModal();
  }

  close(): void {
    this.endWipe();
    if (this.dialog.open) this.dialog.close();
    this.drag = null;
  }

  private bindWindow(): void {
    this.glass.addEventListener('pointerdown', event => {
      if (this.brush || !event.isPrimary || event.button !== 0) return;
      if (event.pointerType === 'touch') event.preventDefault();
      this.glass.setPointerCapture(event.pointerId);
      this.brush = { id: event.pointerId, x: event.clientX, y: event.clientY };
      this.placeLight(event, this.glass.getBoundingClientRect());
      this.glass.classList.add('wiping');
    });
    this.glass.addEventListener('pointermove', event => {
      const previous = this.brush;
      if (previous?.id !== event.pointerId) return;
      const { clientX: x, clientY: y, pointerType } = event;
      const bounds = this.glass.getBoundingClientRect();
      this.brush = { id: event.pointerId, x, y };
      if (!bounds.width || !bounds.height) return;
      this.placeLight(event, bounds);
      const inside = (x: number, y: number) =>
        x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
      if (pointerType === 'touch') {
        event.preventDefault();
        if (!inside(x, y) && !inside(previous.x, previous.y)) return;
        const clampX = (x: number) => Math.max(bounds.left, Math.min(bounds.right, x));
        const clampY = (y: number) => Math.max(bounds.top, Math.min(bounds.bottom, y));
        // Touch events can report an entire swipe in a single move.
        const distance = Math.hypot(clampX(x) - clampX(previous.x), clampY(y) - clampY(previous.y));
        this.wipe(distance / (bounds.width * 2.35));
      } else if (inside(x, y)) {
        const distance = Math.hypot(x - previous.x, y - previous.y);
        this.wipe(Math.min(70, distance) / (bounds.width * 2.35));
      }
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.glass.addEventListener(name, event => {
        if (this.brush?.id === event.pointerId) this.endWipe();
      });
    }
    this.glass.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      this.wipe(.075);
    });
  }

  private endWipe(): void {
    const brush = this.brush;
    if (!brush) return;
    this.brush = null;
    this.glass.classList.remove('wiping');
    if (this.glass.hasPointerCapture(brush.id)) this.glass.releasePointerCapture(brush.id);
  }

  private placeLight(event: PointerEvent, bounds: DOMRect): void {
    if (!bounds.width || !bounds.height) return;
    // The glass is a DOM button. Its mask and light use the unscaled padding box.
    const x = (event.clientX - bounds.left) * this.glass.offsetWidth / bounds.width - this.glass.clientLeft;
    const y = (event.clientY - bounds.top) * this.glass.offsetHeight / bounds.height - this.glass.clientTop;
    this.glass.style.setProperty('--wipe-x', `${x}px`);
    this.glass.style.setProperty('--wipe-y', `${y}px`);
  }

  private wipe(amount: number): void {
    if (amount <= 0 || this.meter.value >= 1) return;
    const events = this.engine.wipeWindow(amount);
    this.render();
    this.onChange(events);
  }

  private bindBooks(): void {
    this.slots.forEach((slot, index) => {
      slot.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        this.consumedDrag = false;
        this.drag = { id: event.pointerId, from: index, x: event.clientX, y: event.clientY };
        slot.setPointerCapture(event.pointerId);
      });
      slot.addEventListener('pointerup', event => {
        const start = this.drag;
        this.drag = null;
        if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 10) return;
        this.consumedDrag = true;
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('[data-slot]');
        if (target && this.slots.includes(target)) this.swap(start.from, Number(target.dataset.slot));
      });
      slot.addEventListener('pointercancel', () => { this.drag = null; });
      slot.addEventListener('click', event => {
        if (event.detail && this.consumedDrag) return;
        if (this.selectedSlot === null) {
          this.selectedSlot = index;
          this.render();
        } else {
          this.swap(this.selectedSlot, index);
        }
      });
    });
  }

  private swap(from: number, to: number): void {
    this.selectedSlot = null;
    const events = this.engine.swapBooks(from, to);
    this.render();
    if (from !== to) this.onChange(events);
  }

  private render(): void {
    const { windowProgress, books } = this.engine.serialize();
    this.meter.value = windowProgress;
    this.glass.style.setProperty('--fog', String(1 - windowProgress * .88));
    const order = this.engine.clue;
    this.clue.hidden = order === null;
    if (order && !this.clue.childElementCount) {
      for (const symbol of order) {
        const item = document.createElement('li');
        item.textContent = SYMBOLS[symbol];
        this.clue.append(item);
      }
    }
    this.note.textContent = this.engine.act2Solved ? '四本旧书已经回到了原位。渡口的纸灯亮了。'
      : '按从左到右、从上到下的顺序归书。拖动一本，或依次点选两本。';
    this.slots.forEach((slot, index) => {
      const book = books[index];
      const img = slot.querySelector('img')!;
      const src = assetUrl(`assets/items/act2/${book}.png`);
      if (img.src !== src) img.src = src;
      const aligned = this.engine.isBookAligned(index);
      slot.querySelector('span')!.textContent = SYMBOLS[book];
      slot.setAttribute('aria-label', `书格 ${index + 1} ${SYMBOLS[book]}${aligned ? '，已归位' : ''}`);
      slot.setAttribute('aria-pressed', String(index === this.selectedSlot));
      slot.classList.toggle('aligned', aligned);
      slot.disabled = this.engine.act2Solved;
    });
  }
}

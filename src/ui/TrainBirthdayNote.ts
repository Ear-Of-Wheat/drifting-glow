export class TrainBirthdayNote {
  private readonly dialog = document.createElement('dialog');

  constructor(host: HTMLElement) {
    this.dialog.className = 'train-birthday-note';
    this.dialog.setAttribute('aria-labelledby', 'train-note-address');
    this.dialog.innerHTML = `
      <button class="train-note-close" type="button" aria-label="收起便笺">×</button>
      <span class="train-note-stamp" aria-hidden="true"><span></span></span>
      <h2 id="train-note-address" lang="en">to: tomato</h2>
      <p>今天的晚霞，给你留了个靠窗的位置。热可可还温着，窗外有朵云很好看，记得抬头。</p>
      <p>愿新的一岁，你想见的人刚好有空，回家的路上也常有晚霞。</p>
      <p>生日快乐，tomato。<br><span class="train-note-last-line">这趟车，等你坐好了再开。</span></p>
      <time class="train-note-date" datetime="2026-12-29">2026 年 12 月 29 日</time>`;
    this.dialog.querySelector('button')!.addEventListener('click', () => this.close());
    host.append(this.dialog);
  }

  get visible(): boolean { return this.dialog.open; }

  open(): void {
    if (!this.dialog.open) this.dialog.showModal();
  }

  close(): void {
    if (this.dialog.open) this.dialog.close();
  }
}

import type { Act1Progress, StorageLike } from './types';
import { isAct1PuzzleSave } from './PuzzleEngine';

export function isAct1Progress(value: unknown): value is Act1Progress {
  if (typeof value !== 'object' || value === null || !('location' in value)
    || (value.location !== 'act1_outdoor' && value.location !== 'act1_indoor')
    || !('puzzle' in value) || !isAct1PuzzleSave(value.puzzle)
    || !('player' in value) || typeof value.player !== 'object' || value.player === null) return false;

  const { player } = value;
  if (!('facing' in player) || (player.facing !== -1 && player.facing !== 1)
    || !('position' in player) || typeof player.position !== 'object' || player.position === null) return false;
  const { position } = player;
  return 'x' in position && Number.isFinite(position.x) && 'y' in position && Number.isFinite(position.y);
}

/** Each chapter owns its payload and validates it when reading. */
export class ChapterProgressStore {
  constructor(private readonly storage: StorageLike, private readonly prefix = 'drifting-glow:chapter:') {}

  save(actId: string, progress: object): void {
    this.storage.setItem(this.prefix + actId, JSON.stringify({ version: 1, progress }));
  }

  load<T>(actId: string, isProgress: (value: unknown) => value is T): T | undefined {
    try {
      const raw = this.storage.getItem(this.prefix + actId);
      if (raw === null) return undefined;
      const envelope: unknown = JSON.parse(raw);
      if (typeof envelope === 'object' && envelope !== null && 'version' in envelope && envelope.version === 1
        && 'progress' in envelope && isProgress(envelope.progress)) return envelope.progress;
    } catch {
      return undefined;
    }
    return undefined;
  }

  canContinue<T>(actId: string, isProgress: (value: unknown) => value is T): boolean {
    return this.load(actId, isProgress) !== undefined;
  }
}

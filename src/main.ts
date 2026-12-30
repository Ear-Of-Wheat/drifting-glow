import { Application, Container } from 'pixi.js';
import { AudioManager } from './audio/AudioManager';
import { CameraController } from './core/CameraController';
import { Act2PuzzleEngine } from './core/Act2PuzzleEngine';
import { ChapterProgressStore, isAct1Progress } from './core/ChapterProgressStore';
import { JournalStore, MemoryStorage } from './core/JournalStore';
import { PuzzleEngine } from './core/PuzzleEngine';
import type { Act1Progress, Act2BookmarkId, Act2KeepsakeId, InteractableItem, JournalEntry, StorageLike, ViewportState } from './core/types';
import act1Config from './data/act1.json';
import act2Config from './data/act2.json';
import act3Config from './data/act3.json';
import act4Config from './data/act4.json';
import act5Config from './data/act5.json';
import { isAct2Progress } from './data/act2World';
import { chapters, type Chapter } from './data/chapters';
import { ChapterUnlockStore, hasUnlockAllQueryParam, type ChapterProgressId } from './data/chapterUnlocks';
import { Act3PuzzleEngine, isAct3Progress, type Act3TicketId } from './puzzles/Act3PuzzleEngine';
import { Act4PuzzleEngine, isAct4Progress, type Act4MoonTokenId } from './puzzles/Act4PuzzleEngine';
import { Act5PuzzleEngine, isAct5Progress, type Act5PetalId } from './puzzles/Act5PuzzleEngine';
import { Act1IndoorScene } from './scenes/Act1IndoorScene';
import { Act1PuzzleOverlay } from './scenes/Act1PuzzleOverlay';
import { Act1Scene } from './scenes/Act1Scene';
import { Act2Scene, type Act2Interaction } from './scenes/Act2Scene';
import { Act3Scene, type Act3HotspotId } from './scenes/Act3Scene';
import { Act4Scene, type Act4HotspotId } from './scenes/Act4Scene';
import { Act5Scene, type Act5HotspotId } from './scenes/Act5Scene';
import { ActPrologueOverlay } from './ui/ActPrologueOverlay';
import { DialogueToast } from './ui/DialogueToast';
import { HintButton } from './ui/HintButton';
import { JournalUI } from './ui/JournalUI';
import { KeepsakeCardOverlay, type KeepsakeData } from './ui/KeepsakeCardOverlay';
import { PostcardOverlay } from './ui/PostcardOverlay';
import { PostcardAlbum } from './ui/PostcardAlbum';
import { Act2PuzzlePanel } from './ui/Act2PuzzlePanel';
import { Act3PuzzlePanel } from './ui/Act3PuzzlePanel';
import { Act4PuzzlePanel } from './ui/Act4PuzzlePanel';
import { Act5PuzzlePanel } from './ui/Act5PuzzlePanel';
import { FinaleEpilogueOverlay } from './ui/FinaleEpilogueOverlay';
import { TrainBirthdayNote } from './ui/TrainBirthdayNote';
import { TitleOverlay } from './ui/TitleOverlay';
import { isTouchDevice } from './ui/platform';
import './ui/ui.css';
import './ui/chapter-home.css';
import './ui/act2.css';
import './ui/act3.css';
import './ui/act4.css';
import './ui/act5.css';
import './ui/mobile.css';

const WATERCOLOR_PAPER_BG = 0xf6f1e7;
const LOGICAL_HEIGHT = 1080 as const;

type ScenePhase = 'prologue' | 'title' | 'act1_outdoor' | 'act1_indoor' | 'act1_puzzle' | 'postcard'
  | 'act2_outdoor' | 'act2_indoor' | 'act2_postcard'
  | 'act3_scene' | 'act3_postcard'
  | 'act4_scene' | 'act4_postcard'
  | 'act5_scene' | 'act5_epilogue' | 'act5_postcard';

/**
 * 计算“定高 1080px、动态宽度”视口参数（零黑边适配）
 */
function computeViewportState(width: number, height: number): ViewportState {
  const safeHeight = Math.max(height, 1);
  const scale = safeHeight / LOGICAL_HEIGHT;
  const logicalWidth = Math.round(width / scale);

  return {
    logicalHeight: LOGICAL_HEIGHT,
    logicalWidth,
    scale,
  };
}

function createSafeStorage(): StorageLike {
  try {
    const testKey = 'drifting-glow:probe';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return window.localStorage;
  } catch {
    return new MemoryStorage();
  }
}

function getInteractionDialogue(id: string, fallback: string): string {
  const found = act1Config.interactions.find(item => item.id === id);
  return found ? found.dialogue.join('\n') : fallback;
}

function getKeepsakeById(id: string): KeepsakeData | undefined {
  return act1Config.keepsakes.find(item => item.id === id);
}

async function bootstrap(): Promise<void> {
  const canvasLayer = document.getElementById('canvas-layer');
  const viewportHud = document.getElementById('viewport-hud');
  const hudRoot = document.getElementById('hud-root');
  const dialogueRoot = document.getElementById('dialogue-root');
  const titleRoot = document.getElementById('title-root');
  const prologueRoot = document.getElementById('prologue-root');
  const journalRoot = document.getElementById('journal-root');
  const keepsakeRoot = document.getElementById('keepsake-root');
  const postcardRoot = document.getElementById('postcard-root');
  const portraitGuard = document.getElementById('portrait-guard');
  const portraitContinueBtn = document.getElementById('portrait-continue-btn');
  portraitContinueBtn?.addEventListener('click', () => {
    portraitGuard?.classList.add('dismissed');
  });

  if (
    !canvasLayer ||
    !hudRoot ||
    !dialogueRoot ||
    !titleRoot ||
    !prologueRoot ||
    !journalRoot ||
    !keepsakeRoot ||
    !postcardRoot
  ) {
    throw new Error('Missing required DOM containers in index.html');
  }

  // 1. 初始化 PixiJS v8 Application
  const app = new Application();
  await app.init({
    background: WATERCOLOR_PAPER_BG,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    resizeTo: canvasLayer,
  });
  canvasLayer.appendChild(app.canvas);

  const worldRoot = new Container();
  app.stage.addChild(worldRoot);

  let viewport = computeViewportState(
    canvasLayer.clientWidth || window.innerWidth,
    canvasLayer.clientHeight || window.innerHeight,
  );

  // 2. 从 act1.json 全量初始化 Codex 核心逻辑与音频管理器
  const audio = new AudioManager();
  audio.bindAutoUnlock();
  const storage = createSafeStorage();
  const progressStore = new ChapterProgressStore(storage);
  const chapterUnlocks = new ChapterUnlockStore(storage, hasUnlockAllQueryParam());
  const journalEntries = act1Config.journalEntries as JournalEntry[];
  const journalStore = new JournalStore(journalEntries, storage);

  // 兼容老存档：从已有明信片与进度推导已完成幕次，防止老玩家被误锁
  const legacySavedIds: ChapterProgressId[] = [];
  if (progressStore.canContinue('act2', isAct2Progress)) legacySavedIds.push('act2');
  if (progressStore.canContinue('act3', isAct3Progress)) legacySavedIds.push('act3');
  if (progressStore.canContinue('act4', isAct4Progress)) legacySavedIds.push('act4');
  if (progressStore.canContinue('finale', isAct5Progress)) legacySavedIds.push('finale');
  chapterUnlocks.syncFromLegacyProgress(journalStore.getUnlockedPostcardIds(), legacySavedIds);
  const act2Journal = new JournalStore(act2Config.journalEntries as JournalEntry[], storage, 'drifting-glow:journal:act2');
  const act3Journal = new JournalStore(act3Config.journalEntries as JournalEntry[], storage, 'drifting-glow:journal:act3');
  const act4Journal = new JournalStore(act4Config.journalEntries as JournalEntry[], storage, 'drifting-glow:journal:act4');
  const act5Journal = new JournalStore(act5Config.journalEntries as JournalEntry[], storage, 'drifting-glow:journal:finale');
  const act2Puzzle = new Act2PuzzleEngine();
  const act3Puzzle = new Act3PuzzleEngine();
  const act4Puzzle = new Act4PuzzleEngine();
  const act5Puzzle = new Act5PuzzleEngine();
  const puzzleEngine = new PuzzleEngine(act1Config.puzzle.signposts);
  const camera = new CameraController(act1Config.worldWidth, viewport.logicalWidth, 0);

  // 3. 初始化上层 HTML/CSS UI 模块
  const dialogue = new DialogueToast(dialogueRoot);
  const keepsakeOverlay = new KeepsakeCardOverlay(keepsakeRoot);
  const journalUI = new JournalUI(
    journalRoot,
    [
      {
        id: 'act1',
        tabLabel: '第一幕 · 青草旧驿',
        shortName: '青草旧驿',
        store: journalStore,
        keepsakes: act1Config.keepsakes,
        fallbackIllustration: 'assets/scenes/act1/act1_bg_part1.jpg',
      },
      {
        id: 'act2',
        tabLabel: '第二幕 · 雨檐书屋',
        shortName: '雨檐书屋',
        store: act2Journal,
        keepsakes: act2Config.keepsakes,
        fallbackIllustration: act2Config.assets.indoor,
        entryAssetOverrides: {
          act2_sketch_bookshop: act2Config.assets.outdoor,
          act2_sketch_paper_boat: act2Config.assets.outdoor,
          act2_sound_roof_rain: act2Config.assets.cover,
          act2_sound_tea_stove: act2Config.assets.indoor,
        },
      },
      {
        id: 'act3',
        tabLabel: '第三幕 · 暮云车站',
        shortName: '暮云车站',
        store: act3Journal,
        keepsakes: act3Config.keepsakes,
        fallbackIllustration: act3Config.assets.platformEmpty,
      },
      {
        id: 'act4',
        tabLabel: '第四幕 · 观星旧台',
        shortName: '观星旧台',
        store: act4Journal,
        keepsakes: act4Config.keepsakes,
        fallbackIllustration: act4Config.assets.terraceDormant,
      },
      {
        id: 'finale',
        tabLabel: '终幕 · 微光归屿',
        shortName: '微光归屿',
        store: act5Journal,
        keepsakes: act5Config.keepsakes,
        fallbackIllustration: act5Config.assets.dock,
      },
    ],
    audio,
    {
      onInspectKeepsake: keepsake => keepsakeOverlay.show(keepsake),
    },
  );
  const prologueOverlay = new ActPrologueOverlay(prologueRoot);

  const openKeepsakeById = (keepsakeId: string): void => {
    const data = getKeepsakeById(keepsakeId);
    if (!data) return;
    dialogue.hide();
    if (data.journalEntryId) {
      journalStore.unlockEntry(data.journalEntryId);
      journalUI.refreshIfOpen();
    }
    saveAct1();
    keepsakeOverlay.show(data);
  };

  // 左上角风灯提示按钮：点击后统一在画面底部正中以无框独立文字柔和浮现
  const hintHud = new HintButton(hudRoot, {
    onRequestHint: () => {
      audio.unlock();
      const hint = currentPhase.startsWith('act5_')
        ? act5Puzzle.getCurrentHint()
        : currentPhase.startsWith('act4_')
          ? act4Puzzle.getCurrentHint()
          : currentPhase.startsWith('act3_')
            ? act3Puzzle.getCurrentHint()
            : currentPhase.startsWith('act2_')
              ? act2Hint()
              : puzzleEngine.getCurrentHint();
      dialogue.show('风灯低语', hint, 6500);
    },
    onOpenJournal: () => journalUI.open('all'),
    onToggleMute: () => {
      audio.unlock();
      return audio.toggleMute();
    },
  });

  // 4. 初始化 PixiJS 实机场景实例
  let currentPhase: ScenePhase = 'title';
  let skylarkKeepsakeShown = false;
  let changingChapter = false;
  let phaseRequest = 0;
  let act1Location: Act1Progress['location'] = 'act1_outdoor';

  const collectFeatherWithReward = (featherId: string): boolean => {
    const added = puzzleEngine.collectFeather(featherId);
    if (!added) return false;

    act1Scene.syncPuzzleVisuals();

    const totalFeathers = act1Config.puzzle.featherCollection.items.length;
    if (puzzleEngine.state.collectedFeatherIds.length >= totalFeathers) {
      const rewardId = act1Config.puzzle.featherCollection.rewardJournalEntryId;
      journalStore.unlockEntry(rewardId);
      journalUI.refreshIfOpen();
      if (!skylarkKeepsakeShown) {
        skylarkKeepsakeShown = true;
        audio.playWindChime();
        openKeepsakeById('keepsake_04');
      }
    }
    saveAct1();
    return true;
  };

  const act1Scene = new Act1Scene(
    camera,
    puzzleEngine,
    audio,
    {
      onInteract: item => handleAct1Interact(item),
      onCollectFeather: (featherId, source) => {
        audio.playWindChime();
        const added = collectFeatherWithReward(featherId);
        if (!added) return;
        // 若刚好集齐三片羽毛已弹出拾遗画片，则不再叠加底部文字
        if (keepsakeOverlay.visible) return;
        if (source === 'bench_butterflies') {
          dialogue.show(
            '旧木长椅 · 光蝶',
            '几只光蝶落在椅背上。麦穗顺着它们的翅光看去，发现木缝里夹着一片绿羽。',
            6200,
          );
        } else {
          const count = puzzleEngine.state.collectedFeatherIds.length;
          dialogue.show(
            '拾起云雀绒羽',
            `麦穗轻轻拾起了一片柔软的羽毛（已收集 ${count} / ${act1Config.puzzle.featherCollection.items.length}）。`,
            4800,
          );
        }
      },
      onStatusToast: text => dialogue.show('风灯微光', text, 4200),
    },
    viewport.logicalWidth,
  );
  const initialCheckpoint = { position: { ...act1Scene.playerState.position }, facing: act1Scene.playerState.facing };
  const act1IndoorScene = new Act1IndoorScene(
    puzzleEngine,
    journalStore,
    audio,
    {
      onExitIndoor: () => void setPhase('act1_outdoor'),
      onShowDialogue: (title, body) => {
        dialogue.show(title, body, 6800);
      },
      onOpenKeepsake: keepsakeId => {
        openKeepsakeById(keepsakeId);
      },
      onJournalUpdated: () => {
        journalUI.refreshIfOpen();
        saveAct1();
      },
    },
    viewport.logicalWidth,
  );
  const act1PuzzleOverlay = new Act1PuzzleOverlay(
    puzzleEngine,
    audio,
    {
      onClose: () => {
        act1Scene.syncPuzzleVisuals();
        void setPhase('act1_outdoor');
      },
      onCompleted: () => {
        act1Scene.syncPuzzleVisuals();
        saveAct1();
        void setPhase('act1_outdoor');
        dialogue.show('微光云桥浮现', act1Config.puzzle.completionText, 7000);
      },
      onWhisper: text => dialogue.show('石碑低语', text, 5200),
      onJournalUpdated: () => {
        journalUI.refreshIfOpen();
        saveAct1();
      },
    },
    viewport.logicalWidth,
  );

  const act2Scene = new Act2Scene(hudRoot, viewport.logicalWidth, act2Puzzle, audio, {
    onInteract: handleAct2Interact,
    canInteract: () => !changingChapter && !keepsakeOverlay.visible && !act2PuzzlePanel.visible && !journalUI.visible,
  });
  const act2PuzzlePanel = new Act2PuzzlePanel(keepsakeRoot, act2Puzzle, events => {
    for (const event of events) {
      if (event.type === 'clueRevealed' || event.type === 'bookAligned') audio.playBookAligned();
      if (event.type === 'act2Solved') {
        audio.playGlassChime();
        window.setTimeout(() => {
          if (currentPhase.startsWith('act2_')) audio.playGlassChime();
        }, 220);
        audio.setRainIntensity(.28);
        dialogue.show('雨停了一点', act2Config.puzzle.completionText, 6500);
      }
    }
    saveAct2();
  });

  const trainBirthdayNote = new TrainBirthdayNote(keepsakeRoot);
  const act3Scene = new Act3Scene(hudRoot, viewport.logicalWidth, act3Puzzle, {
    onInteract: handleAct3Interact,
    canInteract: () => !changingChapter && !keepsakeOverlay.visible && !act3PuzzlePanel.visible && !trainBirthdayNote.visible && !journalUI.visible,
  });
  const act3PuzzlePanel = new Act3PuzzlePanel(keepsakeRoot, act3Puzzle, audio, {
    onBoardSolved: () => {
      act3Journal.unlockEntry('act3_sound_flap');
      journalUI.refreshIfOpen();
      saveAct3();
      dialogue.show('时刻表已锁定', '机械牌面齐齐落定在 18:45 · 晚霞线。去月台校准那座双面黄铜老挂钟吧。', 6500);
    },
    onClockSolved: () => {
      saveAct3();
      act3Scene.refreshPlatformTrain(true);
      dialogue.show('黄铜钟报时', '三声温润的钟响荡过晚霞，右侧高处的信号塔控制室亮起了绿灯。', 6500);
    },
    onLeversSolved: () => {
      act3Journal.unlockEntry('act3_sound_whistle');
      journalUI.refreshIfOpen();
      saveAct3();
      // 高光演出：自动切回月台，晚班云轨列车伴随蒸汽汽笛缓缓进站
      window.setTimeout(() => {
        if (currentPhase !== 'act3_scene') return;
        act3Scene.setRoom('platform', false);
        dialogue.show('晚班云轨进站', '悠长的蒸汽汽笛穿过粉紫晚霞，复古云轨列车缓缓停靠在月台边。点击车门登车吧。', 7200);
      }, 900);
    },
    onWhisper: (title, body) => dialogue.show(title, body, 5000),
  });

  const act4Scene = new Act4Scene(hudRoot, viewport.logicalWidth, act4Puzzle, {
    onInteract: handleAct4Interact,
    canInteract: () => !changingChapter && !keepsakeOverlay.visible && !act4PuzzlePanel.visible && !journalUI.visible,
  });
  const act4PuzzlePanel = new Act4PuzzlePanel(keepsakeRoot, act4Puzzle, audio, {
    onPrismSolved: () => {
      saveAct4();
      dialogue.show('星图已显影', '柔和的月光穿透三面黄铜反射镜，古老星图浮现出麦穗、风灯与归舟三组星宿。回到露台用望远镜寻找它们吧。', 7000);
    },
    onTelescopeSolved: () => {
      saveAct4();
      dialogue.show('三星宿归位', '麦穗座、风灯座与归舟座依次在目镜中亮起。现在可以去校准露台中央的大型黄铜浑天仪了。', 6800);
    },
    onArmillarySolved: () => {
      act4Journal.unlockEntry('act4_sketch_terrace');
      act4Journal.unlockEntry('act4_sound_armillary');
      journalUI.refreshIfOpen();
      saveAct4();
      window.setTimeout(() => {
        if (currentPhase !== 'act4_scene') return;
        act4Scene.refreshTerraceLit(false);
        dialogue.show('星轨点亮', '三层黄铜星环轻鸣咬合，璀璨的金色星轨在夜空与云海间铺开一条星光航道。轻触航道启程吧。', 7400);
      }, 650);
    },
    onWhisper: (title, body) => dialogue.show(title, body, 5200),
  });

  const act5Scene = new Act5Scene(hudRoot, viewport.logicalWidth, act5Puzzle, {
    onInteract: handleAct5Interact,
    onPinwheelPass: () => audio.playPinwheelWhoosh(),
    canInteract: () =>
      !changingChapter &&
      !keepsakeOverlay.visible &&
      !act5PuzzlePanel.visible &&
      !finaleEpilogue.visible &&
      !journalUI.visible,
  });
  const act5PuzzlePanel = new Act5PuzzlePanel(keepsakeRoot, act5Puzzle, audio, {
    onChimesSolved: () => {
      act5Journal.unlockEntry('act5_sound_chimes');
      openAct5Keepsake('finale_keepsake_01');
      act5Scene.refreshMarkers();
      saveAct5();
      dialogue.show('晨雾散开', '五串琉璃风铃在晨风中共鸣，你获得了「琉璃花瓣匙」。穿过拱门走向破晓花海小径吧。', 6800);
    },
    onGlassSolved: () => {
      openAct5Keepsake('finale_keepsake_02');
      act5Scene.refreshMarkers();
      saveAct5();
      dialogue.show('破晓棱镜芯', '朝阳穿透四季彩窗洒下虹彩光斑，你获得了「破晓棱镜芯」。回到花海小径，通往山顶钟亭的小路已经亮起微光。', 7200);
    },
    onSundialSolved: () => {
      act5Journal.unlockEntry('act5_sketch_dawn_pavilion');
      act5Journal.unlockEntry('act5_sound_dawn');
      journalUI.refreshIfOpen();
      saveAct5();
      window.setTimeout(() => {
        if (currentPhase !== 'act5_scene') return;
        act5Scene.refreshPavilionLit(false);
        dialogue.show('重逢之晨 · 微光归屿', '朝阳跃出云海，水晶晨光灯塔洒满虹彩微光。可自由漫步远眺，或轻触中央晨光开启尾声。', 7600);
      }, 650);
    },
    onWhisper: (title, body) => dialogue.show(title, body, 5200),
  });
  const finaleEpilogue = new FinaleEpilogueOverlay(postcardRoot);

  worldRoot.addChild(
    act1Scene.container,
    act1IndoorScene.container,
    act1PuzzleOverlay.container,
    act2Scene,
    act3Scene,
    act4Scene,
    act5Scene,
  );

  const enterUnlockedNextChapter = (nextId: ChapterProgressId): void => {
    const target = chapters.find(
      (ch): ch is Extract<Chapter, { status: 'open' }> => ch.status === 'open' && ch.id === nextId,
    );
    if (!target || !chapterUnlocks.isUnlocked(target.progressId)) {
      void returnHome(nextId);
      return;
    }
    audio.playPageFlip();
    void (async () => {
      await returnHome(nextId);
      await enterChapter(target, false);
    })();
  };

  const postcardOverlay = new PostcardOverlay(postcardRoot, journalStore, audio, {
    onReturnExplore: () => {
      if (currentPhase === 'title') postcardAlbum.open();
      else void setPhase('act1_outdoor');
    },
    onNextAct: () => {
      chapterUnlocks.markCompleted('act1');
      enterUnlockedNextChapter('act2');
    },
  });

  const act2Postcard = new PostcardOverlay(postcardRoot, journalStore, audio, {
    onReturnExplore: () => {
      if (currentPhase === 'title') postcardAlbum.open();
      else void setPhase('act2_outdoor');
    },
    onNextAct: () => {
      chapterUnlocks.markCompleted('act2');
      enterUnlockedNextChapter('act3');
    },
  }, {
    id: act2Config.id, ...act2Config.postcard, emblem: act2Config.assets.bookmarks,
    caption: '雨收了，纸灯正沿着云水往远处漂。', seal: ['雨檐', '书屋'], number: '02',
  });

  const act3Postcard = new PostcardOverlay(postcardRoot, journalStore, audio, {
    onReturnExplore: () => {
      if (currentPhase === 'title') postcardAlbum.open();
      else void setPhase('act3_scene');
    },
    onNextAct: () => {
      chapterUnlocks.markCompleted('act3');
      enterUnlockedNextChapter('act4');
    },
  }, {
    id: act3Config.id, ...act3Config.postcard, emblem: act3Config.assets.tickets,
    caption: '晚霞缓缓沉入云海，下一列列车正驶向星空。', seal: ['暮云', '车站'], number: '03',
  });

  const act4Postcard = new PostcardOverlay(postcardRoot, journalStore, audio, {
    onReturnExplore: () => {
      if (currentPhase === 'title') postcardAlbum.open();
      else void setPhase('act4_scene');
    },
    onNextAct: () => {
      chapterUnlocks.markCompleted('act4');
      enterUnlockedNextChapter('finale');
    },
  }, {
    id: act4Config.id, ...act4Config.postcard, emblem: act4Config.assets.moonTokens,
    caption: '三层星环连起远方浮屿，夜空会替你照亮归途。', seal: ['观星', '旧台'], number: '04',
  });

  const finalePostcard = new PostcardOverlay(postcardRoot, journalStore, audio, {
    onReturnExplore: () => {
      if (currentPhase === 'title') postcardAlbum.open(true);
      else void setPhase('act5_scene');
    },
    onReturnHome: () => {
      finalePostcard.hide();
      void returnHome('prologue');
    },
    onNextAct: () => {
      audio.playPageFlip();
      finalePostcard.hide();
      postcardAlbum.open(true);
    },
  }, {
    id: act5Config.id,
    ...act5Config.postcard,
    emblem: act5Config.assets.petals,
    caption: '天亮了，这一路拾起的微光终在归屿重逢。',
    seal: ['微光', '归屿'],
    number: '05',
    nextLabel: '✦ 回望五幕明信片',
    creditsText: `${act5Config.creditsLabel}：${act5Config.creditsNames}`,
  });

  const postcardAlbum = new PostcardAlbum(
    postcardRoot,
    journalStore,
    actId => {
      const target = actId === 'finale'
        ? finalePostcard
        : actId === 'act4'
          ? act4Postcard
          : actId === 'act3'
            ? act3Postcard
            : actId === 'act2'
              ? act2Postcard
              : postcardOverlay;
      target.show(actId, true);
    },
    () => {
      if (currentPhase !== 'title') {
        void returnHome('prologue');
      }
    },
  );
  const titleOverlay = new TitleOverlay(titleRoot, {
    onEnter: (chapter, resume) => void enterChapter(chapter, resume),
    canContinue: actId =>
      actId === 'finale'
        ? progressStore.canContinue(actId, isAct5Progress)
        : actId === 'act4'
          ? progressStore.canContinue(actId, isAct4Progress)
          : actId === 'act3'
            ? progressStore.canContinue(actId, isAct3Progress)
            : actId === 'act2'
              ? progressStore.canContinue(actId, isAct2Progress)
              : progressStore.canContinue(actId, isAct1Progress),
    isUnlocked: actId => chapterUnlocks.isUnlocked(actId),
    onOpenJournal: () => journalUI.open('all'),
    onOpenPostcards: () => { audio.playPageFlip(); postcardAlbum.open(); },
  });

  const homeButton = document.createElement('button');
  homeButton.type = 'button';
  homeButton.className = 'return-chapter-home';
  homeButton.textContent = '返回主页';
  homeButton.hidden = true;
  homeButton.addEventListener('click', () => void returnHome());
  hudRoot.append(homeButton);

  const transition = document.createElement('div');
  transition.className = 'chapter-transition';
  transition.setAttribute('aria-hidden', 'true');
  titleRoot.append(transition);
  const sceneLoads = new Map<string, Promise<void>>();

  function preloadPhase(phase: ScenePhase): Promise<void> | undefined {
    if (phase.startsWith('act5_')) return act5Scene.preload();
    if (phase.startsWith('act4_')) return act4Scene.preload();
    if (phase.startsWith('act3_')) return act3Scene.preload();
    if (phase.startsWith('act2_')) return act2Scene.preload();
    const scene = phase === 'act1_outdoor' || phase === 'postcard' ? act1Scene
      : phase === 'act1_indoor' ? act1IndoorScene : phase === 'act1_puzzle' ? act1PuzzleOverlay : null;
    if (!scene) return undefined;
    const key = phase === 'postcard' ? 'act1_outdoor' : phase;
    const earlier = sceneLoads.get(key);
    if (earlier) return earlier;
    const pending = scene.preload();
    sceneLoads.set(key, pending);
    return pending;
  }

  async function fadeChapter(change: () => Promise<void>): Promise<void> {
    transition.classList.add('active');
    try {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await new Promise(resolve => window.setTimeout(resolve, 240));
      }
      await change();
    } finally {
      transition.classList.remove('active');
    }
  }

  function saveAct1(): void {
    if (currentPhase !== 'postcard' && !currentPhase.startsWith('act1_')) return;
    if (puzzleEngine.state.act1_completed) {
      journalStore.unlockPostcard(act1Config.id, Date.now());
      chapterUnlocks.markCompleted('act1');
    }
    const { position, facing } = act1Scene.playerState;
    progressStore.save(act1Config.id, {
      player: { position, facing },
      location: act1Location,
      puzzle: puzzleEngine.serialize(),
    } satisfies Act1Progress);
  }

  function saveAct2(): void {
    if (currentPhase.startsWith('act2_')) progressStore.save('act2', act2Scene.checkpoint());
  }

  function saveAct3(): void {
    if (currentPhase.startsWith('act3_')) {
      progressStore.save('act3', { room: act3Scene.room, puzzle: act3Puzzle.serialize() });
    }
  }

  function saveAct4(): void {
    if (currentPhase.startsWith('act4_')) {
      progressStore.save('act4', { room: act4Scene.room, puzzle: act4Puzzle.serialize() });
    }
  }

  function saveAct5(): void {
    if (currentPhase.startsWith('act5_')) {
      progressStore.save('finale', { room: act5Scene.room, puzzle: act5Puzzle.serialize() });
    }
  }

  function act2Hint(): string {
    if (act2Puzzle.act2Solved) return '雨势小了，沿侧廊去临雨渡口吧，纸灯小舟已经亮着。';
    if (act2Puzzle.clue) return '按雨窗显出的顺序，把四本旧书从左到右、从上到下放回去。';
    return '书屋的雨窗上蒙着水汽，试着提灯慢慢擦一擦。';
  }

  async function enterChapter(chapter: Extract<Chapter, { status: 'open' }>, resume: boolean): Promise<void> {
    if (changingChapter || currentPhase !== 'title') return;
    if (!chapterUnlocks.isUnlocked(chapter.progressId)) return;
    const saved = chapter.progressId === 'act1' ? progressStore.load('act1', isAct1Progress) : undefined;
    const savedAct2 = chapter.progressId === 'act2' ? progressStore.load('act2', isAct2Progress) : undefined;
    const savedAct3 = chapter.progressId === 'act3' ? progressStore.load('act3', isAct3Progress) : undefined;
    const savedAct4 = chapter.progressId === 'act4' ? progressStore.load('act4', isAct4Progress) : undefined;
    const savedAct5 = chapter.progressId === 'finale' ? progressStore.load('finale', isAct5Progress) : undefined;
    if (resume && !saved && !savedAct2 && !savedAct3 && !savedAct4 && !savedAct5) return;
    changingChapter = true;
    audio.unlock();
    journalUI.close();
    postcardAlbum.close();

    async function enterGame(): Promise<void> {
      if (chapter.progressId === 'finale') {
        await act5Scene.preload();
        if (resume && savedAct5) {
          act5Puzzle.restore(savedAct5.puzzle);
        } else {
          act5Puzzle.restore(new Act5PuzzleEngine().serialize());
        }
        const startRoom = resume && savedAct5 ? savedAct5.room : 'dock';
        act5Scene.setRoom(startRoom, true);
        await setPhase('act5_scene');
        saveAct5();
        if (!resume) {
          dialogue.show(
            act5Config.title,
            isTouchDevice()
              ? '破晓晨雾里的微光归屿到了。轻触地面漫步，点击泛起微光的物件吧。'
              : '破晓晨雾里的微光归屿到了。点击地面或按 A/D 漫步，轻触泛起微光的物件吧。',
            6500,
          );
        }
        return;
      }
      if (chapter.progressId === 'act4') {
        await act4Scene.preload();
        if (resume && savedAct4) {
          act4Puzzle.restore(savedAct4.puzzle);
        } else {
          act4Puzzle.restore(new Act4PuzzleEngine().serialize());
        }
        const startRoom = resume && savedAct4 ? savedAct4.room : 'terrace';
        act4Scene.setRoom(startRoom, true);
        await setPhase('act4_scene');
        saveAct4();
        if (!resume) {
          dialogue.show(act4Config.title, '夜风轻拂观星旧台，轻触画面中泛起星光微芒的物件，点亮沉睡的星轨吧。', 6200);
        }
        return;
      }
      if (chapter.progressId === 'act3') {
        await act3Scene.preload();
        if (resume && savedAct3) {
          act3Puzzle.restore(savedAct3.puzzle);
        } else {
          act3Puzzle.restore(new Act3PuzzleEngine().serialize());
        }
        const startRoom = resume && savedAct3 ? savedAct3.room : 'hall';
        act3Scene.setRoom(startRoom, true);
        await setPhase('act3_scene');
        saveAct3();
        if (!resume) {
          dialogue.show(act3Config.title, '轻触画面中泛起暖金微光的物件，倾听暮云车站留下的故事。', 6000);
        }
        return;
      }
      if (chapter.progressId === 'act2') {
        await act2Scene.preload();
        act2Scene.restore(savedAct2, resume);
        await setPhase(resume && savedAct2?.location === 'indoor' ? 'act2_indoor' : 'act2_outdoor');
        saveAct2();
        if (!resume) {
          dialogue.show(
            act2Config.title,
            isTouchDevice()
              ? '轻触雨巷石板慢慢走，点击泛起微光的物件即可互动。'
              : '点雨巷石板或用方向键慢慢走，靠近交互点后按 E。',
            5200,
          );
        }
        return;
      }
      if (saved) puzzleEngine.restore(saved.puzzle);
      skylarkKeepsakeShown = journalStore.getEntry(act1Config.puzzle.featherCollection.rewardJournalEntryId)?.unlocked ?? false;
      const location = resume && saved ? saved.location : 'act1_outdoor';
      await preloadPhase(location);
      act1Scene.restoreCheckpoint(resume && saved ? saved.player : initialCheckpoint);
      await setPhase(location);
      saveAct1();
      if (!resume) {
        dialogue.show(
          act1Config.title,
          isTouchDevice()
            ? '轻触地面漫步，按住天空空白处拖拽远眺，轻触发光处即可互动。'
            : '点击地面或按 W / A / S / D 键漫步，按住天空空白处拖拽远眺，按 L 键举起风灯。',
          6500,
        );
      }
    }

    if (resume) {
      try {
        await fadeChapter(enterGame);
      } finally {
        changingChapter = false;
      }
      return;
    }

    audio.playWindChime();
    await setPhase('prologue');
    void preloadPhase(
      chapter.progressId === 'finale'
        ? 'act5_scene'
        : chapter.progressId === 'act4'
          ? 'act4_scene'
          : chapter.progressId === 'act3'
            ? 'act3_scene'
            : chapter.progressId === 'act2'
              ? 'act2_outdoor'
              : 'act1_outdoor',
    );
    prologueOverlay.show({
      chapterLabel: chapter.label,
      title: chapter.title,
      lines: chapter.prologue,
      footerHint: '轻触任意处翻开扉页',
    }, () => {
      audio.playPageFlip();
      void enterGame().finally(() => { changingChapter = false; });
    });
  }

  async function returnHome(selection?: string): Promise<void> {
    if (changingChapter || currentPhase === 'title' || currentPhase === 'prologue') return;
    changingChapter = true;
    try {
      saveAct1();
      saveAct2();
      saveAct3();
      saveAct4();
      saveAct5();
      phaseRequest++;
      audio.playPageFlip();
      dialogue.hide();
      journalUI.close();
      act2PuzzlePanel.close();
      act3PuzzlePanel.close();
      act4PuzzlePanel.close();
      act5PuzzlePanel.close();
      finaleEpilogue.hide();
      trainBirthdayNote.close();
      keepsakeOverlay.close();
      act1Scene.setInputEnabled(false);
      act2Scene.hide();
      act3Scene.hide();
      act4Scene.hide();
      act5Scene.hide();
      if (selection) titleOverlay.selectChapter(selection);
      await fadeChapter(() => setPhase('title'));
    } finally {
      changingChapter = false;
    }
  }

  async function setPhase(next: ScenePhase): Promise<void> {
    const request = ++phaseRequest;
    const loading = preloadPhase(next);
    if (loading) await loading;
    if (request !== phaseRequest) return;

    currentPhase = next;
    if (next === 'act1_indoor' || next === 'act1_outdoor') act1Location = next;
    const secondIndoors = next === 'act2_indoor';
    const secondInGame = secondIndoors || next === 'act2_outdoor';
    const thirdInGame = next === 'act3_scene';
    const fourthInGame = next === 'act4_scene';
    const fifthInGame = next === 'act5_scene';
    const darkHudScene = secondIndoors || next.startsWith('act4_');
    if (hudRoot) {
      hudRoot.dataset.hudTheme = darkHudScene ? 'dark' : 'light';
      hudRoot.classList.toggle('hud-prologue-hidden', next === 'prologue');
    }
    audio.setIndoorMode(
      next === 'act1_indoor'
      || secondIndoors
      || (thirdInGame && act3Scene.room !== 'platform')
      || (fourthInGame && act4Scene.room === 'study')
      || (fifthInGame && act5Scene.room === 'greenhouse'),
    );
    audio.setRainAmbience(secondInGame);
    if (secondInGame) audio.setRainIntensity(act2Puzzle.act2Solved ? .28 : 1);

    act1Scene.container.visible = next === 'act1_outdoor' || next === 'postcard';
    act1IndoorScene.container.visible = next === 'act1_indoor';
    act1PuzzleOverlay.container.visible = next === 'act1_puzzle';
    act2Scene.visible = secondInGame || next === 'act2_postcard';
    if (act2Scene.visible) act2Scene.present(secondIndoors ? 'indoor' : 'outdoor', secondInGame);
    else act2Scene.hide();

    if (thirdInGame || next === 'act3_postcard') {
      act3Scene.present(act3Scene.room, thirdInGame);
      if (next === 'act3_postcard') act3Scene.visible = true;
    } else {
      act3Scene.hide();
    }

    if (fourthInGame || next === 'act4_postcard') {
      act4Scene.present(act4Scene.room, fourthInGame);
      if (next === 'act4_postcard') act4Scene.visible = true;
    } else {
      act4Scene.hide();
    }

    if (fifthInGame || next === 'act5_postcard') {
      act5Scene.present(act5Scene.room, fifthInGame);
      if (next === 'act5_postcard') act5Scene.visible = true;
    } else {
      act5Scene.hide();
    }

    act1Scene.setInputEnabled(next === 'act1_outdoor');
    homeButton.hidden =
      next !== 'act1_outdoor' &&
      next !== 'act1_indoor' &&
      !secondInGame &&
      !thirdInGame &&
      !fourthInGame &&
      !fifthInGame;

    if (next === 'title') {
      titleOverlay.show();
      hintHud.hide();
    } else {
      titleOverlay.hide();
    }

    if (
      next === 'act1_outdoor' ||
      next === 'act1_indoor' ||
      next === 'act1_puzzle' ||
      secondInGame ||
      thirdInGame ||
      fourthInGame ||
      fifthInGame
    ) {
      hintHud.show();
    } else {
      hintHud.hide();
    }

    if (next === 'act1_puzzle') {
      act1PuzzleOverlay.syncFromEngine();
    }

    if (next === 'postcard') {
      postcardOverlay.show(act1Config.id);
    } else {
      postcardOverlay.hide();
    }
    if (next === 'act2_postcard') act2Postcard.show();
    else act2Postcard.hide();
    if (next === 'act3_postcard') act3Postcard.show();
    else act3Postcard.hide();
    if (next === 'act4_postcard') act4Postcard.show();
    else act4Postcard.hide();
    if (next === 'act5_postcard') finalePostcard.show('finale');
    else finalePostcard.hide();
    if (next !== 'act5_epilogue') finaleEpilogue.hide();
  }

  let gramophoneIndex = 0;
  let telescopeIndex = 0;

  function openAct5Keepsake(id: string): void {
    const keepsake = act5Config.keepsakes.find(item => item.id === id);
    if (!keepsake) return;
    act5Journal.unlockEntry(keepsake.journalEntryId);
    journalUI.refreshIfOpen();
    dialogue.hide();
    keepsakeOverlay.show(keepsake);
    saveAct5();
  }

  function collectAct5Petal(petalId: Act5PetalId, fallbackTitle: string, fallbackBody: string): void {
    const res = act5Puzzle.collectPetal(petalId);
    saveAct5();
    if (res.added && res.allCollected) {
      audio.playChimeChord();
      openAct5Keepsake('finale_keepsake_04');
      return;
    }
    dialogue.show(fallbackTitle, fallbackBody, 6800);
  }

  function handleAct5Interact(id: Act5HotspotId): void {
    audio.unlock();
    switch (id) {
      case 'wind_chimes_arch':
        act5PuzzlePanel.open('wind_chimes');
        break;

      case 'mint_postbox':
        audio.playPageFlip();
        act5Puzzle.collectPetal('gold_petal');
        openAct5Keepsake('finale_keepsake_03');
        if (act5Puzzle.collectedPetals.length === 3) {
          act5Journal.unlockEntry('act5_memory_petals');
          journalUI.refreshIfOpen();
        }
        break;

      case 'dock_dandelion':
        audio.playWindChime();
        act5Scene.spawnDandelionBurst(0.88, 0.86, 22);
        dialogue.show('露水蒲公英', '沾着晨露的绒毛随风飘向云海，仿佛把最初那座草坡的春天带到了归屿。', 5800);
        break;

      case 'to_meadow':
        if (!act5Puzzle.hasPetalKey) {
          audio.playChimeNote(0, 1);
          dialogue.show('晨雾花径', '晨雾还轻轻遮着花径，先听听拱门上五串琉璃风铃的声音吧。', 5800);
          return;
        }
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act5Scene.setRoom('meadow');
        saveAct5();
        break;

      case 'to_dock_from_meadow':
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act5Scene.setRoom('dock');
        saveAct5();
        break;

      case 'meadow_pinwheels': {
        audio.playPinwheelWhoosh();
        const burst = act5Scene.spinPinwheels(true);
        if (burst) {
          audio.playChimeNote(4, 2);
          dialogue.show('晨风小纸风车', '纸风车飞快转成了一圈温柔的虹色，甩出一串闪亮的金色晨露光点！', 5500);
        } else {
          dialogue.show('晨风小纸风车', '小纸风车乘着破晓微风轻快地转了起来，连续轻拨试试看吧。', 4800);
        }
        break;
      }

      case 'meadow_dandelion':
        audio.playWindChime();
        act5Scene.spawnDandelionBurst(0.34, 0.78, 22);
        dialogue.show('破晓花海', '轻风拂过野花小径，绒白蒲公英顺着朝阳的方向慢慢散开。', 5200);
        break;

      case 'meadow_butterfly':
        audio.playCelestaNote(5);
        act5Scene.flutterButterfly();
        dialogue.show('绣球花小蝴蝶', '停在蓝紫色绣球花上的小蝴蝶轻盈起飞，在晨光里绕了一圈又悄悄落回花瓣上。', 5600);
        break;

      case 'to_greenhouse':
        audio.playGlassChime();
        dialogue.hide();
        audio.setIndoorMode(true);
        act5Scene.setRoom('greenhouse');
        saveAct5();
        break;

      case 'to_pavilion_from_meadow':
        if (!act5Puzzle.hasDawnPrismCore) {
          dialogue.show('山顶小路', '山顶钟亭的方向还藏在薄雾里，先去右侧的记忆温室花房看看吧。', 5600);
          return;
        }
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act5Scene.setRoom('pavilion');
        saveAct5();
        break;

      case 'stained_glass':
        act5PuzzlePanel.open('stained_glass');
        break;

      case 'muyue_moons':
        // 镜三氛围轻交互：四月连珠琉璃挂饰（4 枚小月亮依次亮起 + 4 声空灵钢片琴音 + 月白星尘）
        act5Scene.triggerMuyueMoons();
        [1, 3, 4, 6].forEach((step, idx) => {
          window.setTimeout(() => {
            try {
              audio.playCelestaNote(step);
            } catch {
              // ignore
            }
          }, idx * 240);
        });
        dialogue.show('四月连珠 · 琉璃挂饰', act5Config.fanEasterEggs.fourMoons, 5200);
        break;

      case 'flower_bud':
      case 'watering_can': {
        const firstAwaken = !act5Puzzle.isGuiButterflyAwakened;
        if (firstAwaken) {
          try {
            audio.playWateringBloom();
          } catch {
            // ignore
          }
          act5Puzzle.awakenGuiButterfly();
          const petalRes = act5Puzzle.collectPetal('rose_petal');
          saveAct5();
          act5Scene.triggerGuiButterfly(true, () => {
            try {
              audio.playCelestaNote(5);
              window.setTimeout(() => {
                try {
                  audio.playCelestaNote(6);
                } catch {
                  // ignore
                }
              }, 260);
            } catch {
              // ignore
            }
            if (petalRes.added && petalRes.allCollected) {
              openAct5Keepsake('finale_keepsake_04');
            } else {
              dialogue.show('桂露琉璃蝶', act5Config.fanEasterEggs.guiButterfly, 4500);
            }
          });
        } else {
          try {
            audio.playCelestaNote(5);
          } catch {
            // ignore
          }
          act5Scene.triggerGuiButterfly(false);
        }
        break;
      }

      case 'gui_butterfly':
        try {
          audio.playCelestaNote(6);
        } catch {
          // ignore
        }
        act5Scene.triggerGuiButterfly(false);
        break;

      case 'gramophone': {
        const tracks = [
          { name: '第一幕 · 青草微风', play: () => audio.playSpecimen('sound_meadow_wind') },
          { name: '第二幕 · 青瓦听雨', play: () => audio.playSpecimen('act2_sound_roof_rain') },
          { name: '第三幕 · 晚霞汽笛', play: () => audio.playSpecimen('act3_sound_whistle') },
          { name: '第四幕 · 星夜八音盒', play: () => audio.playSpecimen('act4_sound_musicbox') },
          { name: '终幕 · 破晓变奏曲', play: () => audio.playDawnFinaleTheme() },
        ];
        const track = tracks[gramophoneIndex % tracks.length];
        gramophoneIndex += 1;
        track.play();
        dialogue.show('手摇铜喇叭留声机', `黄铜唱针轻轻落下，花房里流淌起「${track.name}」的温柔回响。`, 5800);
        break;
      }

      case 'to_meadow_from_greenhouse':
        audio.playGlassChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act5Scene.setRoom('meadow');
        saveAct5();
        break;

      case 'sundial':
        if (!act5Puzzle.hasDawnPrismCore) {
          audio.playArmillaryClick(false);
          dialogue.show('黄铜时光日晷', '日晷中央空着一枚棱镜凹槽，先去温室花房拼合四季彩窗获取「破晓棱镜芯」吧。', 6200);
          return;
        }
        act5PuzzlePanel.open('sundial_echo');
        break;

      case 'zhibi_sketchbook':
        // ★ 粉丝专属彩蛋：执笔绘山河（水彩光晕 + 纸页沙沙声）
        audio.playPageFlip();
        act5Scene.triggerZhibiSketchbook();
        dialogue.show('石栏水彩速写本', act5Config.fanEasterEggs.zhibi, 7600);
        break;

      case 'pavilion_telescope': {
        audio.playCelestaNote(3);
        const line = act5Config.telescopeLines[telescopeIndex % act5Config.telescopeLines.length];
        telescopeIndex += 1;
        dialogue.show('云海观景望远镜', line, 6400);
        break;
      }

      case 'pavilion_bell':
        audio.playBellToll();
        act5Scene.triggerBellRipple();
        collectAct5Petal(
          'mist_petal',
          '钟亭铜钟与檐下风铃',
          '清越的钟声荡向云海，檐下风铃轻轻一抖，落下第三枚琉璃花瓣《雾蓝瓣》。',
        );
        break;

      case 'wish_ribbon':
        audio.playWindChime();
        act5Puzzle.tieRibbon();
        saveAct5();
        dialogue.show('祈愿金丝带', '你在汉白玉栏杆上系好了一枚金色丝带结，它在破晓的风里轻轻扬起。', 5600);
        break;

      case 'to_meadow_from_pavilion':
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act5Scene.setRoom('meadow');
        saveAct5();
        break;

      case 'dawn_departure':
        // 触发全屏尾声独白演出 → 落款与 9 位鸣谢 → 平滑淡入终幕结算明信片
        audio.playDawnFinaleTheme();
        journalStore.unlockPostcard('finale', Date.now());
        chapterUnlocks.markCompleted('finale');
        saveAct5();
        dialogue.hide();
        void setPhase('act5_epilogue').then(() => {
          finaleEpilogue.play(() => {
            void setPhase('act5_postcard');
          });
        });
        break;
    }
  }

  let meteorIndex = 0;
  let moonPhaseIndex = 0;

  function openAct4Keepsake(id: string): void {
    const keepsake = act4Config.keepsakes.find(item => item.id === id);
    if (!keepsake) return;
    act4Journal.unlockEntry(keepsake.journalEntryId);
    journalUI.refreshIfOpen();
    dialogue.hide();
    keepsakeOverlay.show(keepsake);
    saveAct4();
  }

  function collectAct4Token(tokenId: Act4MoonTokenId, fallbackTitle: string, fallbackBody: string): void {
    const res = act4Puzzle.collectMoonToken(tokenId);
    saveAct4();
    if (res.added && res.allCollected) {
      audio.playCelestaNote(6);
      openAct4Keepsake('star_keepsake_04');
      return;
    }
    dialogue.show(fallbackTitle, fallbackBody, 6800);
  }

  function handleAct4Interact(id: Act4HotspotId): void {
    audio.unlock();
    switch (id) {
      case 'telescope':
        if (!act4Puzzle.isPrismSolved) {
          audio.playCelestaNote(1);
          dialogue.show('复古黄铜望远镜', '镜头正对着茫茫银河，似乎还缺一张清晰的星图指引。去左侧的穹顶观测书房看看吧。', 6200);
          return;
        }
        act4PuzzlePanel.open('telescope_stars');
        break;

      case 'armillary':
        if (!act4Puzzle.isTelescopeSolved) {
          audio.playArmillaryClick(false);
          dialogue.show('大型黄铜浑天仪', '三层刻满星宿符文的黄铜星环安静悬着，先在望远镜中连出三组星宿吧。', 6200);
          return;
        }
        act4PuzzlePanel.open('armillary_rings');
        break;

      case 'stone_table':
        audio.playPageFlip();
        openAct4Keepsake('star_keepsake_01');
        break;

      case 'stone_table_box':
        audio.playCelestaNote(4);
        collectAct4Token(
          'full_moon',
          '石桌旁木箱暗格',
          '暗格里静静躺着一枚温润的黄铜圆片——《满月拓片》（已收入星夜行囊）。',
        );
        break;

      case 'meteor_sky': {
        audio.playMeteorWish();
        act4Scene.triggerMeteor();
        const line = act4Config.meteorLines[meteorIndex % act4Config.meteorLines.length];
        meteorIndex += 1;
        dialogue.show('许愿流星', line, 6200);
        break;
      }

      case 'to_study':
        audio.playPageFlip();
        dialogue.hide();
        audio.setIndoorMode(true);
        act4Scene.setRoom('study');
        saveAct4();
        break;

      case 'to_cloister':
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act4Scene.setRoom('cloister');
        saveAct4();
        break;

      case 'star_pathway':
        audio.playArmillaryResonance();
        journalStore.unlockPostcard('act4', Date.now());
        chapterUnlocks.markCompleted('act4');
        saveAct4();
        dialogue.hide();
        void setPhase('act4_postcard');
        break;

      case 'prism_desk':
        act4PuzzlePanel.open('moonlight_prism');
        break;

      case 'music_box':
        audio.playMusicBoxMelody();
        act4Journal.unlockEntry('act4_sound_musicbox');
        journalUI.refreshIfOpen();
        openAct4Keepsake('star_keepsake_03');
        break;

      case 'celestial_globe':
        audio.playCelestaNote(5);
        act4Scene.triggerGlobeSparkle();
        dialogue.show('复古天球仪', '黄铜天球仪缓缓转动，细碎星屑在深蓝穹顶下轻轻打着旋儿。', 5800);
        break;

      case 'crystal_shelf':
        audio.playCelestaNote(2);
        collectAct4Token(
          'new_moon',
          '水晶棱镜架',
          '棱镜底座旁折着一枚细弯月牙铜片——《新月拓片》，微光在指尖一闪而过。',
        );
        break;

      case 'to_terrace_from_study':
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act4Scene.setRoom('terrace');
        saveAct4();
        break;

      case 'cloister_owl':
        audio.playOwlHoot();
        act4Scene.triggerOwlFlutter();
        collectAct4Token(
          'crescent_moon',
          '廊下小猫头鹰',
          '白羽小猫头鹰歪了歪头，轻轻振翅，石栏缝里滚出一枚《弦月拓片》。',
        );
        break;

      case 'brass_eyepiece_box':
        audio.playPageFlip();
        openAct4Keepsake('star_keepsake_02');
        break;

      case 'moon_dial': {
        audio.playCelestaNote(moonPhaseIndex % 3);
        act4Scene.triggerMoonDialRipple();
        const line = act4Config.moonPhaseLines[moonPhaseIndex % act4Config.moonPhaseLines.length];
        moonPhaseIndex += 1;
        dialogue.show('月相石盘', line, 6000);
        break;
      }

      case 'to_terrace_from_cloister':
        audio.playWindChime();
        dialogue.hide();
        audio.setIndoorMode(false);
        act4Scene.setRoom('terrace');
        saveAct4();
        break;
    }
  }

  let broadcastIndex = 0;

  function openAct3Keepsake(id: string): void {
    const keepsake = act3Config.keepsakes.find(item => item.id === id);
    if (!keepsake) return;
    act3Journal.unlockEntry(keepsake.journalEntryId);
    journalUI.refreshIfOpen();
    dialogue.hide();
    keepsakeOverlay.show(keepsake);
    saveAct3();
  }

  function collectAct3Ticket(ticketId: Act3TicketId, fallbackTitle: string, fallbackBody: string): void {
    const res = act3Puzzle.collectTicket(ticketId);
    saveAct3();
    if (res.added && res.allCollected) {
      audio.playWindChime();
      openAct3Keepsake('dusk_keepsake_04');
      return;
    }
    dialogue.show(fallbackTitle, fallbackBody, 6800);
  }

  function handleAct3Interact(id: Act3HotspotId): void {
    audio.unlock();
    switch (id) {
      case 'departure_board':
        act3PuzzlePanel.open('departure_board');
        break;

      case 'lost_and_found':
        audio.playPageFlip();
        act3Puzzle.readLostFound();
        collectAct3Ticket(
          'dusk_ticket',
          '失物招领木柜',
          '木柜深处夹着半张晚班车旧票根，墨迹写着「18:45 · 晚霞线」；同时拾得隐藏票根《暮色号 · 站台票》。',
        );
        break;

      case 'ticket_punch':
        audio.playTicketPunch();
        openAct3Keepsake('dusk_keepsake_01');
        break;

      case 'brass_speaker': {
        audio.playBroadcastChime();
        const line = act3Config.broadcastLines[broadcastIndex % act3Config.broadcastLines.length];
        broadcastIndex += 1;
        dialogue.show('站台广播', line, 6500);
        break;
      }

      case 'to_platform':
        audio.playWindChime();
        dialogue.hide();
        act3Journal.unlockEntry('act3_sketch_station');
        journalUI.refreshIfOpen();
        audio.setIndoorMode(false);
        act3Scene.setRoom('platform');
        saveAct3();
        break;

      case 'brass_clock':
        act3PuzzlePanel.open('brass_clock');
        break;

      case 'old_suitcase':
        audio.playPageFlip();
        act3Puzzle.collectTicket('breeze_ticket');
        openAct3Keepsake('dusk_keepsake_02');
        if (act3Puzzle.collectedTickets.length === 3) {
          act3Journal.unlockEntry('act3_memory_three_tickets');
          journalUI.refreshIfOpen();
        }
        break;

      case 'paper_plane':
        audio.playWindChime();
        act3Scene.launchPaperPlane();
        dialogue.show('云海纸飞机', '折纸飞机顺着橘粉色的晚风滑进云海深处，像把一封不用寄出的信送给了黄昏。', 6000);
        break;

      case 'to_tower':
        if (!act3Puzzle.isTowerUnlocked) {
          dialogue.show('信号塔旋梯', '塔顶还暗着，先看看月台那座双面黄铜老挂钟吧。', 5500);
          return;
        }
        audio.playPageFlip();
        dialogue.hide();
        audio.setIndoorMode(true);
        act3Scene.setRoom('tower');
        saveAct3();
        break;

      case 'to_hall':
        audio.playPageFlip();
        dialogue.hide();
        audio.setIndoorMode(true);
        act3Scene.setRoom('hall');
        saveAct3();
        break;

      case 'board_train':
        audio.playTrainWhistle();
        dialogue.hide();
        audio.setIndoorMode(true);
        act3Scene.setRoom('carriage');
        saveAct3();
        dialogue.show('晚班云轨车厢', '丝绒座椅暖融融的，窗外正是云海最温柔的一刻。', 5500);
        break;

      case 'track_map':
        audio.playPageFlip();
        act3Puzzle.readTrackMap();
        collectAct3Ticket(
          'starlight_ticket',
          '云轨线路图',
          '手绘线路图上用三颗星标标出了晚霞线道岔顺序：蓝 → 金 → 绿；图角还别着《星光号 · 夜班票》。',
        );
        break;

      case 'track_levers':
        act3PuzzlePanel.open('track_levers');
        break;

      case 'telegraph':
        audio.playMorseBeep();
        act3Scene.pulseTelegraph();
        dialogue.show('黄铜发报机', '清脆的「嘀—嗒—」声传向远方，云海尽头似乎也有一颗微弱星光轻轻闪了两下。', 5800);
        break;

      case 'to_platform_from_tower':
        audio.playPageFlip();
        dialogue.hide();
        audio.setIndoorMode(false);
        act3Scene.setRoom('platform');
        saveAct3();
        break;

      case 'sunset_sketchbook':
        audio.playPageFlip();
        openAct3Keepsake('dusk_keepsake_03');
        break;

      case 'hot_cocoa':
        audio.playTeaSimmer();
        act3Scene.boostCocoaSteam();
        dialogue.show('热可可', '瓷杯温热，白气顺着夕阳的光柱慢慢升起。慢下来，其实也来得及。', 5800);
        break;

      case 'birthday_picture':
        audio.playPageFlip();
        dialogue.hide();
        trainBirthdayNote.open();
        break;

      case 'depart_window':
        audio.playTrainWhistle();
        journalStore.unlockPostcard('act3', Date.now());
        chapterUnlocks.markCompleted('act3');
        saveAct3();
        dialogue.hide();
        void setPhase('act3_postcard');
        break;
    }
  }

  function openAct2Keepsake(id: string): void {
    const keepsake = act2Config.keepsakes.find(item => item.id === id);
    if (!keepsake) return;
    act2Journal.unlockEntry(keepsake.journalEntryId);
    journalUI.refreshIfOpen();
    dialogue.hide();
    keepsakeOverlay.show(keepsake);
  }

  function handleAct2Interact(item: Act2Interaction): void {
    audio.unlock();
    if ('requires' in item && !act2Puzzle.act2Solved) {
      dialogue.show('临雨渡口', '小舟还在等雨收，先去看看书屋里的雨窗和旧书架吧。');
      return;
    }
    if (item.journalEntryId) {
      act2Journal.unlockEntry(item.journalEntryId);
      journalUI.refreshIfOpen();
    }
    if ('destinationId' in item) {
      audio.playGlassChime();
      dialogue.hide();
      void setPhase(item.destinationId === 'bookshop' ? 'act2_indoor' : 'act2_outdoor').then(saveAct2);
      return;
    }
    if (item.id === 'fogged_window') {
      act2PuzzlePanel.open('window');
      return;
    }
    if (item.id === 'old_shelf') {
      if (!act2Puzzle.clue) {
        dialogue.show('旧书归位', '书脊印着四种小记号。雨窗上也有些印子，先擦一擦看看吧。');
        return;
      }
      audio.playBookFlip();
      act2PuzzlePanel.open('books');
      return;
    }
    if (item.id === 'paper_boat') {
      journalStore.unlockPostcard('act2', Date.now());
      chapterUnlocks.markCompleted('act2');
      saveAct2();
      audio.playGlassChime();
      dialogue.hide();
      void setPhase('act2_postcard');
      return;
    }
    if (item.bookmarkId) {
      const added = act2Puzzle.collectBookmark(item.bookmarkId as Act2BookmarkId);
      if (!added) return;
      audio.playBookFlip();
      const { bookmarks } = act2Puzzle.serialize();
      if (bookmarks.length === act2Config.hiddenBookmarks.length) openAct2Keepsake(act2Config.puzzle.bookmarkRewardId);
      else dialogue.show(item.label, `${item.dialogue}（${bookmarks.length} / ${act2Config.hiddenBookmarks.length}）`);
    } else if (item.keepsakeId) {
      act2Puzzle.collectKeepsake(item.keepsakeId as Act2KeepsakeId);
      if (item.id === 'tea_stove') audio.playTeaSimmer();
      else audio.playBookFlip();
      openAct2Keepsake(item.keepsakeId);
    } else if (item.dialogue) {
      if (item.id === 'eaves_cat') {
        audio.playCatPurr();
        act2Scene.petCat();
      } else if (item.id === 'wet_tiles') audio.playSpecimen('act2_sound_roof_rain');
      dialogue.show(item.label, item.dialogue);
    }
    saveAct2();
  }

  function handleAct1Interact(item: InteractableItem): void {
    switch (item.id) {
      case 'dandelion':
        act1Scene.triggerInspectPose(1.6);
        act1Scene.spawnDandelionBurst();
        audio.playWindChime();
        journalStore.unlockEntry('sound_meadow_wind');
        collectFeatherWithReward('feather_dandelion');
        journalUI.refreshIfOpen();
        if (!keepsakeOverlay.visible) {
          dialogue.show('白绒蒲公英', getInteractionDialogue('dandelion', ''));
        }
        break;

      case 'skylark': {
        act1Scene.triggerInspectPose(1.6);
        audio.playSkylarkChirp();
        journalStore.unlockEntry('sound_skylark');
        collectFeatherWithReward('feather_skylark');
        journalUI.refreshIfOpen();

        const totalFeathers = act1Config.puzzle.featherCollection.items.length;
        if (puzzleEngine.state.collectedFeatherIds.length >= totalFeathers) {
          skylarkKeepsakeShown = true;
          openKeepsakeById('keepsake_04');
        } else if (!keepsakeOverlay.visible) {
          dialogue.show('草坡小云雀', getInteractionDialogue('skylark', ''));
        }
        break;
      }

      case 'bench':
        act1Scene.sitOnBench();
        dialogue.show('旧木长椅', getInteractionDialogue('bench', ''), 6000);
        break;

      case 'postbox':
        act1Scene.triggerInspectPose(1.5);
        audio.playPageFlip();
        openKeepsakeById('keepsake_01');
        break;

      case 'postbox_door':
        audio.playWindChime();
        journalStore.unlockEntry('sketch_postbox');
        journalUI.refreshIfOpen();
        dialogue.hide();
        void setPhase('act1_indoor');
        break;

      case 'stele':
      case 'signpost_1':
      case 'signpost_2':
        dialogue.hide();
        void setPhase('act1_puzzle');
        break;

      case 'broken_bridge':
        journalStore.unlockEntry('sketch_broken_bridge');
        journalUI.refreshIfOpen();
        if (puzzleEngine.state.cloudBridgeAppeared) {
          audio.playBridgeResonance();
          chapterUnlocks.markCompleted('act1');
          dialogue.hide();
          void setPhase('postcard');
        } else {
          dialogue.show('断桥云岸', getInteractionDialogue('broken_bridge', ''));
        }
        break;
    }
  }

  // 5. 定高 1080px 变宽自适应与 CameraController 同步
  const syncViewport = (): void => {
    const cssWidth = canvasLayer.clientWidth || window.innerWidth;
    const cssHeight = canvasLayer.clientHeight || window.innerHeight;
    viewport = computeViewportState(cssWidth, cssHeight);

    app.renderer.resize(cssWidth, cssHeight);
    worldRoot.scale.set(viewport.scale);

    camera.setViewportWidth(viewport.logicalWidth);
    act1Scene.resize(viewport.logicalWidth, viewport.scale);
    act1IndoorScene.resize(viewport.logicalWidth);
    act1PuzzleOverlay.resize(viewport.logicalWidth, viewport.scale);
    act2Scene.resize(viewport.logicalWidth, viewport.scale);
    act3Scene.resize(viewport.logicalWidth, viewport.scale);
    act4Scene.resize(viewport.logicalWidth, viewport.scale);
    act5Scene.resize(viewport.logicalWidth, viewport.scale);

    if (viewportHud) {
      viewportHud.textContent = `逻辑分辨率 (${viewport.logicalWidth}x${viewport.logicalHeight})`;
    }
  };

  syncViewport();
  window.addEventListener('resize', syncViewport);

  // 6. 键盘输入绑定
  window.addEventListener('keydown', event => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;

    if (event.code === 'Escape') {
      if (changingChapter) return;
      if (keepsakeOverlay.visible) {
        keepsakeOverlay.close();
        return;
      }
      if (act2PuzzlePanel.visible) {
        act2PuzzlePanel.close();
        return;
      }
      if (act3PuzzlePanel.visible) {
        act3PuzzlePanel.close();
        return;
      }
      if (act4PuzzlePanel.visible) {
        act4PuzzlePanel.close();
        return;
      }
      if (act5PuzzlePanel.visible) {
        act5PuzzlePanel.close();
        return;
      }
      if (finaleEpilogue.visible) {
        finaleEpilogue.hide();
        void setPhase('act5_postcard');
        return;
      }
      if (trainBirthdayNote.visible) {
        trainBirthdayNote.close();
        return;
      }
      if (finalePostcard.visible) {
        finalePostcard.hide();
        if (currentPhase === 'title') postcardAlbum.open(true);
        else if (currentPhase === 'act5_postcard') void setPhase('act5_scene');
        return;
      }
      if (act4Postcard.visible) {
        act4Postcard.hide();
        if (currentPhase === 'title') postcardAlbum.open();
        else if (currentPhase === 'act4_postcard') void setPhase('act4_scene');
        return;
      }
      if (act3Postcard.visible) {
        act3Postcard.hide();
        if (currentPhase === 'title') postcardAlbum.open();
        else if (currentPhase === 'act3_postcard') void setPhase('act3_scene');
        return;
      }
      if (act2Postcard.visible) {
        act2Postcard.hide();
        if (currentPhase === 'title') postcardAlbum.open();
        else if (currentPhase === 'act2_postcard') void setPhase('act2_outdoor');
        return;
      }
      if (postcardOverlay.visible) {
        postcardOverlay.hide();
        if (currentPhase === 'title') postcardAlbum.open();
        else if (currentPhase === 'postcard') void setPhase('act1_outdoor');
        return;
      }
      if (postcardAlbum.visible) {
        postcardAlbum.close();
        return;
      }
      journalUI.close();
      dialogue.hide();
      if (currentPhase === 'act2_indoor') {
        audio.playGlassChime();
        void setPhase('act2_outdoor').then(saveAct2);
        return;
      }
      if (currentPhase === 'act1_puzzle' || currentPhase === 'act1_indoor') {
        void setPhase('act1_outdoor');
      }
      return;
    }

    if (currentPhase === 'act5_scene' && act5Scene.keyDown(event.code)) {
      audio.unlock();
      event.preventDefault();
    }
    if (currentPhase === 'act4_scene' && act4Scene.keyDown(event.code)) {
      audio.unlock();
      event.preventDefault();
    }
    if (currentPhase === 'act2_outdoor' && act2Scene.keyDown(event.code)) event.preventDefault();
    if (currentPhase === 'act1_outdoor' && !changingChapter && !keepsakeOverlay.visible) {
      audio.unlock();
      act1Scene.handleKeyDown(event.code);
    }
  });

  window.addEventListener('keyup', event => {
    act1Scene.handleKeyUp(event.code);
    act2Scene.keyUp(event.code);
    act4Scene.keyUp(event.code);
    act5Scene.keyUp(event.code);
  });
  window.addEventListener('pagehide', saveAct1);
  window.addEventListener('pagehide', saveAct2);
  window.addEventListener('pagehide', saveAct3);
  window.addEventListener('pagehide', saveAct4);
  window.addEventListener('pagehide', saveAct5);
  window.addEventListener('blur', () => {
    act2Scene.stopInput();
    act4Scene.stopInput();
    act5Scene.stopInput();
  });

  // 切后台 / 切标签页自动静音，回前台恢复音频
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspendForBackground();
    else audio.resumeFromBackground();
  });

  // Android 切后台静音 + 返回键/手势适配：优先关闭弹窗/手账/明信片，其次回主页，主页连按两次退出
  let lastBackPressAt = 0;
  void import('@capacitor/app')
    .then(({ App: CapApp }) => {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) audio.resumeFromBackground();
        else audio.suspendForBackground();
      });
      void CapApp.addListener('backButton', () => {
        if (changingChapter) return;
        if (
          keepsakeOverlay.visible ||
          act2PuzzlePanel.visible ||
          act3PuzzlePanel.visible ||
          act4PuzzlePanel.visible ||
          act5PuzzlePanel.visible ||
          finaleEpilogue.visible ||
          trainBirthdayNote.visible ||
          finalePostcard.visible ||
          act4Postcard.visible ||
          act3Postcard.visible ||
          act2Postcard.visible ||
          postcardOverlay.visible ||
          postcardAlbum.visible ||
          journalUI.visible
        ) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
          return;
        }
        if (currentPhase !== 'title' && currentPhase !== 'prologue') {
          void returnHome();
          return;
        }
        const now = Date.now();
        if (now - lastBackPressAt < 2200) {
          void CapApp.exitApp();
        } else {
          lastBackPressAt = now;
          dialogue.show('微光拾遗', '再按一次返回键退出旅程', 2200);
        }
      });
    })
    .catch(() => {
      // 非 Capacitor 环境（Web / Electron）静默跳过
    });

  // 7. 主渲染循环
  app.ticker.add(ticker => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.1);
    if (act1Scene.container.visible) {
      act1Scene.update(dt);
    }
    if (act1IndoorScene.container.visible) {
      act1IndoorScene.update(dt);
    }
    if (act1PuzzleOverlay.container.visible) {
      act1PuzzleOverlay.update(dt);
    }
    if (act2Scene.visible) act2Scene.update(dt);
    if (act3Scene.visible) act3Scene.update(dt);
    if (act4Scene.visible) act4Scene.update(dt);
    if (act5Scene.visible) act5Scene.update(dt);
  });

  await setPhase('title');
}

void bootstrap();

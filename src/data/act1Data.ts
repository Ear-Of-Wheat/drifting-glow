import type { InteractableItem, JournalEntry, SignpostId } from '../core/types';

export const ACT1_WORLD_WIDTH = 4800;
export const LOGICAL_HEIGHT = 1080;
export const GROUND_Y = 825;

export const PROLOGUE_DATA = {
  chapterLabel: '第一幕 · 序诗',
  title: '青草旧驿',
  lines: [
    '风把昨夜的星尘吹落进草尖，',
    '旧驿站的风铃轻轻摇晃着，',
    '麦穗提亮手里的麦苞风灯，',
    '在尚未醒来的云海边，拾起遗落的一缕微光。',
  ],
  footerHint: '轻触任意处翻开扉页',
} as const;

export const ACT2_PREVIEW_POEM = {
  chapterLabel: '第二幕 · 预告',
  title: '雨檐书屋',
  lines: [
    '云桥彼端飘来细密的松针雨，',
    '檐下的铜铃与旧书页一起轻轻呼吸。',
    '下一段旅途正在水彩纸上缓缓晕开……',
  ],
  footerHint: '点击返回青草旧驿继续漫步',
} as const;

export const INITIAL_JOURNAL_ENTRIES: readonly JournalEntry[] = [
  // 风物素描 (sketch)
  {
    id: 'sketch_dandelion',
    type: 'sketch',
    title: '白绒蒲公英',
    description: '生在旧驿石阶旁的蒲公英，风一吹便化作数十颗微小灯火，飘向云海深处。',
    unlocked: false,
  },
  {
    id: 'sketch_postbox',
    type: 'sketch',
    title: '青草旧邮亭',
    description: '漆面微剥的木质邮亭，屋檐下挂着一枚铜风铃。虽然已久无云轨停靠，桌上仍留着温热的墨迹。',
    unlocked: false,
  },
  {
    id: 'sketch_stele',
    type: 'sketch',
    title: '星纹风向石碑',
    description: '立于断桥前的青灰石碑。唯有举起麦苞风灯贴近石面，隐没其中的金色风向星纹才会缓缓浮现。',
    unlocked: false,
  },
  {
    id: 'sketch_cloud_bridge',
    type: 'sketch',
    title: '微光云桥',
    description: '当三座路牌顺应风向归位，散落的微光会凝结成一条柔软的金色云桥，连接下一座浮屿。',
    unlocked: false,
  },

  // 记忆残页 (memory)
  {
    id: 'memory_wind_log',
    type: 'memory',
    title: '《旧驿风向日志》',
    description: '“十月微晴。断桥前石碑遇暖光而显纹。谨记风向：一牌向北迎晨露，二牌向东候云轨，三牌向南送晚风。”',
    unlocked: false,
  },
  {
    id: 'memory_ticket',
    type: 'memory',
    title: '泛黄云轨车票',
    description: '钉在邮亭软木板上的旧车票，印着“青草旧驿 → 雨檐书屋”。背面用铅笔写着：“别忘了把灯举高一点。”',
    unlocked: false,
  },
  {
    id: 'memory_bench_note',
    type: 'memory',
    title: '长椅上的小憩',
    description: '坐在旧木长椅上听风掠过麦浪。原来不急着赶路的时候，云朵的形状也会变得格外清晰。',
    unlocked: false,
  },

  // 声音标本 (sound)
  {
    id: 'sound_meadow_wind',
    type: 'sound',
    title: '青草微风',
    description: '拂过浮屿草坡的温柔气流声，夹杂着远处云海翻涌的低语。',
    unlocked: true,
  },
  {
    id: 'sound_skylark',
    type: 'sound',
    title: '小云雀的清啼',
    description: '落在木栅栏上的小云雀轻快地哼了两声，抖落一片带着阳光味道的绒羽。',
    unlocked: false,
  },
  {
    id: 'sound_chime',
    type: 'sound',
    title: '邮亭铜风铃',
    description: '推开邮亭木门时檐下铜铃发出的清脆回响，像一串掉进茶杯里的星光。',
    unlocked: false,
  },
  {
    id: 'sound_bridge_chord',
    type: 'sound',
    title: '云桥共鸣和弦',
    description: '三座路牌同时归位时响起的悠远和声，微光沿着断崖铺成归途。',
    unlocked: false,
  },
];

export function createAct1Interactables(): InteractableItem[] {
  return [
    {
      id: 'dandelion',
      type: 'healing',
      position: { x: 560, y: GROUND_Y - 30 },
      triggerRadius: 130,
      triggered: false,
      label: '吹散蒲公英',
    },
    {
      id: 'skylark',
      type: 'collectible',
      position: { x: 1180, y: GROUND_Y - 75 },
      triggerRadius: 135,
      triggered: false,
      label: '聆听小云雀',
    },
    {
      id: 'bench',
      type: 'healing',
      position: { x: 1760, y: GROUND_Y - 45 },
      triggerRadius: 140,
      triggered: false,
      label: '在旧长椅小憩',
    },
    {
      id: 'postbox_door',
      type: 'door',
      position: { x: 2420, y: GROUND_Y - 95 },
      triggerRadius: 145,
      triggered: false,
      label: '进入青草邮亭',
    },
    {
      id: 'stele',
      type: 'puzzle',
      position: { x: 3180, y: GROUND_Y - 95 },
      triggerRadius: 150,
      triggered: false,
      label: '端详风向石碑',
    },
    {
      id: 'signpost_1',
      type: 'puzzle',
      position: { x: 3540, y: GROUND_Y - 88 },
      triggerRadius: 120,
      triggered: false,
      label: '查看一号路牌',
    },
    {
      id: 'signpost_2',
      type: 'puzzle',
      position: { x: 3780, y: GROUND_Y - 88 },
      triggerRadius: 120,
      triggered: false,
      label: '查看二号路牌',
    },
    {
      id: 'signpost_3',
      type: 'puzzle',
      position: { x: 4020, y: GROUND_Y - 88 },
      triggerRadius: 120,
      triggered: false,
      label: '查看三号路牌',
    },
    {
      id: 'broken_bridge',
      type: 'door',
      position: { x: 4440, y: GROUND_Y - 55 },
      triggerRadius: 165,
      triggered: false,
      label: '凝望断桥云海',
    },
  ];
}

export const SIGNPOST_META: Record<
  SignpostId,
  { roman: string; title: string; targetLabel: string }
> = {
  signpost_1: { roman: 'Ⅰ', title: '一号路牌', targetLabel: '北 · 0°' },
  signpost_2: { roman: 'Ⅱ', title: '二号路牌', targetLabel: '东 · 90°' },
  signpost_3: { roman: 'Ⅲ', title: '三号路牌', targetLabel: '南 · 180°' },
};

export function formatAngleDirection(angle: number): string {
  const norm = ((Math.round(angle) % 360) + 360) % 360;
  if (norm === 0) return '北 · 0°';
  if (norm === 90) return '东 · 90°';
  if (norm === 180) return '南 · 180°';
  if (norm === 270) return '西 · 270°';
  return `${norm}°`;
}

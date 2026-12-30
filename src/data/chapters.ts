import act1 from './act1.json';
import act2 from './act2.json';
import act3 from './act3.json';
import act4 from './act4.json';
import act5 from './act5.json';

export type ChapterTheme = 'light' | 'dark';

interface ChapterCover {
  id: string;
  label: string;
  title: string;
  english: string;
  cover: string;
  focus: string;
  theme: ChapterTheme;
  lockedHint?: string;
  prerequisiteText?: string;
  capsuleTone?: 'dark' | 'light';
}

export type Chapter = ChapterCover & (
  | { status: 'open'; progressId: 'act1' | 'act2' | 'act3' | 'act4' | 'finale'; startLabel: string; prologue: readonly string[] }
  | { status: 'preparing'; hint: string }
);

const TITLE_COVER = './assets/scenes/title_bg.jpg';
const ACT1_COVER = './assets/scenes/act1/act1_cover.jpg';
const ACT3_COVER = './assets/scenes/act3/act3_cover.jpg';
const ACT4_COVER = './assets/scenes/act4/act4_cover.jpg';
const FINALE_COVER = './assets/scenes/finale/finale_cover.jpg';

export const chapters: readonly Chapter[] = [
  {
    id: 'prologue', label: '序 · 启程', title: '微光拾遗', english: 'DRIFTING GLOW',
    cover: TITLE_COVER, focus: '50% 52%', theme: 'light', status: 'open', progressId: 'act1', startLabel: '踏上归途',
    prologue: [
      '风把一盏小灯送到云岸。麦穗提起它，等灯芯慢慢亮起来。',
      '远处，一座浮屿刚从晨雾里靠岸。屋檐下还挂着昨夜的露水。',
      '今天就从那里走起吧。一路遇见的东西，带得走的便夹进手账。',
    ],
  },
  {
    id: 'act1', label: '第一幕 · 青草旧驿', title: '青草旧驿', english: 'ACT I · GREEN GRASS POST',
    cover: ACT1_COVER, focus: '50% 50%', theme: 'light', status: 'open', progressId: 'act1', startLabel: '进入本幕',
    prologue: act1.prologue,
  },
  {
    id: 'act2', label: act2.title, title: '雨檐书屋', english: 'ACT II · RAIN EAVES BOOKSHOP',
    cover: act2.assets.cover, focus: '50% 50%', theme: 'light', status: 'open', progressId: 'act2', startLabel: '进入本幕',
    lockedHint: '雨声渐近，书屋的檐灯尚未点亮',
    prerequisiteText: '完成第一幕「青草旧驿」后启程',
    capsuleTone: 'dark',
    prologue: act2.prologue,
  },
  {
    id: 'act3', label: act3.title, title: '暮云车站', english: 'ACT III · DUSK CLOUD STATION',
    cover: ACT3_COVER, focus: '50% 48%', theme: 'dark', status: 'open', progressId: 'act3', startLabel: '进入本幕',
    lockedHint: '暮色将近，云轨尚未靠站',
    prerequisiteText: '完成第二幕「雨檐书屋」后启程',
    capsuleTone: 'dark',
    prologue: act3.prologue,
  },
  {
    id: 'act4', label: act4.title, title: '观星旧台', english: 'ACT IV · STARGAZING TERRACE',
    cover: ACT4_COVER, focus: '50% 46%', theme: 'dark', status: 'open', progressId: 'act4', startLabel: '进入本幕',
    lockedHint: '星海未至，旧台仍在静候来人',
    prerequisiteText: '完成第三幕「暮云车站」后启程',
    capsuleTone: 'dark',
    prologue: act4.prologue,
  },
  {
    id: 'finale', label: act5.title, title: '微光归屿', english: 'FINALE · ISLE OF DRIFTING GLOW',
    cover: FINALE_COVER, focus: '50% 50%', theme: 'light', status: 'open', progressId: 'finale', startLabel: '进入终幕',
    lockedHint: '微光终将重逢于云海尽头',
    prerequisiteText: '完成第四幕「观星旧台」后启程',
    capsuleTone: 'light',
    prologue: act5.prologue,
  },
];

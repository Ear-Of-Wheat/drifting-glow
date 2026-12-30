import type { Vec2 } from '../core/types';
import type { Act3RoomId } from '../puzzles/Act3PuzzleEngine';

type Coordinate = readonly [number, number];
type Polygon = readonly Coordinate[];
type Depth = number | readonly [Coordinate, Coordinate];
interface Foreground { shape: Polygon; floor: Depth }
interface Floor {
  perimeter: Polygon;
  blocked: readonly Polygon[];
  foreground: readonly Foreground[];
}

const BENCH_DEPTH = [[.15,.836],[.299,.769]] as const;

export function isAct3ForegroundInFront(foreground: Foreground, foot: Vec2): boolean {
  const { floor } = foreground;
  if (typeof floor === 'number') return foot.y < floor;
  const [[left, near], [right, far]] = floor;
  const progress = Math.max(0, Math.min(1, (foot.x - left) / (right - left)));
  return foot.y < near + (far - near) * progress;
}

// The normalized polygons follow the actual watercolor composition of each fixed shot.
export const ACT3_FLOORS: Record<Act3RoomId, Floor> = {
  hall: {
    perimeter: [[.055,.923],[.25,.833],[.351,.765],[.46,.725],[.556,.658],[.596,.626],[.695,.624],
      [.716,.695],[.805,.72],[.912,.779],[.964,.881],[.957,.952],[.064,.952]],
    blocked: [
      [[.586,.765],[.676,.694],[.712,.707],[.696,.805],[.674,.912],[.595,.913]],
      [[.664,.833],[.772,.805],[.794,.892],[.779,.94],[.661,.946]],
      [[.835,.775],[.866,.747],[.966,.817],[.974,.953],[.927,.956]],
    ],
    foreground: [
      { shape: [[.597,.782],[.669,.705],[.679,.623],[.701,.628],[.719,.708],[.7,.806],[.671,.911],[.598,.913]], floor: .906 },
      { shape: [[.681,.806],[.747,.781],[.775,.79],[.789,.838],[.782,.914],[.752,.949],[.688,.956],[.666,.926],[.671,.833]], floor: .944 },
      { shape: [[.904,.659],[.975,.697],[.988,.82],[.972,.972],[.924,.958],[.897,.879],[.858,.81],[.879,.781]], floor: .936 },
    ],
  },
  platform: {
    perimeter: [[.022,.797],[.16,.696],[.325,.664],[.47,.638],[.581,.636],[.592,.672],[.545,.729],
      [.487,.783],[.368,.882],[.252,.968],[.031,.973]],
    blocked: [
      [[.062,.796],[.108,.782],[.135,.833],[.121,.876],[.067,.875]],
      [[.129,.743],[.213,.703],[.303,.694],[.313,.741],[.199,.833],[.144,.844]],
      [[.309,.703],[.338,.697],[.357,.745],[.334,.774],[.309,.755]],
      [[.105,.762],[.151,.737],[.164,.825],[.14,.88],[.112,.884]],
    ],
    foreground: [
      { shape: [[.072,0],[.128,0],[.115,.109],[.106,.257],[.108,.641],[.124,.703],[.124,.816],[.133,.858],[.116,.883],[.061,.884],[.066,.842],[.079,.734],[.083,.352],[.074,.165]], floor: .881 },
      // Backrest, seat, luggage, lantern and ironwork are cut separately so their gaps stay open.
      { shape: [[.125,.619],[.143,.616],[.234,.607],[.258,.596],[.261,.626],[.248,.668],[.166,.691],[.138,.682]], floor: BENCH_DEPTH },
      { shape: [[.143,.713],[.183,.714],[.276,.687],[.302,.689],[.307,.706],[.294,.712],[.19,.754],[.181,.759],[.172,.752],[.145,.743]], floor: BENCH_DEPTH },
      { shape: [[.159,.668],[.164,.656],[.188,.651],[.19,.642],[.199,.643],[.207,.651],[.224,.651],[.231,.661],[.231,.704],[.225,.719],[.201,.727],[.164,.722],[.158,.708]], floor: BENCH_DEPTH },
      { shape: [[.234,.688],[.239,.677],[.235,.651],[.24,.63],[.242,.613],[.247,.595],[.255,.595],[.262,.607],[.265,.626],[.262,.643],[.266,.659],[.263,.68],[.26,.693],[.242,.702]], floor: BENCH_DEPTH },
      { shape: [[.126,.618],[.132,.618],[.14,.663],[.144,.682],[.155,.69],[.179,.689],[.188,.702],[.191,.716],[.187,.728],[.18,.739],[.173,.735],[.18,.723],[.182,.709],[.176,.702],[.15,.701],[.141,.691],[.137,.674]], floor: BENCH_DEPTH },
      { shape: [[.137,.735],[.151,.735],[.148,.762],[.143,.787],[.135,.815],[.128,.819],[.127,.813],[.136,.783]], floor: BENCH_DEPTH },
      { shape: [[.167,.743],[.18,.747],[.18,.764],[.183,.803],[.191,.828],[.194,.832],[.187,.837],[.18,.832],[.176,.809],[.17,.786]], floor: BENCH_DEPTH },
      { shape: [[.141,.777],[.151,.768],[.162,.769],[.173,.784],[.174,.791],[.164,.78],[.153,.778],[.143,.786]], floor: BENCH_DEPTH },
      { shape: [[.25,.72],[.261,.717],[.257,.735],[.252,.755],[.244,.76],[.241,.754],[.247,.74]], floor: BENCH_DEPTH },
      { shape: [[.286,.706],[.297,.704],[.297,.727],[.3,.752],[.306,.765],[.302,.771],[.295,.769],[.292,.754]], floor: BENCH_DEPTH },
      { shape: [[.253,.74],[.265,.722],[.278,.722],[.291,.732],[.293,.742],[.279,.732],[.265,.732],[.255,.747]], floor: BENCH_DEPTH },
      { shape: [[.315,.18],[.342,.175],[.34,.53],[.353,.678],[.36,.735],[.35,.761],[.316,.762],[.313,.694]], floor: .758 },
    ],
  },
  tower: {
    perimeter: [[.074,.947],[.194,.885],[.269,.826],[.302,.73],[.328,.67],[.369,.649],[.648,.642],
      [.713,.691],[.785,.724],[.929,.86],[.957,.956],[.948,.972],[.086,.972]],
    blocked: [
      [[.341,.726],[.396,.671],[.665,.667],[.691,.746],[.664,.931],[.563,.936],[.354,.888]],
      [[.713,.777],[.83,.74],[.918,.807],[.925,.9],[.869,.947],[.717,.925]],
    ],
    foreground: [
      { shape: [[.342,.648],[.403,.60],[.378,.508],[.365,.426],[.37,.406],[.391,.428],[.432,.527],[.433,.569],[.467,.57],[.465,.44],[.479,.413],[.504,.42],[.52,.516],[.533,.52],[.565,.485],[.679,.503],[.674,.674],[.699,.729],[.669,.948],[.587,.95],[.353,.885]], floor: .942 },
      { shape: [[.69,.62],[.726,.624],[.741,.755],[.813,.658],[.84,.636],[.904,.695],[.92,.759],[.866,.817],[.863,.895],[.731,.932],[.709,.901]], floor: .929 },
    ],
  },
  carriage: {
    perimeter: [[.342,.952],[.365,.862],[.38,.755],[.398,.72],[.606,.717],[.639,.782],[.657,.905],[.671,.973],[.343,.975]],
    blocked: [
      [[.392,.751],[.421,.708],[.587,.707],[.61,.769],[.601,.824],[.56,.88],[.436,.899],[.396,.849]],
    ],
    foreground: [
      { shape: [[.391,.714],[.413,.657],[.442,.646],[.549,.645],[.589,.66],[.618,.723],[.604,.773],[.597,.889],[.601,.966],[.585,.972],[.559,.833],[.452,.833],[.444,.956],[.42,.963],[.413,.815],[.397,.774]], floor: .895 },
      { shape: [[.119,.82],[.235,.816],[.259,.839],[.27,.853],[.249,.891],[.242,.962],[.201,.975],[.177,.913],[.124,.883]], floor: .97 },
    ],
  },
};

export const ACT3_WALK_START: Record<Act3RoomId, Vec2> = {
  hall: { x: .535, y: .865 }, platform: { x: .295, y: .885 },
  tower: { x: .298, y: .913 }, carriage: { x: .37, y: .938 },
};

export const ACT3_APPROACH = {
  departure_board: { x: .34, y: .802 }, lost_and_found: { x: .443, y: .76 },
  ticket_punch: { x: .205, y: .881 }, brass_speaker: { x: .876, y: .908 },
  to_platform: { x: .638, y: .659 }, brass_clock: { x: .391, y: .759 },
  old_suitcase: { x: .264, y: .854 }, paper_plane: { x: .49, y: .724 },
  to_tower: { x: .548, y: .675 }, to_hall: { x: .046, y: .914 }, board_train: { x: .501, y: .749 },
  track_map: { x: .279, y: .828 }, track_levers: { x: .509, y: .952 }, telegraph: { x: .255, y: .854 },
  to_platform_from_tower: { x: .9, y: .958 }, sunset_sketchbook: { x: .582, y: .91 },
  hot_cocoa: { x: .413, y: .919 }, depart_window: { x: .514, y: .934 },
} as const satisfies Record<string, Vec2>;

function contains(polygon: Polygon, point: Vec2): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[j];
    if ((ay > point.y) !== (by > point.y) && point.x < ax + (bx - ax) * (point.y - ay) / (by - ay)) {
      inside = !inside;
    }
  }
  return inside;
}

export function canWalkAct3(room: Act3RoomId, point: Vec2): boolean {
  const floor = ACT3_FLOORS[room];
  return contains(floor.perimeter, point) && !floor.blocked.some(polygon => contains(polygon, point));
}

const COLS = 108;
const ROWS = 80;
const X_SCALE = 16 / 9;
const steps = [-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => ({ x, y }))).filter(p => p.x || p.y);
const pointFor = (index: number): Vec2 => ({ x: (index % COLS + .5) / COLS, y: (Math.floor(index / COLS) + .5) / ROWS });
const distance = (a: Vec2, b: Vec2) => Math.hypot((a.x - b.x) * X_SCALE, a.y - b.y);

export function canCrossAct3(room: Act3RoomId, from: Vec2, to: Vec2): boolean {
  const samples = Math.max(1, Math.ceil(distance(from, to) * 550));
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    if (!canWalkAct3(room, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })) return false;
  }
  return true;
}

function nearestNode(room: Act3RoomId, point: Vec2): number | undefined {
  const x = Math.floor(point.x * COLS);
  const y = Math.floor(point.y * ROWS);
  let closest: number | undefined;
  let best = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const col = x + dx;
    const row = y + dy;
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) continue;
    const index = row * COLS + col;
    const node = pointFor(index);
    const cost = distance(point, node);
    if (cost < best && canCrossAct3(room, point, node)) {
      closest = index;
      best = cost;
    }
  }
  return closest;
}

/** Returns an exact destination and as few intermediate waypoints as the floor permits. */
export function findAct3Path(room: Act3RoomId, from: Vec2, to: Vec2): Vec2[] | null {
  if (!canWalkAct3(room, from) || !canWalkAct3(room, to)) return null;
  if (canCrossAct3(room, from, to)) return [to];

  const start = nearestNode(room, from);
  const goal = nearestNode(room, to);
  if (start === undefined || goal === undefined) return null;
  const pending = new Set([start]);
  const previous = new Map<number, number>();
  const costs = new Map([[start, 0]]);
  const priorities = new Map([[start, distance(pointFor(start), to)]]);

  while (pending.size) {
    let current = start;
    let best = Infinity;
    for (const index of pending) {
      const priority = priorities.get(index)!;
      if (priority < best) { current = index; best = priority; }
    }
    pending.delete(current);
    if (current === goal) {
      const raw = [to];
      for (let node = goal; node !== start; node = previous.get(node)!) raw.push(pointFor(node));
      raw.push(pointFor(start));
      raw.reverse();
      const route: Vec2[] = [];
      let origin = from;
      while (raw.length) {
        let furthest = raw.length - 1;
        while (furthest > 0 && !canCrossAct3(room, origin, raw[furthest])) furthest--;
        [origin] = raw.splice(furthest, 1);
        raw.splice(0, furthest);
        route.push(origin);
      }
      return route;
    }

    const col = current % COLS;
    const row = Math.floor(current / COLS);
    const point = pointFor(current);
    for (const offset of steps) {
      const x = col + offset.x;
      const y = row + offset.y;
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
      const next = y * COLS + x;
      const dest = pointFor(next);
      const cost = costs.get(current)! + distance(point, dest);
      if (cost >= (costs.get(next) ?? Infinity) || !canCrossAct3(room, point, dest)) continue;
      costs.set(next, cost);
      priorities.set(next, cost + distance(dest, to));
      previous.set(next, current);
      pending.add(next);
    }
  }
  return null;
}

import type { Vec2 } from '../core/types';

type Poly = readonly Vec2[];
const xy = (points: readonly (readonly [number, number])[]): Poly => points.map(([x, y]) => ({ x, y }));
// Annotated against the full 16:9 reference frame. Coordinates stay normalized at runtime.
const pixels = (points: readonly (readonly [number, number])[]): Poly => xy(points.map(([x, y]) => [x / 1440, y / 810]));
const ASPECT = 16 / 9;
const EPS = 1e-8;

export const STUDY_OUTER = xy([
  [.206,.852],[.229,.759],[.268,.720],[.345,.698],[.605,.631],[.661,.621],[.692,.633],
  [.726,.676],[.754,.712],[.809,.729],[.831,.767],[.82,.817],[.76,.875],[.724,.929],
  [.707,.979],[.687,.988],[.369,.988],[.311,.974],[.258,.939],[.217,.892],
]);

// Opposite edges are parallel. The right pedestal joins this desk footprint below.
export const STUDY_DESK = xy([[.277,.753],[.637,.668],[.722,.785],[.362,.870]]);
export const STUDY_PEDESTAL = xy([[.624,.802],[.683,.787],[.692,.825],[.669,.903],[.675,.943],[.688,.965],[.674,.977],[.630,.962],[.605,.934],[.603,.909]]);
export const STUDY_CRATE = pixels([[0,698],[54,694],[111,711],[150,710],[179,724],[221,729],[250,745],[253,810],[0,810]]);
export const STUDY_OBSTACLES = [STUDY_DESK, STUDY_PEDESTAL, STUDY_CRATE];

// The left foot is cropped by the painting. The route turns on the visible rug just behind its toe.
export const STUDY_DESK_DEPTH = xy([[.255,.940],[.321,.977],[.382,.985],[.454,.968],[.554,.937],[.614,.931],[.654,.978],[.685,.973],[.709,.926],[.751,.816],[.806,.749]]);

export const STUDY_MASKS = [
  // Worktop and its thick front and right edges.
  pixels([[403,614],[430,603],[479,598],[541,595],[615,586],[709,572],[745,562],[802,555],[862,556],[925,564],[977,576],[1018,586],[1022,596],[1020,610],[984,624],[934,633],[815,661],[664,696],[596,715],[573,730],[533,721],[490,699],[473,682],[440,662],[410,646],[403,633]]),
  // Left leg, right pedestal and stretcher. The space between them is intentionally open.
  pixels([[457,671],[483,688],[533,709],[573,720],[624,707],[624,729],[620,741],[595,751],[583,770],[579,790],[583,810],[451,810],[468,790],[475,752],[478,719],[470,699]]),
  pixels([[824,672],[981,621],[974,645],[950,654],[941,679],[942,708],[953,727],[961,736],[961,749],[982,764],[987,780],[979,790],[956,791],[901,758],[850,740],[817,737],[811,718],[824,700],[826,689]]),
  pixels([[583,779],[628,761],[706,735],[800,705],[866,691],[887,690],[891,698],[891,730],[876,740],[801,757],[707,781],[626,810],[576,810]]),
  // Three brass mirrors. Each rim includes only its own glass, stand and base.
  pixels([[522,542],[522,527],[527,514],[535,506],[547,502],[557,506],[568,520],[575,536],[575,550],[569,564],[555,574],[554,596],[563,602],[570,609],[569,618],[553,623],[538,621],[528,615],[530,608],[542,603],[545,574],[534,569],[526,556]]),
  pixels([[577,575],[578,564],[584,554],[596,548],[605,550],[613,557],[619,568],[620,579],[613,592],[600,598],[598,617],[608,623],[612,629],[611,635],[598,640],[585,639],[578,634],[580,627],[586,623],[589,597],[581,589]]),
  pixels([[771,508],[773,494],[782,480],[794,473],[811,470],[824,475],[832,484],[836,500],[833,514],[825,528],[813,537],[811,557],[820,562],[826,567],[825,574],[811,579],[797,578],[787,575],[783,570],[788,564],[799,560],[800,537],[787,533],[777,524]]),
  // Prisms, ink bottle, quill and lamp including the glass chimney.
  pixels([[450,615],[471,583],[490,616],[475,627]]),
  pixels([[486,629],[509,599],[530,630],[508,640]]),
  pixels([[834,567],[838,558],[846,554],[846,549],[856,548],[859,553],[864,557],[865,568],[861,576],[848,579],[836,575]]),
  pixels([[849,552],[852,539],[858,526],[861,510],[874,493],[887,483],[886,490],[879,503],[871,517],[861,537],[855,550]]),
  pixels([[855,587],[860,580],[864,575],[885,549],[888,552],[872,577],[871,580],[879,584],[881,589],[878,594],[865,595],[857,591]]),
  pixels([[891,582],[896,570],[905,564],[903,559],[906,552],[901,546],[899,539],[898,528],[901,516],[907,501],[908,475],[910,470],[922,470],[927,473],[928,497],[934,511],[938,523],[939,536],[936,547],[931,551],[931,558],[937,562],[936,568],[942,575],[942,585],[934,592],[917,596],[900,592]]),
];

export const STUDY_ENTRY = { x: .798, y: .773 };
export const STUDY_STOPS = {
  mirrors: { x: .531, y: .673 },
  globe: { x: .370, y: .711 },
  chart: { x: .398, y: .703 },
  musicBox: { x: .450, y: .690 },
  crystals: { x: .263, y: .766 },
  books: { x: .631, y: .650 },
  magnifier: { x: .409, y: .938 },
  compass: { x: .474, y: .957 },
} satisfies Record<string, Vec2>;

// Painted objects without existing actions are walk-to targets only.
export const STUDY_VIEW_TARGETS = [
  { at: { x: .385, y: .432 }, range: { x: .067, y: .047 }, stop: STUDY_STOPS.chart },
  { at: { x: .631, y: .567 }, range: { x: .055, y: .041 }, stop: STUDY_STOPS.books },
  { at: { x: .382, y: .797 }, range: { x: .032, y: .022 }, stop: STUDY_STOPS.magnifier },
  { at: { x: .428, y: .818 }, range: { x: .022, y: .019 }, stop: STUDY_STOPS.compass },
  { at: { x: .557, y: .620 }, range: { x: .023, y: .038 }, stop: STUDY_STOPS.mirrors },
  { at: { x: .381, y: .660 }, range: { x: .019, y: .041 }, stop: STUDY_STOPS.mirrors },
  { at: { x: .413, y: .710 }, range: { x: .018, y: .031 }, stop: STUDY_STOPS.mirrors },
];

const LOOP_GUIDES = xy([
  [.292,.739],[.385,.715],[.548,.675],[.636,.650],[.672,.652],[.708,.699],[.748,.745],
  [.761,.790],[.730,.852],[.710,.921],[.685,.983],[.623,.982],[.532,.970],[.423,.953],
  [.370,.922],[.323,.895],[.268,.861],[.238,.820],[.250,.775],
]);

export const studyDistance = (a: Vec2, b: Vec2): number => Math.hypot((a.x - b.x) * ASPECT, a.y - b.y);
const mix = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const cross = (a: Vec2, b: Vec2, c: Vec2): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

// 0 outside, 1 on the boundary, 2 inside. Boundary coordinates are valid navigation graph nodes.
function locate(poly: Poly, p: Vec2): number {
  let inside = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (Math.abs(cross(a, b, p)) < EPS && p.x >= Math.min(a.x, b.x) - EPS && p.x <= Math.max(a.x, b.x) + EPS
      && p.y >= Math.min(a.y, b.y) - EPS && p.y <= Math.max(a.y, b.y) + EPS) return 1;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside;
  }
  return inside ? 2 : 0;
}

export function canStandInStudy(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && locate(STUDY_OUTER, p) > 0
    && STUDY_OBSTACLES.every(poly => locate(poly, p) !== 2);
}

const BOUNDARIES = [STUDY_OUTER, ...STUDY_OBSTACLES];
const edges = BOUNDARIES.flatMap(poly => poly.map((point, i) => [point, poly[(i + 1) % poly.length]] as const));

function projection(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number } {
  const dx = (b.x - a.x) * ASPECT;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, (((p.x - a.x) * ASPECT * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)) || 0));
  return { point: mix(a, b, t), t };
}

export function clampStudyWalk(p: Vec2): Vec2 {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return STUDY_ENTRY;
  if (canStandInStudy(p)) return p;
  let best = STUDY_ENTRY;
  let distance = Infinity;
  for (const [a, b] of edges) {
    const { point } = projection(p, a, b);
    for (const candidate of [point, a, b]) {
      const cost = studyDistance(p, candidate);
      if (cost < distance && canStandInStudy(candidate)) { best = candidate; distance = cost; }
    }
  }
  return best;
}

export function canCrossStudy(a: Vec2, b: Vec2): boolean {
  if (!canStandInStudy(a) || !canStandInStudy(b)) return false;
  // Partition the segment at every edge intersection, then check the interior of each span.
  const cuts = [0, 1];
  for (const [c, d] of edges) {
    const atA = cross(c, d, a);
    const atB = cross(c, d, b);
    if (Math.abs(atA - atB) < EPS) {
      if (Math.abs(atA) < EPS) cuts.push(projection(c, a, b).t, projection(d, a, b).t);
      continue;
    }
    const t = atA / (atA - atB);
    if (t <= EPS || t >= 1 - EPS) continue;
    const p = mix(a, b, t);
    if (p.x >= Math.min(c.x, d.x) - EPS && p.x <= Math.max(c.x, d.x) + EPS
      && p.y >= Math.min(c.y, d.y) - EPS && p.y <= Math.max(c.y, d.y) + EPS) cuts.push(t);
  }
  cuts.sort((a, b) => a - b);
  return cuts.every((t, i) => i === 0 || canStandInStudy(mix(a, b, (cuts[i - 1] + t) / 2)));
}

/** Round turns with a quadratic arc only when every subsegment stays in the walkway. */
function roundRoute(points: Poly): Vec2[] {
  const out: Vec2[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [prev, at, next] = points.slice(i - 1, i + 2);
    const before = studyDistance(at, prev);
    const after = studyDistance(at, next);
    const cut = Math.min(.020, before * .27, after * .27);
    if (cut < .0005) { out.push(at); continue; }
    const start = mix(at, prev, cut / before);
    const end = mix(at, next, cut / after);
    const middle = mix(start, end, .5);
    // At an inside corner the ordinary Bézier can cut into the desk; bow it outward, if there is room.
    const arc = [1, 2.3, 3.2].map(outward => {
      const control = mix(middle, at, outward);
      return [start, ...[.2, .4, .6, .8].map(t => mix(mix(start, control, t), mix(control, end, t), t)), end];
    }).find(curve => curve.every((p, j) => canCrossStudy(j ? curve[j - 1] : out[out.length - 1], p)) && canCrossStudy(end, next));
    out.push(...(arc ?? [at]));
  }
  out.push(points[points.length - 1]);
  return out;
}

// A two-way visibility graph compares every legal shortcut around either side of the ring.
// The painted corner guides also supply alternatives where a bare polygon vertex has no rounding clearance.
const fixedNodes = [...BOUNDARIES.flat(), ...LOOP_GUIDES].filter(canStandInStudy);
const fixedLinks = fixedNodes.map((a, i) => fixedNodes.map((b, j) => i !== j && canCrossStudy(a, b) ? studyDistance(a, b) : Infinity));

export function findStudyRoute(from: Vec2, to: Vec2): Vec2[] | null {
  if (!canStandInStudy(from) || !canStandInStudy(to)) return null;
  if (canCrossStudy(from, to)) return [to];
  const nodes = [from, to, ...fixedNodes];
  const costs = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const visited = new Set<number>();
  costs[0] = 0;
  for (;;) {
    let best = -1;
    for (let i = 0; i < nodes.length; i++) if (!visited.has(i) && costs[i] < (best < 0 ? Infinity : costs[best])) best = i;
    if (best < 0) return null;
    if (best === 1) {
      const route = [to];
      for (let i = 1; previous[i] !== -1;) { i = previous[i]; route.push(nodes[i]); }
      return roundRoute(route.reverse()).slice(1);
    }
    visited.add(best);
    for (let j = 1; j < nodes.length; j++) {
      if (j === best || visited.has(j)) continue;
      const length = best >= 2 && j >= 2 ? fixedLinks[best - 2][j - 2]
        : canCrossStudy(nodes[best], nodes[j]) ? studyDistance(nodes[best], nodes[j]) : Infinity;
      if (costs[best] + length < costs[j]) { costs[j] = costs[best] + length; previous[j] = best; }
    }
  }
}

export const STUDY_LOOP = roundRoute([...LOOP_GUIDES.slice(-1), ...LOOP_GUIDES, LOOP_GUIDES[0]]).slice(1, -1);
const loopSegments = STUDY_LOOP.map((a, i) => ({ a, b: STUDY_LOOP[(i + 1) % STUDY_LOOP.length], start: 0, length: 0 }));
export const STUDY_LOOP_LENGTH = loopSegments.reduce((sum, segment) => {
  segment.start = sum;
  segment.length = studyDistance(segment.a, segment.b);
  return sum + segment.length;
}, 0);

export function projectToStudyLoop(point: Vec2): { point: Vec2; distance: number } {
  let best = { point: STUDY_LOOP[0], distance: 0 };
  let cost = Infinity;
  for (const segment of loopSegments) {
    const candidate = projection(point, segment.a, segment.b);
    const length = studyDistance(point, candidate.point);
    if (length < cost) { cost = length; best = { point: candidate.point, distance: segment.start + segment.length * candidate.t }; }
  }
  return best;
}

export function walkStudyLoop(distance: number): Vec2 {
  const wrapped = ((distance % STUDY_LOOP_LENGTH) + STUDY_LOOP_LENGTH) % STUDY_LOOP_LENGTH;
  const segment = loopSegments.find(s => wrapped < s.start + s.length) ?? loopSegments[loopSegments.length - 1];
  return mix(segment.a, segment.b, (wrapped - segment.start) / segment.length);
}

export function getStudyDeskSplitY(x: number): number {
  if (x <= STUDY_DESK_DEPTH[0].x) return STUDY_DESK_DEPTH[0].y;
  for (let i = 1; i < STUDY_DESK_DEPTH.length; i++) {
    const [a, b] = STUDY_DESK_DEPTH.slice(i - 1, i + 1);
    if (x <= b.x) return mix(a, b, (x - a.x) / (b.x - a.x)).y;
  }
  return STUDY_DESK_DEPTH[STUDY_DESK_DEPTH.length - 1].y;
}

export function studyOcclusion(feet: Vec2): number {
  const t = Math.max(0, Math.min(1, (getStudyDeskSplitY(feet.x) + .005 - feet.y) / .011));
  return t * t * (3 - 2 * t);
}

export function studyHeightRatio(y: number): number {
  const t = Math.max(0, Math.min(1, (y - .657) / .308));
  return .221 * (.89 + .11 * t);
}

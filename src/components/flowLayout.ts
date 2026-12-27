// Tidies a flowchart taken from a slide:
//  1. boxes whose text had to shrink grow into the free space to their right (then downward), so the text can stay large;
//  2. connector ends that sat on a moved box edge follow it;
//  3. any connector that now runs through a box (or already did on the slide) is rerouted around the boxes
//     as an orthogonal path, from the same start point to the same end point.
import type { FlowShape } from './Flow';

export type Pt = [number, number];
type Rect = { x0: number; y0: number; x1: number; y1: number };

const GAP = 2.5;      // space kept between boxes when growing
const LINES = 14;     // space kept between the inputs and the outputs, for the lines between them
const CLEAR = 1.6;    // space kept between a rerouted line and a box
const EDGE = 1.6;     // how close a line end must be to a box edge to count as attached to it
const BEND = 14;      // cost of one bend, in slide units of length

const rect = (s: FlowShape, pad = 0): Rect => ({ x0: s.x - pad, y0: s.y - pad, x1: s.x + s.w + pad, y1: s.y + s.h + pad });

/** Grow each box in `need` (index → wanted area factor) into free space within its swimlane band. */
export function growBoxes(shapes: FlowShape[], need: Record<number, number>, bands: number[]): FlowShape[] {
  const out = shapes.map(s => ({ ...s }));
  const order = Object.keys(need).map(Number).sort((a, b) => shapes[a].x - shapes[b].x || shapes[a].y - shapes[b].y);
  const outX = Math.max(...shapes.filter(s => s.kind === 'head').map(s => s.x)) - 5; // where the outputs start
  for (const i of order) {
    const s = out[i], f = Math.min(need[i], 3.2);
    const others = out.filter((o, j) => j !== i);
    // Right: up to the nearest shape that overlaps this box vertically.
    let maxR = Infinity;
    for (const o of others) if (o.y < s.y + s.h + GAP && o.y + o.h > s.y - GAP && o.x >= s.x + s.w - 0.5) maxR = Math.min(maxR, o.x - (s.x < outX && o.x >= outX ? LINES : GAP));
    const w = Math.max(s.w, Math.min(s.w * Math.min(f, 2.2), (isFinite(maxR) ? maxR : s.x + s.w * 2.2) - s.x));
    const left = f / (w / s.w);
    s.w = w;
    if (left > 1.05) {
      // Down: up to the nearest shape below and the swimlane line under the box.
      let maxB = bands.find(y => y > s.y + s.h - 0.5) ?? Infinity;
      maxB -= GAP;
      for (const o of others) if (o.x < s.x + s.w + GAP && o.x + o.w > s.x - GAP && o.y >= s.y + s.h - 0.5) maxB = Math.min(maxB, o.y - GAP);
      s.h = Math.max(s.h, Math.min(s.h * left, maxB - s.y));
    }
  }
  return out;
}

/** Move line ends that sat on the right or bottom edge of a box that grew. Returns which lines changed. */
export function followEnds(lines: Pt[][], before: FlowShape[], after: FlowShape[]): boolean[] {
  return lines.map(pts => {
    let moved = false;
    for (const k of [0, pts.length - 1]) {
      const [x, y] = pts[k];
      for (let i = 0; i < before.length; i++) {
        const a = before[i], b = after[i];
        if (a.w === b.w && a.h === b.h) continue;
        const onRight = Math.abs(x - (a.x + a.w)) < EDGE && y > a.y - EDGE && y < a.y + a.h + EDGE;
        const onBottom = Math.abs(y - (a.y + a.h)) < EDGE && x > a.x - EDGE && x < a.x + a.w + EDGE;
        if (onRight) { pts[k] = [b.x + b.w, Math.min(y, b.y + b.h)]; moved = true; break; }
        if (onBottom) { pts[k] = [Math.min(x, b.x + b.w), b.y + b.h]; moved = true; break; }
        // An end now inside the grown box goes to its new edge.
        if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h && !(x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h)) {
          pts[k] = x - a.x > a.w - 0.5 ? [b.x + b.w, y] : [x, b.y + b.h]; moved = true; break;
        }
      }
    }
    return moved;
  });
}

const segHits = (a: Pt, b: Pt, r: Rect) => {
  // Liang–Barsky clip of segment ab against the open rectangle r.
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  const p = [-dx, dx, -dy, dy], q = [a[0] - r.x0, r.x1 - a[0], a[1] - r.y0, r.y1 - a[1]];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-9) { if (q[i] <= 0) return false; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-6;
};

/** True when the path runs through the inside of any box (touching an edge does not count). */
export function crosses(pts: Pt[], boxes: Rect[]) {
  for (let k = 0; k < pts.length - 1; k++) for (const r of boxes) if (segHits(pts[k], pts[k + 1], { x0: r.x0 + 0.6, y0: r.y0 + 0.6, x1: r.x1 - 0.6, y1: r.y1 - 0.6 })) return true;
  return false;
}

/** Which side of a box a point sits on, as an outward direction; null when it is not on a box edge. */
function side(p: Pt, boxes: Rect[]): Pt | null {
  for (const r of boxes) {
    const inY = p[1] > r.y0 - EDGE && p[1] < r.y1 + EDGE, inX = p[0] > r.x0 - EDGE && p[0] < r.x1 + EDGE;
    if (inY && Math.abs(p[0] - r.x1) < EDGE) return [1, 0];
    if (inY && Math.abs(p[0] - r.x0) < EDGE) return [-1, 0];
    if (inX && Math.abs(p[1] - r.y1) < EDGE) return [0, 1];
    if (inX && Math.abs(p[1] - r.y0) < EDGE) return [0, -1];
  }
  return null;
}

/** Orthogonal route from a to b around the boxes (shortest length plus bends), or null if none is found. */
export function route(a: Pt, b: Pt, boxes: Rect[], dirA: Pt, dirB: Pt, bounds: Rect, clear = CLEAR): Pt[] | null {
  const obs = boxes.map(r => ({ x0: r.x0 - clear, y0: r.y0 - clear, x1: r.x1 + clear, y1: r.y1 + clear }));
  const sa: Pt = [a[0] + dirA[0] * (clear + 0.8), a[1] + dirA[1] * (clear + 0.8)];
  const sb: Pt = [b[0] + dirB[0] * (clear + 0.8), b[1] + dirB[1] * (clear + 0.8)];
  const xs = new Set<number>([sa[0], sb[0], bounds.x0, bounds.x1]), ys = new Set<number>([sa[1], sb[1], bounds.y0, bounds.y1]);
  for (const r of obs) { xs.add(r.x0); xs.add(r.x1); ys.add(r.y0); ys.add(r.y1); }
  const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q);
  const inside = (x: number, y: number) => obs.some(r => x > r.x0 + 1e-6 && x < r.x1 - 1e-6 && y > r.y0 + 1e-6 && y < r.y1 - 1e-6);
  const free = (p: Pt, q: Pt) => !obs.some(r => segHits(p, q, { x0: r.x0 + 1e-6, y0: r.y0 + 1e-6, x1: r.x1 - 1e-6, y1: r.y1 - 1e-6 }));
  const nx = X.length, ny = Y.length, id = (i: number, j: number) => i * ny + j;
  const ok = new Uint8Array(nx * ny);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) ok[id(i, j)] = inside(X[i], Y[j]) ? 0 : 1;
  const si = X.indexOf(sa[0]), sj = Y.indexOf(sa[1]), ti = X.indexOf(sb[0]), tj = Y.indexOf(sb[1]);
  if (!ok[id(si, sj)] || !ok[id(ti, tj)]) return null;
  // Dijkstra over (node, direction): 0 = horizontal, 1 = vertical.
  const N = nx * ny * 2, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
  const heap: [number, number][] = [];
  const push = (d: number, n: number) => { heap.push([d, n]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  const startDir = dirA[0] !== 0 ? 0 : 1;
  const s0 = id(si, sj) * 2 + startDir; dist[s0] = 0; push(0, s0);
  const endDir = dirB[0] !== 0 ? 0 : 1;
  let goal = -1;
  while (heap.length) {
    const [d, n] = pop(); if (d > dist[n]) continue;
    const node = n >> 1, dir = n & 1, i = Math.floor(node / ny), j = node % ny;
    if (i === ti && j === tj) { if (dir === endDir) { goal = n; break; } }
    const steps: [number, number, number][] = [[i + 1, j, 0], [i - 1, j, 0], [i, j + 1, 1], [i, j - 1, 1]];
    for (const [a2, b2, nd] of steps) {
      if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= ny || !ok[id(a2, b2)]) continue;
      const p: Pt = [X[i], Y[j]], q: Pt = [X[a2], Y[b2]];
      if (!free(p, q)) continue;
      const m = id(a2, b2) * 2 + nd, c = d + Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + (nd !== dir ? BEND : 0);
      if (c < dist[m]) { dist[m] = c; prev[m] = n; push(c, m); }
    }
    // Turning on the spot.
    const t = node * 2 + (1 - dir), c = d + BEND;
    if (c < dist[t]) { dist[t] = c; prev[t] = n; push(c, t); }
  }
  if (goal < 0) return null;
  const path: Pt[] = [];
  for (let n = goal; n >= 0; n = prev[n]) { const node = n >> 1, p: Pt = [X[Math.floor(node / ny)], Y[node % ny]]; const l = path[path.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) path.push(p); }
  path.reverse();
  const full: Pt[] = [a, ...path, b];
  // Make the stubs orthogonal and drop points in the middle of straight runs.
  const ortho: Pt[] = [full[0]];
  for (let k = 1; k < full.length; k++) {
    const p = ortho[ortho.length - 1], q = full[k];
    if (Math.abs(p[0] - q[0]) > 1e-6 && Math.abs(p[1] - q[1]) > 1e-6) ortho.push(dirA[0] !== 0 && k === 1 ? [q[0], p[1]] : [p[0], q[1]]);
    ortho.push(q);
  }
  const clean: Pt[] = [ortho[0]];
  for (let k = 1; k < ortho.length - 1; k++) {
    const p = clean[clean.length - 1], q = ortho[k], r = ortho[k + 1];
    if ((Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(q[0] - r[0]) < 1e-6) || (Math.abs(p[1] - q[1]) < 1e-6 && Math.abs(q[1] - r[1]) < 1e-6)) continue;
    if (Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6) continue;
    clean.push(q);
  }
  clean.push(ortho[ortho.length - 1]);
  return clean;
}

/** Reroute every line that runs through a box, or whose end moved. */
export function tidyLines(lines: Pt[][], moved: boolean[], shapes: FlowShape[]): { pts: Pt[]; rerouted: boolean }[] {
  const boxes = shapes.map(s => rect(s));
  const b0 = boxes.reduce((r, b) => ({ x0: Math.min(r.x0, b.x0), y0: Math.min(r.y0, b.y0), x1: Math.max(r.x1, b.x1), y1: Math.max(r.y1, b.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const bounds = { x0: b0.x0 - 8, y0: b0.y0 - 8, x1: b0.x1 + 8, y1: b0.y1 + 8 };
  return lines.map((pts, k) => {
    if (!moved[k] && !crosses(pts, boxes)) return { pts, rerouted: false };
    // A line that starts or ends inside a box (as some do on the slides) starts from that box's edge instead.
    const toEdge = (p: Pt, toward: Pt): Pt => {
      const r = boxes.find(q => p[0] > q.x0 + 0.3 && p[0] < q.x1 - 0.3 && p[1] > q.y0 + 0.3 && p[1] < q.y1 - 0.3 && !(toward[0] > q.x0 && toward[0] < q.x1 && toward[1] > q.y0 && toward[1] < q.y1));
      if (!r) return p;
      const opts: [number, Pt][] = [[Math.abs(p[1] - r.y1) - (toward[1] > r.y1 ? 50 : 0), [p[0], r.y1]], [Math.abs(p[1] - r.y0) - (toward[1] < r.y0 ? 50 : 0), [p[0], r.y0]],
        [Math.abs(p[0] - r.x1) - (toward[0] > r.x1 ? 50 : 0), [r.x1, p[1]]], [Math.abs(p[0] - r.x0) - (toward[0] < r.x0 ? 50 : 0), [r.x0, p[1]]]];
      return opts.sort((u, v) => u[0] - v[0])[0][1];
    };
    const a = toEdge(pts[0], pts[pts.length - 1]), b = toEdge(pts[pts.length - 1], pts[0]);
    const seg = (p: Pt, q: Pt): Pt => (Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? [Math.sign(q[0] - p[0]) || 1, 0] : [0, Math.sign(q[1] - p[1]) || 1]);
    const dA = side(a, boxes) || seg(a, pts[1]);
    const dB = side(b, boxes) || seg(b, pts[pts.length - 2]);
    for (const c of [CLEAR, 0.9, 0.4]) {
      const r = route(a, b, boxes, dA, dB, bounds, c);
      if (r && !crosses(r, boxes)) return { pts: r, rerouted: true };
    }
    // Last resort: the end is boxed in on its side (boxes stacked with no gap), so leave from the middle of another side.
    const alts = (p: Pt, d: Pt): [Pt, Pt][] => {
      const r = boxes.find(q => p[0] > q.x0 - EDGE && p[0] < q.x1 + EDGE && p[1] > q.y0 - EDGE && p[1] < q.y1 + EDGE);
      if (!r) return [[p, d]];
      const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      return [[p, d], [[r.x1, cy], [1, 0]], [[r.x0, cy], [-1, 0]], [[cx, r.y1], [0, 1]], [[cx, r.y0], [0, -1]]];
    };
    let best: Pt[] | null = null, bestLen = Infinity;
    for (const [pa, da] of alts(a, dA)) for (const [pb, db] of alts(b, dB)) {
      const r = route(pa, pb, boxes, da, db, bounds, 0.9);
      if (!r || crosses(r, boxes)) continue;
      const len = r.reduce((n, q, k) => (k ? n + Math.abs(q[0] - r[k - 1][0]) + Math.abs(q[1] - r[k - 1][1]) : 0), 0) + BEND * r.length;
      if (len < bestLen) { best = r; bestLen = len; }
    }
    return best ? { pts: best, rerouted: true } : { pts, rerouted: false };
  });
}

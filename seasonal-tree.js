// Seasonal pixel tree. A 160×132 pixel-art scene, scaled up by a whole number
// of device pixels so every square stays crisp.
//
//   import { mountSeasonalTree } from './seasonal-tree.js';
//   const tree = mountSeasonalTree(el, { season: 'spring', onChange: s => {} });
//   tree.setSeason('winter');
//
// The tree never moves. What does:
//   idle    a dappled canopy shadow on the grass
//   idle    spring: 2–3 butterflies flit around · summer: a bird visits
//           autumn: a squirrel climbs the trunk · winter: multicolour lights
//   idle    a few petals / leaves / snowflakes drift down, in the season's colours
//   hover   spring blossoms open, summer apples appear, autumn leaves turn red
//           and let go, winter snow slips off the branches
//   click   a burst of leaves shakes loose and piles up on the grass
//   switch  the new colour seeps in from the crown's edge towards the middle

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

const W = 160, H = 132, N = W * H;
const C = 78;          // trunk x
const GY = 116;        // ground line
const SPREAD = 0.95;    // s: season change, edge to middle

/* ---------- noise ---------- */
function h2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function n2(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/* ---------- colour ---------- */
const hx = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
// ImageData's Uint32 view is little-endian: 0xAABBGGRR
const pk = (c) => ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
const dim = (c, k) => ((255 << 24) | ((((c >>> 16) & 255) * k) | 0) << 16 | ((((c >>> 8) & 255) * k) | 0) << 8 | (((c & 255) * k) | 0)) >>> 0;
const idx = (a, t) => Math.max(0, Math.min(a.length - 1, Math.floor(t * a.length)));

const P = {
  summer: ['#26381a', '#344d21', '#456528', '#577d2f', '#6b9336', '#83a942', '#9fbf55', '#c0d677'],
  spring: ['#6e3a4f', '#91506a', '#b56a87', '#d488a4', '#e8a8bf', '#f4c5d5', '#fadfe8', '#fff4f8'],
  springLeaf: ['#4b6e2c', '#628a35', '#7fa645', '#a0c25c'],
  autumn: ['#4a2111', '#6d2f15', '#93411a', '#b9571d', '#d47324', '#e4932f', '#eeb440', '#f5d067'],
  wood: ['#1f1916', '#2a221d', '#372c25', '#45382f', '#55473b', '#665648'],
  snow: ['#aebfd3', '#c7d4e3', '#dce5ef', '#edf2f8', '#ffffff'],
};
const GRASS = {
  spring: ['#3d6a27', '#4f8230', '#66993c', '#82b04c', '#a3c862'],
  summer: ['#34561f', '#436a26', '#567f2e', '#6c9538', '#8aad48'],
  autumn: ['#5b5524', '#6f672b', '#857934', '#9b8c3e', '#b3a24f'],
  winter: ['#bcc9da', '#d0dbe8', '#e3eaf3', '#f2f6fa', '#ffffff'],
};
for (const k in P) P[k] = P[k].map(hx);
for (const k in GRASS) GRASS[k] = GRASS[k].map(hx);

// crown lobes and hanging clumps: [dx from trunk, y, radius]
const LOBES = [[-18, 44, 17], [2, 38, 19], [22, 42, 17], [38, 54, 13], [-32, 56, 13], [-10, 56, 16],
  [14, 58, 16], [30, 66, 11], [-24, 66, 11], [-6, 28, 10], [13, 27, 10],
  [-40, 76, 5], [46, 74, 5], [-30, 82, 4], [36, 82, 3.5]].map((l) => [C + l[0], l[1], l[2]]);
const trunkX = (y) => {
  const t = Math.max(0, Math.min(1, (GY - y) / 30));
  return C - 3 + 7 * Math.pow(t, 1.6) + Math.sin(t * 5) * 0.8;
};

// is this point under the leafy crown? (the same shape the leaf seasons paint, before holes)
const leafCover = (x, y) => {
  if (y >= GY) return false;
  let best = -9;
  for (const l of LOBES) best = Math.max(best, 1 - Math.hypot(x - l[0], (y - l[1]) * (y > l[1] ? 1.2 : 1)) / l[2]);
  let v = best + (n2(x * 0.16, y * 0.16, 1) - 0.5) * 0.5 + (h2(Math.round(x), Math.round(y), 2) - 0.5) * 0.12;
  v -= Math.max(0, (y - 62) / 12) * Math.max(0, 1 - Math.abs(x - C - 3) / 15) * 0.9;
  return v > 0;
};

/* ---------- paint one season ---------- */
function paintSeason(s) {
  const px = new Uint32Array(N), leaf = new Uint8Array(N), gnd = new Uint8Array(N);
  const gtop = new Int16Array(W).fill(H + 10), list = [];
  const set = (x, y, c, kind) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    px[i] = pk(c); leaf[i] = kind === 1 ? 1 : 0; gnd[i] = kind === 2 ? 1 : 0;
  };
  const winter = s === 'winter', G = GRASS[s];

  // grassy mound with a few flowers
  for (let x = 0; x < W; x++) {
    const dx = (x - C) / 40;
    if (Math.abs(dx) > 1.12 || (Math.abs(dx) > 1 && h2(x, 1, 20) >= 0.5)) continue;
    const top = Math.round(GY - 3 * Math.max(0, 1 - dx * dx) - (h2(x, 0, 16) < 0.25 ? 1 : 0) - (h2(x, 7, 24) < 0.08 ? 2 : 0));
    const bot = GY + 5 - Math.round(Math.abs(dx) * 2);
    gtop[x] = top;
    for (let y = top; y <= bot; y++) {
      set(x, y, G[idx(G, 0.55 + (y === top ? 0.35 : 0) - (y - top) * 0.09 + (h2(x, y, 18) - 0.5) * 0.3 + (n2(x * 0.2, y * 0.3, 17) - 0.5) * 0.3)], 2);
    }
    if (!winter && h2(x, 3, 21) < 0.13 && Math.abs(dx) < 0.95) {
      const fl = s === 'autumn' ? P.autumn[idx(P.autumn, 0.4 + h2(x, 4, 22) * 0.6)] : [[255, 255, 255], [255, 236, 160], [250, 206, 222]][(h2(x, 5, 23) * 3) | 0];
      set(x, top + ((h2(x, 6, 25) * 3) | 0), fl, 2);
    }
  }

  // trunk, roots and forked limbs
  const wood = new Float32Array(N);
  const line = (x0, y0, x1, y1, w0, w1) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, w = w0 + (w1 - w0) * t, r = Math.ceil(w);
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++)
          if (dx * dx + dy * dy <= w * w + 0.3) {
            const X = Math.round(x + dx), Y = Math.round(y + dy);
            if (X >= 0 && Y >= 0 && X < W && Y <= GY + 1) {
              const k = Y * W + X;
              wood[k] = Math.max(wood[k], 1 + (dx < -w * 0.3 ? 1 : dx > w * 0.4 ? -0.5 : 0));
            }
          }
    }
  };
  const tr = [];
  for (let k = 0; k <= 12; k++) { const t = k / 12; tr.push([C - 3 + 7 * Math.pow(t, 1.6) + Math.sin(t * 5) * 0.8, GY - t * 30]); }
  for (let i = 0; i < 12; i++) line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], 6.2 - 1.8 * i / 12, 6.2 - 1.8 * (i + 1) / 12);
  line(C - 1, GY - 5, C - 17, GY + 1, 3, 0.8);
  line(C + 1, GY - 4, C + 15, GY + 1, 2.8, 0.8);
  line(C - 2, GY - 2, C - 9, GY + 2, 2, 0.6);
  line(C + 2, GY - 2, C + 8, GY + 2, 1.8, 0.6);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // every season grows the same branches. Winter keeps every branch that shows anywhere in
  // autumn exactly as it is; a branch the autumn leaves hide completely (with all its forks)
  // is regrown longer and finer instead, out to the crown's outline, never pointing down
  const grow = (x, y, a, l, w, d) => {
    const n = { x, y, a, l, w, d, x1: x + Math.cos(a) * l, y1: y + Math.sin(a) * l, kids: [] };
    if (d > 0) for (let i = 0; i < 2; i++) n.kids.push(grow(n.x1, n.y1, a + (i ? 0.42 : -0.42) + (rnd() - 0.5) * 0.35, l * 0.7, Math.max(0.5, w * 0.66), d - 1));
    return n;
  };
  const hiddenByLeaves = (n) => {
    for (let t = 0; t <= 1.001; t += 0.5 / Math.max(1, n.l)) if (!leafCover(n.x + (n.x1 - n.x) * t, n.y + (n.y1 - n.y) * t)) return false;
    return n.kids.every(hiddenByLeaves);
  };
  // winter regrowth, with its own randomness so the shared branches never move; it forks
  // less often than autumn's branches and has few end twigs, so the top stays airy
  const regrow = (x, y, a, l, w, d, k) => {
    if (Math.sin(a) > 0.05) return;
    let t = l;
    while (t > 0 && !leafCover(x + Math.cos(a) * t, y + Math.sin(a) * t)) t -= 0.5;
    if (t < 1) return;
    const x1 = x + Math.cos(a) * t, y1 = y + Math.sin(a) * t;
    line(x, y, x1, y1, w, w * 0.72);
    if (t < l) return; // reached the outline
    if (d > 0) for (let i = 0; i < 2; i++) if (i === 0 || h2(k, 9, 74) < 0.55) regrow(x1, y1, a + (i ? 0.42 : -0.42) + (h2(k, i, 73) - 0.5) * 0.35, l * 0.9, Math.max(0.5, w * 0.66), d - 1, k * 3 + i + 1);
    else if (d === 0) for (let i = 0; i < 2; i++) if (h2(k, i, 72) < 0.3) regrow(x1, y1, a + (i ? 0.45 : -0.45) + (h2(k, i, 70) - 0.5) * 0.35, Math.max(4, l * 0.8), 0.5, -1, k * 3 + i + 1);
  };
  let tip = 0;
  const draw = (n) => {
    if (winter && hiddenByLeaves(n)) return regrow(n.x, n.y, n.a, Math.max(9, n.l * 2), n.w, Math.max(n.d, 1), ++tip * 7);
    line(n.x, n.y, n.x1, n.y1, n.w, n.w * 0.72);
    n.kids.forEach(draw);
  };
  for (const [a, l, w] of [[-2.35, 22, 3.2], [-1.75, 24, 2.8], [-0.75, 24, 3]]) draw(grow(C + 4, GY - 30, a, l * 0.55, w, 4));
  for (let i = 0; i < N; i++) {
    if (!wood[i]) continue;
    const x = i % W, y = (i / W) | 0;
    set(x, y, P.wood[idx(P.wood, 0.25 + (wood[i] - 1) * 0.35 + (h2(x, y, 3) - 0.5) * 0.35 + n2(x * 0.3, y * 0.15, 4) * 0.25)], 0);
  }

  // crown (or snow on the bare branches) and how deep each pixel sits in it
  const dist = new Float32Array(N);
  if (winter) {
    for (let y = 2; y < GY - 3; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!wood[i] || wood[i - W] || h2(x, y, 9) <= 0.15) continue;
        set(x, y - 1, P.snow[idx(P.snow, 0.5 + h2(x, y, 4) * 0.5)], 1);
        dist[i - W] = y / GY; list.push(i - W);
        if (h2(x, y, 5) > 0.5 && !wood[i - 2 * W]) {
          set(x, y - 2, P.snow[idx(P.snow, 0.75 + h2(x, y, 6) * 0.25)], 1);
          dist[i - 2 * W] = y / GY; list.push(i - 2 * W);
        }
      }
  } else {
    const L = [-0.55, -0.65, 0.52];
    for (let y = 0; y < GY; y++)
      for (let x = 0; x < W; x++) {
        let best = -9, b = null;
        for (const l of LOBES) {
          const f = 1 - Math.hypot(x - l[0], (y - l[1]) * (y > l[1] ? 1.2 : 1)) / l[2];
          if (f > best) { best = f; b = l; }
        }
        let v = best + (n2(x * 0.16, y * 0.16, 1) - 0.5) * 0.5 + (h2(x, y, 2) - 0.5) * 0.12;
        v -= Math.max(0, (y - 62) / 12) * Math.max(0, 1 - Math.abs(x - C - 3) / 15) * 0.9;
        if (v <= 0) {
          if (v > -0.12 && h2(x, y, 11) < 0.045 && y < GY - 4) { set(x, y, P[s][idx(P[s], 0.45 + h2(x, y, 12) * 0.5)], 1); list.push(y * W + x); }
          continue;
        }
        if (s !== 'summer' && h2(x, y, 13) > (s === 'autumn' ? 0.88 : 0.93)) continue;
        const nx = (x - b[0]) / b[2], ny = (y - b[1]) / b[2], nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        let t = (nx * L[0] + ny * L[1] + nz * L[2]) * 0.42 + 0.42 - ((y - 20) / 60) * 0.32
          + (n2(x * 0.13, y * 0.13, 5) - 0.5) * 0.42 + (h2(x >> 1, y >> 1, 6) - 0.5) * 0.12 + Math.min(v, 0.25) * 0.3;
        if (n2(x * 0.28 + 40, y * 0.28, 8) > 0.86 && v > 0.3) t -= 0.35;
        let pal = P[s];
        if (s === 'spring' && n2(x * 0.3, y * 0.3, 14) < 0.22) pal = P.springLeaf;
        if (s === 'autumn') t += (n2(x * 0.07, y * 0.07, 9) - 0.5) * 0.45;
        set(x, y, pal[idx(pal, Math.max(0, Math.min(0.999, t)))], 1);
        list.push(y * W + x);
      }
    const d = new Int16Array(N).fill(-1), q = [];
    for (const i of list) if (!leaf[i - 1] || !leaf[i + 1] || !leaf[i - W] || !leaf[i + W]) { d[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < N && leaf[j] && d[j] < 0) { d[j] = d[i] + 1; q.push(j); }
    }
    let m = 1;
    for (const i of list) m = Math.max(m, d[i]);
    for (const i of list) dist[i] = Math.max(0, d[i]) / m;
  }
  // where a bird can land: the top of the crown or a snowy branch, open sky above
  const perches = list.filter((i) => {
    const y = (i / W) | 0;
    return y > 8 && y < GY - 36 && !px[i - W] && !px[i - 2 * W] && !px[i - W - 1] && !px[i - W + 1];
  });
  // winter: strings of lights draped between the outer branch tips, two swoops per string
  const lights = { wire: [], bulbs: [] };
  if (winter) {
    let top = H;
    for (let i = 0; i < N; i++) if (wood[i] && ((i / W) | 0) < GY - 32) top = Math.min(top, (i / W) | 0);
    const extent = (y0, y1) => {
      let l = W, r = 0;
      for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) if (wood[y * W + x]) { l = Math.min(l, x); r = Math.max(r, x); }
      return [l, r];
    };
    // wire pixel → seconds after the lights start when the string reaches it
    const wire = new Map();
    const reach = (i, t) => { if (!wire.has(i) || wire.get(i) > t) wire.set(i, t); };
    // three strings drooping across the branches
    const span = GY - 32 - top;
    [0, 0.3, 0.6].map((f) => { const y0 = Math.round(top + 8 + span * f); return [y0, y0 + 8]; }).forEach(([y0, y1], b) => {
      const [l, r] = extent(y0, y1);
      if (r <= l) return;
      const ya = y0 + ((h2(b, 1, 50) * 4) | 0), yb = y0 + ((h2(b, 2, 50) * 4) | 0), sag = 5 + b * 1.5;
      const mid = (l + r) / 2 + (h2(b, 3, 50) - 0.5) * 8, ym = Math.min(ya, yb) + 1, pts = [];
      const swag = (x0, y0, x1, y1) => {
        const n = Math.ceil((x1 - x0) * 2);
        for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag]); }
      };
      swag(l + 1, ya, mid, ym);
      swag(mid, ym, r - 1, yb);
      // each string draws itself from left to right, the lower ones starting a little later
      let acc = 0, lx = pts[0][0], ly = pts[0][1], n = 0;
      pts.forEach(([x, y], q) => {
        const t = b * 0.17 + (q / pts.length) * 0.95;
        reach(Math.round(y) * W + Math.round(x), t);
        acc += Math.hypot(x - lx, y - ly); lx = x; ly = y;
        if (acc >= 4) { acc = 0; lights.bulbs.push({ i: (Math.round(y) + 1) * W + Math.round(x), t, k: n++ + b * 3, ph: h2(n, b, 60) * 6.28, sp: 1.2 + h2(n, b, 61) * 1.8 }); }
      });
    });
    // and one coiled round the trunk, from the fork down towards the roots; the turns
    // that pass behind the trunk are hidden
    let acc = 0, lx = null, ly = null, n = 0;
    for (let k = 0; k <= 500; k++) {
      const u = k / 500, yy = GY - 30 + u * 25, ph = u * 3.4 * Math.PI * 2;
      const x = trunkX(yy) + Math.sin(ph) * (6.2 - (1.8 * (GY - yy)) / 30 + 0.3), y = yy + Math.cos(ph) * 1.2;
      if (lx !== null) acc += Math.hypot(x - lx, y - ly);
      lx = x; ly = y;
      if (Math.cos(ph) < 0) continue;
      const t = 0.4 + u * 0.9; // winds down the trunk
      reach(Math.round(y) * W + Math.round(x), t);
      if (acc >= 4) { acc = 0; lights.bulbs.push({ i: (Math.round(y) + 1) * W + Math.round(x), t, k: n++ + 9, ph: h2(n, 7, 60) * 6.28, sp: 1.2 + h2(n, 7, 61) * 1.8 }); }
    }
    lights.wire = [...wire.keys()];
    lights.wireT = [...wire.values()];
    lights.wireSet = wire;
  }
  return { px, leaf, gnd, gtop, list, dist, perches, lights };
}

/* ---------- visitors ---------- */
const SPR = {
  birdSit: ['..hh.', 'tbbhe', '.bbb.', '..f..'],
  birdUp: ['.w.w.', 'tbbhe'],
  birdDown: ['tbbhe', '.w.w.'],
  // butterfly, 5×4, flapping open → half → shut → half
  flyOpen: ['ww.ww', 'wwbww', '.vbv.', 'vv.vv'],
  flyHalf: ['.w.w.', '.wbw.', '.vbv.', '.v.v.'],
  flyShut: ['..w..', '.wbw.', '..b..', '..v..'],
  sqRun1: ['t...e.', 'tt.hhn', '.tbbb.', '..f.f.'],
  sqRun2: ['t...e.', 'tt.hhn', '.tbbb.', '.f...f'],
  sqSit: ['tt.e..', 't.hhn.', 't.bb..', 'tbbf..'],
};
const BIRD = { winter: '#c4492d', spring: '#7a5a44', summer: '#7a5a44', autumn: '#6a5040' };
// eight vivid bulb hues; they drift slowly round the colour wheel
const BULB_HUES = [0, 28, 50, 120, 175, 215, 270, 320];
const hsl = (h, s, l) => {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
};
const WIRE = [44, 52, 46];
// card colour behind the tree in winter, so the bulbs' glow blends into it
const WINTER_BG = [246, 250, 255];
// colours that stand out against the pink spring card
const BUTTERFLIES = [['#f3c63b', '#d9a521'], ['#6fa8ec', '#3f78c4'], ['#f39a3c', '#cf6f1c']];
const colCache = new Map();
function spriteColor(ch, v) {
  const m = { h: '#3b3a40', t: '#4a3e36', f: '#3a2e26', e: '#e8a040', w: '#5a4636', b: v.b || '#7a5a44' };
  if (v.kind === 'fly') { m.w = v.w; m.v = v.w2; m.b = '#3b3030'; }
  if (v.kind === 'sq') Object.assign(m, { t: '#d0823a', b: '#9a4e22', h: '#9a4e22', e: '#7a3c18', n: '#1f1916', f: '#6a3418' });
  const c = m[ch];
  if (!c) return 0;
  let p = colCache.get(c);
  if (!p) { p = pk(hx(c)); colCache.set(c, p); }
  return p;
}
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/* ---------- what falls, per season ---------- */
const FALLING = {
  spring: { kind: 'petal', pal: P.spring, lo: 4, hi: 7 },
  summer: { kind: 'leaf', pal: P.summer, lo: 3, hi: 7 },
  autumn: { kind: 'leaf', pal: P.autumn, lo: 2, hi: 7 },
  winter: { kind: 'snow', pal: P.snow, lo: 3, hi: 4 },
};
const FALL = { leaf: 12, snow: 9, petal: 8, fruit: 30 };
const FLUTTER = { leaf: 7, snow: 2.5, petal: 7, fruit: 0 };
const AMBIENT = { spring: 1.4, summer: 0.08, autumn: 1.8, winter: 9 }; // summer leaves hold on
// a tumbling leaf: two tones, four poses
const POSES = [[[0, 0, 0], [1, 0, 1]], [[0, 0, 0], [1, 1, 1]], [[0, 0, 0], [0, 1, 1]], [[1, 0, 0], [0, 1, 1]]];
const RED = pk([168, 36, 22]);

/* ---------- mount ---------- */
export function mountSeasonalTree(container, opts = {}) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let season = SEASONS.includes(opts.season) ? opts.season : 'spring';

  const canvas = document.createElement('canvas');
  canvas.className = 'seasonal-tree__canvas';
  canvas.width = W;
  canvas.height = H;
  canvas.setAttribute('role', 'img');
  Object.assign(canvas.style, { display: 'block', imageRendering: 'pixelated', touchAction: 'pan-y' });
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);

  const F = {};
  for (const s of SEASONS) F[s] = paintSeason(s);
  const CROWN = F.summer; // the full crown, for the dissolve's slight lean towards the edge
  const cur = F[season].px.slice();
  let pend = null;
  let lightsT0 = null; // when the winter lights started switching on
  const parts = [], holes = new Map(), flowers = [], fruits = [], reds = [], visitors = [];
  const piles = Array.from({ length: W }, () => []);
  const live = () => F[season];
  const settled = (i) => cur[i] === F[season].px[i] && !holes.has(i);
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = c; };

  // whole device pixels per art pixel keeps every square identical
  function fit() {
    const cssW = container.clientWidth || 320, dpr = window.devicePixelRatio || 1;
    const scale = Math.max(1, Math.floor((cssW * dpr) / W));
    canvas.style.width = (W * scale) / dpr + 'px';
    canvas.style.height = (H * scale) / dpr + 'px';
    canvas.style.margin = '0 auto';
  }

  /* ---- falling pieces ---- */
  function piece() {
    const f = FALLING[season], k = f.lo + ((Math.random() * (f.hi - f.lo + 1)) | 0);
    return { kind: f.kind, c: pk(f.pal[k]), c2: pk(f.pal[Math.max(0, k - 2)]) };
  }
  function spawn(x, y, burst, over) {
    const p = over || piece(), a = Math.random() * Math.PI * 2, sp = burst ? 6 + Math.random() * 10 : 0;
    parts.push({
      x, y, kind: p.kind, c: p.c, c2: p.c2, ph: Math.random() * 6, spin: 2.5 + Math.random() * 3,
      vx: burst ? Math.cos(a) * sp : (Math.random() - 0.5) * 6,
      vy: burst ? -Math.abs(Math.sin(a)) * sp - 2 : -1 - Math.random() * 3,
    });
    if (parts.length > 500) parts.shift();
  }
  // stack on the grass; a full column spills to its lower neighbour
  function land(q, now) {
    let x = Math.round(q.x);
    const S = live();
    for (let k = 0; k < 3; k++) {
      if (x < 0 || x >= W || S.gtop[x] > H) return false;
      const h = piles[x].length, hl = x > 0 ? piles[x - 1].length : 9, hr = x < W - 1 ? piles[x + 1].length : 9;
      if (h === 0 || h <= Math.min(hl, hr) + 1) break;
      x += hl < hr ? -1 : 1;
    }
    if (x < 0 || x >= W || S.gtop[x] > H || piles[x].length >= 4) return false;
    piles[x].push({ c: q.c, until: now + 7 + Math.random() * 4 });
    return true;
  }

  /* ---- visitors ---- */
  let nextVisit = performance.now() / 1000 + 2;
  // spring keeps 2–3 butterflies around; summer has a bird; autumn a squirrel; winter none
  let butterflyCount = 2 + ((Math.random() * 2) | 0);
  function addButterfly(now) {
    const [w, w2] = BUTTERFLIES[visitors.filter((v) => v.kind === 'fly').length % BUTTERFLIES.length];
    const fromLeft = Math.random() < 0.5;
    visitors.push({ kind: 'fly', w, w2, t0: now, x: fromLeft ? -3 : W + 3, y: 40 + Math.random() * 50, tx: C, ty: 60, ph: Math.random() * 6, speed: 9 + Math.random() * 5 });
  }
  function newVisitor(now) {
    const S = live(), fromLeft = Math.random() < 0.5;
    if (season === 'autumn') {
      if (!visitors.some((v) => v.kind === 'sq')) visitors.push({ kind: 'sq', t0: now, dir: fromLeft ? 1 : -1 });
      return;
    }
    if (season !== 'summer' || !S.perches.length || visitors.some((v) => v.kind === 'bird')) return;
    const p = S.perches[(Math.random() * S.perches.length) | 0];
    visitors.push({
      kind: 'bird', b: BIRD[season], t0: now, px: p % W, py: ((p / W) | 0) - 1,
      sx: fromLeft ? -6 : W + 6, sy: 6 + Math.random() * 16, stay: 3 + Math.random() * 3, face: fromLeft ? 1 : -1, exit: fromLeft ? 1 : -1,
    });
  }
  function sprite(rows, x, y, v, flip, rot) {
    const h = rows.length, w = rows[0].length;
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        const ch = rows[r][c];
        if (ch === '.') continue;
        let dx = flip ? w - 1 - c : c, dy = r - h + 1;
        if (rot) { const t = dx; dx = -dy; dy = -t; } // facing right → facing up, to climb
        const col = spriteColor(ch, v);
        if (col) put(Math.round(x + dx), Math.round(y + dy), col);
      }
  }
  const perchStillThere = (x, y) => { const i = Math.round(y) * W + Math.round(x); return i >= 0 && i < N && cur[i] !== 0 && !holes.has(i); };
  const BIRD_FLY = 1.1;
  function drawVisitors(now, dt) {
    for (let k = visitors.length - 1; k >= 0; k--) {
      const v = visitors[k], a = now - v.t0;
      if (v.kind === 'bird') {
        if (a < BIRD_FLY) {
          const t = easeInOut(a / BIRD_FLY), x = v.sx + (v.px - v.sx) * t, y = v.sy + (v.py - v.sy) * t - Math.sin(t * Math.PI) * 10;
          sprite(a > BIRD_FLY - 0.25 ? SPR.birdSit : ((now * 10) | 0) % 2 ? SPR.birdUp : SPR.birdDown, x - 2, y, v, v.face < 0);
        } else if (a < BIRD_FLY + v.stay) {
          const s = a - BIRD_FLY;
          if (!perchStillThere(v.px, v.py + 1)) { v.stay = s; continue; }
          const hop = ((s * 0.9) | 0) % 3 === 1 && s % 1.1 < 0.15 ? 1 : 0;
          const face = ((s / 1.4) | 0) % 2 ? -v.face : v.face;
          sprite(SPR.birdSit, v.px - 2, v.py - hop, v, face < 0);
        } else {
          const t = (a - BIRD_FLY - v.stay) / 1;
          if (t > 1) { visitors.splice(k, 1); continue; }
          sprite(((now * 12) | 0) % 2 ? SPR.birdUp : SPR.birdDown, v.px + v.exit * t * t * 110 - 2, v.py - t * 60, v, v.exit < 0);
        }
      } else if (v.kind === 'fly') {
        // wander from point to point around the crown, bobbing as it goes
        const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy);
        if (d < 3) { v.tx = 18 + Math.random() * (W - 36); v.ty = 22 + Math.random() * 74; }
        else { const step = Math.min(d, v.speed * dt); v.x += (dx / d) * step; v.y += (dy / d) * step; }
        const y = v.y + Math.sin(a * 4.3 + v.ph) * 2.5;
        const f = ((now * 10 + v.ph) | 0) % 4;
        sprite(f === 0 ? SPR.flyOpen : f === 2 ? SPR.flyShut : SPR.flyHalf, v.x - 2, y, v, false);
      } else {
        // squirrel: run in, climb the trunk, sit at the fork, climb down, run off
        const base = GY - 2, fork = GY - 31, runIn = 1.1, climb = 1, sit = 2.5, down = 0.8, runOut = 1.1;
        const enterX = v.dir > 0 ? -7 : W + 7, tx = trunkX(base), run = ((now * 9) | 0) % 2 ? SPR.sqRun1 : SPR.sqRun2;
        if (a < runIn) sprite(run, enterX + (tx - enterX - (v.dir > 0 ? 5 : -5)) * (a / runIn), base, v, v.dir < 0);
        else if (a < runIn + climb) { const y = base + (fork - base) * easeInOut((a - runIn) / climb); sprite(run, trunkX(y) - 1, y, v, false, true); }
        else if (a < runIn + climb + sit) sprite(SPR.sqSit, trunkX(fork) + 1, fork - 1, v, (((a - runIn - climb) / 1.1) | 0) % 2 === 1);
        else if (a < runIn + climb + sit + down) { const y = fork + (base - fork) * easeInOut((a - runIn - climb - sit) / down); sprite(run, trunkX(y) - 1, y - 5, v, false); }
        else {
          const t = (a - runIn - climb - sit - down) / runOut;
          if (t > 1) { visitors.splice(k, 1); continue; }
          sprite(run, tx + v.dir * t * (W / 2 + 10), base, v, v.dir < 0);
        }
      }
    }
  }

  /* ---- season change: colour seeps in from the crown's edge ---- */
  function setSeason(s) {
    if (!SEASONS.includes(s) || s === season) return;
    const A = F[season], B = F[s], from = season, now = performance.now() / 1000;
    season = s;
    flowers.length = fruits.length = reds.length = parts.length = 0;
    holes.clear();
    for (const p of piles) p.length = 0;
    visitors.length = 0; // each season only shows its own visitors, so the old ones go at once
    nextVisit = now + 2.5;
    const D = reduce ? 0 : SPREAD, ii = [], tt = [];
    for (let i = 0; i < N; i++) {
      if (cur[i] === B.px[i]) continue;
      const x = i % W, y = (i / W) | 0;
      // the crown dissolves: pixels change in a scattered speckle across the whole crown at
      // once, leaning a little towards the edge so it still starts from the outside.
      // Grass turns from the mound's edges
      let t;
      if (A.leaf[i] || B.leaf[i] || y < GY - 3) t = h2(x, y, 37) * 0.8 + CROWN.dist[i] * 0.2;
      else t = Math.max(0, 1 - Math.abs(x - C) / 46) * 0.6;
      ii.push(i);
      tt.push(now + (t + h2(x, y, 31) * 0.14) * D);
    }
    const order = ii.map((_, k) => k).sort((a, b) => tt[a] - tt[b]);
    pend = { i: Int32Array.from(order, (k) => ii[k]), t: Float64Array.from(order, (k) => tt[k]), k: 0, from };
    canvas.setAttribute('aria-label', `Pixel tree in ${s}`);
    opts.onChange?.(s);
  }
  function stepSeason(now) {
    if (!pend) return;
    const A = F[pend.from], B = F[season];
    while (pend.k < pend.i.length && pend.t[pend.k] <= now) {
      const i = pend.i[pend.k++];
      if ((A.leaf[i] || B.leaf[i]) && !reduce && Math.random() < (season === 'summer' ? 0.002 : 0.025)) spawn(i % W, (i / W) | 0);
      cur[i] = B.px[i];
    }
    if (pend.k >= pend.i.length) pend = null;
  }

  /* ---- pointer ---- */
  function near(x, y, r) {
    const L = live().list;
    for (let k = 0; k < 40; k++) {
      const i = L[(Math.random() * L.length) | 0];
      if (Math.hypot((i % W) - x, ((i / W) | 0) - y) <= r && settled(i)) return i;
    }
    return -1;
  }
  const artXY = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  let lastHover = 0;
  // hover: the tree stays still, the season adds a small extra
  const onMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const [x, y] = artXY(e), now = performance.now() / 1000;
    const over = near(x, y, 4) >= 0;
    canvas.style.cursor = over ? 'pointer' : '';
    if (!over || now - lastHover < 0.09 || pend) return;
    lastHover = now;
    const i = near(x, y, 9);
    if (i < 0) return;
    const ix = i % W, iy = (i / W) | 0;
    if (season === 'spring') {
      if (flowers.length < 40) flowers.push({ x: ix, y: iy, t0: now });
    } else if (season === 'summer') {
      if (fruits.length < 14 && !fruits.some((f) => Math.abs(f.x - ix) < 4 && Math.abs(f.y - iy) < 4)) fruits.push({ x: ix, y: iy, t0: now });
    } else if (season === 'autumn') {
      reds.push({ is: [i, i + 1, i + W].filter((j) => F.autumn.leaf[j] && !holes.has(j)), t0: now });
    } else {
      for (let k = 0, n = 0; k < 8 && n < 4; k++) {
        const j = near(ix, iy, 5);
        if (j < 0) break;
        holes.set(j, now + 6);
        spawn(j % W, (j / W) | 0);
        n++;
      }
    }
  };
  const onLeave = () => { canvas.style.cursor = ''; };
  // click / tap: shake a burst loose (and startle a perched bird)
  const onDown = (e) => {
    if (pend) return;
    const [x, y] = artXY(e);
    if (near(x, y, 6) < 0) return;
    const now = performance.now() / 1000, S = live();
    const burst = season === 'summer' ? 4 : 34; // summer leaves are still green and hold on
    for (let k = 0, t = 0; k < burst && t < 300; t++) {
      const i = S.list[(Math.random() * S.list.length) | 0];
      if (Math.hypot((i % W) - x, ((i / W) | 0) - y) > 16 || holes.has(i)) continue;
      spawn(i % W, (i / W) | 0, true);
      if (Math.random() < 0.5) holes.set(i, now + 4 + Math.random() * 3);
      k++;
    }
    for (const v of visitors) if (v.kind === 'bird') { const s = now - v.t0 - BIRD_FLY; if (s > 0 && s < v.stay) v.stay = s; }
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);

  /* ---- loop ---- */
  let raf = 0, last = performance.now(), visible = true;
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const now = ms / 1000, dt = Math.min(0.05, (ms - last) / 1000);
    last = ms;
    stepSeason(now);
    const S = live();

    if (!reduce && !pend && now > nextVisit && visitors.length < 2) { newVisitor(now); nextVisit = now + 5 + Math.random() * 5; }
    if (!reduce && !pend && season === 'spring' && visitors.filter((v) => v.kind === 'fly').length < butterflyCount && now > nextVisit - 4) addButterfly(now);
    if (!reduce && !pend && Math.random() < AMBIENT[season] * dt) {
      if (season === 'winter') spawn(Math.random() * W, -1);
      else { const i = S.list[(Math.random() * S.list.length) | 0]; spawn(i % W, (i / W) | 0); }
    }
    for (let k = reds.length - 1; k >= 0; k--) {
      const r = reds[k];
      if (now - r.t0 <= 0.45) continue;
      for (const j of r.is) { spawn(j % W, (j / W) | 0, false, { kind: 'leaf', c: pk([180, 40, 24]), c2: pk([120, 26, 18]) }); holes.set(j, now + 6); }
      reds.splice(k, 1);
    }
    for (let k = parts.length - 1; k >= 0; k--) {
      const q = parts[k];
      q.vy += (FALL[q.kind] - q.vy) * Math.min(1, dt * 2);
      q.vx *= Math.pow(0.2, dt);
      q.x += (q.vx + Math.sin(now * 2.6 + q.ph) * FLUTTER[q.kind]) * dt;
      q.y += q.vy * dt;
      const gx = Math.round(q.x);
      if (gx >= 0 && gx < W && S.gtop[gx] <= H && q.y >= S.gtop[gx] - 1 - piles[gx].length) {
        if (q.kind === 'fruit' || land(q, now)) { parts.splice(k, 1); continue; }
      }
      if (q.y > H + 2 || q.x < -4 || q.x > W + 4) parts.splice(k, 1);
    }
    for (const p of piles) while (p.length && p[p.length - 1].until < now) p.pop();

    // compose the frame
    buf.set(cur);
    for (const [i, until] of holes) { if (now > until) holes.delete(i); else buf[i] = 0; }
    for (const r of reds) for (const j of r.is) buf[j] = RED;
    for (let k = flowers.length - 1; k >= 0; k--) {
      const f = flowers[k], a = now - f.t0;
      if (a > 3.5) { flowers.splice(k, 1); continue; }
      if (a < 0.15 || a > 3.25) put(f.x, f.y, pk([214, 112, 150]));
      else {
        put(f.x, f.y, pk([255, 214, 110]));
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(f.x + dx, f.y + dy, pk([255, 246, 250]));
      }
    }
    for (let k = fruits.length - 1; k >= 0; k--) {
      const f = fruits[k], a = now - f.t0;
      if (a > 6) { spawn(f.x, f.y, false, { kind: 'fruit', c: pk([178, 34, 34]), c2: pk([150, 26, 30]) }); fruits.splice(k, 1); continue; }
      if (a < 0.15) put(f.x, f.y, pk([150, 30, 30]));
      else {
        put(f.x, f.y - 1, pk([60, 80, 30])); put(f.x, f.y, pk([255, 150, 130])); put(f.x + 1, f.y, pk([200, 40, 38]));
        put(f.x, f.y + 1, pk([190, 36, 36])); put(f.x + 1, f.y + 1, pk([150, 26, 30]));
      }
    }
    for (let x = 0; x < W; x++) {
      const p = piles[x], top = S.gtop[x];
      for (let k = 0; k < p.length; k++) put(x, top - 1 - k, p[k].c);
    }
    // canopy shadow with sun flecks drifting through it
    const sx = C + 5, drift = reduce ? 0 : now * 2.2;
    for (let x = sx - 44; x <= sx + 44; x++) {
        if (x < 0 || x >= W) continue;
        const top = S.gtop[x];
        if (top > H) continue;
        const ex = (x - sx) / 44;
        for (let y = top - 4; y < top + 5; y++) {
          if (y < 0) continue;
          const i = y * W + x, c = buf[i];
          if (!(c >>> 24) || (y < top && !S.gnd[i] && !piles[x].length)) continue;
          const m = 1 - ex * ex - Math.max(0, y - top) * 0.1;
          if (m <= 0.12 || n2((x + drift) * 0.2, y * 0.8, 41) > 0.66) continue;
          buf[i] = dim(c, m > 0.55 ? 0.58 : 0.76);
        }
      }
    // winter lights: each string draws itself along the branches and round the trunk, its
    // bulbs warming up as it reaches them; after that each bulb twinkles at its own pace
    if (season !== 'winter' || pend) lightsT0 = null;
    else {
      if (lightsT0 === null) lightsT0 = now;
      const Lt = S.lights, since = reduce ? 99 : now - lightsT0;
      const rgbAt = (j) => { const c = buf[j]; return c >>> 24 ? [c & 255, (c >>> 8) & 255, (c >>> 16) & 255] : WINTER_BG; };
      const blend = (a, b, t) => a.map((v, n) => v + (b[n] - v) * t);
      // the string draws itself in; each pixel fades up as the drawing reaches it
      for (let w = 0; w < Lt.wire.length; w++) {
        const i = Lt.wire[w], a = Math.min(1, (since - Lt.wireT[w]) / 0.1);
        if (a > 0 && !holes.has(i)) buf[i] = pk(blend(rgbAt(i), WIRE, a));
      }
      // bulbs: a soft halo first, then a 1×2 bulb with a near-white hot centre on top
      const lit = [];
      for (const b of Lt.bulbs) {
        // a bulb warms up just after the string reaches it
        const warm = Math.max(0, Math.min(1, (since - b.t - 0.05) / 0.28));
        if (warm <= 0) continue;
        const hue = (BULB_HUES[b.k % BULB_HUES.length] + (reduce ? 0 : now * 20)) % 360;
        const twinkle = reduce ? 1 : 0.78 + 0.22 * Math.sin(now * b.sp + b.ph);
        lit.push(b, hsl(hue, 1, 0.58), twinkle * warm * warm * (3 - 2 * warm));
      }
      for (let q = 0; q < lit.length; q += 3) {
        const b = lit[q], col = lit[q + 1], on = lit[q + 2];
        const bx = b.i % W, by = (b.i / W) | 0;
        for (let dy = -3; dy <= 4; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            const d = Math.hypot(dx, dy - 0.5);
            if (d > 3.4 || d < 0.6) continue;
            const x = bx + dx, y = by + dy;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const j = y * W + x, f = (1 - d / 3.4) ** 1.6 * on * (buf[j] >>> 24 ? 0.55 : 0.7);
            buf[j] = pk(blend(rgbAt(j), col, f));
          }
      }
      for (let q = 0; q < lit.length; q += 3) {
        const b = lit[q], col = lit[q + 1], on = lit[q + 2];
        const core = blend(col, [255, 255, 255], 0.45 * on);
        buf[b.i] = pk(blend(WIRE, core, on));
        if (b.i + W < N) buf[b.i + W] = pk(blend(WIRE, col, on));
      }
    }
    drawVisitors(now, dt);
    for (const q of parts) {
      const x = Math.round(q.x), y = Math.round(q.y);
      if (q.kind === 'leaf') {
        const pose = POSES[((((now * q.spin + q.ph) | 0) % 4) + 4) % 4];
        for (const [dx, dy, t] of pose) put(x + dx, y + dy, t ? q.c2 : q.c);
      } else if (q.kind === 'fruit') { put(x, y, q.c); put(x + 1, y, q.c2); }
      else put(x, y, q.c);
    }
    ctx.putImageData(img, 0, 0);
  }

  const ro = new ResizeObserver(fit);
  ro.observe(container);
  fit();
  canvas.setAttribute('aria-label', `Pixel tree in ${season}`);
  const io = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !visible) { last = performance.now(); raf = requestAnimationFrame(frame); }
    if (!entry.isIntersecting) cancelAnimationFrame(raf);
    visible = entry.isIntersecting;
  });
  io.observe(container);
  raf = requestAnimationFrame(frame);

  return {
    setSeason,
    getSeason: () => season,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.remove();
    },
  };
}

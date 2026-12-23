/**
 * The seven worlds the office can be in: the same floor plan (the coffee
 * corner, six desks, the meeting table, the rack, your glass office), each
 * built of its own materials, with its own windows, lamps and things.
 * x in the picture = 67 px a metre at the feet's line; the room goes from
 * z = -1.2 (its open front) to 4.2 (the wall with the windows).
 */
import { Scene, M4, F, V, rng, col } from './mesh.mjs';
import { T } from './textures.mjs';
import { addDesk, screenMatrix, SCREEN, DESK } from './props.mjs';
import { addChair } from './people.mjs';

export const PPM = 67, CAMX = 960 / 67, D = 22, H = 3.6;
export const VIEW = { w: 1920, h: 462, D, H, ppm: PPM, camX: CAMX, cx: 960, floorY: 380, x0: 0, y0: 0 };
/** Seats, in office pixels: six desks, two at the meeting table (the last faces left), yours. */
export const SEATS = [533, 638, 741, 844, 948, 1051, 1172, 1292], BOSS = 1806;
export const G = { sky: 0, sun: 1, lamps: 2, accent: 3, seat: 4, boss: 12, green: 13, red: 14, fill: 15, air: 16, n: 17 };
/** A point of the room on the picture. */
export const project = ([x, y, z]) => { const k = (PPM * D) / (D + z); return [960 + (x - CAMX) * k, 380 - H * PPM + (H - y) * k]; };

const BACK = 4.2, FRONT = -1.2, TOP = 5.0, WALL = 4.55, GLASSX = 25.02;

export const WORLDS = {
  modern: {
    floor: { c: '#5a606e', c2: '#aab2c0', tex: T.terrazzo, rough: 0.2, f0: 0.06 }, wall: { c: '#566079', tex: T.plaster, rough: 0.9 }, side: { c: '#7a4f30', c2: '#3a2112', tex: T.slats, p: [0.085], rough: 0.45 },
    ceil: { c: '#2a2e38', rough: 0.9 }, frame: '#14171d', trim: '#c98b52', wood: ['#8a5a36', '#4c2c17'], leg: '#1b1e25', soft: '#c9642f', soft2: '#d8d3c8', rug: ['#28405e', '#c98b52'],
    windows: [[5.3, 24.4, 0.25, 4.45, 1.9, 0]], coffee: [0.6, 4.0, 0.9, 4.2], sun: [0.55, 0.62, 0.8], sunC: [15, 12.4, 9], sky: [4.6, 5.8, 7.6], lamp: 'line', lampC: [1, 0.8, 0.58], accent: [1, 0.55, 0.22], night: [0.35, 0.5, 1],
  },
  nordic: {
    floor: { c: '#d9b88c', c2: '#b58a5c', tex: T.planks, p: [0.17, 2.1], rough: 0.32 }, wall: { c: '#eceae4', tex: T.plaster, rough: 0.9 }, side: { c: '#dfe3df', tex: T.plaster, rough: 0.9 },
    ceil: { c: '#e6d2b4', c2: '#c9a578', tex: T.planks, p: [0.3, 5], rough: 0.7 }, frame: '#d8b48a', trim: '#7fa08e', wood: ['#e0bd8e', '#bd9262'], leg: '#f1efe9', soft: '#6f9a8d', soft2: '#efe6d6', rug: ['#e9e1d2', '#56786e'],
    windows: [[5.6, 11.2, 0.75, 4.2, 1.87, 1.2], [12.3, 17.9, 0.75, 4.2, 1.87, 1.2], [19.0, 24.3, 0.75, 4.2, 1.77, 1.2]], coffee: [0.7, 3.9, 1.1, 4.0], sun: [-0.5, 0.55, 0.8], sunC: [14, 11.6, 8.6], sky: [5.6, 6.2, 7], lamp: 'globe', grey: 0.12, lampN: 1.9, lampC: [1, 0.83, 0.62], accent: [1, 0.72, 0.4], night: [0.4, 0.6, 1],
  },
  loft: {
    floor: { c: '#755443', c2: '#47322a', tex: T.planks, p: [0.2, 2.4], rough: 0.3, f0: 0.05 }, wall: { c: '#8f4b37', c2: '#75685e', tex: T.brick, rough: 0.88 }, side: { c: '#8f4b37', c2: '#75685e', tex: T.brick, rough: 0.88 },
    ceil: { c: '#2b2523', rough: 0.9 }, frame: '#1a2226', trim: '#c98a3c', wood: ['#9a6840', '#5f3b22'], leg: '#1c1f22', soft: '#2f6466', soft2: '#cdb288', rug: ['#6a3230', '#c2a36c'], shade: '#24594c',
    windows: [[5.5, 10.3, 0.85, 4.45, 0.96, 0.8], [11.6, 16.4, 0.85, 4.45, 0.96, 0.8], [19.9, 24.4, 0.85, 4.45, 0.9, 0.8]], coffee: [0.9, 3.7, 1.3, 4.1], sun: [0.6, 0.5, 0.8], sunC: [16, 12, 7.6], sky: [4.6, 5.3, 6.4], lamp: 'enamel', lampC: [1, 0.7, 0.38], accent: [1, 0.6, 0.26], night: [0.4, 0.55, 1], ducts: true, green: true, arch: 0.75, strings: 'warm', clock: 10.95,
  },
  retro: {
    floor: { c: '#221a38', c2: '#0c0916', tex: T.tiles, p: [0.75, 0.75, 0.25], rough: 0.09, f0: 0.08 }, wall: { c: '#3a2360', tex: T.panels, c2: '#1a0f33', p: [1.1, 0, 0], rough: 0.5 }, side: { c: '#2a1a4c', tex: T.panels, c2: '#140b28', p: [0.5, 0, 0], rough: 0.5 },
    ceil: { c: '#161024', rough: 0.8 }, frame: '#1c1230', trim: '#ff3fa4', wood: ['#5a3a78', '#36214e'], leg: '#e8e2f2', soft: '#e0357f', soft2: '#27c7d8', rug: ['#1b1440', '#e0357f'], crt: true,
    windows: [[5.8, 11.0, 0.7, 4.0, 2.6, 0], [12.4, 17.6, 0.7, 4.0, 2.6, 0], [19.2, 24.2, 0.7, 4.0, 2.5, 0]], coffee: [0.8, 3.8, 1.2, 3.9], sun: [-0.45, 0.45, 0.85], sunC: [16, 9.6, 8], sky: [6, 5, 7.2], lamp: 'line', lampC: [0.8, 0.62, 1], accent: [1, 0.12, 0.55], accent2: [0.08, 0.75, 1], night: [0.5, 0.3, 1], neon: true,
  },
  tropical: {
    floor: { c: '#b98654', c2: '#7f5230', tex: T.planks, p: [0.2, 3], rough: 0.36 }, wall: { c: '#e9dcc2', tex: T.plaster, rough: 0.9 }, side: { c: '#d3a566', c2: '#9c6c36', tex: T.slats, p: [0.07], rough: 0.6 },
    ceil: { c: '#c79a5c', c2: '#8a6232', tex: T.slats, p: [0.09], rough: 0.8 }, frame: '#8a5a32', trim: '#1fa79b', wood: ['#b9804a', '#7c4e28'], leg: '#7a4e2a', soft: '#ff7f61', soft2: '#26b0a4', rug: ['#f3e6c8', '#1fa79b'],
    windows: [[5.2, 17.9, 0.12, 4.3, 3.17, 0], [19.0, 24.5, 0.12, 4.3, 2.75, 0]], coffee: [0.5, 4.1, 1.05, 4.2], sun: [0.5, 0.7, 0.75], sunC: [17, 14.4, 10.4], sky: [5.4, 6.8, 7.8], lamp: 'rattan', grey: 0.11, lampN: 2, lampC: [1, 0.75, 0.45], accent: [1, 0.7, 0.32], night: [0.35, 0.6, 1], strings: true,
  },
  cabin: {
    floor: { c: '#8a5630', c2: '#51301a', tex: T.planks, p: [0.24, 2.6], rough: 0.38 }, wall: { c: '#a56a3a', c2: '#6a3d1e', tex: T.logs, p: [0.36], rough: 0.6 }, side: { c: '#a56a3a', c2: '#6a3d1e', tex: T.logs, p: [0.36], rough: 0.6 },
    ceil: { c: '#6d4224', c2: '#442612', tex: T.planks, p: [0.3, 5], rough: 0.8 }, frame: '#5a3419', trim: '#c23b2e', wood: ['#a66c3c', '#6b3f20'], leg: '#4a2b15', soft: '#a83228', soft2: '#efe3cb', rug: ['#efe3cb', '#a83228'],
    windows: [[5.6, 10.3, 0.85, 4.0, 1.57, 1.6], [15.6, 18.4, 0.85, 4.0, 1.4, 1.6], [19.8, 24.3, 0.85, 4.0, 1.5, 1.6]], coffee: [0.8, 3.8, 1.2, 3.8], sun: [-0.55, 0.42, 0.85], sunC: [13, 11, 8.6], sky: [5, 5.9, 7.4], lamp: 'lantern', lampC: [1, 0.66, 0.34], accent: [1, 0.5, 0.18], night: [0.35, 0.5, 1], fire: true, beams: true,
  },
  space: {
    floor: { c: '#aab3c2', c2: '#4b5668', tex: T.tiles, p: [1.2, 1.2, 0.08], rough: 0.13, f0: 0.07 }, wall: { c: '#dfe5ee', tex: T.panels, p: [1.6, 1.25, 0], rough: 0.4 }, side: { c: '#cfd7e3', tex: T.panels, p: [1.35, 1.25, 0], rough: 0.4 },
    ceil: { c: '#8f9aac', tex: T.panels, p: [1.2, 1.2, 0], rough: 0.5 }, frame: '#eef2f8', trim: '#25c6f0', wood: ['#eef1f6', '#cfd6e2'], leg: '#9aa5b8', soft: '#2f6fe0', soft2: '#f2f5fa', rug: ['#1c2a48', '#25c6f0'], plain: true,
    windows: [[5.9, 17.6, 0.7, 4.3, 5.85, 0], [19.3, 24.2, 0.7, 4.3, 4.9, 0]], coffee: [0.9, 3.7, 1.2, 4.0], sun: [0.55, 0.5, 0.8], sunC: [13, 13, 14], sky: [2.4, 4.4, 8.2], lamp: 'line', lampC: [0.82, 0.92, 1], grey: 0.07, accent: [0.1, 0.72, 1], night: [0.3, 0.55, 1], round: true, station: true,
  },
};

const k3 = (c, k) => c.map((v) => v * k);

export function buildOffice(name) {
  const W = WORLDS[name], s = new Scene(), r = rng(name.length * 977 + 5);
  const mat = (c, o = {}) => s.material({ c, ...o });
  const M = {
    floor: s.material(W.floor), wall: s.material(W.wall), side: s.material(W.side), ceil: s.material(W.ceil), frame: mat(W.frame, { rough: 0.4 }), trim: mat(W.trim, { rough: 0.35, metal: 0 }),
    wood: W.plain ? mat(W.wood[0], { rough: 0.25 }) : s.material({ c: W.wood[0], c2: W.wood[1], tex: T.wood, p: [1, 2], rough: 0.36 }), woodx: W.plain ? mat(W.wood[0], { rough: 0.25 }) : s.material({ c: W.wood[0], c2: W.wood[1], tex: T.wood, p: [1, 0], rough: 0.42 }), woody: W.plain ? mat(W.wood[1], { rough: 0.3 }) : s.material({ c: W.wood[0], c2: W.wood[1], tex: T.wood, p: [1, 1], rough: 0.42 }),
    leg: mat(W.leg, { rough: 0.35 }), dark: mat('#1a1c21', { rough: 0.35 }), black: mat('#08090b', { rough: 0.12 }), steel: mat('#b9bfc8', { rough: 0.25, metal: 1 }), white: mat('#f2f1ed', { rough: 0.35 }), soft: mat(W.soft, { rough: 0.9, tex: T.cloth }), soft2: mat(W.soft2, { rough: 0.9, tex: T.cloth }), clay: mat('#b8683f', { rough: 0.8 }), pot: mat('#e9e5dc', { rough: 0.4 }), soil: mat('#2b1c12', { rough: 1 }),
    leaf: s.material({ c: '#2c6a3c', tex: T.leaf, rough: 0.42 }), leaf2: s.material({ c: '#5c8f45', tex: T.leaf, rough: 0.45 }), leaf3: s.material({ c: '#1c4c36', tex: T.leaf, rough: 0.4 }), stem: mat('#5a4226', { rough: 0.8 }), glass: s.material({ c: [0.97, 0.985, 0.98], flags: F.glass }), clear: s.material({ c: [0.985, 0.99, 0.99], flags: F.glass }), key: mat(W.crt ? '#cfc6ae' : W.plain ? '#e4e8ef' : '#24272d', { rough: 0.4 }), cap: mat(W.crt ? '#efe8d4' : W.plain ? '#ffffff' : '#363a43', { rough: 0.45 }), paper: mat('#f6f2e7', { rough: 0.9 }), box: mat('#b98d5c', { rough: 0.9 }), box2: mat('#a87c4c', { rough: 0.9 }),
  };
  M.top = M.wood;
  const glow = (c, k, group = G.accent) => s.material({ c: [0, 0, 0], e: k3(c, k), group });

  // ---- The shell ----
  s.span(-0.6, -1.1, FRONT, 29.3, 0, BACK + 0.4, M.floor);
  // The building cut open: the slab's edge, a beam with its rivets, the wall going on below and above.
  const slab = mat(W.slab ?? '#5b5650', { rough: 0.8, tex: T.concrete }), beam = mat(W.frame, { rough: 0.5 }), Z = FRONT - 0.1;
  s.span(-0.6, -0.12, Z - 0.1, 29.3, 0.0, FRONT + 0.01, slab, 0.02); s.span(-0.6, -0.4, Z, 29.3, -0.12, FRONT, beam); s.span(-0.6, -0.17, Z - 0.05, 29.3, -0.12, FRONT, beam, 0.008); s.span(-0.6, -0.42, Z - 0.05, 29.3, -0.37, FRONT, beam, 0.008);
  for (let X = 0.2; X < 29; X += 0.42) s.ellipsoid(X, -0.27, Z, 0.022, 0.022, 0.014, beam, 8);
  for (let X = 1.4; X < 29; X += 2.9) s.span(X - 0.05, -0.38, Z - 0.03, X + 0.05, -0.16, Z, beam, 0.006);
  s.span(-0.6, -1.4, Z + 0.03, 29.3, -0.42, FRONT, M.side);
  s.span(-0.6, TOP, Z - 0.04, 29.3, TOP + 0.1, FRONT + 0.02, slab, 0.015); s.span(-0.6, TOP + 0.1, Z, 29.3, TOP + 2, FRONT + 0.02, M.side);
  s.span(-0.6, TOP, FRONT, 29.3, TOP + 0.3, BACK + 0.4, M.ceil);
  s.span(-0.7, 0, FRONT, 0, TOP, BACK, M.side); s.span(28.62, 0, FRONT, 29.3, TOP, BACK, M.side);
  // The partition between the coffee corner and the desks, with the door in and out.
  s.span(4.42, 0, 0.35, 4.62, TOP, 0.75, M.side); s.span(4.42, 0, 1.75, 4.62, TOP, BACK, M.side); s.span(4.42, 2.25, 0.7, 4.62, TOP, 1.8, M.side);
  s.span(4.48, 0, 0.75, 4.56, 2.25, 1.75, M.woody); s.tube([[4.64, 1.0, 1.6], [4.66, 1.15, 1.6]], 0.018, M.steel, 8); for (const [a, b, y0, y1] of [[0.68, 0.76, 0, 2.3], [1.74, 1.82, 0, 2.3], [0.68, 1.82, 2.25, 2.33]]) s.span(4.4, y0, a, 4.645, y1, b, M.frame, 0.005);
  const exit = s.material({ c: [0, 0, 0], e: [0.2, 2.4, 0.7], group: G.accent }); s.span(4.62, 2.45, 1.05, 4.66, 2.62, 1.45, exit, 0.004);

  // The wall behind, around its windows, and the sky's light through each.
  const boss = [25.5, 28.3, ...(W.windows[0].slice(2, 4)), W.windows[0][5] ? 1.4 : 2.8, W.windows[0][5]];
  const coffee = [...W.coffee, 9, 0];
  const wins = [coffee, ...W.windows, boss];
  let x = -0.6;
  const wallPart = (x0, x1, y0, y1) => { if (x1 - x0 > 0.01 && y1 - y0 > 0.01) s.span(x0, y0, BACK, x1, y1, BACK + 0.35, x1 <= 4.7 && !['loft', 'cabin'].includes(name) ? M.wall : M.wall); };
  for (const [a, b, lo, hi, step, row] of wins) {
    wallPart(x, a, 0, TOP); wallPart(a, b, 0, lo); wallPart(a, b, hi, TOP); x = b;
    const arch = W.arch && row ? W.arch : 0, top = (q) => hi - arch + arch * Math.sqrt(Math.max(0, 1 - ((q - (a + b) / 2) / ((b - a) / 2)) ** 2));
    if (arch) { const n = 64, pts = [], st = s.material({ c: '#8a7d6e', rough: 0.8, tex: T.concrete }); for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n; s.span(p, Math.min(top(p), top(q)), BACK, q, hi, BACK + 0.35, M.wall); } for (let i = 0; i <= 28; i++) { const t = Math.PI * (i / 28), q = (a + b) / 2 - Math.cos(t) * (b - a) / 2; pts.push([q, top(q), BACK + 0.02]); } s.tube(pts, 0.045, M.frame, 8);
      // The arch's stones.
      for (let i = 0; i < 23; i++) { const t = Math.PI * ((i + 0.5) / 23), cx = (a + b) / 2, X = cx - Math.cos(t) * ((b - a) / 2 + 0.1), Y = hi - arch + Math.sin(t) * (arch + 0.1), nx = -Math.cos(t) / ((b - a) / 2), ny = Math.sin(t) / arch; s.with([M4.move(X, Y, BACK), M4.rotZ(Math.atan2(ny, nx) - Math.PI / 2)], () => s.rbox(0, 0.02, 0, 0.075 + 0.2 * Math.sin(t), 0.2, 0.05, 0.012, st)); } }
    const t = W.station ? 0.09 : 0.055, z = BACK + 0.12;
    s.span(a - 0.03, lo - 0.05, BACK - 0.06, b + 0.03, lo + 0.03, BACK + 0.3, M.frame, 0.01); if (!arch) s.span(a - 0.03, hi - 0.03, BACK - 0.03, b + 0.03, hi + 0.06, BACK + 0.3, M.frame, 0.01);
    for (const X of [a, b]) s.span(X - 0.045, lo, BACK - 0.03, X + 0.045, hi - arch, BACK + 0.3, M.frame, 0.01);
    for (let q = a + step; q < b - 0.2; q += step) s.span(q - t / 2, lo, z, q + t / 2, hi, z + 0.1, M.frame, 0.008);
    if (row) for (let q = hi - row; q > lo + 0.3; q -= row) s.span(a, q - t / 2, z, b, q + t / 2, z + 0.09, M.frame, 0.008);
    if (W.round) for (const [X, Y, u, v] of [[a, lo, 1, 1], [b, lo, -1, 1], [a, hi, 1, -1], [b, hi, -1, -1]]) { const n = V.norm([u, v, 0]); s.with([M4.move(X + u * 0.17, Y + v * 0.17, BACK + 0.13), M4.rotZ(Math.atan2(n[1], n[0]))], () => s.rbox(-0.1, 0, 0, 0.36, 0.8, 0.3, 0.02, M.frame)); }
    s.quad([a, lo, BACK + 0.2], [b, lo, BACK + 0.2], [b, hi, BACK + 0.2], [a, hi, BACK + 0.2], M.glass);
    s.rectLight([(a + b) / 2, (lo + hi) / 2, WALL], [-(b - a) / 2 - 0.35, 0, 0], [0, (hi - lo) / 2 + 0.35, 0], k3(W.sky, 0.8), G.sky, { portal: true, seen: 0.32 });
  }
  wallPart(x, 29.3, 0, TOP);
  // Skirting.
  s.span(4.62, 0, BACK - 0.03, 28.62, 0.1, BACK, M.frame, 0.004); s.span(0, 0, BACK - 0.03, 4.42, 0.1, BACK, M.frame, 0.004);

  // ---- Your glass office ----
  for (const z of [FRONT + 0.06, 0.55, 1.75, 2.95, BACK - 0.04]) s.span(GLASSX - 0.035, 0, z - 0.035, GLASSX + 0.035, TOP - 0.75, z + 0.035, M.frame, 0.006);
  for (const y of [0.04, 2.35, TOP - 0.75]) s.span(GLASSX - 0.035, y - 0.035, FRONT + 0.03, GLASSX + 0.035, y + 0.035, BACK, M.frame, 0.006);
  s.quad([GLASSX, 0, FRONT + 0.05], [GLASSX, 0, BACK], [GLASSX, TOP - 0.75, BACK], [GLASSX, TOP - 0.75, FRONT + 0.05], M.clear);
  s.span(GLASSX - 0.05, TOP - 0.75, FRONT, 28.65, TOP, FRONT + 0.12, M.wall); s.span(GLASSX - 0.05, TOP - 0.75, FRONT, GLASSX + 0.06, TOP, BACK, M.wall);
  s.span(GLASSX - 0.05, TOP - 0.8, FRONT - 0.03, 28.65, TOP - 0.72, FRONT + 0.14, M.frame, 0.006); s.tube([[GLASSX - 0.07, 0.85, 0.75], [GLASSX - 0.07, 1.35, 0.75]], 0.02, M.steel, 8);
  s.span(GLASSX + 0.04, TOP - 0.79, FRONT - 0.045, 28.6, TOP - 0.765, FRONT - 0.03, glow(W.accent, 0.8));

  // ---- Lamps ----
  const seatX = (i) => SEATS[i] / PPM;
  const lampAt = W.lamp === 'enamel' ? [6.4, 9.3, 12.2, 15.1, 22.4] : [6.4, 9.3, 12.2, 15.1, 18.35, 22.4];
  // From the viewer's side, soft and warm: what faces us is never black.
  for (const X of [4.5, 14.3, 24]) s.rectLight([X, 4.6, -5.5], [3.6, 0, 0], [0, 0.35, 0.5], k3(W.lampC, 5.5), G.lamps, { hidden: true });
  /** Light seen in the air, for the painting to add. */
  s.cones = []; const cone = (X, y, z, r, k = 1) => s.cones.push({ x: X, y, z, r, k });
  const lampK = W.lamp === 'line' ? 13 : 1;
  if (W.lamp === 'line') for (const X of [...lampAt, 2.2]) { s.span(X - 0.95, 4.06, 0.63, X + 0.95, 4.14, 0.77, M.dark, 0.01); for (const q of [-0.8, 0.8]) s.tube([[X + q, 4.14, 0.7], [X + q, TOP, 0.7]], 0.008, M.dark, 5); s.rectLight([X, 4.055, 0.7], [0.92, 0, 0], [0, 0, 0.055], k3(W.lampC, 170), G.lamps, { seen: 0.12 }); }
  void lampK;
  if (W.lamp === 'globe') for (const X of [...lampAt, 2.2]) for (const [dx, y, R] of [[-0.45, 3.75, 0.27], [0.4, 4.08, 0.2]]) { s.tube([[X + dx, y + R, 0.7], [X + dx, TOP, 0.7]], 0.008, M.dark, 5); s.bulb([X + dx, y, 0.7], R, k3(W.lampC, 13), G.lamps, { long: 0.88 }); }
  if (W.lamp === 'bulbs') for (const X of [...lampAt, 2.2]) for (const [dx, y, z] of [[-0.75, 3.6, 0.4], [-0.25, 3.95, 0.9], [0.3, 3.7, 0.6], [0.8, 4.05, 0.8]]) { s.tube([[X + dx, y + 0.1, z], [X + dx, TOP, z]], 0.008, M.dark, 5); s.cyl(X + dx, y + 0.07, z, 0.028, 0.09, M.trim, 10); s.bulb([X + dx, y, z], 0.07, k3(W.lampC, 150), G.lamps, { long: 1.25 }); }
  if (W.lamp === 'enamel') {
    const out = mat(W.shade, { rough: 0.25, f0: 0.06 }), inn = mat('#efe6d2', { rough: 0.5 });
    for (const X of [...lampAt, 2.2]) { const y = 3.3, z = 0.5; s.tube([[X, y + 0.34, z], [X, TOP, z]], 0.012, M.dark, 6); s.cyl(X, y + 0.24, z, 0.05, 0.12, M.trim, 14); s.lathe([[0.36, 0], [0.34, 0.05], [0.2, 0.15], [0.09, 0.2], [0.06, 0.27], [0, 0.27]], out, 36, [X, y, z]); s.lathe([[0, 0.19], [0.18, 0.135], [0.33, 0.035], [0.35, 0]], inn, 36, [X, y, z]); s.rectLight([X, y + 0.035, z], [0.17, 0, 0], [0, 0, 0.17], k3(W.lampC, 150), G.lamps, { seen: 0.08 }); s.bulb([X, y + 0.015, z], 0.07, k3(W.lampC, 26), G.lamps); cone(X, y, z, 0.34); }
  }
  if (W.lamp === 'rattan' || W.lamp === 'lantern') for (const X of [...lampAt, 2.2]) {
    const y = 3.72; cone(X, y - 0.2, 0.7, W.lamp === 'rattan' ? 0.36 : 0.22, 0.55); s.tube([[X, y + 0.3, 0.7], [X, TOP, 0.7]], 0.01, M.dark, 5);
    if (W.lamp === 'rattan') { const cane = s.material({ c: '#c0904e', c2: '#7f562a', tex: T.wood, p: [3, 0], rough: 0.8 }); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, p = (R, Y) => [X + Math.cos(a) * R, Y, 0.7 + Math.sin(a) * R]; s.tube([p(0.05, y + 0.32), p(0.28, y + 0.2), p(0.42, y - 0.02), p(0.34, y - 0.2)], 0.011, cane, 5); } for (const [R, Y] of [[0.28, 0.2], [0.42, -0.02], [0.34, -0.2]]) s.with([M4.move(X, y + Y, 0.7), M4.rotX(Math.PI / 2)], () => s.torus(0, 0, 0, R, 0.014, cane, 24, 5)); s.bulb([X, y, 0.7], 0.12, k3(W.lampC, 120), G.lamps); }
    else { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.tube([[X + a * 0.13, y - 0.2, 0.7 + b * 0.13], [X + a * 0.13, y + 0.16, 0.7 + b * 0.13]], 0.014, M.dark, 6); s.rbox(X, y - 0.21, 0.7, 0.32, 0.035, 0.32, 0.01, M.dark); s.with([M4.move(X, y + 0.16, 0.7)], () => s.lathe([[0.26, 0], [0.24, 0.03], [0.05, 0.16], [0, 0.17]], M.dark, 4)); s.bulb([X, y - 0.03, 0.7], 0.095, k3(W.lampC, 190), G.lamps, { long: 1.3 }); }
  }
  // Over the meeting table and in your office.
  s.rectLight([27.0, TOP - 0.06, 1.6], [0.9, 0, 0], [0, 0, 0.3], k3(W.lampC, 26), G.boss, { seen: 0.3 });

  // ---- Ceiling: beams, ducts, strings ----
  if (W.beams || name === 'loft' || name === 'nordic' || name === 'tropical') for (let X = 5.9; X < 25; X += 2.9) s.span(X - 0.11, TOP - 0.26, FRONT + 0.05, X + 0.11, TOP, BACK, name === 'loft' ? M.dark : M.wood, 0.02);
  if (W.ducts) { const duct = mat('#9aa0a8', { rough: 0.32, metal: 1 }); s.tube([[4.7, 4.52, 2.2], [24.9, 4.52, 2.2]], 0.2, duct, 20); for (let X = 5.4; X < 24.8; X += 1.45) s.with([M4.move(X, 4.52, 2.2), M4.rotY(Math.PI / 2)], () => s.torus(0, 0, 0, 0.205, 0.016, duct, 22, 6)); s.tube([[4.7, 4.72, 1.3], [24.9, 4.72, 1.3]], 0.045, M.trim, 10); s.tube([[4.7, 4.72, 1.45], [24.9, 4.72, 1.45]], 0.035, M.dark, 10); }
  if (W.strings) for (let q = 0; q < 6; q++) { const a = 4.8 + q * 3.35, pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push([a + t * 3.35, 4.45 - 0.42 * Math.sin(Math.PI * t), 3.0]); } s.tube(pts, 0.007, M.dark, 4); for (let i = 1; i < 14; i += 1) s.ellipsoid(pts[i][0], pts[i][1] - 0.05, 3.0, 0.034, 0.042, 0.034, glow(W.strings === 'warm' ? [1, 0.66, 0.28] : [1, [0.72, 0.5, 0.8][i % 3], [0.3, 0.2, 0.45][i % 3]], 9), 8); }
  if (W.neon) {
    const pink = glow(W.accent, 7), cyan = glow(W.accent2, 6);
    for (const [X0, X1] of [[5.6, 11.2], [12.2, 17.8], [19.0, 24.4]]) { s.tube([[X0, 0.5, 4.1], [X0, 4.2, 4.1], [X1, 4.2, 4.1], [X1, 0.5, 4.1]], 0.022, X0 > 12 && X0 < 13 ? cyan : pink, 8); }
    for (const [X, z, e] of [[8.4, 3.9, W.accent], [15, 3.9, W.accent2], [21.7, 3.9, W.accent]]) s.rectLight([X, 4.32, z], [2.6, 0, 0], [0, 0, 0.03], k3(e, 9), G.accent);
    // A lightning bolt and a palm of neon on the partition's end and the corner.
    s.tube([[1.5, 4.35, 4.12], [1.15, 3.98, 4.12]], 0.02, cyan, 6);
    s.rectLight([4.72, 0.05, 2.6], [0, 0, 1.5], [0.02, 0, 0], k3(W.accent, 10), G.accent);
  } else if (W.station) {
    for (const [X0, X1] of [[5.6, 17.9], [19.0, 24.5]]) { s.rectLight([(X0 + X1) / 2, 4.62, 4.05], [(X1 - X0) / 2, 0, 0], [0, 0, 0.03], k3(W.accent, 12), G.accent); s.rectLight([(X0 + X1) / 2, 0.42, 4.12], [-(X1 - X0) / 2, 0, 0], [0, 0.018, 0], k3(W.accent, 9), G.accent); }
    for (const X of [5.1, 18.45, 24.75]) { s.rbox(X, TOP / 2, 3.75, 0.5, TOP, 0.75, 0.1, M.white); s.rbox(X, TOP / 2, 3.365, 0.05, TOP - 0.5, 0.02, 0.008, glow(W.accent, 5)); }
  } else if (name === 'modern') { s.rectLight([14.8, 4.68, 4.02], [9.6, 0, 0], [0, 0, 0.03], k3(W.accent, 9), G.accent); s.rectLight([4.7, 4.9, 2.4], [0, 0, 1.7], [0.02, 0, 0], k3(W.accent, 14), G.accent); }

  // ---- The coffee corner ----
  s.span(0.02, 0, -0.55, 0.72, 0.88, 3.1, M.woody, 0.01); s.span(0, 0.88, -0.6, 0.78, 0.93, 3.15, W.plain ? M.white : M.white, 0.012);
  for (let z = -0.5; z < 3; z += 0.6) { s.span(0.72, 0.1, z + 0.02, 0.735, 0.84, z + 0.58, M.woody, 0.006); s.tube([[0.755, 0.72, z + 0.2], [0.755, 0.72, z + 0.4]], 0.01, M.steel, 6); }
  for (const x0 of [0.05, 0.4]) { s.span(x0, 0.12, -0.565, x0 + 0.31, 0.84, -0.55, M.woody, 0.006); s.tube([[x0 + (x0 < 0.2 ? 0.25 : 0.06), 0.66, -0.585], [x0 + (x0 < 0.2 ? 0.25 : 0.06), 0.78, -0.585]], 0.01, M.steel, 6); }
  espresso(s, M, W, glow);
  // Shelves of cups on the left wall, and the back.
  for (const y of [1.75, 2.2]) { s.span(0.0, y, 0.2, 0.26, y + 0.035, 2.8, M.woodx, 0.006); for (let z = 0.35; z < 2.7; z += 0.2 + r() * 0.1) { const c = [M.white, M.soft, M.trim, M.soft2][Math.floor(r() * 4)]; if (r() < 0.8) s.lathe([[0, 0], [0.035, 0], [0.045, 0.09], [0.038, 0.09], [0.03, 0.02]], c, 12, [0.13, y + 0.035, z]); else s.lathe([[0, 0], [0.05, 0], [0.055, 0.14], [0.035, 0.19], [0, 0.19]], c, 12, [0.13, y + 0.035, z]); } }
  sofa(s, M, 2.35, 3.35, 1.9);
  s.with([M4.move(2.35, 0.006, 1.9)], () => rug(s, W, 2.6, 1.9)); s.cyl(2.45, 0, 2.05, 0.03, 0.4, M.leg, 10); s.cyl(2.45, 0.4, 2.05, 0.4, 0.035, M.wood, 32, 0.01); s.lathe([[0, 0], [0.035, 0], [0.045, 0.09], [0.038, 0.09]], M.trim, 12, [2.35, 0.435, 1.95]); s.rbox(2.62, 0.45, 2.1, 0.2, 0.025, 0.14, 0.004, M.soft);
  plant(s, M, r, [1.15, 0, 3.55], 1.5, 'palm'); plant(s, M, r, [3.95, 0, 3.6], 1.3, 'fiddle');

  // ---- Behind the desks: low shelves with books and plants under the windows ----
  const low = name === 'modern' || name === 'tropical' || name === 'space';
  if (!low) { shelf(s, M, W, r, 5.0, 7.6, 3.75, 0.72); if (!W.fire) shelf(s, M, W, r, 11.6, 14.0, 3.75, 0.72); }
  else { shelf(s, M, W, r, 5.3, 7.7, 3.35, 0.62); shelf(s, M, W, r, 12.2, 14.6, 3.35, 0.62); }
  const tall = { modern: ['fiddle', 'palm'], nordic: ['fiddle', 'monstera'], loft: ['palm', 'monstera'], retro: ['palm', 'palm'], tropical: ['palm', 'monstera'], cabin: ['fir', 'fir'], space: ['monstera', 'fiddle'] }[name];
  plant(s, M, r, [8.35, 0, 3.5], 1.75, tall[0]); plant(s, M, r, [name === 'cabin' ? 15.1 : 11.3, 0, 3.5], 1.6, tall[1]); plant(s, M, r, [17.95, 0, 3.55], 1.9, tall[0]); plant(s, M, r, [24.35, 0, 3.4], 1.6, tall[1]);
  if (name === 'tropical' || name === 'nordic') for (const [X, z] of [[5.6, 2.9], [10.4, 3.2], [18.4, 3.2]]) hanging(s, M, r, [X, 3.7, z]);
  s.with([M4.move(9.6, 0.006, 2.35)], () => rug(s, W, 3.6, 1.7));
  sofa(s, M, 9.75, 3.05, 1.9, true); floorLamp(s, M, W, 8.45 + 2.75, 2.7);
  boxes(s, M, 5.25, 2.6); filing(s, M, W, 15.6, 3.4, name === 'cabin' ? 0 : 3);

  // ---- The desks ----
  const seat = (X, i, group, mirror, fn) => {
    const X0 = X / PPM;
    s.post = (p) => [p[0] + ((X0 - CAMX) * p[2]) / D, p[1], p[2]];
    s.push(M4.move(X0, 0, 0), ...(mirror ? [M4.scale(-1, 1, 1)] : [])); fn(group); s.pop(); s.post = null;
    void i;
  };
  const deskM = { top: M.top, body: M.woodx, leg: M.leg, dark: M.dark, key: M.key, cap: M.cap };
  SEATS.slice(0, 6).forEach((X, i) => seat(X, i, G.seat + i, false, (g) => { addDesk(s, deskM); monitor(s, M, W, g); deskLamp(s, M, W, g, 0.98, 0.78); clutter(s, M, r, i); }));
  seat(BOSS, 8, G.boss, true, (g) => { addDesk(s, { ...deskM, top: M.wood }); monitor(s, M, W, g); deskLamp(s, M, W, g, 0.98, 0.78); s.rbox(0.92, DESK.top + 0.05, -0.2, 0.03, 0.1, 0.16, 0.006, M.trim); });
  // The meeting table: a seat at each side, a laptop for each.
  seat((SEATS[6] + SEATS[7]) / 2, 6, G.seat + 6, false, () => {
    const w = (SEATS[7] - SEATS[6]) / 2 / PPM - DESK.x0;
    s.rbox(0, DESK.top - 0.02, 0.27, w * 2, 0.04, 1.3, 0.018, M.wood, 3); for (const a of [-1, 1]) for (const z of [-0.28, 0.82]) s.tube([[a * (w - 0.06), 0, z], [a * (w - 0.1), DESK.top - 0.04, z]], 0.022, M.leg, 8);
    s.lathe([[0, 0], [0.09, 0], [0.12, 0.05], [0.1, 0.055], [0.07, 0.02]], M.trim, 20, [0, DESK.top, 0.72]); for (const [a, b] of [[-0.04, 0.7], [0.04, 0.74], [0, 0.67]]) s.ellipsoid(a, DESK.top + 0.065, b, 0.04, 0.04, 0.04, [M.soft, M.leaf2, M.trim][Math.round((a + 0.04) * 25)], 12);
  });
  [6, 7].forEach((i) => seat(SEATS[i], i, G.seat + i, i === 7, (g) => laptop(s, M, g)));
  pendant(s, M, W, 1232 / PPM, 0.27);

  // ---- The rack ----
  rack(s, M);
  // ---- Your office's things ----
  shelfWall(s, M, W, r); plant(s, M, r, [25.55, 0, 3.6], 1.5, tall[0]); s.with([M4.move(26.8, 0.006, 1.2)], () => rug(s, W, 2.6, 2.2)); picture(s, M, 28.6, 2.7, 1.0, 1.1, 0.8, 3, true);
  sofa(s, M, 27.1, 3.4, 1.4);

  // ---- Each world's own ----
  if (W.fire) fireplace(s, M, 12.95);
  if (W.clock) s.with([M4.move(W.clock, 3.05, BACK - 0.03), M4.rotX(-Math.PI / 2)], () => { s.cyl(0, 0, 0, 0.42, 0.05, M.frame, 40, 0.01); s.cyl(0, 0.045, 0, 0.37, 0.012, glow([1, 0.72, 0.38], 0.16), 40); for (let i = 0; i < 12; i++) s.with([M4.rotY((i / 12) * 6.2832)], () => s.rbox(0, 0.062, 0.31, i % 3 ? 0.014 : 0.026, 0.008, 0.07, 0.002, M.black)); s.with([M4.rotY(0.9)], () => s.rbox(0, 0.07, 0.09, 0.026, 0.008, 0.2, 0.002, M.black)); s.with([M4.rotY(-0.7)], () => s.rbox(0, 0.078, 0.13, 0.018, 0.008, 0.28, 0.002, M.black)); });
  if (name === 'loft') { for (const [X, z] of [[5.0, 2.8], [16.9, 2.9], [24.0, 3.0]]) hanging(s, M, r, [X, 3.75, z]); telescope(s, M, 22.9, 3.0); }
  if (W.green) livingWall(s, M, r, 16.75, 19.5);
  if (name === 'cabin') { for (const [a, t] of [[23.1, 0.1], [23.3, -0.08]]) s.with([M4.move(a - 4.2, 0, 3.95), M4.rotZ(t)], () => { s.rbox(0, 0.95, 0, 0.09, 1.9, 0.02, 0.008, M.soft); s.rbox(0, 1.95, -0.05, 0.08, 0.22, 0.02, 0.008, M.soft2); }); }
  if (name === 'tropical') s.with([M4.move(18.55, 0, 3.7), M4.rotZ(-0.12)], () => { const b = s.material({ c: '#ff8a5c', c2: '#fff4dc', tex: T.stripes, p: [0.9], rough: 0.15 }); s.ellipsoid(0, 1.15, 0, 0.27, 1.15, 0.045, b, 28); });
  if (name === 'retro') { arcade(s, M, glow, 17.95, 3.1, W.accent2); arcade(s, M, glow, 5.15, 3.2, W.accent); }
  if (name === 'modern' || name === 'space') telescope(s, M, 16.6, 2.9);
  if (name === 'nordic') bike(s, M, 15.6, 3.7);
  picture(s, M, 0.01, 3.05, 1.5, 1.2, 0.85, 1, true);
  return s;
}

// ---------- Things ----------
function rug(s, W, w, d) { s.rbox(0, 0.004, 0, w, 0.016, d, 0.006, s.material({ c: W.rug[0], c2: W.rug[1], tex: T.rug, rough: 1 })); }
function monitor(s, M, W, g) {
  s.push(...screenMatrix());
  const w = SCREEN.w, h = SCREEN.h, body = W.crt ? M.key : W.plain ? M.white : M.dark;
  if (W.crt) { s.rbox(0, -0.01, 0.17, w + 0.1, h + 0.13, 0.3, 0.035, body); s.rbox(0, 0, 0.36, w * 0.7, h * 0.8, 0.2, 0.05, body); s.rbox(0, 0, 0.012, w + 0.03, h + 0.03, 0.03, 0.01, M.dark); }
  else { s.rbox(0, 0, 0.014, w + 0.025, h + 0.03, 0.022, 0.008, body); s.rbox(0, -0.02, 0.05, 0.2, 0.2, 0.05, 0.012, body); }
  s.quad([-w / 2, -h / 2, -0.004], [-w / 2, h / 2, -0.004], [w / 2, h / 2, -0.004], [w / 2, -h / 2, -0.004], M.black);
  s.rectLight([0, 0, -0.006], [-w / 2, 0, 0], [0, h / 2, 0], [4.4, 7, 11.5], g, { seen: 0.035, mat: { c: [0.004, 0.004, 0.006], rough: 0.1 } });
  s.pop();
  s.push(M4.move(SCREEN.x, 0, SCREEN.z), M4.rotY(SCREEN.yaw)); s.tube([[0, 0.77, 0.09], [0, 1.02, 0.07]], 0.022, W.crt ? M.key : M.steel, 10); s.rbox(0, 0.768, 0.06, 0.26, 0.014, 0.18, 0.005, W.crt ? M.key : M.steel); s.pop();
}
function deskLamp(s, M, W, g, x, z) {
  const y = DESK.top; s.cyl(x, y, z, 0.065, 0.018, M.trim, 20, 0.004); s.tube([[x, y, z], [x - 0.05, y + 0.26, z - 0.03]], 0.009, M.steel, 6); s.tube([[x - 0.05, y + 0.26, z - 0.03], [x - 0.2, y + 0.46, z - 0.1]], 0.009, M.steel, 6); s.ellipsoid(x - 0.05, y + 0.26, z - 0.03, 0.016, 0.016, 0.016, M.trim, 8);
  s.with([M4.move(x - 0.23, y + 0.44, z - 0.11), M4.rotZ(-0.35)], () => { s.lathe([[0.075, -0.05], [0.07, -0.02], [0.03, 0.045], [0, 0.05]], M.trim, 18); s.rectLight([0, -0.04, 0], [0.045, 0, 0], [0, 0, 0.045], [260, 170, 88], g, { seen: 0.2 }); });
}
function clutter(s, M, r, i) {
  const y = DESK.top; s.lathe([[0, 0], [0.032, 0], [0.036, 0.09], [0.03, 0.09], [0.028, 0.01]], M.trim, 14, [0.93, y, 0.12]); for (let k = 0; k < 4; k++) s.tube([[0.93 + (k - 1.5) * 0.008, y + 0.02, 0.12], [0.93 + (k - 1.5) * 0.022, y + 0.16, 0.12 + (k % 2) * 0.02]], 0.004, [M.soft, M.leaf2, M.white, M.trim][k], 5);
  if (i % 3 === 0) smallPlant(s, M, r, [0.55, y, 0.75]); if (i % 3 === 1) { let h = y; for (let k = 0; k < 4; k++) { s.with([M4.move(0.55, h + 0.018, 0.72), M4.rotY(r() * 0.5 - 0.2)], () => s.rbox(0, 0, 0, 0.22, 0.034, 0.16, 0.004, [M.soft, M.white, M.trim, M.soft2][k])); h += 0.036; } }
  if (i % 3 === 2) { s.rbox(0.56, y + 0.09, 0.8, 0.17, 0.17, 0.02, 0.006, M.wood); s.rbox(0.56, y + 0.09, 0.789, 0.13, 0.13, 0.006, 0.001, s.material({ c: '#fff', tex: T.art, p: [i], rough: 0.4 })); }
}
function smallPlant(s, M, r, [x, y, z]) { s.lathe([[0, 0], [0.045, 0], [0.06, 0.09], [0.05, 0.09], [0.045, 0.07], [0, 0.07]], M.pot, 16, [x, y, z]); for (let i = 0; i < 14; i++) s.with([M4.move(x, y + 0.08, z), M4.rotY(r() * 6.28), M4.rotZ(0.5 + r() * 0.8)], () => s.leaf(0.13 + r() * 0.05, 0.035, 0.9, i % 2 ? M.leaf : M.leaf2, 4)); }
function laptop(s, M, g) {
  const y = DESK.top; s.rbox(0.56, y + 0.012, 0.03, 0.24, 0.018, 0.34, 0.006, M.steel); s.rbox(0.55, y + 0.022, 0.03, 0.14, 0.004, 0.29, 0.001, M.dark);
  s.push(M4.move(0.67, y + 0.02, 0.05), M4.rotY(1.15), M4.rotX(0.2)); s.rbox(0, 0.125, 0.008, 0.36, 0.24, 0.012, 0.005, M.steel); s.rectLight([0, 0.125, 0], [-0.165, 0, 0], [0, 0.108, 0], [7, 11, 18], g, { seen: 0.03 }); s.pop();
}
/** The laptops' and the monitors' screens, as points of a seat (for the office to paint what is on them). */
export function screenCorners(kind) {
  const m = kind === 'laptop' ? [M4.move(0.67, DESK.top + 0.02, 0.05), M4.rotY(1.15), M4.rotX(0.2)] : screenMatrix();
  const q = m.reduce((a, b) => M4.mul(a, b), M4.id()), [w, h, y] = kind === 'laptop' ? [0.165, 0.108, 0.125] : [SCREEN.w / 2, SCREEN.h / 2, 0];
  return [[-w, y + h, -0.006], [w, y + h, -0.006], [-w, y - h, -0.006]].map((p) => M4.point(q, p));
}
function sofa(s, M, x, z, w, alt) {
  const c = alt ? M.soft2 : M.soft, p = alt ? M.soft : M.soft2;
  s.rbox(x, 0.26, z, w, 0.24, 0.78, 0.06, c, 4); s.rbox(x, 0.56, z + 0.32, w, 0.6, 0.2, 0.08, c, 4); for (const k of [-1, 1]) s.rbox(x + k * (w / 2 - 0.09), 0.4, z, 0.2, 0.42, 0.8, 0.08, c, 4);
  const n = 2, cw = (w - 0.4) / n; for (let i = 0; i < n; i++) { s.rbox(x - w / 2 + 0.2 + cw * (i + 0.5), 0.43, z - 0.06, cw - 0.015, 0.16, 0.62, 0.055, c, 4); }
  for (const k of [-1, 1]) s.with([M4.move(x + k * (w / 2 - 0.36), 0.64, z + 0.12), M4.rotZ(k * 0.2), M4.rotX(0.25)], () => s.rbox(0, 0, 0, 0.34, 0.32, 0.12, 0.055, k > 0 ? p : M.trim, 4));
  for (const a of [-1, 1]) for (const b of [-0.3, 0.3]) s.cyl(x + a * (w / 2 - 0.12), 0, z + b, 0.02, 0.15, M.leg, 8);
}
function plant(s, M, r, [x, y, z], h, kind) {
  if (kind === 'fir') { s.cyl(x, y, z, 0.17, 0.3, M.clay, 20, 0.02); s.tube([[x, y + 0.2, z], [x, y + h * 1.25, z]], [0.035, 0.01], M.stem, 7); for (let l = 0; l < 13; l++) { const t = l / 13, R = 0.52 * (1 - t) + 0.05, Y = y + 0.42 + t * h * 0.85; for (let i = 0; i < 13; i++) s.with([M4.move(x, Y, z), M4.rotY(i * 0.483 + l * 0.7), M4.rotZ(-0.25)], () => s.leaf(R, 0.11, 0.35, i % 3 ? M.leaf3 : M.leaf, 3, 0.15)); } return; }
  s.lathe([[0, 0], [0.15, 0], [0.2, 0.32], [0.17, 0.32], [0.16, 0.27], [0, 0.27]], kind === 'palm' ? M.pot : kind === 'fiddle' ? M.trim : M.clay, 24, [x, y, z]); s.cyl(x, y + 0.26, z, 0.16, 0.01, M.soil, 16);
  if (kind === 'palm') { for (let i = 0; i < 13; i++) { const a = i * 2.4, up = 0.35 + r() * 0.9, len = h * (0.55 + r() * 0.25); const pts = []; for (let k = 0; k <= 7; k++) { const t = k / 7; pts.push([Math.cos(a) * len * t * Math.cos(up) * 1.0, 0.3 + len * (Math.sin(up) * t * 1.25 - 0.42 * t * t * t) + 0.25 * t, Math.sin(a) * len * t * Math.cos(up)]); } s.with([M4.move(x, y, z)], () => { s.tube(pts, [0.014, 0.012, 0.011, 0.01, 0.008, 0.007, 0.005, 0.003], M.leaf2, 5); for (let k = 2; k < 8; k++) for (const sd of [-1, 1]) { const p = pts[k], q = V.norm(V.sub(pts[k], pts[k - 1])); s.with([M4.move(...p), M4.rotY(-Math.atan2(q[2], q[0]) + sd * 0.95), M4.rotZ(-0.25 + q[1] * 0.4)], () => s.leaf(0.3 - k * 0.022, 0.042, 0.7, (i + k) % 3 ? M.leaf : M.leaf2, 4, 0.1)); } }); } return; }
  if (kind === 'monstera') { for (let i = 0; i < 15; i++) { const a = i * 2.4 + r(), R = 0.12 + r() * 0.4, Y = y + 0.45 + r() * (h - 0.5), e = [x + Math.cos(a) * R, Y, z + Math.sin(a) * R * 0.8]; s.tube([[x, y + 0.25, z], [x + Math.cos(a) * R * 0.4, y + 0.25 + (Y - y) * 0.6, z + Math.sin(a) * R * 0.3], e], 0.009, M.leaf2, 5); s.with([M4.move(...e), M4.rotY(-a), M4.rotZ(-0.35 - r() * 0.3)], () => s.leaf(0.34, 0.3, 0.8, i % 3 ? M.leaf : M.leaf3, 6, 0.12)); } return; }
  s.tube([[x, y + 0.25, z], [x + 0.03, y + h * 0.55, z], [x - 0.02, y + h, z]], [0.026, 0.02, 0.01], M.stem, 7);
  for (let i = 0; i < 40; i++) { const t = 0.35 + (i / 40) * 0.65; s.with([M4.move(x + 0.02, y + h * t, z), M4.rotY(i * 2.4), M4.rotZ(0.15 + r() * 0.6)], () => s.leaf(0.26 + r() * 0.1, 0.17, 0.9, i % 3 ? M.leaf : M.leaf2, 5, 0.18)); }
}
function hanging(s, M, r, [x, y, z]) {
  s.lathe([[0, -0.12], [0.1, -0.1], [0.16, 0.03], [0.14, 0.03], [0, -0.02]], M.pot, 20, [x, y, z]); for (const a of [0, 2.1, 4.2]) s.tube([[x + Math.cos(a) * 0.15, y + 0.03, z + Math.sin(a) * 0.15], [x, y + 0.7, z]], 0.005, M.stem, 4); s.tube([[x, y + 0.7, z], [x, TOP, z]], 0.005, M.stem, 4);
  for (let i = 0; i < 16; i++) { const a = i * 2.4, L = 0.3 + r() * 0.75, pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([x + Math.cos(a) * (0.12 + 0.16 * Math.sin(t * 1.6)), y + 0.06 - L * t * t, z + Math.sin(a) * (0.12 + 0.16 * Math.sin(t * 1.6))]); } s.tube(pts, 0.004, M.leaf2, 4); for (let k = 1; k <= 6; k++) for (const q of [0, 1.8]) s.with([M4.move(...pts[k]), M4.rotY(a * 1.7 + k + q), M4.rotZ(-0.5)], () => s.leaf(0.11, 0.075, 0.6, (i + k) % 2 ? M.leaf : M.leaf2, 3)); }
}
function shelf(s, M, W, r, x0, x1, z, h) {
  s.span(x0, h, z - 0.2, x1, h + 0.04, z + 0.2, M.woodx, 0.008); s.span(x0, 0.06, z - 0.2, x1, 0.1, z + 0.2, M.woodx, 0.006); s.span(x0, 0.06, z + 0.17, x1, h, z + 0.2, M.woody);
  const n = Math.round((x1 - x0) / 0.8); for (let i = 0; i <= n; i++) { const X = x0 + ((x1 - x0) * i) / n; s.span(X - 0.018, 0.06, z - 0.2, X + 0.018, h, z + 0.2, M.woody, 0.004); }
  books(s, r, x0 + 0.05, x1 - 0.05, 0.1, z - 0.02, h - 0.16);
  smallPlant(s, M, r, [x0 + 0.35, h + 0.04, z]); s.rbox(x1 - 0.5, h + 0.2, z + 0.05, 0.28, 0.32, 0.03, 0.006, M.frame); s.rbox(x1 - 0.5, h + 0.2, z + 0.03, 0.23, 0.27, 0.01, 0.002, s.material({ c: '#ffffff', tex: T.art, p: [Math.floor(x0)], rough: 0.4 })); s.lathe([[0, 0], [0.06, 0], [0.1, 0.12], [0.05, 0.22], [0.06, 0.26], [0.045, 0.26]], M.trim, 20, [x0 + 1.15, h + 0.04, z]);
}
const BOOKS = ['#b23a2e', '#2f5f8f', '#e0a63a', '#3f7d5a', '#e9e1cf', '#5b3a6e', '#1f2a3d', '#c96f4a'];
function books(s, r, x0, x1, y, z, h) { s.bm ??= BOOKS.map((c) => s.material({ c, rough: 0.7 })); let x = x0; while (x < x1 - 0.06) { if (r() < 0.12) { x += 0.12; continue; } const w = 0.025 + r() * 0.035, H = h * (0.7 + r() * 0.3); s.rbox(x + w / 2, y + H / 2, z, w - 0.003, H, 0.2, 0.004, s.bm[Math.floor(r() * BOOKS.length)], 1); x += w; } }
function shelfWall(s, M, W, r) { for (const y of [1.55, 2.05]) { s.span(28.36, y, -0.5, 28.62, y + 0.04, 0.6, M.wood, 0.006); s.push(M4.move(28.48, 0, 0), M4.rotY(-Math.PI / 2)); books(s, r, -0.45, 0.1, y + 0.04, 0, 0.3); s.pop(); smallPlant(s, M, r, [28.48, y + 0.04, 0.4]); } void W; }
function boxes(s, M, x, z) { for (const [a, y, w, m] of [[0, 0.17, 0.5, M.box], [0.05, 0.49, 0.42, M.box2], [0.62, 0.15, 0.42, M.box2]]) { s.with([M4.move(x + a, y, z), M4.rotY(a * 0.7 + y * 0.4)], () => { s.rbox(0, 0, 0, w, 0.31, 0.38, 0.008, m); s.box(0, 0, 0, 0.05, 0.313, 0.383, M.paper); }); } }
function filing(s, M, W, x, z, n) { for (let i = 0; i < n; i++) { const X = x + i * 0.5; s.rbox(X, 0.52, z, 0.47, 1.04, 0.5, 0.012, W.plain || W.wood[0] === '#e0bd8e' ? M.white : M.leg); for (let k = 0; k < 3; k++) { s.rbox(X, 0.2 + k * 0.33, z - 0.255, 0.42, 0.3, 0.012, 0.006, i % 2 ? M.trim : M.soft2); s.rbox(X, 0.27 + k * 0.33, z - 0.27, 0.13, 0.018, 0.02, 0.005, M.steel); } } }
function floorLamp(s, M, W, x, z) { s.cyl(x, 0, z, 0.15, 0.025, M.dark, 24, 0.006); s.tube([[x, 0, z], [x, 1.5, z]], 0.012, M.trim, 8); s.lathe([[0.19, 1.42], [0.13, 1.72]], s.material({ c: '#f5e3c0', rough: 0.9, e: k3(W.lampC, 2.6), group: G.accent }), 28, [x, 0, z]); s.bulb([x, 1.45, z], 0.09, k3(W.lampC, 36), G.accent, { unseen: true }); }
function pendant(s, M, W, x, z) { s.tube([[x, 2.5, z], [x, TOP, z]], 0.008, M.dark, 5); s.lathe([[0.34, 0], [0.31, 0.08], [0.12, 0.2], [0.04, 0.26], [0, 0.27]], M.trim, 32, [x, 2.32, z]); s.rectLight([x, 2.33, z], [0.2, 0, 0], [0, 0, 0.2], k3(W.lampC, 60), G.lamps, { seen: 0.1 }); s.cones.push({ x, y: 2.32, z, r: 0.3, k: 0.5 }); }
export const RACK = { x: 20.45, z: 2.1, w: 0.86, h: 2.2, d: 0.8 };
function rack(s, M) {
  const R = RACK, x0 = R.x - R.w / 2, zf = R.z - R.d / 2;
  s.rbox(R.x, R.h / 2 + 0.03, R.z, R.w, R.h, R.d, 0.02, M.dark); s.rbox(R.x, R.h / 2 + 0.03, zf + 0.0, R.w - 0.1, R.h - 0.1, 0.03, 0.01, M.black);
  for (let i = 0; i < 9; i++) { const y = 0.26 + i * 0.225; s.rbox(R.x, y, zf - 0.018, R.w - 0.14, 0.19, 0.03, 0.006, s.material({ c: i % 3 === 1 ? '#3b414c' : '#23272f', rough: 0.35, metal: 0 })); for (let k = 0; k < 5; k++) s.box(x0 + 0.42 + k * 0.066, y, zf - 0.035, 0.045, 0.11, 0.004, M.black); }
  for (const [g, e] of [[G.green, [0.12, 1, 0.32]], [G.red, [1, 0.06, 0.04]]]) s.lights.push({ type: 0, c: [R.x, 1.4, zf - 0.08], u: [-0.3, 0, 0], v: [0, 0.8, 0], e: k3(e, 5.5), group: g });
  for (const [a, m] of [[-0.25, M.dark], [-0.1, M.trim], [0.1, M.dark], [0.25, M.soft]]) s.tube([[R.x + a, R.h, R.z], [R.x + a * 1.1, R.h + 0.6, R.z + 0.2], [R.x + a, TOP, R.z + 0.2]], 0.025, m, 7);
}
export const POT = { x: 0.42, y: 0.93, z: -0.2 };
function espresso(s, M, W, glow) {
  const z = 1.05, y = 0.93; s.rbox(0.36, y + 0.06, z, 0.5, 0.1, 0.72, 0.02, M.dark); s.rbox(0.28, y + 0.36, z, 0.32, 0.5, 0.7, 0.04, M.trim); s.rbox(0.4, y + 0.47, z, 0.44, 0.22, 0.74, 0.05, M.steel); s.rbox(0.36, y + 0.61, z, 0.42, 0.03, 0.68, 0.01, M.steel); for (const k of [-0.17, 0.17]) { s.cyl(0.52, y + 0.27, z + k, 0.045, 0.09, M.steel, 14); s.tube([[0.55, y + 0.3, z + k], [0.7, y + 0.29, z + k]], 0.014, M.dark, 6); s.lathe([[0, 0], [0.03, 0], [0.038, 0.07], [0.032, 0.07]], M.white, 12, [0.52, y + 0.11, z + k]); s.ellipsoid(0.625, y + 0.5, z + k * 0.8, 0.012, 0.018, 0.018, glow([0.3, 1, 0.5], 3), 8); }
  for (let k = 0; k < 5; k++) s.lathe([[0, 0], [0.03, 0], [0.038, 0.07], [0.032, 0.07]], k % 2 ? M.white : M.soft, 12, [0.36, y + 0.625, z - 0.26 + k * 0.13]);
  // The jug's plate, a grinder, a bag of beans.
  s.cyl(POT.x, 0.93, POT.z, 0.12, 0.03, M.dark, 24, 0.006); s.rbox(0.2, 1.1, POT.z, 0.1, 0.38, 0.24, 0.02, M.dark); s.rbox(0.36, 1.31, POT.z, 0.4, 0.09, 0.26, 0.025, M.dark);
  s.rbox(0.3, 1.1, 2.0, 0.2, 0.34, 0.2, 0.03, M.dark); s.lathe([[0.05, 0], [0.12, 0.2], [0.12, 0.24], [0, 0.24]], M.glass, 18, [0.3, 1.27, 2.0]); s.rbox(0.3, 1.07, 2.5, 0.16, 0.28, 0.2, 0.03, M.soft);
}
function picture(s, M, x, y, z, w, h, k, side) { s.with([M4.move(x, y, z), ...(side ? [M4.rotY(x > 10 ? Math.PI / 2 : -Math.PI / 2)] : [])], () => { s.rbox(0, 0, 0, w, h, 0.05, 0.01, M.frame); s.quad([-w / 2 + 0.05, -h / 2 + 0.05, -0.027], [-w / 2 + 0.05, h / 2 - 0.05, -0.027], [w / 2 - 0.05, h / 2 - 0.05, -0.027], [w / 2 - 0.05, -h / 2 + 0.05, -0.027], s.material({ c: '#ffffff', tex: T.art, p: [k], rough: 0.5 })); }); }
function livingWall(s, M, r, x0, x1) { s.span(x0, 0.3, 4.05, x1, 4.4, 4.2, M.soil, 0.02); for (let i = 0; i < 1500; i++) { const x = x0 + r() * (x1 - x0), y = 0.35 + r() * 4.0, a = r() * 3.14; s.with([M4.move(x, y, 4.05), M4.rotY(Math.PI / 2 + (a - 1.57) * 0.8), M4.rotZ(-0.1 + r() * 0.6)], () => s.leaf(0.2 + r() * 0.2, 0.08 + r() * 0.13, 1.6, [M.leaf, M.leaf2, M.leaf3][Math.floor(r() * 2.99 * (0.5 + 0.5 * Math.sin(x * 3 + y * 2)))] ?? M.leaf, 4, 0.12)); } }
export const FIRE = { x: 12.95, y: 0.22, z: 3.6, w: 0.95, h: 0.62 };
function fireplace(s, M, x) {
  const stone = s.material({ c: '#8b8580', c2: '#4d4843', tex: T.concrete, rough: 0.9 }), r = rng(4), y1 = 1.35;
  for (let row = 0; row < 14; row++) for (let k = 0; k < 8; k++) { const y = row * 0.36 + 0.18, w = 0.32, X = x - 1.12 + k * w + (row % 2 ? 0.1 : -0.04); if (y > TOP || X > x + 1.2) continue; if (y < 1.15 && Math.abs(X - x) < 0.66) continue; const narrow = y > 1.6 ? 0.9 : 1.2; if (Math.abs(X - x) > narrow) continue; s.rbox(X, y, 3.75, w * (0.9 + r() * 0.12), 0.34, 0.75 + r() * 0.08, 0.06, stone, 2); }
  s.span(x - 1.25, 0, 3.98, x + 1.25, TOP, 4.2, stone); s.span(x - 1.35, y1 - 0.04, 3.2, x + 1.35, y1 + 0.1, 4.1, M.woodx, 0.03); s.span(x - 1.2, 0, 2.95, x + 1.2, 0.12, 4.0, stone, 0.03);
  const log = s.material({ c: '#3b2214', c2: '#140b06', tex: T.wood, p: [1, 0], rough: 0.95, e: [0.5, 0.09, 0.01], group: G.accent }); for (const [a, b, t] of [[0, 0.2, 0.05], [0.05, 0.3, -0.2], [-0.05, 0.2, 0.25]]) s.with([M4.move(x + a, b, 3.6 + t * 0.4), M4.rotZ(t)], () => s.tube([[-0.38, 0, 0], [0.38, 0, 0]], 0.065, log, 10));
  s.rectLight([x, 0.5, 3.62], [-0.4, 0, 0], [0, 0.2, 0], [44, 17, 3.6], G.accent, { hidden: true });
  for (const [a, c] of [[-0.95, M.trim], [0.9, M.leaf]]) s.lathe([[0, 0], [0.07, 0], [0.1, 0.1], [0.05, 0.2], [0.06, 0.24]], c, 18, [x + a, y1 + 0.1, 3.5]); s.rbox(x, y1 + 0.5, 3.4, 0.9, 0.62, 0.05, 0.012, M.frame); s.rbox(x, y1 + 0.5, 3.372, 0.8, 0.52, 0.01, 0.002, s.material({ c: '#ffffff', tex: T.art, p: [2], rough: 0.5 }));
}
function arcade(s, M, glow, x, z, e) { const b = s.material({ c: '#1a1230', rough: 0.3 }), side = s.material({ c: k3(e, 0.5).map((v) => Math.min(0.9, v + 0.05)), rough: 0.3 }); s.rbox(x, 0.5, z, 0.62, 1.0, 0.7, 0.02, b); s.rbox(x, 1.3, z + 0.1, 0.62, 0.75, 0.5, 0.02, b); s.rbox(x, 1.78, z, 0.62, 0.2, 0.6, 0.02, b); for (const k of [-1, 1]) s.rbox(x + k * 0.325, 0.95, z + 0.03, 0.03, 1.9, 0.72, 0.012, side); s.with([M4.move(x, 1.3, z - 0.17), M4.rotX(0.22)], () => s.rectLight([0, 0, 0], [-0.24, 0, 0], [0, 0.19, 0], k3(e, 4), G.accent)); s.rectLight([x, 1.78, z - 0.305], [-0.27, 0, 0], [0, 0.07, 0], [6, 3.4, 1], G.accent); s.with([M4.move(x, 1.0, z - 0.38), M4.rotX(-0.25)], () => { s.rbox(0, 0, 0, 0.6, 0.05, 0.28, 0.012, side); s.tube([[-0.14, 0.02, 0], [-0.14, 0.12, 0]], 0.01, M.steel, 6); s.ellipsoid(-0.14, 0.14, 0, 0.026, 0.026, 0.026, M.soft, 10); for (const k of [0.04, 0.12, 0.2]) s.cyl(k, 0.02, 0, 0.022, 0.018, M.trim, 12); }); }
function telescope(s, M, x, z) { for (const a of [0.3, 2.4, 4.5]) s.tube([[x, 1.05, z], [x + Math.cos(a) * 0.36, 0, z + Math.sin(a) * 0.36]], 0.016, M.wood, 6); s.tube([[x - 0.3, 0.98, z - 0.22], [x + 0.42, 1.46, z + 0.34]], [0.045, 0.062], M.white, 16); s.tube([[x + 0.4, 1.446, z + 0.325], [x + 0.46, 1.486, z + 0.37]], 0.07, M.trim, 16); s.tube([[x - 0.38, 0.93, z - 0.28], [x - 0.3, 0.98, z - 0.22]], 0.026, M.dark, 10); }
function bike(s, M, x, z) { const b = s.material({ c: '#d9572f', rough: 0.25 }), R = 0.33; for (const k of [-0.5, 0.5]) { s.torus(x + k, R, z, R, 0.022, M.dark, 32, 8); s.torus(x + k, R, z, R - 0.03, 0.008, M.steel, 32, 5); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; s.tube([[x + k, R, z], [x + k + Math.cos(a) * 0.3, R + Math.sin(a) * 0.3, z]], 0.0025, M.steel, 3); } } const A = [x - 0.5, R, z], B = [x - 0.08, 0.3, z], C = [x - 0.18, 0.8, z], E = [x + 0.36, 0.78, z], Fk = [x + 0.5, R, z]; for (const [p, q] of [[A, B], [A, C], [B, C], [B, E], [C, E], [E, Fk]]) s.tube([p, q], 0.017, b, 8); s.tube([C, [x - 0.2, 0.92, z]], 0.012, M.steel, 6); s.rbox(x - 0.2, 0.94, z, 0.26, 0.05, 0.12, 0.02, M.dark); s.tube([E, [x + 0.34, 0.94, z], [x + 0.42, 0.96, z - 0.2]], 0.012, M.steel, 6); s.tube([[x + 0.34, 0.94, z], [x + 0.42, 0.96, z + 0.2]], 0.012, M.steel, 6); s.cyl(x - 0.08, 0.3, z, 0.05, 0.02, M.steel, 14); }
void col; void addChair;

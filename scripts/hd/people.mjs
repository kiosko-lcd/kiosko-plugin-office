/**
 * The sixteen people of the office, modelled: a skeleton per pose, bodies
 * blended smooth, hair, clothes and what they hold. In the same order and
 * with the same looks as src/people.ts.
 */
import { M4, V, F, smin, smax, sdSphere, sdEll, sdCap, rng } from './mesh.mjs';
import { T, noise } from './textures.mjs';

const SKIN = { deep: '#6b3d24', brown: '#96603a', tan: '#c98d5e', warm: '#d9a06f', light: '#efbd98', pale: '#f3c9aa' };
const BLACK = '#17151b';
/** hair: its shape and colour; top: the clothes (tex and second colour); legs, shoes; extras. */
export const LOOKS = [
  { id: 'afro', skin: SKIN.deep, hair: 'afro', hc: '#24140f', top: { c: '#e2a11c', tex: T.knit }, legs: '#3a5f8f', shoes: '#3b2a22', knit: true },
  { id: 'hoodie', skin: SKIN.light, hair: 'short', hc: BLACK, top: { c: '#80858e', tex: T.cloth }, legs: '#23262f', shoes: '#e8e8ea', hood: true, glasses: '#15161a' },
  { id: 'braid', skin: SKIN.tan, hair: 'braid', hc: BLACK, top: { c: '#0f7f7a', tex: T.cloth }, legs: '#232631', shoes: '#4a2f26', vneck: true },
  { id: 'beard', skin: SKIN.warm, hair: 'short', hc: '#a3a3a6', beard: '#b9b9bb', top: { c: '#7b4a2a', c2: '#e6d9c0', tex: T.open, p: [0.22, 0.2, 0.5] }, legs: '#3a3029', shoes: '#3a2318' },
  { id: 'blazer', skin: SKIN.brown, hair: 'curlytail', hc: '#241511', top: { c: '#b81f24', c2: '#f3efe8', tex: T.open, p: [0.26, 0.2, 0.7] }, legs: '#1d1e26', shoes: '#8c5a3a' },
  { id: 'polo', skin: SKIN.warm, hair: 'crop', hc: BLACK, beard: '#1b181c', top: { c: '#1d3a6b', tex: T.cloth }, legs: '#26272c', shoes: '#2a2422', short: true, collar: true },
  { id: 'hijab', skin: SKIN.warm, hair: 'hijab', hc: '#e58a96', top: { c: '#6f7a3a', c2: '#d9c4a4', tex: T.open, p: [0.3, 0.2, 0.3] }, legs: '#26262b', shoes: '#7a4a32', long: true },
  { id: 'flannel', skin: SKIN.pale, hair: 'bun', hc: '#c98f3c', beard0: '#c98f3c', top: { c: '#2f7a45', c2: '#e9e2b8', tex: T.flannel, p: [0.075] }, legs: '#262a35', shoes: '#4b3425', collar: true },
  { id: 'vest', skin: SKIN.light, hair: 'bob', hc: '#16151c', top: { c: '#1d1c22', c2: '#f4f3f0', tex: T.open, p: [0.2, 0.2, 0.9] }, sleeves: '#f4f3f0', legs: '#1d1f28', shoes: '#c98a6a' },
  { id: 'locs', skin: SKIN.deep, hair: 'locs', hc: '#1c1211', beard: '#1e1413', top: { c: '#3f6ea6', c2: '#e8701c', tex: T.open, p: [0.34, 0.2, 0.4] }, legs: '#23252c', shoes: '#26211f', collar: true },
  { id: 'lilac', skin: SKIN.pale, hair: 'puff', hc: '#e9e9ee', top: { c: '#a679cf', tex: T.knit }, legs: '#3b3d49', shoes: '#46414a', glasses: '#8b7a5a', knit: true },
  { id: 'stripes', skin: SKIN.pale, hair: 'messy', hc: '#cf4416', top: { c: '#f1f3f5', c2: '#2f6fb0', tex: T.stripes, p: [0.062] }, legs: '#262831', shoes: '#eceff2', short: true },
  { id: 'turtleneck', skin: SKIN.warm, hair: 'long', hc: BLACK, top: { c: '#dd9a1a', tex: T.knit }, legs: '#22232a', shoes: '#c0805a', turtle: true, knit: true },
  { id: 'turban', skin: SKIN.brown, hair: 'turban', hc: '#23407a', beard: '#17130f', top: { c: '#8fc0e8', tex: T.cloth }, legs: '#23262e', shoes: '#3a2a20', collar: true },
  { id: 'dress', skin: SKIN.pale, hair: 'waves', hc: '#dfa94e', top: { c: '#f0e2c8', c2: '#2c8a4e', tex: T.open, p: [0.5, 0.2, 0.2] }, legs: 'skin', skirt: '#2c8a4e', shoes: '#b0703f' },
  { id: 'burgundy', skin: SKIN.brown, hair: 'braid', hc: '#141216', top: { c: '#7c1c30', tex: T.cloth }, legs: '#22242d', shoes: '#33241d', collar: true },
];

const UP = 0.245, FORE = 0.225, THIGH = 0.335, SHIN = 0.318;
/** Two bones from a to b, bending towards `hint`. */
function ik(a, b, l1, l2, hint) {
  let d = V.sub(b, a), L = V.len(d);
  const max = (l1 + l2) * 0.999;
  if (L > max) { d = V.mul(d, max / L); b = V.add(a, d); L = max; }
  const u = V.norm(d), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = V.sub(hint, V.mul(u, V.dot(hint, u)));
  p = V.norm(p);
  return { mid: V.add(V.add(a, V.mul(u, x)), V.mul(p, h)), end: b };
}

// ---------- Poses (body frame: facing -z, side -1 is the one near the viewer) ----------

export const FRAMES = { typing: 4, thinking: 4, paper: 2, hand: 4, coffee: 4, slumped: 3, phone: 3, seated: 2, walk: 8, sleep: 3, bricks: 4, juggle: 4, dance: 4, console: 3, stretch: 3 };
export const POSES = Object.keys(FRAMES);
export const AT_DESK = new Set(['typing', 'thinking', 'slumped', 'phone', 'stretch']);

const stand = () => ({ yaw: 0.62, pelvis: [0, 0.74, 0], lean: 0.02, head: { yaw: -0.12, pitch: 0, roll: 0 }, hands: [{ p: [-0.27, 0.72, -0.03], d: [0.02, -1, -0.15] }, { p: [0.27, 0.72, -0.03], d: [-0.02, -1, -0.15] }], feet: [{ p: [-0.1, 0, 0], a: 0.15 }, { p: [0.1, 0, 0], a: -0.15 }], elbow: [[-0.5, 0, 1], [0.5, 0, 1]], mouth: 'smile' });
const sit = () => ({ yaw: 1.36, chair: true, pelvis: [0, 0.53, 0.06], lean: 0.1, head: { yaw: -0.62, pitch: 0.06, roll: 0 }, feet: [{ p: [-0.1, 0, -0.42], a: 0.05 }, { p: [0.1, 0, -0.34], a: -0.05 }], elbow: [[-0.6, -1, 0.5], [0.6, -1, 0.5]], mouth: 'flat' });

export function poseOf(name, f) {
  const n = FRAMES[name], w = (f / n) * Math.PI * 2;
  if (name === 'typing') {
    const p = sit(), a = [0, 1, 0.2, 0.6][f], b = [1, 0, 0.7, 0.1][f];
    p.head.pitch = 0.1 + [0, 0.02, 0.03, 0.01][f]; p.head.yaw = -0.58;
    p.hands = [{ p: [-0.1, 0.835 + a * 0.028, -0.46 - b * 0.015], d: [0.1, -0.35, -1] }, { p: [0.1, 0.835 + b * 0.028, -0.47], d: [-0.1, -0.35, -1] }];
    return p;
  }
  if (name === 'thinking') {
    const p = sit(), k = Math.sin(w);
    p.lean = 0.2; p.head = { yaw: -0.66, pitch: 0.02 + k * 0.025, roll: 0.1 + k * 0.02 }; p.look = 'up'; p.mouth = 'small';
    p.hands = [{ p: [-0.035, 1.005 + k * 0.004, -0.36], d: [0.2, 1, 0.12] }, { p: [0.0, 0.82, -0.44], d: [-1, 0, -0.25] }];
    p.elbow = [[-0.4, -1, -0.5], [0.6, -1, 0.2]];
    return p;
  }
  if (name === 'slumped') {
    const p = sit(), k = Math.sin(w) * 0.5 + 0.5;
    p.lean = 0.8 - k * 0.03; p.pelvis = [0, 0.53, 0.0]; p.head = { yaw: -1.0, pitch: -0.12, roll: 0.75 }; p.eyes = 'shut'; p.mouth = 'small';
    p.hands = [{ p: [0.13, 0.82, -0.56], d: [1, -0.1, -0.2] }, { p: [-0.1, 0.82, -0.66], d: [-1, -0.1, -0.1] }];
    p.elbow = [[-1, 0, -0.4], [1, 0, -0.4]];
    return p;
  }
  if (name === 'phone') {
    const p = sit(), k = Math.sin(w);
    p.lean = 0.03; p.head = { yaw: -0.7, pitch: -0.03 + 0.03 * k, roll: 0.07 }; p.mouth = ['open', 'small', 'smile'][f];
    p.hands = [{ p: [-0.262, 1.17, -0.015], d: [0.06, 1, 0.02], prop: 'phone' }, { p: [0.14, 0.92 + 0.05 * k, -0.42], d: [-0.2, 0.5, -1] }];
    p.elbow = [[-0.9, -1, -0.5], [0.6, -1, 0.3]];
    return p;
  }
  if (name === 'seated') {
    const p = sit(), k = f ? 1 : 0;
    p.yaw = 0.75; p.lean = 0.0; p.head = { yaw: -0.15, pitch: 0.04 * k, roll: 0.03 * k }; p.mouth = 'flat';
    p.hands = [{ p: [-0.11, 0.66, -0.27], d: [0.2, -0.3, -1] }, { p: [0.11, 0.66, -0.27], d: [-0.2, -0.3, -1] }];
    return p;
  }
  if (name === 'walk') {
    const p = stand(), s = Math.sin(w), c = Math.cos(w);
    p.yaw = 1.32; p.head.yaw = -0.35; p.lean = 0.07;
    p.pelvis = [0, 0.725 + 0.018 * Math.cos(w * 2), 0]; p.twist = s * 0.16;
    const foot = (ph) => { const q = Math.sin(ph), l = Math.max(0, Math.cos(ph)); return { z: -0.25 * q, y: 0.1 * l * l, pitch: q > 0.55 ? -0.35 * (q - 0.55) / 0.45 : q < -0.4 ? 0.75 * (-0.4 - q) / 0.6 : 0.35 * l }; };
    const a = foot(w), b = foot(w + Math.PI);
    p.feet = [{ p: [-0.075, a.y, a.z], a: 0.03, pitch: a.pitch }, { p: [0.075, b.y, b.z], a: -0.03, pitch: b.pitch }];
    p.hands = [{ p: [-0.235, 0.77 + 0.03 * Math.abs(s), 0.2 * s - 0.05], d: [0.05, -1, 0.5 * s - 0.3] }, { p: [0.235, 0.77 + 0.03 * Math.abs(s), -0.2 * s - 0.05], d: [-0.05, -1, -0.5 * s - 0.3] }];
    p.elbow = [[-0.2, -0.2, 1], [0.2, -0.2, 1]];
    void c;
    return p;
  }
  if (name === 'stretch') {
    const p = sit(), k = [0.6, 1, 0.85][f];
    p.lean = -0.12 * k; p.head = { yaw: -0.6, pitch: -0.28 * k, roll: 0.05 }; p.eyes = 'shut'; p.mouth = 'open';
    p.hands = [{ p: [-0.24 * k, 1.3 + 0.17 * k, -0.02 + 0.1 * k], d: [0.4, 1, 0.1], open: true }, { p: [0.2, 1.34 + 0.17 * k, 0.05 + 0.08 * k], d: [-0.4, 1, 0.1], open: true }];
    p.elbow = [[-1, 0.2, -0.3], [1, 0.2, -0.3]];
    return p;
  }
  if (name === 'sleep') {
    const p = sit(), k = Math.sin(w) * 0.5 + 0.5;
    p.chair = false; p.beanbag = true; p.yaw = 1.05; p.pelvis = [0, 0.3, 0.0]; p.lean = -0.72 + 0.03 * k; p.head = { yaw: -0.5, pitch: 0.42 - 0.03 * k, roll: 0.24 }; p.eyes = 'shut'; p.mouth = 'small';
    p.feet = [{ p: [-0.14, 0, -0.56], a: 0.3, pitch: 0.4 }, { p: [0.12, 0, -0.6], a: -0.3, pitch: 0.4 }];
    p.hands = [{ p: [-0.04, 0.57 + 0.012 * k, -0.07], d: [1, -0.1, -0.35] }, { p: [0.05, 0.54 + 0.012 * k, -0.1], d: [-1, -0.1, -0.3] }]; p.elbow = [[-1, -0.6, 0.3], [1, -0.6, 0.3]];
    return p;
  }
  if (name === 'bricks') {
    const p = sit(), a = [0, 1, 1, 0][f], b = [0, 0, 1, 1][f];
    p.chair = false; p.yaw = 0.8; p.pelvis = [0, 0.135, 0.02]; p.lean = 0.2; p.head = { yaw: 0.05 - a * 0.08, pitch: 0.18, roll: 0.05 * b }; p.mouth = f === 3 ? 'smile' : 'small';
    p.feet = [{ p: [0.13, 0.02, -0.3], a: -1.2 }, { p: [-0.13, 0.0, -0.38], a: 1.2 }]; p.knee = [[-1, 0.5, -0.5], [1, 0.5, -0.5]];
    p.hands = [{ p: [-0.07 + 0.1 * a, 0.43 + 0.1 * a, -0.37], d: [0.5, 0, -1], prop: 'brick' }, { p: [0.15 + 0.06 * a, 0.4 + 0.05 * b, -0.37], d: [-0.3, -0.2, -1] }]; p.elbow = [[-1, -0.6, 0.3], [1, -0.6, 0.3]];
    return p;
  }
  const p = stand();
  if (name === 'juggle') {
    const a = Math.sin(w), b = Math.sin(w + Math.PI);
    p.yaw = 0.35; p.head = { yaw: 0, pitch: -0.2, roll: 0.05 * a }; p.mouth = 'open';
    p.hands = [{ p: [-0.21, 0.98 + 0.06 * a, -0.3], d: [0.1, 0.25, -1], open: true, pal: [-1, 0, 0] }, { p: [0.21, 0.98 + 0.06 * b, -0.3], d: [-0.1, 0.25, -1], open: true, pal: [1, 0, 0] }]; p.elbow = [[-0.6, -1, 0.4], [0.6, -1, 0.4]];
    return p;
  }
  if (name === 'dance') {
    const a = [1, 0.2, -1, -0.2][f], up = Math.abs(a);
    p.yaw = 0.4; p.headphones = true; p.eyes = 'shut'; p.mouth = 'smile'; p.pelvis = [0.05 * a, 0.7 + 0.035 * up, 0]; p.twist = 0.3 * a; p.head = { yaw: 0.1 * a, pitch: 0.05, roll: -0.2 * a };
    p.feet = [{ p: [-0.13, a < 0 ? 0.05 * up : 0, 0], a: 0.4, pitch: a < 0 ? -0.3 : 0 }, { p: [0.13, a > 0 ? 0.05 * up : 0, 0], a: -0.4, pitch: a > 0 ? -0.3 : 0 }];
    p.hands = [{ p: [-0.34, 1.14 + 0.27 * a, -0.14], d: [-0.1, 1, -0.2] }, { p: [0.34, 1.14 - 0.27 * a, -0.14], d: [0.1, 1, -0.2] }]; p.elbow = [[-1, -0.7, 0], [1, -0.7, 0]];
    return p;
  }
  if (name === 'console') {
    p.head = { yaw: -0.08, pitch: 0.24, roll: [0, 0.03, -0.03][f] }; p.mouth = f === 1 ? 'smile' : 'small'; p.look = undefined;
    p.hands = [{ p: [-0.115, 1.0 + (f === 1 ? 0.012 : 0), -0.3], d: [0.35, 0.3, -1] }, { p: [0.115, 1.0 + (f === 2 ? 0.012 : 0), -0.3], d: [-0.35, 0.3, -1], prop: 'console' }]; p.elbow = [[-0.8, -1, 0.3], [0.8, -1, 0.3]];
    return p;
  }
  if (name === 'paper') {
    p.head.pitch = f ? 0.2 : 0.02; p.head.yaw = f ? 0.05 : -0.2; p.mouth = 'flat'; p.eyes = undefined;
    p.hands = [{ p: [-0.1, 0.99, -0.3], d: [0.5, 0.35, -1] }, { p: [0.13, 1.0, -0.31], d: [-0.5, 0.35, -1], prop: 'paper' }];
    p.elbow = [[-0.7, -1, 0.3], [0.7, -1, 0.3]];
  } else if (name === 'hand') {
    const k = [-1, 0, 1, 0][f];
    p.head.roll = 0.05 * k; p.mouth = 'open'; p.lean = 0;
    p.hands = [p.hands[0], { p: [0.43 + 0.055 * k, 1.545 - 0.012 * Math.abs(k), -0.07], d: [0.12 + 0.3 * k, 1, -0.05], open: true }];
    p.elbow = [[-0.5, 0, 1], [1, -0.5, -0.1]];
  } else if (name === 'coffee') {
    const up = [0, 0, 1, 0][f], tw = f === 1 || f === 3 ? 1 : 0;
    p.head.pitch = up ? -0.1 : 0.02 * tw; p.mouth = up ? 'none' : 'smile';
    p.hands = [{ p: [-0.215, 0.79, -0.05], d: [0.3, -1, -0.3] }, up ? { p: [0.075, 1.225, -0.36], d: [-0.6, 0.3, -0.5], prop: 'mug', tilt: 0.5 } : { p: [0.16, 0.985 + tw * 0.01, -0.31], d: [-0.35, 0.1, -1], prop: 'mug', tilt: 0 }];
    p.elbow = [[-1, 0, 0.8], [0.8, -1, 0.3]];
  }
  return p;
}

// ---------- The body ----------

/** Adds a person to the scene, at its origin, in a pose. */
export function addPerson(s, look, pose) {
  const flags = 0;
  const mk = (o) => s.material({ flags, ...o });
  const skin = mk({ c: look.skin, rough: 0.48, f0: 0.035 });
  const hair = mk({ c: look.hc, rough: look.hair === 'hijab' || look.hair === 'turban' ? 0.85 : 0.42, f0: 0.05, tex: look.hair === 'hijab' || look.hair === 'turban' ? T.cloth : T.hair });
  const top = mk({ ...look.top, rough: 0.85, p: [...(look.top.p ?? [1]), 0, 0, 0].slice(0, 4) });
  // A jacket's sleeves are all jacket; a vest's, the shirt.
  const plain = look.top.tex === T.open ? { c: look.sleeves ?? look.top.c, tex: T.cloth } : { ...look.top };
  const sleeve = mk({ ...plain, rough: 0.85, p: [...(look.top.p ?? [1]), 0, 0, 0].slice(0, 4) });
  const legs = look.legs === 'skin' ? skin : mk({ c: look.legs, rough: 0.85, tex: T.denim });
  const shoe = mk({ c: look.shoes, rough: 0.35, f0: 0.05 }), sole = mk({ c: '#e9e4da', rough: 0.7 });
  const dark = mk({ c: '#0c0a0c', rough: 0.12, f0: 0.06 }), white = mk({ c: '#ffffff', rough: 0.3, e: [0.5, 0.5, 0.5], group: 3 });
  const eyeWhite = mk({ c: '#f4f1ec', rough: 0.3 });

  if (pose.chair) s.with([M4.rotY(-Math.min(pose.yaw, 1.36))], () => addChair(s));

  s.push(M4.rotY(-pose.yaw));
  if (pose.beanbag) {
    const bag = mk({ c: '#2f9e9a', rough: 0.85, tex: T.cloth });
    s.sdf((x, y, z) => { let d = sdEll(x, y, z, [0, 0.17, 0.1], [0.42, 0.2, 0.46]); d = smin(d, sdEll(x, y, z, [0, 0.4, 0.4], [0.33, 0.33, 0.2]), 0.16); d = smax(d, -(sdCap(x, y, z, [0, 0.42, -0.05], [0, 0.82, 0.24], 0.17)), 0.08); d += 0.006 * Math.sin(Math.atan2(x, z - 0.1) * 12); return smax(d, 0.005 - y, 0.02); }, [-0.5, -0.02, -0.45], [0.5, 0.8, 0.68], 0.018, bag);
  }
  const spine = M4.mul(M4.move(...pose.pelvis), M4.mul(M4.rotY(pose.twist ?? 0), M4.rotX(-pose.lean)));
  const at = (p) => M4.point(spine, p);

  // Torso, in its own frame.
  const long = look.long ? -0.2 : look.skirt ? 0.03 : -0.045;
  s.with([spine], () => {
    const f = (x, y, z) => {
      const X = x * 0.82, Z = z * 1.12;
      let d = sdCap(X, y, Z, [0, 0.05, 0], [0, 0.33, 0.005], 0.128, 0.142);
      d = smin(d, sdCap(x, y, z, [-0.125, 0.385, 0.01], [0.125, 0.385, 0.01], 0.068), 0.1);
      if (look.long) d = smin(d, sdCap(X, y, Z, [0, 0.05, 0], [0, -0.2, 0], 0.13, 0.155), 0.05);
      // A few folds at the waist.
      d += 0.0035 * Math.sin(y * 70 + Math.atan2(z, x) * 2) * Math.max(0, 1 - Math.abs(y - 0.07) * 9);
      return smax(d, long - y, 0.02);
    };
    s.sdf(f, [-0.27, long - 0.03, -0.22], [0.27, 0.5, 0.22], 0.0115, top);
    s.with([M4.move(0, 0.44, 0.005), M4.rotX(-0.06)], () => s.lathe([[0.0, -0.05], [0.066, -0.05], [0.058, 0.02], [0.056, 0.11], [0, 0.11]], skin, 20));
    if (look.turtle) s.with([M4.move(0, 0.455, 0.004)], () => { for (const y of [0, 0.024, 0.045]) s.with([M4.move(0, y, 0), M4.rotX(Math.PI / 2)], () => s.torus(0, 0, 0, 0.064, 0.018, top, 24, 10)); });
    else if (look.hood) {
      s.sdf((x, y, z) => { const q = Math.hypot(x * 0.95, (z - 0.035) * 1.05) - 0.1; return Math.hypot(q, (y - 0.455 - z * 0.12) * 0.75) - 0.036; }, [-0.18, 0.38, -0.14], [0.18, 0.54, 0.2], 0.011, top);
      for (const k of [-1, 1]) s.tube([[k * 0.03, 0.42, -0.13], [k * 0.034, 0.35, -0.158], [k * 0.033, 0.28, -0.165]], 0.006, white, 6);
    } else if (look.collar) for (const k of [-1, 1]) s.with([M4.move(k * 0.042, 0.452, -0.066), M4.rotZ(k * 0.75), M4.rotX(0.55)], () => s.rbox(0, 0, 0, 0.034, 0.085, 0.014, 0.006, look.top.tex === T.flannel || look.top.tex === T.cloth ? sleeve : sleeve));
    else if (!look.vneck) s.with([M4.move(0, 0.452, 0), M4.rotX(Math.PI / 2 - 0.12)], () => s.torus(0, 0, 0, 0.066, 0.013, look.top.tex === T.stripes ? sleeve : top, 24, 8));
  });

  // Hips and legs.
  const hipM = M4.mul(M4.move(...pose.pelvis), M4.rotY((pose.twist ?? 0) * -0.6));
  const legPts = [-1, 1].map((k, i) => {
    const hip = M4.point(hipM, [k * 0.072, -0.02, 0]);
    const ft = pose.feet[i], ankle = V.add(ft.p, [0, 0.085, 0.02]);
    const q = ik(hip, ankle, THIGH, SHIN, pose.knee?.[i] ?? [k * 0.08, 0.35, -1]);
    return { hip, knee: q.mid, ankle: q.end, ft };
  });
  const bare = look.legs === 'skin';
  legPts.forEach((L) => {
    const lo = [0, 1, 2].map((a) => Math.min(L.hip[a], L.knee[a], L.ankle[a]) - 0.12), hi = [0, 1, 2].map((a) => Math.max(L.hip[a], L.knee[a], L.ankle[a]) + 0.12);
    s.sdf((x, y, z) => {
      let d = smin(sdCap(x, y, z, L.hip, L.knee, 0.088, bare ? 0.055 : 0.07), sdCap(x, y, z, L.knee, L.ankle, bare ? 0.052 : 0.067, bare ? 0.034 : 0.06), 0.035);
      if (!bare) d += 0.003 * Math.sin((y + z * 0.6) * 95) * Math.max(0, 1 - Math.hypot(x - L.knee[0], y - L.knee[1], z - L.knee[2]) * 8);
      return bare ? d : smax(d, L.ankle[1] - 0.045 - y, 0.012);
    }, lo, hi, 0.0125, legs);
  });
  if (look.skirt) {
    const sk = mk({ c: look.skirt, rough: 0.85, tex: T.cloth });
    const sitS = !!pose.chair, kn = V.mix(legPts[0].knee, legPts[1].knee, 0.5), hp = V.mix(legPts[0].hip, legPts[1].hip, 0.5);
    if (sitS) s.sdf((x, y, z) => { const g = V.add(kn, [0, -0.07, -0.02]); let d = sdCap(x * 0.78, y, z, [0, hp[1] + 0.03, hp[2]], [0, kn[1] + 0.01, kn[2] + 0.02], 0.13, 0.118); d = smin(d, sdCap(x * 0.8, y, z, [0, kn[1], kn[2] + 0.03], g, 0.108, 0.1), 0.05); return smax(d, kn[1] - 0.17 - y, 0.02); }, [-0.24, kn[1] - 0.2, kn[2] - 0.2], [0.24, hp[1] + 0.2, hp[2] + 0.2], 0.013, sk);
    else s.sdf((x, y, z) => { const t = (hp[1] + 0.08 - y) / 0.4, a = Math.atan2(z, x), r = 0.13 + t * 0.1 + 0.012 * t * Math.sin(a * 9); return smax(smax((Math.hypot(x * 0.92, z - hp[2] + (hp[2] - kn[2]) * t * 0.4) - r) * 0.85, hp[1] - 0.33 - y, 0.01), y - hp[1] - 0.12, 0.03); }, [-0.32, hp[1] - 0.36, hp[2] - 0.32], [0.32, hp[1] + 0.15, hp[2] + 0.32], 0.013, sk);
  } else s.with([hipM], () => s.sdf((x, y, z) => sdEll(x, y, z, [0, 0, 0], [0.158, 0.11, 0.125]), [-0.19, -0.14, -0.16], [0.19, 0.14, 0.16], 0.014, legs));
  // Shoes.
  for (const L of legPts) s.with([M4.move(L.ankle[0], L.ankle[1] - 0.085, L.ankle[2] - 0.02), M4.rotY(L.ft.a), M4.move(0, 0.03, -0.12), M4.rotX(L.ft.pitch ?? 0), M4.move(0, -0.03, 0.12)], () => {
    s.sdf((x, y, z) => smax(smin(sdCap(x, y, z, [0, 0.045, 0.02], [0, 0.036, -0.125], 0.052, 0.05), sdCap(x, y, z, [0, 0.05, 0.015], [0, 0.1, 0.02], 0.05, 0.046), 0.04), 0.016 - y, 0.008), [-0.08, 0, -0.2], [0.08, 0.16, 0.1], 0.011, shoe);
    s.sdf((x, y, z) => smax(Math.max(sdCap(x, 0.03, z, [0, 0.03, 0.02], [0, 0.03, -0.125], 0.055, 0.053), 0), Math.abs(y - 0.011) - 0.011, 0.006) - 0.001, [-0.08, -0.012, -0.2], [0.08, 0.036, 0.1], 0.009, sole);
  });

  // Arms and hands.
  [-1, 1].forEach((k, i) => {
    const H = pose.hands[i], sh = at([k * 0.168, 0.385, 0.01]);
    const q = ik(sh, H.p, UP, FORE, pose.elbow[i]);
    const el = q.mid, wr = q.end;
    const lo = [0, 1, 2].map((a) => Math.min(sh[a], el[a], wr[a]) - 0.085), hi = [0, 1, 2].map((a) => Math.max(sh[a], el[a], wr[a]) + 0.085);
    if (look.short) {
      const cut = V.mix(sh, el, 0.72);
      const u = V.norm(V.sub(el, sh));
      s.sdf((x, y, z) => smax(sdCap(x, y, z, sh, el, 0.066, 0.068), (x - cut[0]) * u[0] + (y - cut[1]) * u[1] + (z - cut[2]) * u[2], 0.008), lo, hi, 0.012, sleeve);
      s.sdf((x, y, z) => smin(sdCap(x, y, z, sh, el, 0.046, 0.04), sdCap(x, y, z, el, wr, 0.041, 0.031), 0.025), lo, hi, 0.011, skin);
    } else {
      const cuff = V.mix(el, wr, 0.93), u = V.norm(V.sub(wr, el)), th = look.knit ? 0.004 : 0;
      s.sdf((x, y, z) => {
        let d = smin(sdCap(x, y, z, sh, el, 0.064 + th, 0.054 + th), sdCap(x, y, z, el, wr, 0.054 + th, 0.043 + th), 0.03);
        d += 0.003 * Math.sin(y * 90 + x * 50) * Math.max(0, 1 - Math.hypot(x - el[0], y - el[1], z - el[2]) * 9);
        return smax(d, (x - cuff[0]) * u[0] + (y - cuff[1]) * u[1] + (z - cuff[2]) * u[2], 0.008);
      }, lo, hi, 0.0115, sleeve);
    }
    const d = V.norm(H.d), pr = V.norm(V.sub(H.pal ?? [-k, 0, 0], V.mul(d, V.dot(H.pal ?? [-k, 0, 0], d))));
    const kn = V.add(wr, V.mul(d, 0.055)), tip = V.add(wr, V.mul(d, H.open ? 0.12 : 0.098)), side = V.cross(d, pr);
    const lh = [0, 1, 2].map((a) => Math.min(wr[a], tip[a]) - 0.09), hh = [0, 1, 2].map((a) => Math.max(wr[a], tip[a]) + 0.09);
    s.sdf((x, y, z) => {
      let v = sdCap(x, y, z, V.sub(wr, V.mul(d, 0.03)), kn, 0.03, 0.041);
      if (H.open) for (const o of [-1.2, -0.4, 0.4, 1.2]) v = smin(v, sdCap(x, y, z, V.add(kn, V.mul(pr, o * 0.02)), V.add(tip, V.mul(pr, o * 0.032)), 0.0165, 0.0135), 0.012);
      else v = smin(v, sdCap(x, y, z, kn, tip, 0.036, 0.024), 0.02);
      return smin(v, sdCap(x, y, z, V.add(wr, V.mul(d, 0.02)), V.add(V.add(wr, V.mul(d, 0.066)), V.mul(pr, H.open ? 0.075 : 0.045)), 0.017, 0.014), 0.014);
    }, lh, hh, 0.0085, skin);
    void side;
    // What it holds.
    if (H.prop === 'brick') s.with([M4.move(...V.add(wr, V.mul(d, 0.12)))], () => { const b = mk({ c: '#e8342c', rough: 0.2, f0: 0.05 }); s.rbox(0, 0, 0, 0.13, 0.065, 0.075, 0.006, b); for (const q of [-0.032, 0.032]) s.cyl(q, 0.032, 0, 0.02, 0.018, b, 12); });
    if (H.prop === 'console') s.with([M4.move(0, 1.055, -0.405), M4.rotX(0.75)], () => { const l = mk({ c: '#1fa9e0', rough: 0.3 }), rr = mk({ c: '#f0503c', rough: 0.3 }), scr = mk({ c: '#0c1a24', rough: 0.1, e: [0.5, 1.5, 1.2], group: 3 }); s.rbox(0, 0, 0, 0.2, 0.125, 0.02, 0.006, dark); s.quad([-0.09, -0.05, -0.0115], [-0.09, 0.05, -0.0115], [0.09, 0.05, -0.0115], [0.09, -0.05, -0.0115], scr); s.rbox(-0.122, 0, 0, 0.05, 0.127, 0.024, 0.01, l); s.rbox(0.122, 0, 0, 0.05, 0.127, 0.024, 0.01, rr); });
    if (H.prop === 'phone') s.with([M4.move(...V.add(V.add(wr, V.mul(d, 0.08)), [0.035, 0, 0])), M4.rotX(0.12)], () => { s.rbox(0, 0, 0, 0.014, 0.165, 0.078, 0.006, dark); });
    if (H.prop === 'paper') {
      const pap = mk({ c: '#fbfaf5', rough: 0.9 }), ink = mk({ c: '#7d8794', rough: 0.9 });
      s.with([M4.move(0.02, 1.075, -0.4), M4.rotX(0.5), M4.rotZ(0.07)], () => { s.rbox(0, 0, 0, 0.23, 0.3, 0.006, 0.002, pap); for (let r = 0; r < 6; r++) s.box(-0.01 + (r % 3) * -0.01, 0.1 - r * 0.038, 0.004, 0.16 - (r % 3) * 0.02, 0.009, 0.002, ink); for (let r = 0; r < 6; r++) s.box(-0.01, 0.1 - r * 0.038, -0.004, 0.16 - (r % 3) * 0.02, 0.009, 0.002, ink); });
    }
    if (H.prop === 'mug') {
      const mug = mk({ c: '#f3efe6', rough: 0.2, f0: 0.05 }), cof = mk({ c: '#2b160b', rough: 0.1 });
      s.with([M4.move(...V.add(wr, V.add(V.mul(d, 0.095), [-0.012, -0.045, -0.03]))), M4.rotX(H.tilt ?? 0)], () => { s.lathe([[0, 0], [0.036, 0], [0.043, 0.006], [0.045, 0.1], [0.041, 0.1], [0.04, 0.088], [0, 0.088]], mug, 20); s.cyl(0, 0.087, 0, 0.04, 0.002, cof, 16); s.with([M4.move(0.058, 0.05, 0)], () => s.torus(0, 0, 0, 0.024, 0.007, mug, 14, 6)); });
    }
  });

  // The head.
  const nk = at([0, 0.5, -0.004]);
  const h = pose.head;
  s.with([M4.move(...nk), M4.rotY(-(h.yaw ?? 0)), M4.rotX(-pose.lean * 0.45 - (h.pitch ?? 0)), M4.rotZ(h.roll ?? 0), M4.move(0, 0.225, -0.018), M4.scale(1.32)], () => { s.headAt = [M4.point(s.m, [0, 0.2, 0]), M4.point(s.m, [0, -0.17, -0.06])]; addHead(s, look, pose, { skin, hair, dark, white, eyeWhite, sleeve, mk }); });
  s.pop();
}

function addHead(s, look, pose, m) {
  const { skin, hair, dark, white, mk } = m;
  const skull = (x, y, z) => {
    let d = sdEll(x, y, z, [0, 0.02, 0.01], [0.17, 0.178, 0.178]);
    d = smin(d, sdEll(x, y, z, [0, -0.085, -0.045], [0.118, 0.092, 0.115]), 0.07);
    d = smin(d, sdEll(Math.abs(x), y, z, [0.07, -0.052, -0.105], [0.052, 0.045, 0.045]), 0.05);
    return d;
  };
  s.sdf((x, y, z) => {
    let d = skull(x, y, z);
    d = smin(d, sdEll(x, y, z, [0, -0.034, -0.178], [0.02, 0.022, 0.026]), 0.016);
    if (look.hair !== 'hijab') d = smin(d, sdEll(Math.abs(x), y, z, [0.172, -0.012, 0.015], [0.018, 0.04, 0.028]), 0.012);
    return d;
  }, [-0.22, -0.21, -0.23], [0.22, 0.23, 0.22], 0.0115, skin);

  // Eyes, brows, mouth.
  const zAt = (x, y) => { let z = -0.26; for (let i = 0; i < 40; i++) { const d = skull(x, y, z); if (d < 0.0006) break; z += d * 0.8; } return z; };
  const brow = mk({ c: look.hair === 'hijab' || look.hair === 'turban' ? '#1b1412' : look.hair === 'puff' ? '#b8b8bd' : look.hc, rough: 0.7 });
  for (const k of [-1, 1]) {
    const x = k * 0.064, y = 0.006, z = zAt(x, y);
    if (pose.eyes === 'shut') { s.tube([-1, -0.5, 0, 0.5, 1].map((t) => { const X = x + t * 0.027, Y = y - 0.008 * (1 - t * t); return [X, Y, zAt(X, Y) - 0.002]; }), 0.0052, dark, 6); }
    else {
      const up = pose.look === 'up' ? 0.004 : 0;
      s.with([M4.move(x, y, z + 0.003), M4.rotY(k * 0.32)], () => { s.ellipsoid(0, 0, 0, 0.027, 0.04, 0.013, dark, 16); s.ellipsoid(0.008, 0.015 + up, -0.0125, 0.0105, 0.0115, 0.004, white, 10); s.ellipsoid(-0.007, -0.014, -0.0118, 0.0045, 0.0045, 0.003, white, 8); });
    }
    const lift = pose.look === 'up' ? 0.012 : pose.mouth === 'open' ? 0.008 : 0;
    s.tube([-1, 0, 1].map((t) => { const X = x + t * 0.031, Y = 0.062 + lift - 0.006 * t * t - (pose.eyes === 'shut' ? 0.008 : 0) + k * t * -0.003; return [X, Y, zAt(X, Y) - 0.003]; }), 0.0072, brow, 6);
  }
  const lip = mk({ c: '#7a2a24', rough: 0.5 });
  const mouth = pose.mouth ?? 'smile';
  if (mouth === 'open') {
    s.with([M4.move(0, -0.092, zAt(0, -0.092) + 0.002)], () => { s.sdf((x, y, z) => smax(sdEll(x, y, z, [0, 0.008, 0], [0.036, 0.034, 0.012]), y - 0.008, 0.004), [-0.05, -0.04, -0.02], [0.05, 0.03, 0.02], 0.006, lip); s.rbox(0, 0.001, -0.0095, 0.05, 0.0105, 0.006, 0.003, white); });
  } else if (mouth !== 'none') {
    const wd = { smile: 0.03, flat: 0.022, small: 0.012 }[mouth], cv = { smile: 0.012, flat: 0.001, small: 0 }[mouth];
    s.tube([-1, -0.5, 0, 0.5, 1].map((t) => { const X = t * wd, Y = -0.096 + cv * t * t; return [X, Y, zAt(X, Y) - 0.0015]; }), 0.0048, lip, 6);
  }

  // Hair.
  const front = (x, y, z, line, side = 0.13) => smax(-(z + 0.045 + Math.max(0, Math.abs(x) - side) * 2.2), y - line - 0.6 * x * x, 0.03); // Where the face is: outside the hair.
  const cap = (grow, line, o = {}) => (x, y, z) => {
    let d = sdEll(x, y, z, [0, 0.032, 0.022], [0.17 + grow, 0.178 + grow, 0.18 + grow]);
    if (o.wave) d += o.wave * Math.sin(Math.atan2(x, -z + 0.02) * 11 + y * 24);
    if (o.lump) d -= o.lump * (noise(x * 16 + 5, y * 16, z * 16) - 0.5);
    d = smax(d, -smax(z + 0.03, y - line - 0.9 * x * x + (o.part ? x * 0.28 : 0), 0.035), 0.022) ;
    return smax(d, -(y + (o.low ?? 0.1) + z * 0.25), 0.02);
  };
  void front;
  // `smax(d, -face)` keeps what isn't face: the face is in front (z < -0.03) and under the hairline.
  const shell = (grow, line, o = {}) => (x, y, z) => {
    let d = sdEll(x, y, z, [0, 0.032, 0.022], [0.17 + grow, 0.178 + grow, 0.18 + grow]);
    if (o.wave) d += o.wave * Math.sin(Math.atan2(x, 0.02 - z) * 11 + y * 24);
    if (o.lump) d -= o.lump * (noise(x * 16 + 5, y * 16, z * 16) - 0.5);
    const hl = line - 1.6 * Math.max(0, Math.abs(x) - 0.08) + (o.part ? x * 0.3 : 0);
    const face = Math.max(z - (o.back ?? -0.035), y - hl);
    d = smax(d, -face, 0.018);
    return smax(d, -(y + (o.low ?? 0.09) - Math.max(0, z) * -0.35), 0.02);
  };
  void cap;
  const B = [[-0.34, -0.34, -0.34], [0.34, 0.36, 0.36]];
  const put = (f, lo = B[0], hi = B[1], cell = 0.0125, mat = hair) => s.sdf(f, lo, hi, cell, mat);
  const style = look.hair;
  if (style === 'afro') put((x, y, z) => {
    let d = sdEll(x, y, z, [0, 0.085, 0.045], [0.262, 0.235, 0.245]) - 0.03 * (noise(x * 26, y * 26, z * 26) - 0.5) - 0.02 * (noise(x * 55, y * 55, z * 55) - 0.5);
    return smax(d, -Math.max(z + 0.06, y - 0.105 + 1.2 * x * x), 0.02);
  });
  if (style === 'short') { put(shell(0.026, 0.098, { part: true, lump: 0.02, low: 0.06 })); put((x, y, z) => sdCap(x, y, z, [-0.1, 0.135, -0.12], [0.09, 0.165, -0.105], 0.04, 0.05) - 0.012 * noise(x * 30, y * 30, z * 30)); }
  if (style === 'crop') put(shell(0.014, 0.095, { low: 0.05 }));
  if (style === 'puff') put((x, y, z) => shell(0.045, 0.1, { low: 0.03 })(x, y, z) - 0.022 * (noise(x * 17, y * 17, z * 17) - 0.4));
  if (style === 'messy') { put(shell(0.026, 0.1, { lump: 0.03, low: 0.05 })); const r = rng(5); for (let i = 0; i < 22; i++) { const a = r() * 6.28, q = 0.03 + r() * 0.12, x = Math.cos(a) * q, z = Math.sin(a) * q - 0.02, y = 0.2 - q * 0.45; s.tube([[x, y - 0.02, z], [x * 1.25 + 0.02, y + 0.03, z * 1.2 - 0.015], [x * 1.45 + 0.055, y + 0.038 + r() * 0.02, z * 1.35 - 0.035]], [0.036, 0.026, 0.006], hair, 8); } }
  if (['braid', 'curlytail', 'bun', 'locs'].includes(style)) put(shell(style === 'locs' ? 0.012 : 0.022, 0.108, { low: style === 'braid' ? 0.13 : 0.07, back: -0.03, lump: style === 'curlytail' ? 0.02 : 0 }));
  if (style === 'braid') { let p = [-0.12, -0.13, 0.1]; const to = [[-0.165, -0.2, 0.05], [-0.175, -0.26, -0.02], [-0.165, -0.32, -0.075], [-0.15, -0.38, -0.105], [-0.14, -0.435, -0.12], [-0.135, -0.48, -0.125]]; for (let i = 0; i < to.length; i++) { const r = 0.044 - i * 0.004; s.tube([p, to[i]], [r, r * 0.86], hair, 12); s.ellipsoid(to[i][0] + (i % 2 ? 0.01 : -0.01), to[i][1] + 0.02, to[i][2], r, r * 0.9, r, hair, 12); p = to[i]; } s.ellipsoid(p[0], p[1] - 0.02, p[2], 0.022, 0.04, 0.022, hair, 10); s.ellipsoid(p[0], p[1] + 0.012, p[2], 0.027, 0.012, 0.027, mk({ c: '#d8a24a', rough: 0.4 }), 10); }
  if (style === 'curlytail') { const r = rng(9); for (let i = 0; i < 34; i++) { const a = r() * 6.28, b = Math.acos(r() * 2 - 1), q = 0.085; s.ellipsoid(Math.sin(b) * Math.cos(a) * q * 0.9, 0.12 + Math.cos(b) * q * 1.1, 0.25 + Math.sin(b) * Math.sin(a) * q * 0.9, 0.046, 0.046, 0.046, hair, 9); } s.with([M4.move(0, 0.12, 0.185)], () => s.torus(0, 0, 0, 0.045, 0.014, mk({ c: '#d33b32', rough: 0.5 }))); }
  if (style === 'bun') { put((x, y, z) => sdSphere(x, y, z, [0, 0.15, 0.2], 0.075) - 0.01 * Math.sin(Math.atan2(x, y - 0.15) * 7 + z * 40), [-0.12, 0.04, 0.09], [0.12, 0.26, 0.3], 0.01); s.sdf((x, y, z) => smax(smax(skull(x, y, z) - 0.006, y + 0.07 - 0.5 * Math.abs(x), 0.01), z + 0.01, 0.01), [-0.2, -0.22, -0.22], [0.2, 0, 0.05], 0.011, mk({ c: '#b98a55', rough: 0.8 })); }
  if (style === 'locs') { const r = rng(3); for (let i = 0; i < 54; i++) { const a = -0.25 + r() * 3.64, up = r(), q = 0.172 * Math.cos(up * 1.15), x = Math.cos(a) * q, z = 0.02 + Math.sin(a) * q * 1.03, y = 0.045 + Math.sin(up * 1.15) * 0.17; const ox = Math.cos(a), oz = Math.sin(a); s.tube([[x, y, z], [x + ox * 0.045, y + 0.012, z + oz * 0.045], [x + ox * 0.07, y - 0.05, z + oz * 0.07], [x + ox * 0.07, y - 0.105, z + oz * 0.07]], [0.021, 0.021, 0.019, 0.014], hair, 7); } for (let i = 0; i < 7; i++) s.tube([[-0.1 + i * 0.033, 0.17, -0.09], [-0.11 + i * 0.037, 0.2, -0.16], [-0.12 + i * 0.04, 0.155, -0.2]], [0.022, 0.02, 0.013], hair, 7); }
  if (style === 'bob') { put(shell(0.03, 0.062, { low: 0.15, back: -0.075 })); }
  if (style === 'long') { put(shell(0.026, 0.115, { low: 0.16, back: -0.055 })); put((x, y, z) => smax(sdEll(x, y, z, [0, -0.13, 0.095], [0.175, 0.27, 0.095]), y - 0.08, 0.02), [-0.2, -0.42, -0.02], [0.2, 0.12, 0.22]); }
  if (style === 'waves') { put(shell(0.034, 0.108, { low: 0.2, back: -0.05, wave: 0.006, part: true })); put((x, y, z) => { const a = Math.atan2(x, z); return smax(sdEll(x, y, z, [0, -0.1, 0.06], [0.215, 0.24, 0.135]) + 0.012 * Math.sin(y * 42 + a * 3), -(z + 0.03), 0.03); }, [-0.26, -0.38, -0.08], [0.26, 0.16, 0.24]); }
  if (style === 'turban') {
    put((x, y, z) => { const u = y + z * 0.32 - 0.02, a = Math.abs(x); let d = sdEll(x, y, z, [0, 0.115, 0.035], [0.215, 0.165, 0.22]); d += 0.007 * Math.sin((u + a * 0.75) * 85); return smax(d, -(y - 0.075 + z * 0.42 - a * 0.25), 0.02); });
    s.ellipsoid(0, 0.115, -0.178, 0.026, 0.045, 0.02, hair, 12);
  }
  if (style === 'hijab') {
    put((x, y, z) => { let d = sdEll(x, y, z, [0, 0.03, 0.03], [0.205, 0.21, 0.21]); d = smin(d, sdEll(x, y, z, [0, -0.2, 0.0], [0.165, 0.1, 0.15]), 0.09); d += 0.005 * Math.sin((y * 1.2 + Math.abs(x) * 0.8 - z * 0.5) * 60) * (y < -0.05 ? 1 : 0.3); const face = sdEll(x, y, z, [0, -0.018, -0.2], [0.128, 0.148, 0.16]); return smax(d, -face, 0.02); }, [-0.27, -0.36, -0.27], [0.27, 0.27, 0.27]);
    s.tube([[-0.1, -0.2, -0.13], [0, -0.225, -0.165], [0.1, -0.2, -0.13]], 0.028, hair, 10);
  }
  // Beards: a shell over the jaw.
  if (look.beard) { const b = mk({ c: look.beard, rough: 0.75, tex: T.hair }), big = style === 'turban' ? 0.03 : style === 'locs' ? 0.012 : 0.019; s.sdf((x, y, z) => { const a = Math.abs(x); let d = skull(x, y, z) - big * (0.6 + 0.8 * Math.min(1, Math.max(0, -y * 8))) - 0.006 * (noise(x * 60, y * 60, z * 60) - 0.5); d = smax(d, y + 0.055 - Math.max(0, a - 0.075) * 1.7, 0.012); d = smax(d, z - 0.03, 0.015); return smax(d, -sdEll(x, y, z, [0, -0.093, -0.19], [0.038, 0.016, 0.07]), 0.006); }, [-0.21, -0.27, -0.26], [0.21, 0.08, 0.07], 0.0105, b); }
  if (pose.headphones) { const q = mk({ c: '#f4f4f6', rough: 0.3 }), pad = mk({ c: '#e0357f', rough: 0.4 }), big = style === 'afro' ? 0.26 : 0.215; s.tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [Math.cos(a) * big, 0.02 + Math.sin(a) * (big + 0.045), 0.02]; }), 0.016, q, 8); for (const k of [-1, 1]) s.ellipsoid(k * big, 0.0, 0.02, 0.034, 0.066, 0.06, pad, 16); }
  if (look.glasses) { const g = mk({ c: look.glasses, rough: 0.25, f0: 0.06 }); for (const k of [-1, 1]) { s.with([M4.move(k * 0.068, 0.002, -0.187), M4.rotY(k * 0.2)], () => s.torus(0, 0, 0, 0.047, 0.0062, g, 24, 6)); s.tube([[k * 0.114, 0.01, -0.172], [k * 0.175, 0.014, -0.06], [k * 0.182, 0.0, 0.02]], 0.0055, g, 6); } s.tube([[-0.022, 0.01, -0.196], [0, 0.015, -0.2], [0.022, 0.01, -0.196]], 0.0055, g, 6); }
}

/** An office chair facing -z. */
export function addChair(s, o = {}) {
  const f = o.flags ?? 0;
  const seat = s.material({ c: o.c ?? '#2a2f3a', rough: 0.7, tex: T.cloth, flags: f }), metal = s.material({ c: '#8b9099', rough: 0.3, metal: 1, flags: f }), black = s.material({ c: '#15171b', rough: 0.4, flags: f });
  s.push(M4.move(0, 0, 0.09));
  for (let i = 0; i < 5; i++) s.with([M4.rotY((i / 5) * Math.PI * 2 + 0.3)], () => { s.tube([[0, 0.1, 0], [0, 0.075, -0.24]], [0.022, 0.014], metal, 8); s.ellipsoid(0, 0.032, -0.245, 0.018, 0.032, 0.032, black, 12); });
  s.cyl(0, 0.09, 0, 0.022, 0.3, metal, 12); s.cyl(0, 0.36, 0, 0.09, 0.03, black, 16);
  s.sdf((x, y, z) => { const d = [Math.abs(x) - 0.17, Math.abs(y - 0.425 - 0.05 * x * x) - 0.014, Math.abs(z + 0.03) - 0.17]; return Math.hypot(Math.max(d[0], 0), Math.max(d[1], 0), Math.max(d[2], 0)) + Math.min(Math.max(...d), 0) - 0.034; }, [-0.24, 0.35, -0.27], [0.24, 0.5, 0.21], 0.014, seat);
  s.sdf((x, y, z) => { const c = 0.215 + 0.1 * (y - 0.72) ** 2 - 0.35 * x * x, d = [Math.abs(x) - 0.145, Math.abs(y - 0.76) - 0.17, Math.abs(z - c) - 0.01]; return (Math.hypot(Math.max(d[0], 0), Math.max(d[1], 0), Math.max(d[2], 0)) + Math.min(Math.max(...d), 0) - 0.034) * 0.9; }, [-0.21, 0.5, 0.1], [0.21, 1.0, 0.3], 0.014, seat);
  s.tube([[0, 0.38, 0.08], [0, 0.4, 0.24], [0, 0.55, 0.27], [0, 0.74, 0.25]], 0.02, black, 8);
  s.pop();
}

// ---------- The office cat ----------
export const CAT_FRAMES = { walk: 6, sit: 3, sleep: 2 };
export function addCat(s, name, f) {
  const n = CAT_FRAMES[name], w = (f / n) * Math.PI * 2, mk = (o) => s.material(o);
  const fur = mk({ c: '#e08a3a', c2: '#f6d3a2', tex: T.stripes, p: [0.05], rough: 0.8 }), plain = mk({ c: '#dc8433', rough: 0.8 }), white = mk({ c: '#fbf3e6', rough: 0.8 }), dark = mk({ c: '#120d0b', rough: 0.1 }), pink = mk({ c: '#e88b86', rough: 0.5 }), shine = mk({ c: '#fff', rough: 0.3, e: [0.5, 0.5, 0.5] });
  s.push(M4.rotY(-1.25), M4.scale(1.25));
  const head = (p, pitch, shut, yaw = -0.55) => s.with([M4.move(...p), M4.rotY(-yaw), M4.rotX(-pitch)], () => {
    s.sdf((x, y, z) => { let d = sdEll(x, y, z, [0, 0, 0], [0.092, 0.08, 0.082]); d = smin(d, sdEll(x, y, z, [0, -0.026, -0.06], [0.044, 0.032, 0.036]), 0.03); for (const k of [-1, 1]) d = smin(d, sdCap(x, y, z, [k * 0.056, 0.05, 0.0], [k * 0.073, 0.112, 0.004], 0.03, 0.006), 0.014); return d; }, [-0.12, -0.1, -0.12], [0.12, 0.14, 0.11], 0.0085, plain);
    s.ellipsoid(0, -0.03, -0.085, 0.034, 0.024, 0.018, white, 14); s.ellipsoid(0, -0.014, -0.102, 0.009, 0.006, 0.005, pink, 8);
    for (const k of [-1, 1]) { if (shut) s.tube([[k * 0.05, 0.012, -0.071], [k * 0.036, 0.004, -0.081], [k * 0.022, 0.01, -0.084]], 0.0035, dark, 5); else { s.ellipsoid(k * 0.038, 0.014, -0.072, 0.0155, 0.019, 0.009, dark, 12); s.ellipsoid(k * 0.038 + 0.005, 0.021, -0.081, 0.006, 0.006, 0.003, shine, 8); } }
  });
  if (name === 'walk') {
    s.sdf((x, y, z) => smin(sdCap(x, y, z, [0, 0.2, -0.14], [0, 0.205, 0.15], 0.075, 0.08), sdCap(x, y, z, [0, 0.23, -0.17], [0, 0.29, -0.22], 0.05, 0.05), 0.05), [-0.12, 0.08, -0.32], [0.12, 0.36, 0.27], 0.01, fur);
    for (const [k, z, ph] of [[-1, -0.14, 0], [1, -0.14, Math.PI], [-1, 0.15, Math.PI], [1, 0.15, 0]]) { const a = w + ph, st = -0.07 * Math.sin(a), up = Math.max(0, Math.cos(a)) * 0.03; s.tube([[k * 0.04, 0.17, z], [k * 0.042, 0.09, z + st * 0.4 + 0.012], [k * 0.042, 0.022 + up, z + st]], [0.034, 0.024, 0.02], plain, 9); s.ellipsoid(k * 0.042, 0.018 + up, z + st - 0.012, 0.022, 0.018, 0.03, white, 10); }
    s.tube([[0, 0.24, 0.21], [0.0, 0.33, 0.29], [0.02 * Math.sin(w), 0.44, 0.29], [0.05 * Math.sin(w), 0.52, 0.24]], [0.024, 0.022, 0.02, 0.012], plain, 9); head([0, 0.335, -0.26], 0.02 * Math.sin(w * 2), false);
  } else if (name === 'sit') {
    s.sdf((x, y, z) => smin(sdEll(x, y, z, [0, 0.1, 0.05], [0.105, 0.1, 0.13]), sdCap(x, y, z, [0, 0.12, 0.0], [0, 0.26, -0.07], 0.085, 0.056), 0.06), [-0.14, -0.01, -0.17], [0.14, 0.34, 0.2], 0.01, fur); s.ellipsoid(0, 0.19, -0.105, 0.04, 0.07, 0.03, white, 12);
    for (const k of [-1, 1]) { s.tube([[k * 0.035, 0.2, -0.08], [k * 0.036, 0.03, -0.11]], [0.028, 0.02], plain, 8); s.ellipsoid(k * 0.036, 0.017, -0.125, 0.023, 0.017, 0.03, white, 10); }
    const q = [0, 0.03, 0.06][f]; s.tube([[0, 0.04, 0.17], [-0.12, 0.03, 0.16], [-0.17, 0.035 + q, 0.05], [-0.15, 0.04 + q * 1.6, -0.03]], [0.026, 0.024, 0.021, 0.014], plain, 9); head([0, 0.35, -0.09], f === 2 ? 0.12 : 0, f === 1, -0.75);
  } else {
    const k = 1 + 0.03 * f; s.sdf((x, y, z) => smax(sdEll(x, y, z, [0, 0.075 * k, 0], [0.17, 0.095 * k, 0.17]), -y, 0.02), [-0.2, -0.01, -0.2], [0.2, 0.2, 0.2], 0.011, fur);
    s.tube([[0.1, 0.04, 0.13], [-0.06, 0.035, 0.19], [-0.17, 0.035, 0.08], [-0.17, 0.04, -0.06]], [0.028, 0.027, 0.024, 0.015], plain, 9); head([-0.02, 0.1, -0.15], 0.3, true, -0.8);
  }
  s.pop();
}

/** The tower of bricks someone bored is building, `step` 0..7 (a little castle). */
export function addTower(s, step) {
  const cs = ['#e8342c', '#f7c325', '#1f7fd6', '#2fae55', '#f3f3f0', '#f0801f'].map((c) => s.material({ c, rough: 0.18, f0: 0.05 })), r = rng(77);
  s.push(M4.rotY(0.45)); const U = 0.045, B = 0.054;
  for (let l = 0; l < step + 1; l++) { const n = l < 5 ? 4 : l < 7 ? 2 : 1, y = l * B; for (let i = 0; i < n; i++) for (const z of l < 5 ? [-1, 1] : [0]) { if (l === step && step < 7 && i >= n - 1 && z === 1) continue; const x = (i - (n - 1) / 2) * U * 2 + (l % 2 && n > 2 ? U * 0.5 : 0), m = cs[Math.floor(r() * 6)]; s.rbox(x, y + B / 2, z * U, U * 2 - 0.003, B - 0.002, U * 2 - 0.003, 0.004, m, 1); for (const q of [-0.5, 0.5]) for (const t of [-0.5, 0.5]) s.cyl(x + q * U, y + B - 0.002, z * U + t * U, 0.0135, 0.011, m, 10); } }
  if (step >= 7) { s.tube([[0, 8 * B, 0], [0, 8 * B + 0.13, 0]], 0.005, cs[4], 6); s.quad([0, 8 * B + 0.07, 0], [0.09, 8 * B + 0.1, 0], [0.09, 8 * B + 0.1, 0.001], [0, 8 * B + 0.13, 0], cs[0]); }
  for (let i = 0; i < 9; i++) { const a = r() * 6.28, q = 0.24 + r() * 0.14; s.with([M4.move(Math.cos(a) * q, 0.022, Math.sin(a) * q * 0.7 - 0.1), M4.rotY(r() * 3)], () => { const m = cs[Math.floor(r() * 6)]; s.rbox(0, 0, 0, 0.08, 0.044, 0.044, 0.004, m, 1); for (const k of [-0.02, 0.02]) s.cyl(k, 0.022, 0, 0.0125, 0.01, m, 8); }); }
  s.pop();
}

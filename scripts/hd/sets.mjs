/**
 * The sets of bricks someone bored builds, one brick at a time: each is a
 * function of the stud (x, z) and the row (y) that says its colour, cut into
 * bricks of up to four studs that overlap from row to row.
 */
import { M4, rng } from './mesh.mjs';
/** A stud, and how tall a brick is (metres, at the size of the office's people). */
const U = 0.052, B = 0.062;
export const STEPS = 8;
const C = { R: '#d9302a', Y: '#f7c325', B: '#1f6fd0', G: '#2fa04e', L: '#7cc143', W: '#f1f1ec', O: '#f0801f', S: '#9aa3ad', D: '#5a626d', K: '#22252b', T: '#d8b67a', N: '#7a4a2a', A: '#6fd0ee', E: '#ffd84a' };
const inside = (x, z, r) => x * x + z * z <= r * r;

const DINO = [
  '.........LLLL....',
  '........LKLLLL...',
  '........LLLLLL...',
  '........LLLWWW...',
  '........LLLL.....',
  '.......LLLLLL....',
  'G......LLLL......',
  'GG....LLLLLT.....',
  'LGG..LLLLLTTL....',
  '.LLGLLLLLLTT.....',
  '..LLLLLLLLTT.....',
  '...LLLLLLLT......',
  '.....LLLLL.......',
  '.....LL.LLL......',
  '.....LL..LL......',
  '.....LLL.LLL.....',
];
export const SETS = {
  castle: { x: 7, z: 5, y: 14, at(x, y, z) {
    const tx = Math.abs(x) >= 4.5, tz = Math.abs(z) >= 2.5, h = 5;
    if (y === 0) return 'G';
    if (tx && tz && Math.abs(x) < 7 && Math.abs(z) < 5) {
      if (y <= 7) return y === 5 && Math.abs(x) === 5.5 && z < 0 ? 'K' : 'S';
      const k = y - 8, r = 1.6 - k * 0.5; return Math.abs(Math.abs(x) - 5.5) <= r && Math.abs(Math.abs(z) - 3.5) <= r ? 'R' : null;
    }
    if (Math.abs(x) < 2.1 && Math.abs(z) < 2.1 && y <= 10) return y === 10 ? ((x + z) % 2 === 0 ? 'S' : null) : y === 7 && z < 0 && Math.abs(x) < 1 ? 'K' : 'W';
    if (x === 0.5 && z === 0.5 && y <= 13) return y >= 12 ? 'R' : 'K';
    if (x === 1.5 && z === 0.5 && (y === 12 || y === 13)) return 'R';
    if (z === -3.5 && Math.abs(x) < 1.6 && y <= 3) return y === 3 && Math.abs(x) > 1 ? 'S' : 'N';
    if (Math.abs(x) === 5.5 || Math.abs(z) === 3.5) return y < h ? 'S' : y === h && Math.floor(x + z) % 2 === 0 ? 'S' : null;
    return null;
  } },
  rocket: { x: 6, z: 6, y: 20, at(x, y, z) {
    const r = [0, 0, 1.8, 2.3, 2.7, 3, 3.1, 3.1, 3.1, 3, 2.9, 2.7, 2.5, 2.2, 1.9, 1.6, 1.3, 0.8, 0.8, 0.8][y];
    // The fins, front and sides.
    const a = Math.min(Math.abs(x), Math.abs(z)), b = Math.max(Math.abs(x), Math.abs(z));
    if (a < 1 && y < 8 && b > r - 0.5 && b <= [5.5, 5.5, 5.5, 5, 4.6, 4.2, 3.6, 3.2][y] && (y > 2 || b >= 4)) return 'R';
    if (!r || !inside(x, z, r)) return null;
    if (z < 0 && Math.abs(x) < 1 && (y === 11 || y === 12)) return 'A';
    if (y >= 14) return 'R';
    if (y >= 4 && y <= 9) return (Math.floor((x + 8) / 2) + Math.floor(y / 2) + (z < 0 ? 0 : 1)) % 2 ? 'R' : 'W';
    return y < 4 ? 'D' : 'W';
  } },
  robot: { x: 6, z: 3, y: 18, at(x, y, z) {
    const X = Math.abs(x);
    if (y < 1) return X > 0.9 && X < 3.6 && z < 2 ? 'D' : null;
    if (y < 5) return X > 1 && X < 3 && Math.abs(z) < 1.1 ? (y === 3 ? 'Y' : 'S') : null;
    if (y < 11) {
      if (X < 3.6 && Math.abs(z) < 2.1) return z < -1 && y >= 7 && y <= 9 && X < 2 ? (y === 8 ? ['R', 'E', 'G', 'A'][Math.floor(x + 2)] : 'K') : y === 5 ? 'D' : 'B';
      if (X > 3.9 && X < 5.6 && Math.abs(z) < 1.1) return y === 5 ? 'D' : y === 10 ? 'Y' : 'S';
      return y === 10 && X < 4.6 && Math.abs(z) < 1 ? 'D' : null;
    }
    if (y === 11) return X < 1.1 && Math.abs(z) < 1.1 ? 'D' : null;
    if (y < 16) return X < 2.6 && Math.abs(z) < 2.1 ? (z < -1 && y === 14 && X > 0.9 && X < 2 ? 'E' : z < -1 && y === 12 && X < 2 ? 'K' : 'S') : X < 3.6 && X > 2.9 && y === 14 && Math.abs(z) < 1 ? 'R' : null;
    return x === 0.5 && z === 0.5 ? (y === 17 ? 'R' : 'D') : null;
  } },
  ship: { x: 9, z: 3, y: 19, at(x, y, z) {
    if (y < 5) {
      const bow = 5.5 + y * 0.8, stern = -5.5 - y * 0.45, w = x > 3 ? 2.6 - (x - 3) * (0.62 - y * 0.05) : y === 0 ? 1.6 : 2.6;
      if (x > bow || x < stern || Math.abs(z) > w) return null;
      return y === 3 ? (Math.abs(z) > w - 1 && Math.floor(x + 20) % 3 === 0 ? 'K' : 'Y') : y === 4 && Math.abs(z) < w - 1 ? 'T' : 'N';
    }
    if (y < 8 && x < -4 && x > -8 && Math.abs(z) < 2.6) return y === 6 && z < -1 ? (Math.floor(x) % 2 ? 'E' : 'N') : y === 7 ? 'Y' : 'N';
    // The bowsprit, two masts, their sails and a black flag.
    if (z === 0.5 && y >= 5 && y <= 6 && x > 7 + (y - 5) && x < 9 + (y - 5)) return 'T';
    for (const [m, top, lo] of [[-1.5, 18, 7], [4.5, 15, 7]]) {
      if (x === m && z === 0.5 && y <= top) return y === top ? 'K' : 'T';
      if (y === top && z === 0.5 && x < m && x >= m - 2) return 'K';
      if (z === -0.5 && y >= lo && y < top - 1) { const half = 2.6 + (top - y) * 0.06; if (Math.abs(x - m) <= half) return m < 0 && y >= 11 && y <= 13 && Math.abs(x - m) <= 1 ? (y === 12 && Math.abs(x - m) === 1 ? 'W' : 'K') : Math.floor(y / 2) % 2 ? 'W' : 'R'; }
    }
    return null;
  } },
  dino: { x: 9, z: 3, y: 16, at(x, y, z) {
    const row = DINO[DINO.length - 1 - y], c = row?.[Math.floor(x + 8.5)], Z = Math.abs(z);
    if (!c || c === '.') return null;
    if (y < 4) return Z > 0.9 && Z < 2.6 ? 'G' : y === 3 ? 'G' : null;
    const tail = x < -3 ? 1.1 : y > 10 ? 1.7 : 2.6;
    if (c === 'K') return Z > 0.9 && Z < tail ? 'K' : Z < 1 ? 'L' : null;
    return Z < tail ? (c === 'L' && (Math.floor(x + 20) + y * 2) % 5 === 0 ? 'G' : c) : null;
  } },
  lighthouse: { x: 6, z: 5, y: 20, at(x, y, z) {
    if (y < 2) return inside(x * 0.85, z, 4.7 - y * 0.8 + ((Math.floor(x) * 7 + Math.floor(z) * 3) % 3) * 0.25) ? (y ? 'D' : 'S') : null;
    // The keeper's cottage.
    if (x > 2 && x < 5 && Math.abs(z + 0.5) < 2.1 && y < 6) return y === 5 ? (Math.abs(z + 0.5) < 1.1 ? 'R' : null) : y === 4 ? 'R' : z < -1.9 && y === 3 && x === 3.5 ? 'E' : 'W';
    const X = x + 1, r = 3.1 - (y - 2) * 0.09;
    if (y < 14) return inside(X, z, r) ? (z < -1 && Math.abs(X) < 0.9 && (y === 6 || y === 11) ? 'K' : Math.floor((y - 2) / 3) % 2 ? 'W' : 'R') : null;
    if (y === 14) return inside(X, z, 3.1) ? 'K' : null;
    if (y < 17) return inside(X, z, 1.7) ? 'E' : null;
    return inside(X, z, [2.4, 1.6, 0.8][y - 17]) ? 'R' : null;
  } },
};

/** A set's bricks in the order of its manual: [x, y, z, length, colour, studs that show]. */
export function bricksOf(name) {
  const S = SETS[name], out = [], has = (x, y, z) => !!S.at(x, y, z);
  for (let y = 0; y < S.y; y++) for (let z = S.z - 0.5; z > -S.z; z--) {
    let run = null;
    const end = () => { if (run && run.seen) out.push([run.x + (run.n - 1) / 2, y, z, run.n, run.c, run.top]); run = null; };
    for (let x = 0.5 - S.x; x < S.x; x++) {
      const c = S.at(x, y, z), k = Math.floor(x + S.x);
      if (!c) { end(); continue; }
      if (run && (run.c !== c || (k + (y % 2) * 2) % 4 === 0)) end();
      run ??= { x, n: 0, c, top: [], seen: false };
      run.n++;
      const top = !has(x, y + 1, z);
      if (top) run.top.push(x);
      if (top || !has(x - 1, y, z) || !has(x + 1, y, z) || !has(x, y, z - 1) || !has(x, y, z + 1)) run.seen = true;
    }
    end();
  }
  return out;
}

/** The set `name` at `step` 0..7: what is built so far, and the loose bricks still around (none when it's done). */
export function addSet(s, name, step) {
  const all = bricksOf(name), n = Math.ceil((all.length * (step + 1)) / STEPS), mats = {}, r = rng(77 + name.length * 13);
  const mat = (c) => (mats[c] ??= s.material(c === 'E' ? { c: C.E, rough: 0.25, e: [1.7, 1.2, 0.3], group: 3 } : { c: C[c], rough: 0.2, f0: 0.05 }));
  const next = all[n]?.[1] ?? 99;
  s.push(M4.rotY(0.42));
  for (const [x, y, z, len, c, top] of all.slice(0, n)) {
    s.rbox(x * U, (y + 0.5) * B, z * U, len * U - 0.002, B - 0.0015, U - 0.002, 0.003, mat(c), 1);
    const show = y >= next - 1 ? Array.from({ length: len }, (_, i) => x - (len - 1) / 2 + i) : top;
    for (const q of show) s.cyl(q * U, (y + 1) * B, z * U, 0.016, 0.013, mat(c), 8);
  }
  const cs = [...new Set(all.map((b) => b[4]))];
  for (let i = 0; i < 12 - step * 1.7 && step < STEPS - 1; i++) {
    const a = r() * 6.28, q = 0.4 + r() * 0.12;
    s.with([M4.move(Math.cos(a) * q, 0.02, Math.sin(a) * q * 0.7 - 0.12), M4.rotY(r() * 3)], () => { const m = mat(cs[Math.floor(r() * cs.length)]); s.rbox(0, 0, 0, 2 * U, 0.045, U, 0.004, m, 1); for (const k of [-U / 2, U / 2]) s.cyl(k, 0.022, 0, 0.016, 0.013, m, 8); });
  }
  s.pop();
}

/**
 * From light to an illustration: a film's curve with cold shadows and warm
 * lamps, brush strokes that follow the shapes, and ink where one thing ends
 * and another begins. The same hand for the rooms and the people.
 */
import { blur } from './post.mjs';
const lum3 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const wob = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = h2(X, Y), b = h2(X + 1, Y), c = h2(X, Y + 1), d = h2(X + 1, Y + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };

/** One colour through the film: `look` { ex, shadow, light, sat, lift }. sRGB, 0…1. */
export function grade(r, g, b, look) {
  r *= look.ex; g *= look.ex; b *= look.ex;
  const l = lum3(r, g, b);
  // Bright lights stay coloured: the curve is on the light, the colour goes with it and only fades near white.
  const t = l / (l + 0.62) * 1.32, k = l > 1e-6 ? t / l : 0;
  r *= k; g *= k; b *= k;
  const hot = smooth(0.55, 1.25, t), L = Math.min(1, t);
  r += (L - r) * hot * 0.6; g += (L * 0.9 - g) * hot * 0.55; b += (L * 0.66 - b) * hot * 0.45;
  const s = look.sat * (1 - 0.25 * smooth(0.0, 0.05, 0.05 - t));
  r = L + (r - L) * s; g = L + (g - L) * s; b = L + (b - L) * s;
  // Shadows lean to one colour, lamps to its opposite.
  const sh = (1 - smooth(0, 0.32, t)) * look.tone, hi = smooth(0.12, 0.7, t) * look.tone;
  const S = look.shadow, H = look.light;
  r = r * (1 + (H[0] - 1) * hi) * (1 - sh * 0.45) + S[0] * sh * (0.25 + t * 1.4); g = g * (1 + (H[1] - 1) * hi) * (1 - sh * 0.45) + S[1] * sh * (0.25 + t * 1.4); b = b * (1 + (H[2] - 1) * hi) * (1 - sh * 0.45) + S[2] * sh * (0.25 + t * 1.4);
  return [enc(clamp(r)), enc(clamp(g)), enc(clamp(b))];
}

/**
 * Brush strokes: each pixel takes the calmest of eight sectors around it
 * (a Kuwahara filter stretched along the shapes). `q`: RGB sRGB floats.
 */
export function strokes(q, w, h, R = 3, k = 1, mask) {
  const n = w * h, L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = lum3(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]);
  const E = new Float32Array(n * 3);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, gx = L[i + 1 - w] + 2 * L[i + 1] + L[i + 1 + w] - L[i - 1 - w] - 2 * L[i - 1] - L[i - 1 + w], gy = L[i - 1 + w] + 2 * L[i + w] + L[i + 1 + w] - L[i - 1 - w] - 2 * L[i - w] - L[i + 1 - w]; E[i * 3] = gx * gx; E[i * 3 + 1] = gy * gy; E[i * 3 + 2] = gx * gy; }
  const T = blur(E, w, h, R * 0.7), out = Float32Array.from(q);
  // Offsets in a disc, with the sector each falls in.
  const pts = []; for (let v = -1; v <= 1.001; v += 1 / R) for (let u = -1; u <= 1.001; u += 1 / R) { const d = Math.hypot(u, v); if (d > 1.02) continue; const a = ((Math.atan2(v, u) / 6.283185) * 8 + 8.5) % 8; pts.push([u, v, d < 1e-6 ? -1 : a | 0, Math.exp(-d * d * 1.2)]); }
  const m = new Float64Array(8 * 5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (mask && !mask[i]) continue;
    const a = T[i * 3], b = T[i * 3 + 1], c = T[i * 3 + 2], D = Math.sqrt((a - b) * (a - b) + 4 * c * c), l1 = (a + b + D) / 2, l2 = (a + b - D) / 2, an = l1 + l2 > 1e-7 ? (l1 - l2) / (l1 + l2) : 0, th = 0.5 * Math.atan2(2 * c, a - b) + Math.PI / 2;
    const A = R * (1 + an * 0.9), B = R / (1 + an * 0.7), ct = Math.cos(th), st = Math.sin(th);
    m.fill(0);
    for (const [u, v, s, wt] of pts) {
      const X = Math.round(x + u * A * ct - v * B * st), Y = Math.round(y + u * A * st + v * B * ct); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (mask && !mask[j]) continue;
      const add = (z) => { const o = z * 5; m[o] += wt; m[o + 1] += q[j * 3] * wt; m[o + 2] += q[j * 3 + 1] * wt; m[o + 3] += q[j * 3 + 2] * wt; m[o + 4] += L[j] * L[j] * wt; };
      if (s < 0) for (let z = 0; z < 8; z++) add(z); else add(s);
    }
    let r = 0, g = 0, bl = 0, W = 0;
    for (let z = 0; z < 8; z++) { const o = z * 5, W0 = m[o]; if (W0 < 0.3) continue; const R0 = m[o + 1] / W0, G0 = m[o + 2] / W0, B0 = m[o + 3] / W0, l = lum3(R0, G0, B0), va = Math.max(0, m[o + 4] / W0 - l * l), wt = 1 / (1 + Math.pow(va * 9000, 2.2)) + 1e-6; r += R0 * wt; g += G0 * wt; bl += B0 * wt; W += wt; }
    if (W > 0) { out[i * 3] += (r / W - out[i * 3]) * k; out[i * 3 + 1] += (g / W - out[i * 3 + 1]) * k; out[i * 3 + 2] += (bl / W - out[i * 3 + 2]) * k; }
  }
  return out;
}

/**
 * Where the ink goes, 0…1: outlines where the depth jumps, thinner lines at
 * creases and between colours. `s`: pixels a line is wide.
 */
export function ink(aux, w, h, s = 1, o = {}) {
  const { depth, normal, albedo, cov } = aux, n = w * h, a = new Float32Array(n);
  const D = (i) => (cov && cov[i] < 0.5 ? 60 : depth[i]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, st = Math.max(1, Math.round(s * (0.75 + 0.6 * wob(x / 23 / s, y / 23 / s))));
    const l = x >= st ? i - st : i, r = x < w - st ? i + st : i, u = y >= st ? i - st * w : i, d = y < h - st ? i + st * w : i;
    const c = D(i), z = Math.max(Math.abs(D(l) + D(r) - 2 * c), Math.abs(D(u) + D(d) - 2 * c));
    // The line is on the far side of the edge, so a thing never loses its own shape.
    const near = Math.min(D(l), D(r), D(u), D(d)), out = smooth(0.1, 0.34, z) * (near < c - 0.05 ? 1 : 0.35);
    let cr = 0; for (const j of [r, d]) { const dn = normal[i * 3] * normal[j * 3] + normal[i * 3 + 1] * normal[j * 3 + 1] + normal[i * 3 + 2] * normal[j * 3 + 2], ll = Math.hypot(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]) * Math.hypot(normal[j * 3], normal[j * 3 + 1], normal[j * 3 + 2]); if (ll > 0.3) cr = Math.max(cr, 1 - dn / ll); }
    let al = 0; for (const j of [r, d]) { const la = lum3(albedo[i * 3], albedo[i * 3 + 1], albedo[i * 3 + 2]), lb = lum3(albedo[j * 3], albedo[j * 3 + 1], albedo[j * 3 + 2]); al = Math.max(al, Math.abs(la - lb) / (la + lb + 0.06)); }
    const press = 0.7 + 0.5 * wob(x / 40 / s + 9, y / 40 / s + 4);
    a[i] = clamp(Math.max(out, smooth(0.25, 0.8, cr) * (o.crease ?? 0.6), smooth(0.35, 0.75, al) * (o.colour ?? 0.3)) * press);
  }
  return a;
}
export { smooth, clamp, lum3 };

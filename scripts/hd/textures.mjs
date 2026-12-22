/** What surfaces look like up close: wood, brick, concrete, tiles, cloth… computed at each point. */
export const T = { plaster: 1, wood: 2, planks: 3, brick: 4, concrete: 5, tiles: 6, carpet: 7, cloth: 8, stripes: 9, flannel: 10, open: 11, logs: 12, panels: 13, noise: 14, books: 15, art: 16, denim: 17, knit: 18, terrazzo: 19, slats: 20, dress: 21, leaf: 22, metalgrid: 23, hair: 24, rug: 25 };

const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10; };
export function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let u = x - X, v = y - Y, w = z - Z;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const a = h3(X, Y, Z), b = h3(X + 1, Y, Z), c = h3(X, Y + 1, Z), d = h3(X + 1, Y + 1, Z), e = h3(X, Y, Z + 1), f = h3(X + 1, Y, Z + 1), g = h3(X, Y + 1, Z + 1), h = h3(X + 1, Y + 1, Z + 1);
  const p = a + (b - a) * u, q = c + (d - c) * u, r = e + (f - e) * u, s = g + (h - g) * u;
  const i = p + (q - p) * v, j = r + (s - r) * v;
  return i + (j - i) * w;
}
export const fbm = (x, y, z, o = 4) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; a *= 0.5; } return s; };
const fr = (x) => x - Math.floor(x);
const mul = (S, k) => { S.r *= k; S.g *= k; S.b *= k; };
const mix = (S, m, i, k) => { S.r += (m[i + 4] - S.r) * k; S.g += (m[i + 5] - S.g) * k; S.b += (m[i + 6] - S.b) * k; };
const tilt = (S, x, y, z) => { S.nx += x; S.ny += y; S.nz += z; const l = 1 / Math.sqrt(S.nx * S.nx + S.ny * S.ny + S.nz * S.nz); S.nx *= l; S.ny *= l; S.nz *= l; };

/**
 * Changes colour, roughness and normal in `S` (world point x, y, z; the
 * point in its object u, v, w). `m[i + 14…17]`: the material's parameters,
 * `m[i + 4…6]` its second colour, `m[i + 19]` how much it is bumped.
 */
export function shade(tex, S, m, i) {
  const p0 = m[i + 14], p1 = m[i + 15], p2 = m[i + 16], bump = m[i + 19];
  // Two coordinates along the surface, by its normal.
  const ax = Math.abs(S.nx), ay = Math.abs(S.ny), az = Math.abs(S.nz);
  const wall = ax > ay && ax > az;
  let a = wall ? S.z : S.x, b = ay > ax && ay > az ? S.z : S.y;
  switch (tex) {
    case 1: { const n = fbm(S.x * 1.3, S.y * 1.3, S.z * 1.3); mul(S, 0.9 + n * 0.2); const k = 0.05 * (bump || 1); tilt(S, (noise(S.x * 28, S.y * 28, S.z * 28) - 0.5) * k, (noise(S.x * 28 + 9, S.y * 28, S.z * 28) - 0.5) * k, (noise(S.x * 28, S.y * 28 + 9, S.z * 28) - 0.5) * k); break; }
    case 2: { // Wood along x (p1 = 0), y (1) or z (2) of the object.
      const L = p1 === 1 ? S.v : p1 === 2 ? S.w : S.u, A = p1 === 1 ? S.u : p1 === 2 ? S.u : S.w, B = p1 === 1 ? S.w : S.v;
      const g = fbm(L * 1.6 * p0, A * 16 * p0, B * 16 * p0, 4), r = fr(g * 6 + A * 5 * p0);
      const k = 0.5 + 0.5 * Math.sin(r * 6.283);
      mix(S, m, i, 0.55 * k * k); mul(S, 0.86 + 0.28 * noise(L * 9 * p0, A * 120 * p0, B * 120 * p0));
      S.rough = Math.min(1, S.rough + (k - 0.5) * 0.1); break;
    }
    case 3: { // Floor boards along x, p0 wide, p1 long.
      const row = Math.floor(b / p0), off = h3(row, 3, 7) * p1, c = Math.floor((a + off) / p1), t = h3(row, c, 5);
      const v = fr(b / p0), u = fr((a + off) / p1), e = Math.min(v, 1 - v) * p0, e2 = Math.min(u, 1 - u) * p1;
      const g = fbm(a * 2.2 + t * 40, b * 22 + t * 9, t * 30, 4), k = 0.5 + 0.5 * Math.sin(g * 26);
      mix(S, m, i, 0.45 * k + 0.35 * t); mul(S, 0.78 + 0.4 * t * 0.9 + 0.08 * k);
      const gap = Math.min(e, e2);
      if (gap < 0.006) { mul(S, 0.35); S.rough = 0.9; } else S.rough = Math.max(0.05, S.rough + (g - 0.5) * 0.25);
      break;
    }
    case 4: { // Bricks.
      const H = 0.085, W = 0.25, row = Math.floor(b / H), o = row & 1 ? 0.5 : 0, c = Math.floor(a / W + o), u = fr(a / W + o) * W, v = fr(b / H) * H;
      const n = noise(a * 40, b * 40, 3) * 0.006, e = Math.min(u, W - u, v, H - v) - n, t = h3(row, c, 11), t2 = h3(row, c, 23);
      if (e < 0.007) { S.r = m[i + 4]; S.g = m[i + 5]; S.b = m[i + 6]; mul(S, 0.75 + 0.4 * noise(a * 30, b * 30, 1)); S.rough = 0.95; }
      else {
        mul(S, 0.55 + t * 0.75); if (t2 > 0.86) mul(S, 0.5); if (t2 < 0.1) { S.r = S.r * 0.6 + 0.12; S.g = S.g * 0.6 + 0.09; S.b = S.b * 0.6 + 0.075; }
        mul(S, 0.75 + 0.5 * fbm(a * 22, b * 22, t * 9));
        const k = Math.max(0, 1 - (e - 0.007) / 0.012) * 0.7;
        const du = u < W - u ? -1 : 1, dv = v < H - v ? -1 : 1, onU = Math.min(u, W - u) < Math.min(v, H - v);
        const q = (noise(a * 60, b * 60, 8) - 0.5) * 0.5;
        if (wall) tilt(S, 0, (onU ? 0 : dv * k) + q, (onU ? du * k : 0) + q); else tilt(S, (onU ? du * k : 0) + q, (onU ? 0 : dv * k) + q, 0);
      }
      break;
    }
    case 5: { const n = fbm(S.x * 0.9, S.y * 0.9, S.z * 0.9, 5), k = noise(S.x * 45, S.y * 45, S.z * 45); mul(S, 0.72 + n * 0.5 + (k > 0.86 ? -0.12 : 0)); S.rough = Math.max(0.06, S.rough + (n - 0.45) * 0.5); break; }
    case 6: { // Tiles, p0 wide, p1 high; p2 how much each differs.
      const W = p0, H = p1 || p0, r = Math.floor(b / H), c = Math.floor(a / W), u = fr(a / W) * W, v = fr(b / H) * H, e = Math.min(u, W - u, v, H - v);
      if (e < 0.006) { S.r = m[i + 4]; S.g = m[i + 5]; S.b = m[i + 6]; S.rough = 0.9; } else { mul(S, 1 - p2 / 2 + p2 * h3(r, c, 9)); if (p2 > 0.1) mul(S, 0.92 + 0.16 * fbm(a * 7, b * 7, 2)); }
      break;
    }
    case 7: { const n = noise(S.x * 90, S.y * 90, S.z * 90), q = fbm(S.x * 1.1, S.z * 1.1, 0); mul(S, 0.7 + n * 0.45 + q * 0.2); const c = Math.floor(S.x / 0.6) + Math.floor(S.z / 0.6); if (p1) mul(S, c & 1 ? 1.07 : 0.93); tilt(S, (n - 0.5) * 0.5, 0, (noise(S.x * 90, 5, S.z * 90) - 0.5) * 0.5); break; }
    case 8: case 18: { // Cloth and knitwear.
      const f = tex === 18 ? 95 : 260, n = noise(S.u * 9, S.v * 9, S.w * 9);
      mul(S, 0.9 + n * 0.2);
      if (tex === 18) { const r = Math.sin(S.v * f * 2), q = Math.sin(Math.atan2(S.w, S.u) * 42); mul(S, 0.93 + 0.07 * r * q); tilt(S, 0, r * 0.12, 0); }
      break;
    }
    case 17: { mul(S, 0.82 + 0.3 * noise(S.u * 14, S.v * 14, S.w * 14)); mul(S, 0.94 + 0.12 * noise(S.u * 200, S.v * 60, S.w * 200)); break; }
    case 9: { if (fr(S.v / p0) < 0.45) mix(S, m, i, 1); break; }
    case 10: { // Flannel.
      const u = fr((Math.atan2(S.w, S.u) * 0.16) / p0), v = fr(S.v / p0), A = u < 0.4 ? 1 : 0, B = v < 0.4 ? 1 : 0;
      mul(S, 1 - 0.32 * A - 0.32 * B); if (Math.abs(u - 0.7) < 0.05 || Math.abs(v - 0.7) < 0.05) mix(S, m, i, 0.55); break;
    }
    case 11: case 21: { // An open jacket: the shirt shows in front (towards -z of the object), wider at the top.
      const an = Math.atan2(S.u, -S.w), wd = p0 + (S.v - p1) * p2;
      if (Math.abs(an) < wd) { mix(S, m, i, 1); S.rough = 0.8; } else if (Math.abs(an) < wd + 0.13) mul(S, 0.62);
      else mul(S, 0.92 + 0.16 * noise(S.u * 14, S.v * 14, S.w * 14));
      break;
    }
    case 12: { // Logs, one over another.
      const H = p0, r = Math.floor(b / H), v = fr(b / H) * 2 - 1, k = Math.sqrt(Math.max(0, 1 - v * v * 0.9)), t = h3(r, 1, 1);
      const g = fbm(a * 1.4 + t * 30, b * 18, t * 9, 4); mix(S, m, i, 0.5 * (0.5 + 0.5 * Math.sin(g * 24)) + 0.2 * t); mul(S, (0.35 + 0.65 * k) * (0.85 + 0.3 * t));
      if (wall) tilt(S, 0, v * 1.1, 0); else tilt(S, 0, v * 1.1, 0); break;
    }
    case 13: { // Wall panels, p0 wide, p1 high (0: none), with grooves.
      const u = fr(a / p0) * p0, e = Math.min(u, p0 - u), v = p1 ? fr(b / p1) * p1 : 1, e2 = p1 ? Math.min(v, p1 - v) : 1, c = h3(Math.floor(a / p0), p1 ? Math.floor(b / p1) : 0, 4);
      if (p2) { const g = fbm(a * 16, b * 1.5 + c * 20, c * 9, 4); mix(S, m, i, 0.6 * (0.5 + 0.5 * Math.sin(g * 22)) * p2); mul(S, 0.86 + 0.26 * c); }
      if (Math.min(e, e2) < 0.012) mul(S, 0.3); break;
    }
    case 14: mul(S, 1 - p1 / 2 + p1 * fbm(S.u * p0, S.v * p0, S.w * p0)); break;
    case 16: { // A framed picture: an abstract landscape (p0: which).
      const u = S.u * 2.2 + p0 * 3, v = S.v * 2.6, h = 0.12 * Math.sin(u * 2.4 + p0) + 0.2 * noise(u * 2, p0, 0) - 0.12;
      if (v < h - 0.28) { S.r = 0.05; S.g = 0.12; S.b = 0.16; } else if (v < h) { S.r = 0.12 + 0.3 * h3(p0, 1, 2); S.g = 0.2; S.b = 0.22 * h3(p0, 3, 2) + 0.05; } else { const k = Math.min(1, (v - h) * 1.2); S.r = 0.85 - 0.5 * k; S.g = 0.5; S.b = 0.28 + 0.4 * k; if (Math.hypot(u - p0 * 3 - 0.3, v - 0.42) < 0.16) { S.r = 0.95; S.g = 0.82; S.b = 0.5; } }
      break;
    }
    case 19: { const c = Math.floor(a * 45), d = Math.floor(b * 45), t = h3(c, d, 3); if (t > 0.72 && Math.hypot(fr(a * 45) - 0.5, fr(b * 45) - 0.5) < 0.2 + t * 0.25) { const q = h3(c, d, 8); if (q < 0.4) mix(S, m, i, 0.8); else mul(S, q < 0.7 ? 0.55 : 1.3); } break; }
    case 20: { const u = fr(a / p0); if (u < 0.3) mul(S, 0.12); else { const g = fbm(a * 14, b * 1.2 + Math.floor(a / p0) * 7, 2, 3); mix(S, m, i, 0.5 * Math.abs(Math.sin(g * 16))); mul(S, 0.9 + 0.2 * h3(Math.floor(a / p0), 2, 2)); if (wall) tilt(S, 0, 0, (u - 0.65) * 1.2); else tilt(S, (u - 0.65) * 1.2, 0, 0); } break; }
    case 22: { mul(S, 0.75 + 0.5 * noise(S.u * 25, S.v * 25, S.w * 25)); if (Math.abs(S.w) < 0.004) mul(S, 1.35); break; }
    case 23: { const u = fr(S.u / p0), v = fr(S.v / p0); if (u < 0.6 && v < 0.6) mul(S, 0.15); break; }
    case 24: { const an = Math.atan2(S.w, S.u), n = noise(an * 14, S.v * 9, 2) - 0.5; mul(S, 0.85 + n * 0.7 + 0.15); tilt(S, -Math.sin(an) * n * 0.9, 0, Math.cos(an) * n * 0.9); break; }
    case 25: { // A rug: bands and diamonds.
      const u = fr(S.u * 1.6) - 0.5, v = fr(S.w * 1.6) - 0.5, d = Math.abs(u) + Math.abs(v); if (d < 0.18 || (d > 0.32 && d < 0.4)) mix(S, m, i, 0.9); mul(S, 0.75 + 0.5 * noise(S.x * 80, 1, S.z * 80)); break;
    }
  }
}

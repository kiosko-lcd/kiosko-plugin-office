/** After the light: noise away, bloom, film curve, and the files. */
const lum = (a, i) => 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];

/**
 * Smooths a light picture without blurring edges: the light alone (without
 * the surfaces' colour), averaged with neighbours of the same surface
 * (normal, depth, colour) that look alike.
 */
export function denoise(img, out, o = {}) {
  const { w, h, albedo, normal, depth } = out, n = w * h, levels = o.levels ?? 4, sig = o.sigma ?? 1;
  let a = new Float32Array(n * 3), b = new Float32Array(n * 3);
  const inv = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { inv[i] = Math.max(0.03, albedo[i]); a[i] = img[i] / inv[i]; }
  // Lone sparks: no pixel much brighter than all around it.
  const q = new Float32Array(a);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 3; let m = 0, m2 = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) { const v = lum(a, i + (dy * w + dx) * 3); if (v > m) { m2 = m; m = v; } else if (v > m2) m2 = v; }
    const v = lum(a, i), lim = m2 * 1.15 + 1e-4; if (v > lim) { const k = lim / v; q[i] *= k; q[i + 1] *= k; q[i + 2] *= k; }
  }
  a = q;
  const K = [0.375, 0.25, 0.0625];
  // How noisy each pixel is: the spread of the light on the same surface around it.
  let va = new Float32Array(n), vb = new Float32Array(n);
  const alike = (P, i, nx, ny, nz, z, st) => { const j = P * 3, dn = Math.max(0, nx * normal[j] + ny * normal[j + 1] + nz * normal[j + 2]); if (dn < 0.6) return 0; const da = Math.abs(albedo[i] - albedo[j]) + Math.abs(albedo[i + 1] - albedo[j + 1]) + Math.abs(albedo[i + 2] - albedo[j + 2]); return Math.pow(dn, 24) * Math.exp(-(Math.abs(depth[P] - z) / (0.06 * st)) * 0.5 - da * 3); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, i = p * 3; let m = 0, mm = 0, W = 0;
    if (o.mask && !o.mask[p]) continue;
    for (let Y = Math.max(0, y - 3); Y <= Math.min(h - 1, y + 3); Y++) for (let X = Math.max(0, x - 3); X <= Math.min(w - 1, x + 3); X++) { const P = Y * w + X, k = P === p ? 1 : alike(P, i, normal[i], normal[i + 1], normal[i + 2], depth[p], 1), v = lum(a, P * 3); m += v * k; mm += v * v * k; W += k; }
    m /= W; va[p] = Math.max(0, mm / W - m * m);
  }
  for (let l = 0; l < levels; l++) {
    const st = 1 << l;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 3;
      if (o.mask && !o.mask[p]) continue;
      const L = lum(a, i), nx = normal[i], ny = normal[i + 1], nz = normal[i + 2], z = depth[p];
      let vs = 0, vw = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const k = (2 - Math.abs(dx)) * (2 - Math.abs(dy)); vs += va[Y * w + X] * k; vw += k; }
      const sl = sig * (2.6 * Math.sqrt(vs / vw) + 0.02 * L + 0.003);
      let r = 0, g = 0, c = 0, W = 0, V = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const Y = y + dy * st; if (Y < 0 || Y >= h) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const X = x + dx * st; if (X < 0 || X >= w) continue;
          const P = Y * w + X, j = P * 3, same = P === p ? 1 : alike(P, i, nx, ny, nz, z, st);
          if (!same) continue;
          const k = K[Math.abs(dx)] * K[Math.abs(dy)] * same * Math.exp(-Math.abs(lum(a, j) - L) / sl);
          r += a[j] * k; g += a[j + 1] * k; c += a[j + 2] * k; W += k; V += va[P] * k * k;
        }
      }
      if (W > 1e-6) { b[i] = r / W; b[i + 1] = g / W; b[i + 2] = c / W; vb[p] = V / (W * W); } else { b[i] = a[i]; b[i + 1] = a[i + 1]; b[i + 2] = a[i + 2]; vb[p] = va[p]; }
    }
    if (o.mask) for (let p = 0; p < n; p++) if (!o.mask[p]) { b[p * 3] = a[p * 3]; b[p * 3 + 1] = a[p * 3 + 1]; b[p * 3 + 2] = a[p * 3 + 2]; }
    [a, b] = [b, a]; [va, vb] = [vb, va];
  }
  for (let i = 0; i < n * 3; i++) a[i] *= inv[i];
  return a;
}

/** A glow around what shines: blurred copies of the light over `at`. */
export function bloom(img, w, h, k = 0.12, at = 1.2) {
  const n = w * h, br = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i += 3) { const l = Math.max(img[i], img[i + 1], img[i + 2]), f = l > at ? Math.min(6, l - at) / l : 0; for (let c = 0; c < 3; c++) br[i + c] = img[i + c] * f; }
  const out = new Float32Array(img);
  for (const [r, g] of [[3, 0.5], [9, 0.32], [26, 0.18]]) { const b = blur(br, w, h, r); for (let i = 0; i < n * 3; i++) out[i] += b[i] * g * k * 8; }
  return out;
}

/** Three box blurs: close to a gaussian. */
export function blur(src, w, h, r, ch = 3) {
  let a = Float32Array.from(src), b = new Float32Array(a.length);
  const R = Math.max(1, Math.round(r));
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < h; y++) for (let c = 0; c < ch; c++) { let s = 0; const o = y * w; for (let x = -R; x <= R; x++) s += a[(o + Math.min(w - 1, Math.max(0, x))) * ch + c]; for (let x = 0; x < w; x++) { b[(o + x) * ch + c] = s / (2 * R + 1); s += a[(o + Math.min(w - 1, x + R + 1)) * ch + c] - a[(o + Math.max(0, x - R)) * ch + c]; } }
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) { let s = 0; for (let y = -R; y <= R; y++) s += b[(Math.min(h - 1, Math.max(0, y)) * w + x) * ch + c]; for (let y = 0; y < h; y++) { a[(y * w + x) * ch + c] = s / (2 * R + 1); s += b[(Math.min(h - 1, y + R + 1) * w + x) * ch + c] - b[(Math.max(0, y - R) * w + x) * ch + c]; } }
  }
  return a;
}

const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** The film: exposure, a soft shoulder (highlights keep their colour), a bit more saturation. */
export function film(r, g, b, ex, sat = 1.12) {
  r *= ex; g *= ex; b *= ex;
  const c = (x) => Math.max(0, Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
  // A little of each into the others, so strong lights go to white.
  let R = c((r * 0.92 + g * 0.06 + b * 0.02) * 0.75), G = c((r * 0.04 + g * 0.92 + b * 0.04) * 0.75), B = c((r * 0.03 + g * 0.07 + b * 0.9) * 0.75);
  const l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  R = l + (R - l) * sat; G = l + (G - l) * sat; B = l + (B - l) * sat;
  return [enc(Math.max(0, Math.min(1, R))), enc(Math.max(0, Math.min(1, G))), enc(Math.max(0, Math.min(1, B)))];
}

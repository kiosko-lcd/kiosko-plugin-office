/**
 * A path tracer for the CPU: triangles in a BVH, diffuse and glossy
 * surfaces, thin glass, area lamps, the sun and the sky through the
 * windows. The light of each group of lamps goes to its own picture, so the
 * office can switch them one by one later. Runs in worker threads.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { shade } from './textures.mjs';

const shared = (T, n) => new T(new SharedArrayBuffer(Math.max(1, n) * T.BYTES_PER_ELEMENT));
export const MAT = 24, LIGHT = 18;

/** Packs a scene for the workers, its triangles sorted into a BVH. */
export function pack(scene) {
  const n = scene.mat.length;
  const P = Float64Array.from(scene.pos);
  const cen = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
    const p = P[i * 9 + a], q = P[i * 9 + 3 + a], r = P[i * 9 + 6 + a];
    lo[i * 3 + a] = Math.min(p, q, r); hi[i * 3 + a] = Math.max(p, q, r); cen[i * 3 + a] = (p + q + r) / 3;
  }
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  const nodes = shared(Float32Array, n * 2 * 8 + 16), ni = new Int32Array(nodes.buffer);
  let used = 2;
  const BINS = 16;
  const todo = [[0, 0, n]];
  while (todo.length) {
    const [node, s, e] = todo.pop();
    const bl = [1e30, 1e30, 1e30], bh = [-1e30, -1e30, -1e30], cl = [1e30, 1e30, 1e30], ch = [-1e30, -1e30, -1e30];
    for (let k = s; k < e; k++) for (let a = 0, t = order[k] * 3; a < 3; a++) {
      bl[a] = Math.min(bl[a], lo[t + a]); bh[a] = Math.max(bh[a], hi[t + a]); cl[a] = Math.min(cl[a], cen[t + a]); ch[a] = Math.max(ch[a], cen[t + a]);
    }
    const o = node * 8;
    for (let a = 0; a < 3; a++) { nodes[o + a] = bl[a] - 1e-5; nodes[o + 4 + a] = bh[a] + 1e-5; }
    let best = Infinity, axis = -1, split = 0;
    if (e - s > 3) for (let a = 0; a < 3; a++) {
      const w = ch[a] - cl[a];
      if (w < 1e-7) continue;
      const cnt = new Int32Array(BINS), B = Array.from({ length: BINS }, () => [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]);
      for (let k = s; k < e; k++) {
        const t = order[k] * 3, b = Math.min(BINS - 1, ((cen[t + a] - cl[a]) / w * BINS) | 0);
        cnt[b]++;
        const q = B[b];
        for (let c = 0; c < 3; c++) { if (lo[t + c] < q[c]) q[c] = lo[t + c]; if (hi[t + c] > q[c + 3]) q[c + 3] = hi[t + c]; }
      }
      const area = (q) => { const x = q[3] - q[0], y = q[4] - q[1], z = q[5] - q[2]; return x < 0 ? 0 : x * y + y * z + z * x; };
      const L = [], acc = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
      let c = 0;
      const join = (q) => { for (let k = 0; k < 3; k++) { acc[k] = Math.min(acc[k], q[k]); acc[k + 3] = Math.max(acc[k + 3], q[k + 3]); } };
      for (let b = 0; b < BINS - 1; b++) { join(B[b]); c += cnt[b]; L.push(area(acc) * c); }
      acc.splice(0, 6, 1e30, 1e30, 1e30, -1e30, -1e30, -1e30); c = 0;
      for (let b = BINS - 1; b > 0; b--) { join(B[b]); c += cnt[b]; const cost = L[b - 1] + area(acc) * c; if (cost < best) { best = cost; axis = a; split = b; } }
    }
    if (axis < 0) { ni[o + 3] = s; ni[o + 7] = e - s; continue; }
    const w = ch[axis] - cl[axis];
    let i = s, j = e - 1;
    while (i <= j) {
      if (Math.min(BINS - 1, ((cen[order[i] * 3 + axis] - cl[axis]) / w * BINS) | 0) < split) i++;
      else { const t = order[i]; order[i] = order[j]; order[j--] = t; }
    }
    if (i === s || i === e) i = (s + e) >> 1;
    const left = used; used += 2;
    ni[o + 3] = left; ni[o + 7] = 0;
    todo.push([left, s, i], [left + 1, i, e]);
  }
  const tri = shared(Float32Array, n * 9), nrm = shared(Float32Array, n * 9), uvw = shared(Float32Array, n * 9), mat = shared(Int32Array, n), flg = shared(Uint8Array, n);
  for (let k = 0; k < n; k++) {
    const t = order[k];
    for (let a = 0; a < 3; a++) { tri[k * 9 + a] = P[t * 9 + a]; tri[k * 9 + 3 + a] = P[t * 9 + 3 + a] - P[t * 9 + a]; tri[k * 9 + 6 + a] = P[t * 9 + 6 + a] - P[t * 9 + a]; }
    for (let a = 0; a < 9; a++) { nrm[k * 9 + a] = scene.nrm[t * 9 + a]; uvw[k * 9 + a] = scene.uvw[t * 9 + a]; }
    mat[k] = scene.mat[t]; flg[k] = scene.mats[scene.mat[t]].flags;
  }
  const mats = shared(Float32Array, scene.mats.length * MAT);
  scene.mats.forEach((m, i) => mats.set([...m.c, m.rough, ...m.c2, m.f0, ...m.e, m.metal, m.group, m.tex, ...m.p, m.flags, m.bump], i * MAT));
  const lights = shared(Float32Array, scene.lights.length * LIGHT);
  scene.lights.forEach((l, i) => {
    const c = [l.u[1] * l.v[2] - l.u[2] * l.v[1], l.u[2] * l.v[0] - l.u[0] * l.v[2], l.u[0] * l.v[1] - l.u[1] * l.v[0]], len = Math.hypot(...c) || 1;
    const area = l.type ? 4 * Math.PI * l.u[0] ** 2 : 4 * len;
    lights.set([l.type, ...l.c, ...l.u, ...l.v, c[0] / len, c[1] / len, c[2] / len, ...l.e, l.group, area], i * LIGHT);
  });
  return { nodes, tri, nrm, uvw, mat, flg, mats, lights, nLights: scene.lights.length, nTri: n };
}

let pool = null;
/**
 * Renders: `view` { w, h, D, H, ppm, cx, cy, x0, y0 } (a pinhole D metres in
 * front of z = 0 and H over the floor, `ppm` pixels a metre at z = 0, `cx`,
 * `cy` the pixel of x = 0… see `ray`), `spp` paths a pixel, `groups` light
 * pictures. Gives linear light by group, coverage, albedo, normals and depth.
 */
export async function render(packed, view, o) {
  const { w, h } = view, n = w * h;
  const out = { w, h, groups: Array.from({ length: o.groups }, () => shared(Float32Array, n * 3)), cov: shared(Float32Array, n), albedo: shared(Float32Array, n * 3), normal: shared(Float32Array, n * 3), depth: shared(Float32Array, n), first: shared(Int32Array, n) };
  const next = shared(Int32Array, 1);
  pool ??= Array.from({ length: Number(process.env.THREADS) || cpus().length }, () => { const k = new Worker(new URL('./trace.mjs', import.meta.url)); k.unref(); return k; });
  await Promise.all(pool.map((k) => new Promise((res, rej) => {
    const done = () => { k.off('error', rej); res(); };
    k.ref(); k.once('message', () => { k.unref(); done(); }); k.once('error', rej);
    k.postMessage({ packed, view, o, out, next });
  })));
  return out;
}

// ---------- In a worker ----------

if (!isMainThread) parentPort.on('message', (job) => { work(job); parentPort.postMessage('done'); });

function work({ packed, view, o, out, next }) {
  const { nodes, tri, nrm, uvw, mat, flg, mats, lights, nLights } = packed;
  const ni = new Int32Array(nodes.buffer);
  const stack = new Int32Array(96);
  const { w, h } = view;
  let hT = 0, hI = -1, hU = 0, hV = 0;
  let seed = 1;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) * 2.3283064365386963e-10; };

  /** Nearest hit, leaving out triangles with any flag of `skip`; `any`: the first one found. */
  function hit(ox, oy, oz, dx, dy, dz, tmax, skip, any) {
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    hT = tmax; hI = -1;
    let sp = 0, node = 0;
    for (;;) {
      const q = node * 8, cnt = ni[q + 7];
      if (cnt > 0) {
        const s = ni[q + 3];
        for (let i = s; i < s + cnt; i++) {
          if (flg[i] & skip) continue;
          const j = i * 9;
          const e1x = tri[j + 3], e1y = tri[j + 4], e1z = tri[j + 5], e2x = tri[j + 6], e2y = tri[j + 7], e2z = tri[j + 8];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-14 && det < 1e-14) continue;
          const inv = 1 / det, tx = ox - tri[j], ty = oy - tri[j + 1], tz = oz - tri[j + 2];
          const u = (tx * px + ty * py + tz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-5 && t < hT) { hT = t; hI = i; hU = u; hV = v; if (any) return true; }
        }
      } else {
        const l = ni[q + 3];
        let a = l * 8, b = a + 8;
        let t0 = (nodes[a] - ox) * ix, t1 = (nodes[a + 4] - ox) * ix, t2 = (nodes[a + 1] - oy) * iy, t3 = (nodes[a + 5] - oy) * iy, t4 = (nodes[a + 2] - oz) * iz, t5 = (nodes[a + 6] - oz) * iz;
        let n0 = Math.max(Math.min(t0, t1), Math.min(t2, t3), Math.min(t4, t5), 0), f0 = Math.min(Math.max(t0, t1), Math.max(t2, t3), Math.max(t4, t5), hT);
        t0 = (nodes[b] - ox) * ix; t1 = (nodes[b + 4] - ox) * ix; t2 = (nodes[b + 1] - oy) * iy; t3 = (nodes[b + 5] - oy) * iy; t4 = (nodes[b + 2] - oz) * iz; t5 = (nodes[b + 6] - oz) * iz;
        const n1 = Math.max(Math.min(t0, t1), Math.min(t2, t3), Math.min(t4, t5), 0), f1 = Math.min(Math.max(t0, t1), Math.max(t2, t3), Math.max(t4, t5), hT);
        const A = n0 <= f0, B = n1 <= f1;
        if (A && B) { if (n0 < n1) { stack[sp++] = l + 1; node = l; } else { stack[sp++] = l; node = l + 1; } continue; }
        if (A) { node = l; continue; }
        if (B) { node = l + 1; continue; }
      }
      if (!sp) return hI >= 0;
      node = stack[--sp];
    }
  }

  const { spp, maxBounce = 5, sun, fill, seed: S0 = 1, groups: _g } = o;
  const S = { r: 0, g: 0, b: 0, rough: 0, nx: 0, ny: 0, nz: 0, x: 0, y: 0, z: 0, u: 0, v: 0, w: 0, e: 1 };
  const cdf = new Float64Array(nLights);
  const G = out.groups;
  const cap = o.clamp ?? 7;
  const sunL = sun ? Math.hypot(...sun.dir) : 1;

  const kind = new Uint8Array(nLights);
  for (let q = 0; q < nLights; q++) { const g = lights[q * 18 + 16]; kind[q] = g === 0 ? 0 : g === 2 || g === 1 ? 1 : 2; }
  function direct(cls, wt, strat, s, r2, r3, r4, ox, oy, oz, nx, ny, nz, gx, gy, gz, tr, tg, tb, lim, p3) {
    let sum = 0;
    for (let q = 0; q < nLights; q++) {
      if (kind[q] === cls) {
        const z = q * 18, ax = lights[z + 1] - ox, ay = lights[z + 2] - oy, az = lights[z + 3] - oz, d2 = ax * ax + ay * ay + az * az;
        let k = ((lights[z + 13] + lights[z + 14] + lights[z + 15]) * lights[z + 17]) / (d2 + 0.05 + lights[z + 17] * 0.3);
        if (lights[z] === 0) { const c = -(ax * lights[z + 10] + ay * lights[z + 11] + az * lights[z + 12]); if (c < -0.05) k = 0; else k *= 0.1 + Math.max(0, c) / Math.sqrt(d2 + 0.01); }
        sum += k;
      }
      cdf[q] = sum;
    }
    if (!(sum > 0)) return;
    const pick = (strat ? (r2 + cls * 0.37 + s * 0.8191725133961645) % 1 : rnd()) * sum;
    let q = 0;
    while (q < nLights - 1 && cdf[q] <= pick) q++;
    const pk = (cdf[q] - (q ? cdf[q - 1] : 0)) / sum, z = q * 18;
    const a = strat ? (r3 + cls * 0.21 + s * 0.6710436067037893) % 1 : rnd(), b = strat ? (r4 + cls * 0.53 + s * 0.5497004779019703) % 1 : rnd();
    let px, py, pz, lx, ly, lz;
    if (lights[z] === 0) {
      const A = a * 2 - 1, B = b * 2 - 1;
      px = lights[z + 1] + lights[z + 4] * A + lights[z + 7] * B; py = lights[z + 2] + lights[z + 5] * A + lights[z + 8] * B; pz = lights[z + 3] + lights[z + 6] * A + lights[z + 9] * B;
      lx = lights[z + 10]; ly = lights[z + 11]; lz = lights[z + 12];
    } else {
      const c = a * 2 - 1, sn = Math.sqrt(1 - c * c), ph = b * 6.283185307179586, R = lights[z + 4];
      lx = sn * Math.cos(ph); ly = c; lz = sn * Math.sin(ph);
      px = lights[z + 1] + lx * R; py = lights[z + 2] + ly * R; pz = lights[z + 3] + lz * R;
    }
    let ex = px - ox, ey = py - oy, ez = pz - oz;
    const d2 = ex * ex + ey * ey + ez * ez, d = Math.sqrt(d2);
    ex /= d; ey /= d; ez /= d;
    const c = nx * ex + ny * ey + nz * ez, cl = -(lx * ex + ly * ey + lz * ez);
    if (c > 0 && cl > 0 && pk > 0 && gx * ex + gy * ey + gz * ez > 0 && !hit(ox, oy, oz, ex, ey, ez, d * 0.998 - 0.002, 3 | 4, true)) {
      const k = (wt * c * cl * lights[z + 17]) / (d2 * pk * Math.PI), A = G[lights[z + 16]];
      A[p3] += Math.min(lim, tr * lights[z + 13] * k); A[p3 + 1] += Math.min(lim, tg * lights[z + 14] * k); A[p3 + 2] += Math.min(lim, tb * lights[z + 15] * k);
    }
  }

  for (;;) {
    const y = Atomics.add(next, 0, 1);
    if (y >= h) return;
    for (let x = 0; x < w; x++) {
      const pix = y * w + x, p3 = pix * 3;
      if (o.mask && !o.mask[pix]) continue;
      seed = Math.imul(pix + 1, 0x9e3779b1) ^ Math.imul(S0, 0x85ebca6b);
      const r0 = rnd(), r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd(), r5 = rnd(), r6 = rnd();
      let seen = 0;
      for (let s = 0; s < spp; s++) {
        // Low-discrepancy for the pixel, the first bounce and its lamp.
        const jx = (r0 + s * 0.7548776662466927) % 1, jy = (r1 + s * 0.5698402909980532) % 1;
        // A soft filter, a bit wider than the pixel.
        const fx = x + 0.5 + (jx < 0.5 ? Math.sqrt(2 * jx) - 1 : 1 - Math.sqrt(2 - 2 * jx)) * 0.85, fy = y + 0.5 + (jy < 0.5 ? Math.sqrt(2 * jy) - 1 : 1 - Math.sqrt(2 - 2 * jy)) * 0.85;
        let ox = view.camX, oy = view.H, oz = -view.D;
        let dx = (fx + view.x0 - view.cx) / view.ppm, dy = (view.floorY - fy - view.y0) / view.ppm - view.H, dz = view.D;
        let l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        dx *= l; dy *= l; dz *= l;
        let tr = 1, tg = 1, tb = 1, spec = true, first = true, depth = 0, passes = 0, covered = 0, share = 1;
        let skip = 4;
        for (;;) {
          if (!hit(ox, oy, oz, dx, dy, dz, 1e9, skip, false)) {
            if (first && !passes) break;
            if (fill) {
              // The open front of the stage: a soft, even light.
              const k = fill.even ?? (dz < 0.2 ? 1 : 0.35);
              const a = G[fill.group];
              a[p3] += tr * fill.e[0] * k; a[p3 + 1] += tg * fill.e[1] * k; a[p3 + 2] += tb * fill.e[2] * k;
            }
            break;
          }
          if (first && !passes && o.air && sun) {
            // The sun in the air of the room, at one point on the way.
            const z0 = view.D + o.air.z0, k = z0 / dz, len = Math.min(hT, (view.D + o.air.z1) / dz) - k, T = hT, I = hI, U0 = hU, V0 = hV;
            if (len > 0) {
              const q = k + len * ((r3 + s * 0.7320508) % 1);
              if (!hit(ox + dx * q, oy + dy * q, oz + dz * q, sun.dir[0] / sunL, sun.dir[1] / sunL, sun.dir[2] / sunL, 1e9, 3 | 4, true)) { const a = G[o.air.group], w = o.air.density * len; a[p3] += sun.e[0] * w; a[p3 + 1] += sun.e[1] * w; a[p3 + 2] += sun.e[2] * w; }
            }
            hT = T; hI = I; hU = U0; hV = V0;
          }
          const i = hI, t = hT, m = mat[i] * 24, f = flg[i], j = i * 9;
          if (first && s === 0) out.first[pix] = mat[i] + 1;
          if (f & 1) {
            // A window: seen by the camera, it lets the sky painted later through.
            if (first) break;
            if (spec) { const a = G[mats[m + 12]]; a[p3] += Math.min(cap, tr * mats[m + 8]); a[p3 + 1] += Math.min(cap, tg * mats[m + 9]); a[p3 + 2] += Math.min(cap, tb * mats[m + 10]); }
            break;
          }
          ox += dx * t; oy += dy * t; oz += dz * t;
          const U = hU, W = hV, Q = 1 - U - W;
          let nx = nrm[j] * Q + nrm[j + 3] * U + nrm[j + 6] * W, ny = nrm[j + 1] * Q + nrm[j + 4] * U + nrm[j + 7] * W, nz = nrm[j + 2] * Q + nrm[j + 5] * U + nrm[j + 8] * W;
          l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= l; ny *= l; nz *= l;
          // The face's own normal, towards the ray.
          let gx = tri[j + 4] * tri[j + 8] - tri[j + 5] * tri[j + 7], gy = tri[j + 5] * tri[j + 6] - tri[j + 3] * tri[j + 8], gz = tri[j + 3] * tri[j + 7] - tri[j + 4] * tri[j + 6];
          l = 1 / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1); if (gx * dx + gy * dy + gz * dz > 0) l = -l;
          gx *= l; gy *= l; gz *= l;
          if (nx * gx + ny * gy + nz * gz < 0) { nx = -nx; ny = -ny; nz = -nz; }
          if (f & 2) {
            const c = Math.abs(dx * nx + dy * ny + dz * nz), F = 0.045 + 0.955 * Math.pow(1 - c, 5);
            const pr = first ? 0.35 : F;
            if (rnd() < pr && passes < 3) {
              const q = F / pr; tr *= q; tg *= q; tb *= q;
              if (first) { covered = q; first = false; }
              const d = 2 * (dx * nx + dy * ny + dz * nz); dx -= d * nx; dy -= d * ny; dz -= d * nz;
              ox += gx * 1e-4; oy += gy * 1e-4; oz += gz * 1e-4; spec = true;
            } else { const q = (1 - F) / (1 - pr); tr *= q; tg *= q; tb *= q; share *= q; tr *= mats[m]; tg *= mats[m + 1]; tb *= mats[m + 2]; ox += dx * 1e-4; oy += dy * 1e-4; oz += dz * 1e-4; }
            if (++passes > 6) break;
            continue;
          }
          // What it is made of here.
          S.x = ox; S.y = oy; S.z = oz; S.nx = nx; S.ny = ny; S.nz = nz; S.e = 1;
          S.u = uvw[j] * Q + uvw[j + 3] * U + uvw[j + 6] * W; S.v = uvw[j + 1] * Q + uvw[j + 4] * U + uvw[j + 7] * W; S.w = uvw[j + 2] * Q + uvw[j + 5] * U + uvw[j + 8] * W;
          S.r = mats[m]; S.g = mats[m + 1]; S.b = mats[m + 2]; S.rough = mats[m + 3];
          if (mats[m + 13]) shade(mats[m + 13], S, mats, m);
          nx = S.nx; ny = S.ny; nz = S.nz;
          if (first) {
            covered = f & 8 ? 0 : share;
            out.albedo[p3] += S.r; out.albedo[p3 + 1] += S.g; out.albedo[p3 + 2] += S.b;
            out.normal[p3] += nx; out.normal[p3 + 1] += ny; out.normal[p3 + 2] += nz; out.depth[pix] += oz + view.D; seen++;
          }
          if (mats[m + 8] + mats[m + 9] + mats[m + 10] > 0 && spec) {
            const a = G[mats[m + 12]], k = S.e, c = first ? 1e9 : cap;
            a[p3] += Math.min(c, tr * mats[m + 8] * k); a[p3 + 1] += Math.min(c, tg * mats[m + 9] * k); a[p3 + 2] += Math.min(c, tb * mats[m + 10] * k);
          }
          const wasFirst = first;
          first = false;
          if (depth++ >= maxBounce) break;
          ox += gx * 2e-4; oy += gy * 2e-4; oz += gz * 2e-4;
          let vn = -(dx * nx + dy * ny + dz * nz);
          if (vn < 0.02) vn = 0.02;
          const metal = mats[m + 11], F0 = mats[m + 7], rough = S.rough;
          const F = metal ? 1 : F0 + (1 - F0) * Math.pow(1 - vn, 5) * (1 - rough) * (1 - rough * 0.5);
          const pS = metal ? 1 : F <= 0.0005 ? 0 : Math.min(0.9, Math.max(0.12, F));
          const u0 = wasFirst ? (r6 + s * 0.6180339887498949) % 1 : rnd();
          if (u0 < pS) {
            // The gloss: a mirror, its normal shaken by the roughness.
            const a = rough * rough, e1 = rnd(), e2 = rnd() * 6.283185307179586;
            const c = Math.sqrt((1 - e1) / (1 + (a * a - 1) * e1)), sn = Math.sqrt(Math.max(0, 1 - c * c));
            let ax = Math.abs(nx) > 0.9 ? 0 : 1, ay = ax ? 0 : 1;
            let bx = ay * nz, by = -ax * nz, bz = ax * ny - ay * nx; l = 1 / Math.sqrt(bx * bx + by * by + bz * bz); bx *= l; by *= l; bz *= l;
            const cx = ny * bz - nz * by, cy = nz * bx - nx * bz, cz = nx * by - ny * bx, ca = Math.cos(e2) * sn, sa = Math.sin(e2) * sn;
            const hx = bx * ca + cx * sa + nx * c, hy = by * ca + cy * sa + ny * c, hz = bz * ca + cz * sa + nz * c;
            const d = 2 * (dx * hx + dy * hy + dz * hz);
            dx -= d * hx; dy -= d * hy; dz -= d * hz;
            if (dx * gx + dy * gy + dz * gz <= 0) break;
            const k = F / pS;
            if (metal) { tr *= S.r; tg *= S.g; tb *= S.b; } else { tr *= k; tg *= k; tb *= k; }
            spec = true;
          } else {
            const k = (1 - F) / (1 - pS);
            tr *= S.r * k; tg *= S.g * k; tb *= S.b * k;
            const lim = wasFirst ? 60 : cap * 0.35;
            // The sun, straight.
            if (sun) {
              const q = sun.size, sx = sun.dir[0] / sunL + (rnd() - 0.5) * q, sy = sun.dir[1] / sunL + (rnd() - 0.5) * q, sz = sun.dir[2] / sunL + (rnd() - 0.5) * q;
              const c = nx * sx + ny * sy + nz * sz;
              if (c > 0 && gx * sx + gy * sy + gz * sz > 0 && !hit(ox, oy, oz, sx, sy, sz, 1e9, 3 | 4, true)) {
                const a = G[sun.group];
                a[p3] += Math.min(lim, tr * sun.e[0] * c); a[p3 + 1] += Math.min(lim, tg * sun.e[1] * c); a[p3 + 2] += Math.min(lim, tb * sun.e[2] * c);
              }
            }
            // Lamps: the sky's windows, the ceiling's and the small ones apart, one of each (after the first bounce, one kind at random).
            if (nLights) {
              if (wasFirst) for (let c = 0; c < 3; c++) direct(c, 1, true, s, r2, r3, r4, ox, oy, oz, nx, ny, nz, gx, gy, gz, tr, tg, tb, lim, p3);
              else direct((rnd() * 3) | 0, 3, false, 0, 0, 0, 0, ox, oy, oz, nx, ny, nz, gx, gy, gz, tr, tg, tb, lim, p3);
            }
            // And on, in a direction by the cosine.
            const e1 = wasFirst ? (r5 + s * 0.45052726) % 1 : rnd(), e2 = (wasFirst ? (r6 + s * 0.36906928) % 1 : rnd()) * 6.283185307179586;
            const R = Math.sqrt(e1), c = Math.sqrt(1 - e1);
            let ax = Math.abs(nx) > 0.9 ? 0 : 1, ay = ax ? 0 : 1;
            let bx = ay * nz, by = -ax * nz, bz = ax * ny - ay * nx; l = 1 / Math.sqrt(bx * bx + by * by + bz * bz); bx *= l; by *= l; bz *= l;
            const cx = ny * bz - nz * by, cy = nz * bx - nx * bz, cz = nx * by - ny * bx, ca = Math.cos(e2) * R, sa = Math.sin(e2) * R;
            dx = bx * ca + cx * sa + nx * c; dy = by * ca + cy * sa + ny * c; dz = bz * ca + cz * sa + nz * c;
            if (dx * gx + dy * gy + dz * gz <= 0) break;
            spec = false;
          }
          skip = 4;
          if (depth > 2) {
            const p = Math.min(0.95, Math.max(tr, tg, tb));
            if (rnd() > p) break;
            tr /= p; tg /= p; tb /= p;
          }
        }
        out.cov[pix] += covered;
      }
      const k = 1 / spp;
      for (let g = 0; g < G.length; g++) { const a = G[g]; a[p3] *= k; a[p3 + 1] *= k; a[p3 + 2] *= k; }
      out.cov[pix] *= k;
      // Over the paths that met something: a reflection in a glass or a window's edge leaves what is behind as it is.
      const q = seen ? 1 / seen : 0; out.depth[pix] *= q;
      for (let c = 0; c < 3; c++) { out.albedo[p3 + c] *= q; out.normal[p3 + c] *= q; }
    }
  }
}

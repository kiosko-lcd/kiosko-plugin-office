/**
 * A small modelling kit: rounded boxes, tubes, lathes, spheres and smooth
 * blends (signed distance fields turned into meshes), all of them triangles
 * with smooth normals. Metres; x to the right, y up, z away from the viewer.
 */
export const M4 = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  mul(a, b) {
    const o = new Array(12);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    return o;
  },
  move: (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z],
  scale: (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0],
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; },
  point: (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]],
  dir: (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]],
};
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

/** A colour as people write it (#rrggbb, sRGB) in linear light. */
export function col(hex) {
  if (Array.isArray(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Flags of a material. */
export const F = { portal: 1, glass: 2, hidden: 4, holdout: 8 };

export class Scene {
  constructor() {
    this.pos = []; this.nrm = []; this.uvw = []; this.mat = []; // per triangle: 9, 9, 9, 1
    this.mats = []; this.lights = [];
    this.stack = []; this.m = M4.id(); this.post = null;
  }
  /** Material: { c, rough, f0, metal, e:[r,g,b], group, tex, p:[..4], c2, flags }. */
  material(o) {
    this.mats.push({ c: [0.5, 0.5, 0.5], c2: [0, 0, 0], rough: 0.6, f0: 0.04, metal: 0, e: [0, 0, 0], group: 0, tex: 0, p: [1, 0, 0, 0], flags: 0, bump: 0, ...o, ...(o.c ? { c: col(o.c) } : {}), ...(o.c2 ? { c2: col(o.c2) } : {}) });
    return this.mats.length - 1;
  }
  push(...ms) { this.stack.push(this.m); for (const m of ms) this.m = M4.mul(this.m, m); return this; }
  pop() { this.m = this.stack.pop(); return this; }
  with(ms, fn) { this.push(...ms); fn(); this.pop(); }
  /** Adds triangles: vertices, normals and indices in local coordinates. */
  add(verts, normals, idx, mat) {
    const m = this.m, n = verts.length / 3;
    const P = new Float64Array(n * 3), N = new Float64Array(n * 3);
    // Normals by the cofactors, so scales and shears keep them right.
    const c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];
    const det = m[0] * c[0] + m[1] * c[1] + m[2] * c[2];
    const sg = det < 0 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2];
      let p = [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
      if (this.post) p = this.post(p);
      P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2];
      const a = normals[i * 3], b = normals[i * 3 + 1], d = normals[i * 3 + 2];
      let nx = (c[0] * a + c[1] * b + c[2] * d) * sg, ny = (c[3] * a + c[4] * b + c[5] * d) * sg, nz = (c[6] * a + c[7] * b + c[8] * d) * sg;
      const l = Math.hypot(nx, ny, nz) || 1;
      N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
    }
    for (let i = 0; i < idx.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const j = idx[i + k] * 3;
        this.pos.push(P[j], P[j + 1], P[j + 2]);
        this.nrm.push(N[j], N[j + 1], N[j + 2]);
        this.uvw.push(verts[j], verts[j + 1], verts[j + 2]);
      }
      this.mat.push(mat);
    }
  }
  /** A box with rounded edges (radius r), centred. */
  rbox(cx, cy, cz, w, h, d, r, mat, seg = 2) {
    r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
    if (r <= 0.0005) return this.box(cx, cy, cz, w, h, d, mat);
    const v = [], n = [], idx = [];
    const a = [];
    // Along each axis: the two corners' arcs.
    for (let i = 0; i <= seg; i++) a.push(-1 + i / seg);
    const line = [...a.map((t) => [-1, t]), ...a.map((t) => [1, t + 1])];
    const L = line.length, H = [w / 2 - r, h / 2 - r, d / 2 - r];
    for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const b = (ax + 1) % 3, c = (ax + 2) % 3, base = v.length / 3;
      for (const [sb, tb] of line) for (const [sc, tc] of line) {
        const q = [0, 0, 0];
        q[ax] = s; q[b] = Math.tan((tb * Math.PI) / 4); q[c] = Math.tan((tc * Math.PI) / 4);
        const u = V.norm(q), p = [0, 0, 0];
        p[ax] = s * H[ax]; p[b] = sb * H[b]; p[c] = sc * H[c];
        v.push(cx + p[0] + u[0] * r, cy + p[1] + u[1] * r, cz + p[2] + u[2] * r);
        n.push(...u);
      }
      for (let i = 0; i < L - 1; i++) for (let j = 0; j < L - 1; j++) {
        const p0 = base + i * L + j, p1 = p0 + 1, p2 = p0 + L, p3 = p2 + 1;
        if (s > 0) idx.push(p0, p2, p3, p0, p3, p1); else idx.push(p0, p3, p2, p0, p1, p3);
      }
    }
    this.add(v, n, idx, mat);
  }
  box(cx, cy, cz, w, h, d, mat) {
    const v = [], n = [], idx = [];
    for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const b = (ax + 1) % 3, c = (ax + 2) % 3, base = v.length / 3, H = [w / 2, h / 2, d / 2];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0], u = [0, 0, 0];
        p[ax] = s * H[ax]; p[b] = i * H[b]; p[c] = j * H[c]; u[ax] = s;
        v.push(cx + p[0], cy + p[1], cz + p[2]); n.push(...u);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    this.add(v, n, idx, mat);
  }
  /** From corner to corner. */
  span(x0, y0, z0, x1, y1, z1, mat, r = 0) { this.rbox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), r, mat); }
  /** A profile [[radius, y], …] turned around the y axis. */
  lathe(profile, mat, seg = 24, at = [0, 0, 0]) {
    const v = [], n = [], idx = [];
    const P = profile.length;
    for (let i = 0; i < P - 1; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      // Smooth along gentle bends, hard at corners.
      const t = (a, b) => V.norm([b[1] - a[1], -(b[0] - a[0]), 0]);
      const own = t(profile[i], profile[i + 1]);
      const pre = i > 0 ? t(profile[i - 1], profile[i]) : own, nex = i < P - 2 ? t(profile[i + 1], profile[i + 2]) : own;
      const n0 = V.dot(pre, own) > 0.6 ? V.norm(V.add(pre, own)) : own, n1 = V.dot(nex, own) > 0.6 ? V.norm(V.add(nex, own)) : own;
      const base = v.length / 3;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        v.push(at[0] + c * r0, at[1] + y0, at[2] + s * r0, at[0] + c * r1, at[1] + y1, at[2] + s * r1);
        n.push(c * n0[0], n0[1], s * n0[0], c * n1[0], n1[1], s * n1[0]);
        if (k < seg) { const b = base + k * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
      }
    }
    this.add(v, n, idx, mat);
  }
  /** A tube through points, with a radius (or one per point), rounded ends. */
  tube(pts, r, mat, seg = 10, caps = true) {
    const v = [], n = [], idx = [];
    const R = (i) => (Array.isArray(r) ? r[i] : r);
    let up = null;
    const rings = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const t = V.norm(V.sub(b, a));
      if (!up) up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const x = V.norm(V.cross(t, up)), y = V.cross(x, t);
      up = y;
      rings.push({ p: pts[i], t, x, y, r: R(i) });
    }
    const all = [];
    if (caps) for (const k of [1, 0.75, 0.4]) { const q = rings[0]; const th = (k * Math.PI) / 2; all.push({ ...q, p: V.sub(q.p, V.mul(q.t, Math.sin(th) * q.r)), r: Math.max(1e-5, Math.cos(th) * q.r), nt: -Math.sin(th) }); }
    for (const q of rings) all.push({ ...q, nt: 0 });
    if (caps) for (const k of [0.4, 0.75, 1]) { const q = rings[rings.length - 1]; const th = (k * Math.PI) / 2; all.push({ ...q, p: V.add(q.p, V.mul(q.t, Math.sin(th) * q.r)), r: Math.max(1e-5, Math.cos(th) * q.r), nt: Math.sin(th) }); }
    for (const q of all) for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, d = V.add(V.mul(q.x, Math.cos(a)), V.mul(q.y, Math.sin(a)));
      v.push(...V.add(q.p, V.mul(d, q.r)));
      n.push(...V.norm(V.add(V.mul(d, Math.sqrt(Math.max(0, 1 - q.nt * q.nt))), V.mul(q.t, q.nt))));
    }
    for (let i = 0; i < all.length - 1; i++) for (let k = 0; k < seg; k++) { const b = i * (seg + 1) + k, c = b + seg + 1; idx.push(b, c, c + 1, b, c + 1, b + 1); }
    this.add(v, n, idx, mat);
  }
  cyl(x, y0, z, r, h, mat, seg = 24, bevel = 0) {
    const b = Math.min(bevel, r * 0.5, h * 0.4);
    this.lathe(b ? [[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]] : [[0, 0], [r, 0], [r, h], [0, h]], mat, seg, [x, y0, z]);
  }
  ellipsoid(cx, cy, cz, rx, ry, rz, mat, seg = 20) {
    const v = [], n = [], idx = [];
    const rows = Math.max(6, seg >> 1);
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
      const a = (i / rows) * Math.PI, b = (k / seg) * Math.PI * 2;
      const u = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
      v.push(cx + u[0] * rx, cy + u[1] * ry, cz + u[2] * rz);
      n.push(...V.norm([u[0] / rx, u[1] / ry, u[2] / rz]));
      if (i < rows && k < seg) { const p = i * (seg + 1) + k, q = p + seg + 1; idx.push(p, q, q + 1, p, q + 1, p + 1); }
    }
    this.add(v, n, idx, mat);
  }
  torus(cx, cy, cz, R, r, mat, seg = 24, seg2 = 8, arc = Math.PI * 2, start = 0) {
    const pts = [];
    const full = arc >= Math.PI * 2 - 1e-6;
    for (let i = 0; i <= seg; i++) { const a = start + (i / seg) * arc; pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R, cz]); }
    this.tube(pts, r, mat, seg2, !full);
  }
  quad(a, b, c, d, mat) {
    const n = V.norm(V.cross(V.sub(b, a), V.sub(d, a)));
    this.add([...a, ...b, ...c, ...d], [...n, ...n, ...n, ...n], [0, 1, 2, 0, 2, 3], mat);
  }
  /** A leaf: a curved blade from the origin along +x, drooping. */
  leaf(len, wid, droop, mat, seg = 6, fold = 0.25) {
    const v = [], n = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, w = wid * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.8;
      const ang = -droop * t, x = len * t * Math.cos(ang * 0.6), y = len * t * Math.sin(ang * 0.6) + 0;
      const nn = V.norm([Math.sin(droop * t * 1.1), Math.cos(droop * t * 1.1), 0]);
      v.push(x, y + w * fold, -w / 2, x, y, 0, x, y + w * fold, w / 2);
      n.push(...V.norm([nn[0], nn[1], fold * 1.4]), ...nn, ...V.norm([nn[0], nn[1], -fold * 1.4]));
      if (i < seg) for (const k of [0, 1]) { const b = i * 3 + k; idx.push(b, b + 1, b + 4, b, b + 4, b + 3); }
    }
    this.add(v, n, idx, mat);
  }
  /**
   * The surface of a signed distance function inside a box, as a mesh
   * (surface nets), its normals from the function.
   */
  sdf(f, lo, hi, cell, mat) {
    const N = [0, 1, 2].map((k) => Math.max(2, Math.ceil((hi[k] - lo[k]) / cell) + 1));
    const [nx, ny, nz] = N;
    const g = new Float32Array(nx * ny * nz);
    for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) g[i] = f(lo[0] + x * cell, lo[1] + j * cell, lo[2] + k * cell);
    const id = new Int32Array(nx * ny * nz).fill(-1);
    const v = [], n = [], idx = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const e = cell * 0.3;
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let x = 0; x < nx - 1; x++) {
      const i = x + nx * (j + ny * k);
      const q = C.map(([a, b, c]) => g[i + a + nx * (b + ny * c)]);
      let s = 0;
      for (let c = 0; c < 8; c++) if (q[c] < 0) s++;
      if (s === 0 || s === 8) continue;
      let px = 0, py = 0, pz = 0, m = 0;
      for (const [a, b] of E) {
        if (q[a] < 0 === q[b] < 0) continue;
        const t = q[a] / (q[a] - q[b]);
        px += C[a][0] + (C[b][0] - C[a][0]) * t; py += C[a][1] + (C[b][1] - C[a][1]) * t; pz += C[a][2] + (C[b][2] - C[a][2]) * t; m++;
      }
      const X = lo[0] + (x + px / m) * cell, Y = lo[1] + (j + py / m) * cell, Z = lo[2] + (k + pz / m) * cell;
      id[i] = v.length / 3;
      v.push(X, Y, Z);
      n.push(...V.norm([f(X + e, Y, Z) - f(X - e, Y, Z), f(X, Y + e, Z) - f(X, Y - e, Z), f(X, Y, Z + e) - f(X, Y, Z - e)]));
    }
    const face = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let x = 1; x < nx - 1; x++) {
      const i = x + nx * (j + ny * k), s = g[i] < 0;
      if (s !== g[i + 1] < 0) face(id[i], id[i - nx], id[i - nx - nx * ny], id[i - nx * ny], s);
      if (s !== g[i + nx] < 0) face(id[i], id[i - nx * ny], id[i - 1 - nx * ny], id[i - 1], s);
      if (s !== g[i + nx * ny] < 0) face(id[i], id[i - 1], id[i - 1 - nx], id[i - nx], s);
    }
    this.add(v, n, idx, mat);
  }
  /** A rectangular lamp: centre, half sides u and v (its light goes to u×v), colour, group; seen as an emissive quad unless hidden. */
  rectLight(c, u, v, e, group, o = {}) {
    let C = M4.point(this.m, c), U = M4.dir(this.m, u), W = M4.dir(this.m, v);
    if (this.post) { const a = this.post(C), b = this.post(V.add(C, U)), d = this.post(V.add(C, W)); C = a; U = V.sub(b, a); W = V.sub(d, a); }
    // Large ones in pieces: each point then picks the piece that matters to it.
    const nu = Math.max(1, Math.min(8, Math.round(V.len(U) / 0.8))), nv = o.portal || o.hidden ? Math.max(1, Math.min(4, Math.round(V.len(W) / 0.8))) : 1;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.lights.push({ type: 0, c: V.add(C, V.add(V.mul(U, (2 * i + 1) / nu - 1), V.mul(W, (2 * j + 1) / nv - 1))), u: V.mul(U, 1 / nu), v: V.mul(W, 1 / nv), e, group });
    const mat = this.material({ e: V.mul(e, o.seen ?? 1), group, c: [0, 0, 0], flags: o.portal ? F.portal : o.hidden ? F.hidden | F.portal : 0, ...(o.mat ?? {}) });
    const p = (a, b) => V.add(c, V.add(V.mul(u, a), V.mul(v, b)));
    this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), mat);
  }
  bulb(c, r, e, group, o = {}) {
    const C = M4.point(this.m, c);
    this.lights.push({ type: 1, c: C, u: [r, 0, 0], v: [0, 0, 0], e, group });
    if (!o.unseen) this.ellipsoid(...c, r, r * (o.long ?? 1), r, this.material({ e: V.mul(e, o.seen ?? Math.min(1, 9 / Math.max(...e))), group, c: [0, 0, 0] }), 12);
  }
}

// ---------- Distance functions ----------
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - (h * h * k) / 4; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const sdSphere = (x, y, z, c, r) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const sdEll = (x, y, z, c, r) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2];
  const k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** A capsule from a to b, its radius going from ra to rb. */
export const sdCap = (x, y, z, a, b, ra, rb = ra) => {
  const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
};

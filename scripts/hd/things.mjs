/** What the calendar brings: the tree and its garlands, the pumpkins, Friday's pizza. */
import { M4, rng } from './mesh.mjs';
import { T } from './textures.mjs';
export const THINGS = ['tree', 'garland', 'pumpkins', 'pizza'];
export function addThing(s, name) {
  const mk = (o) => s.material(o), r = rng(5);
  const G = [mk({ c: '#1f6b3a', rough: 0.6 }), mk({ c: '#2c8548', rough: 0.6 }), mk({ c: '#17542d', rough: 0.6 })];
  const balls = ['#e02b3a', '#f2b632', '#2f7fe0', '#e8e8ee', '#c13bd0'].map((c) => mk({ c, rough: 0.12, f0: 0.12 }));
  const bulbs = [[3, 2.1, 0.9], [3, 0.7, 0.4], [0.7, 2.4, 1], [0.8, 1.4, 3]].map((e) => mk({ c: '#fff', rough: 0.4, e, group: 3 }));
  if (name === 'tree') {
    const wood = mk({ c: '#5b3a22', rough: 0.8 }), pot = mk({ c: '#b5302c', rough: 0.4 }), gold = mk({ c: '#ffcf4a', rough: 0.25, f0: 0.4, e: [1.6, 1.1, 0.3], group: 3 });
    s.lathe([[0, 0], [0.17, 0], [0.22, 0.26], [0.19, 0.26], [0, 0.22]], pot, 28); s.cyl(0, 0.2, 0, 0.04, 0.4, wood, 12);
    for (let l = 0; l < 17; l++) { const t = l / 17, R = 0.62 * (1 - t) + 0.05, y = 0.45 + t * 1.3; for (let i = 0; i < 17; i++) s.with([M4.move(0, y + r() * 0.03, 0), M4.rotY(i * 0.3696 + l * 0.61), M4.rotZ(-0.28 + r() * 0.12)], () => s.leaf(R * (0.88 + r() * 0.16), 0.13, 0.3, G[(i + l) % 3], 3, 0.15)); }
    for (let i = 0; i < 46; i++) { const t = (i + 0.5) / 46, a = i * 2.39996, R = 0.5 * (1 - t) + 0.05, y = 0.42 + t * 1.28; if (i % 2) s.ellipsoid(Math.cos(a) * R, y, Math.sin(a) * R, 0.042, 0.042, 0.042, balls[i % 5], 14); else s.ellipsoid(Math.cos(a) * R, y, Math.sin(a) * R, 0.021, 0.026, 0.021, bulbs[i % 4], 8); }
    for (let i = 0; i < 5; i++) s.with([M4.move(0, 1.81, 0), M4.rotZ(i * 1.2566), M4.move(0, 0.05, 0)], () => s.ellipsoid(0, 0.012, 0, 0.026, 0.072, 0.022, gold, 12));
    // Presents.
    for (const [x, z, w, h, c, q] of [[-0.42, -0.25, 0.22, 0.2, 2, 3], [0.36, -0.32, 0.26, 0.14, 0, 1], [0.12, -0.45, 0.15, 0.13, 1, 0]]) s.with([M4.move(x, 0, z), M4.rotY(x * 1.4)], () => { s.rbox(0, h / 2, 0, w, h, w, 0.008, balls[c], 2); s.rbox(0, h / 2, 0, 0.03, h + 0.006, w + 0.006, 0.002, balls[q]); s.rbox(0, h / 2, 0, w + 0.006, h + 0.006, 0.03, 0.002, balls[q]); for (const k of [-1, 1]) s.with([M4.move(k * 0.03, h + 0.02, 0), M4.rotZ(k * 0.5)], () => s.ellipsoid(0, 0, 0, 0.035, 0.018, 0.02, balls[q], 10)); });
  } else if (name === 'garland') {
    // One swag, 2 m wide: laid side by side.
    const at = (t) => [-1 + 2 * t, 1.6 - 0.34 * (1 - (2 * t - 1) ** 2), 0];
    for (let i = 0; i < 190; i++) { const p = at(i / 190); s.with([M4.move(...p), M4.rotX(r() * 6.28), M4.rotZ(-0.9 + r() * 1.8)], () => s.leaf(0.09 + r() * 0.05, 0.035, 0.2, G[i % 3], 2, 0.1)); }
    for (let i = 0; i < 16; i++) { const p = at((i + 0.5) / 16); if (i % 2) s.ellipsoid(p[0], p[1] - 0.05, -0.05, 0.036, 0.036, 0.036, balls[i % 5], 12); else s.ellipsoid(p[0], p[1] - 0.02, -0.07, 0.02, 0.026, 0.02, bulbs[(i >> 1) % 4], 8); }
  } else if (name === 'pumpkins') {
    const o = mk({ c: '#e8741c', rough: 0.45 }), st = mk({ c: '#56702f', rough: 0.7 }), lit = mk({ c: '#ffcc55', e: [5, 2.7, 0.6], group: 3 });
    for (const [x, z, R, yaw] of [[-0.3, 0.1, 0.27, -0.25], [0.22, -0.12, 0.21, 0.2], [0.55, 0.12, 0.15, 0.4]]) s.with([M4.move(x, 0, z), M4.rotY(yaw), M4.scale(R)], () => {
      const f = (a) => 1 - 0.07 * Math.pow(Math.abs(Math.cos(a * 5)), 0.6);
      s.sdf((X, Y, Z) => { const a = Math.atan2(Z, X), k = 1.02 - 0.09 * Math.pow(Math.abs(Math.sin(a * 4.5)), 0.35) * -1 - 0.09; return (Math.hypot(X / k, (Y - 0.8) / 0.8, Z / k) - 1) * 0.75 + 0.12 * Math.exp(-(X * X + Z * Z) * 14) * (Y > 0.8 ? 1 : 0) * f(a); }, [-1.15, -0.05, -1.15], [1.15, 1.75, 1.15], 0.045, o);
      s.tube([[0, 1.45, 0], [0.03, 1.72, 0], [0.13, 1.85, 0]], [0.12, 0.08, 0.07], st, 8);
      for (const k of [-1, 1]) { const e = (X, Y) => [X, Y, -Math.sqrt(Math.max(0.02, 1.0 - X * X - ((Y - 0.8) / 0.8) ** 2)) - 0.05]; const q = [e(k * 0.2, 0.95), e(k * 0.55, 0.92), e(k * 0.36, 1.24)]; s.quad(q[0], q[2], q[2], q[1], lit); s.quad(q[0], q[1], q[2], q[2], lit); }
      for (let i = -3; i < 3; i++) { const e = (X, Y) => [X, Y, -Math.sqrt(Math.max(0.02, 1.0 - X * X - ((Y - 0.8) / 0.8) ** 2)) - 0.05], y = (X) => 0.5 + X * X * 0.5; const X0 = i * 0.2, X1 = X0 + 0.2, h = i % 2 ? 0.19 : 0.1; s.quad(e(X0, y(X0)), e(X0, y(X0) + h), e(X1, y(X1) + h), e(X1, y(X1)), lit); s.quad(e(X0, y(X0)), e(X1, y(X1)), e(X1, y(X1) + h), e(X0, y(X0) + h), lit); }
    });
  } else {
    const box = mk({ c: '#c79a62', rough: 0.85 }), crust = mk({ c: '#c97f35', rough: 0.7 }), cheese = mk({ c: '#f4bf45', rough: 0.4 }), pep = mk({ c: '#b3261e', rough: 0.45 }), herb = mk({ c: '#3f8a35', rough: 0.6 });
    s.rbox(0, 0.012, 0, 0.44, 0.024, 0.44, 0.004, box); s.with([M4.move(0, 0.02, 0.22), M4.rotX(-0.35)], () => s.rbox(0, 0.2, 0, 0.44, 0.4, 0.012, 0.004, box));
    s.cyl(0, 0.024, 0, 0.19, 0.022, crust, 40, 0.008); s.cyl(0, 0.04, 0, 0.168, 0.012, cheese, 40, 0.004);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, q = i ? 0.06 + (i % 3) * 0.04 : 0; s.cyl(Math.cos(a) * q, 0.05, Math.sin(a) * q, 0.026, 0.006, pep, 16); s.ellipsoid(Math.cos(a + 1) * q, 0.055, Math.sin(a + 1) * q, 0.012, 0.004, 0.008, herb, 8); }
  }
}

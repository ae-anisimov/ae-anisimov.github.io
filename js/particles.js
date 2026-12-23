// Particle figures on WebGL: they morph into one another and react to the cursor

const VERTEX = `
attribute vec3 p0, n0, p1, n1, kick; // kick: x, y offset and heat
attribute vec4 c0, c1, seed; // colour: rgb + how much ember light it takes
uniform float time, morph, aspect, scale, px;
uniform vec2 offset, turn;
varying vec4 tint;

mat3 rot(vec2 a) {
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y);
  return mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx) * mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy);
}
void main() {
  // Every particle leaves at its own moment
  float m = smoothstep(0., 1., clamp(morph * 1.6 - seed.x * .6, 0., 1.));
  float loose = sin(m * 3.14159);
  vec3 p = mix(p0, p1, m), n = mix(n0, n1, m);
  vec4 col = mix(c0, c1, m);

  vec3 flow = vec3(
    sin(p.y * 2.1 + time * .7) + sin(p.z * 3.3 - time * .5),
    sin(p.z * 2.3 + time * .6) + sin(p.x * 2.9 + time * .4),
    sin(p.x * 2.5 - time * .6) + sin(p.y * 3.1 + time * .5));
  p += flow * (.012 + loose * .2) + (seed.yzw - .5) * (.022 + loose * .5);

  mat3 r = rot(turn);
  p = r * p * scale;
  n = r * n;
  float depth = 4.2 - p.z;
  vec2 s = p.xy * 2. / depth;
  s.x /= aspect;
  s += offset;

  s += vec2(kick.x / aspect, kick.y);

  gl_Position = vec4(s, 0., 1.);
  float spark = step(.985, seed.w);
  gl_PointSize = px * (1.1 + seed.z * 1.2 + spark * 2.2) * 4.2 / depth * mix(.75, 1., min(scale, 1.));

  float dust = step(length(n), .01);
  float key = max(dot(n, normalize(vec3(-.5, .75, .5))), 0.);
  float warm = max(dot(n, normalize(vec3(.75, -.55, .15))), 0.);
  float rim = pow(1. - min(abs(n.z), 1.), 2.5);
  vec3 c = col.rgb * (mix(.34, .1, col.a) + key * .75 + rim * .4)
    + mix(col.rgb * .7 + .12, vec3(1., .36, .14), col.a) * (warm * 1.1 + kick.z * .5);
  // Logos hide most of their back side, so they stay readable
  c *= mix(smoothstep(-.35, .25, n.z) * .8 + .2, 1., max(col.a, loose));
  c = mix(c, vec3(.5, .56, .7) * .55, dust);
  float fade = smoothstep(-1.5, 1.1, p.z / scale) * .85 + .15;
  float twinkle = .75 + .25 * sin(time * 2. + seed.x * 40.);
  tint = vec4(c * (1. + spark), fade * twinkle);
}
`;

const FRAGMENT = `
precision mediump float;
varying vec4 tint;
void main() {
  float a = smoothstep(.5, .12, length(gl_PointCoord - .5)) * tint.a;
  gl_FragColor = vec4(tint.rgb * a, a);
}
`;

{
    const cv = document.getElementById('field');
    const gl = cv.getContext('webgl', {
        alpha: true,
        antialias: false,
        powerPreference: 'high-performance'
    });
    if (gl) start();

    function start() {
        const N = Math.min(innerWidth, screen.width) < 700 ? 38000 : 76000;
        const DUST = Math.round(N * .025);
        const R = Math.random, TAU = Math.PI * 2;
        const unit = v => {
            const l = Math.hypot(...v) || 1;
            return v.map(x => x / l);
        };

        // A shape is a function returning [point, normal, colour]; dust stays spread around it
        const STRIDE = 10, ICE = [.72, .83, 1, 1];
        const build = pick => {
            const out = new Float32Array(N * STRIDE);
            for (let i = 0; i < N; i++) {
                const [p, n, c = ICE] = i < DUST ? [[(R() - .5) * 7, (R() - .5) * 4.5, (R() - .5) * 3], [0, 0, 0]] : pick();
                out.set(p, i * STRIDE);
                out.set(n, i * STRIDE + 3);
                out.set(c, i * STRIDE + 6);
            }
            return out;
        };

        const cloud = () => {
            const d = unit([R() - .5, R() - .5, R() - .5]), r = 1 + R() * 2.4;
            return [d.map(x => x * r), d];
        };

        // Outlines are cut from a solid slab, with bright edges
        const inside = (q, x, y) => {
            let hit = false;
            for (let i = 0, j = q.length - 1; i < q.length; j = i++)
                if (q[i][1] > y !== q[j][1] > y && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit;
            return hit;
        };
        const slab = (polys, H, face = .4, colour = () => ICE) => {
            const solid = (x, y) => polys.reduce((hit, q) => hit !== inside(q, x, y), false);
            const all = polys.flat(), xs = all.map(a => a[0]),
                ys = all.map(a => a[1]);
            const x0 = Math.min(...xs), y0 = Math.min(...ys),
                w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
            const sides = polys.flatMap((q, k) => {
                const c = colour(k);
                return q.map((a, i) => {
                    const b = q[(i + 1) % q.length],
                        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
                    let n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0];
                    if (solid((a[0] + b[0]) / 2 + n[0] * .004, (a[1] + b[1]) / 2 + n[1] * .004)) n = [-n[0], -n[1], 0];
                    return {a, b, l, n, c};
                });
            });
            const cells = [], G = 170, own = polys.map((_, k) => colour(k));
            for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
                const x = x0 + (i + .5) / G * w, y = y0 + (j + .5) / G * h;
                if (solid(x, y)) cells.push([x, y, own[polys.reduce((top, q, k) => inside(q, x, y) ? k : top, 0)]]);
            }
            const around = sides.reduce((sum, e) => sum + e.l, 0);
            return () => {
                const kind = R();
                if (kind < face) {
                    const [x, y, c] = cells[R() * cells.length | 0],
                        side = R() < .7 ? 1 : -1;
                    return [[x + (R() - .5) * w / G, y + (R() - .5) * h / G, side * H], [0, 0, side], c];
                }
                let r = R() * around, e = sides[0];
                for (e of sides) if ((r -= e.l) <= 0) break;
                const t = R(),
                    z = kind < face + (1 - face) * .53 ? (R() * 2 - 1) * H : R() < .7 ? H : -H;
                return [[e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, z], e.n, e.c];
            };
        };

        // "x y x y|x y x y": closed outlines on a 24-unit grid
        const outline = text => text.split('|').map(part => {
            const v = part.split(' ').map(Number);
            return v.flatMap((x, i) => i % 2 ? [] : [[x, v[i + 1]]]);
        });
        const place = (polys, height) => {
            const all = polys.flat(), xs = all.map(a => a[0]),
                ys = all.map(a => a[1]);
            const x0 = Math.min(...xs), x1 = Math.max(...xs),
                y0 = Math.min(...ys), y1 = Math.max(...ys),
                k = height / (y1 - y0);
            return polys.map(q => q.map(([x, y]) => [(x - (x0 + x1) / 2) * k, ((y0 + y1) / 2 - y) * k]));
        };
        const grow = (q, k, cx, cy) => q.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);

        const left = [[-1.6, 0], [-.88, .78], [-.64, .56], [-1.15, 0], [-.64, -.56], [-.88, -.78]];
        const code = () => slab([left, left.map(([x, y]) => [-x, y]).reverse(), [[.16, .92], [.44, .92], [-.16, -.92], [-.44, -.92]]].map(q => grow(q, .9, 0, 0)), .22);

        // Logo outlines: Simple Icons (CC0)
        const python = () => {
            const q = place(outline('14.25 0.18 15.15 0.38 15.88 0.64 16.47 0.94 16.92 1.26 17.26 1.6 17.51 1.94 17.67 2.27 17.77 2.57 17.83 3.03 17.82 8.5 17.77 9.13 17.64 9.68 17.43 10.14 17.17 10.52 16.87 10.83 16.54 11.08 16.19 11.27 15.84 11.41 15.21 11.58 14.74 11.64 8.77 11.64 8.08 11.69 7.49 11.83 6.99 12.05 6.58 12.32 6.25 12.64 5.98 12.99 5.78 13.35 5.63 13.72 5.53 14.07 5.46 14.39 5.4 14.87 5.4 17.93 3.17 17.93 2.96 17.9 2.68 17.83 2.36 17.71 2.01 17.53 1.65 17.27 1.29 16.91 0.94 16.45 0.62 15.86 0.34 15.13 0.13 14.25 -0.01 13.2 -0.06 11.97 0 10.75 0.16 9.71 0.4 8.84 0.72 8.13 1.08 7.56 1.48 7.12 1.9 6.79 2.32 6.55 2.72 6.39 3.08 6.29 3.4 6.24 3.64 6.23 12.02 6.24 12.02 5.41 6.18 5.41 6.17 2.66 6.15 2.29 6.2 1.95 6.31 1.64 6.48 1.36 6.73 1.1 7.04 0.87 7.42 0.67 7.86 0.49 8.37 0.34 8.95 0.22 9.59 0.12 10.3 0.06 11.91 -0 13.18 0.05|7.95 2.16 7.72 2.49 7.64 2.9 7.72 3.31 7.95 3.65 8.28 3.87 8.69 3.96 9.1 3.87 9.43 3.65 9.66 3.31 9.74 2.9 9.66 2.49 9.43 2.16 9.1 1.94 8.69 1.85 8.28 1.94|21.04 6.11 21.32 6.17 21.64 6.29 21.99 6.47 22.35 6.74 22.71 7.09 23.06 7.56 23.38 8.15 23.66 8.88 23.87 9.76 24.01 10.8 24.06 12.03 24 13.26 23.84 14.3 23.6 15.16 23.28 15.87 22.92 16.44 22.52 16.89 22.1 17.22 21.68 17.46 21.28 17.62 20.92 17.71 20.6 17.76 20.36 17.78 11.98 17.77 11.98 18.59 17.82 18.59 17.83 21.35 17.85 21.71 17.8 22.05 17.69 22.36 17.52 22.65 17.27 22.9 16.96 23.14 16.58 23.34 16.14 23.51 15.63 23.66 15.05 23.79 14.41 23.88 13.7 23.95 12.93 23.99 12.09 24 10.82 23.96 9.75 23.82 8.85 23.62 8.12 23.37 7.53 23.07 7.08 22.74 6.74 22.4 6.49 22.06 6.33 21.73 6.23 21.43 6.17 20.98 6.18 15.51 6.23 14.87 6.36 14.33 6.57 13.87 6.83 13.49 7.13 13.17 7.46 12.93 7.81 12.73 8.16 12.59 8.49 12.49 8.79 12.43 9.39 12.36 15.23 12.36 15.92 12.31 16.51 12.17 17.01 11.96 17.42 11.68 17.75 11.36 18.02 11.01 18.22 10.65 18.37 10.29 18.47 9.94 18.54 9.62 18.6 9.13 18.6 6.07 20.83 6.08|14.57 20.36 14.34 20.69 14.26 21.1 14.34 21.51 14.57 21.84 14.9 22.07 15.31 22.15 15.72 22.07 16.05 21.84 16.28 21.51 16.36 21.1 16.28 20.69 16.05 20.36 15.72 20.13 15.31 20.05 14.9 20.13'), 2.35);
            const mid = k => q[k].reduce((sum, a) => sum + a[1], 0) / q[k].length;
            const blue = [.25, .56, .95, 0], yellow = [1, .8, .22, 0];
            return slab(q, .2, .5, k => mid(k) > 0 ? blue : yellow);
        };
        const js = () => slab(place(outline('0 0 24 0 24 24 0 24|22.03 18.28 21.92 17.82 21.73 17.38 21.44 16.96 21.05 16.55 20.52 16.16 19.85 15.77 18.09 14.98 17.68 14.76 17.46 14.58 17.29 14.38 17.23 14.26 17.19 14.07 17.15 13.86 17.16 13.68 17.23 13.43 17.29 13.31 17.45 13.11 17.55 13.04 17.78 12.92 18.03 12.85 18.3 12.83 18.57 12.87 18.87 12.96 19.1 13.1 19.32 13.28 19.52 13.51 19.68 13.8 21.43 12.67 21.07 12.14 20.71 11.75 20.41 11.49 20.25 11.37 19.9 11.18 19.71 11.1 19.29 10.97 19.06 10.93 18.57 10.87 18.3 10.86 18.01 10.86 17.31 10.95 16.88 11.08 16.47 11.26 16.22 11.41 15.99 11.57 15.78 11.75 15.6 11.95 15.38 12.24 15.2 12.56 15.06 12.89 14.97 13.24 14.92 13.6 14.91 13.96 14.94 14.32 15.01 14.68 15.11 15.03 15.25 15.36 15.43 15.67 15.64 15.95 15.89 16.21 16.47 16.63 17.11 16.99 18.95 17.81 19.19 17.95 19.4 18.1 19.58 18.26 19.7 18.43 19.78 18.63 19.82 18.87 19.81 19.08 19.77 19.27 19.69 19.44 19.59 19.59 19.46 19.72 19.3 19.82 19.13 19.91 18.94 19.98 18.51 20.05 18.28 20.06 17.82 20.04 17.34 19.89 17.07 19.75 16.82 19.58 16.49 19.26 16.27 19 16.06 18.7 14.23 19.75 14.37 20.03 14.53 20.26 15.04 20.86 15.45 21.21 15.93 21.5 16.46 21.73 17.03 21.9 17.62 22 18.23 22.05 18.84 22.02 19.43 21.93 19.99 21.77 20.51 21.53 20.98 21.23 21.38 20.85 21.69 20.39 21.91 19.86 22.01 19.47 22.05 18.93 22.04 18.59 21.99 18.21|13.05 11.03 10.8 11.03 10.8 18.52 10.75 19.22 10.7 19.46 10.58 19.68 10.38 19.89 10.27 19.96 10.02 20.06 9.76 20.11 9.51 20.11 9.09 20.03 8.86 19.89 8.61 19.67 8.41 19.41 8.13 18.98 6.31 20.1 6.6 20.62 6.97 21.07 7.17 21.28 7.39 21.46 7.82 21.72 8.22 21.9 8.65 22.03 9.1 22.11 9.34 22.14 9.83 22.15 10.08 22.14 10.58 22.07 10.84 22.02 11.17 21.91 11.48 21.77 11.77 21.6 12.04 21.4 12.27 21.17 12.48 20.91 12.75 20.41 12.83 20.2 12.95 19.77 13.02 19.31 13.05 18.83').slice(1), 1.9), .24, .5, () => [1, .84, .14, 0]);
        const csharp = () => {
            const [hex, ...marks] = outline('1.19 7.54 1.2 16.69 1.23 16.92 1.33 17.37 1.41 17.59 1.61 18 1.86 18.38 2.18 18.71 2.54 19 2.74 19.13 10.66 23.69 11.09 23.86 11.31 23.92 11.77 23.99 12 24 12.23 23.99 12.69 23.92 13.13 23.79 13.34 23.69 21.46 19.01 21.64 18.87 21.98 18.56 22.27 18.2 22.5 17.8 22.67 17.37 22.73 17.14 22.77 16.92 22.81 16.46 22.81 7.54 22.77 7.08 22.73 6.86 22.67 6.63 22.5 6.2 22.27 5.8 21.98 5.44 21.64 5.13 21.46 4.99 13.34 0.31 13.13 0.21 12.69 0.08 12.23 0.01 11.77 0.01 11.54 0.03 11.31 0.08 10.87 0.21 10.46 0.41 2.74 4.87 2.36 5.13 2.18 5.28 1.87 5.62 1.61 6 1.41 6.42 1.27 6.86 1.23 7.08|6.6 10.46 6.6 13.63 6.67 13.88 6.82 14.09 7.03 14.24 7.28 14.31 7.54 14.3 7.78 14.2 7.97 14.03 8.06 13.88 8.12 13.72 8.15 13.42 8.19 13.29 8.31 13.06 8.5 12.89 8.74 12.79 8.87 12.78 9.13 12.8 9.36 12.91 9.54 13.1 9.61 13.21 9.66 13.37 9.68 13.54 9.63 14.06 9.45 14.55 9.18 14.99 8.81 15.35 8.37 15.63 7.88 15.8 7.37 15.86 6.85 15.8 6.36 15.63 5.92 15.35 5.56 14.99 5.28 14.55 5.11 14.06 5.05 13.54 5.05 10.46 5.07 10.2 5.14 9.81 5.28 9.45 5.48 9.12 5.64 8.92 5.93 8.65 6.14 8.5 6.36 8.37 6.6 8.27 6.85 8.2 7.11 8.16 7.37 8.14 7.63 8.16 7.88 8.2 8.13 8.27 8.37 8.37 8.6 8.5 8.81 8.65 9.1 8.92 9.33 9.23 9.51 9.57 9.63 9.94 9.67 10.2 9.68 10.46 9.66 10.63 9.61 10.79 9.49 10.97 9.32 11.11 9.17 11.19 9 11.22 8.83 11.22 8.66 11.19 8.5 11.11 8.34 10.97 8.24 10.83 8.18 10.71 8.15 10.59 8.12 10.29 8.02 10.05 7.85 9.85 7.62 9.73 7.46 9.69 7.2 9.7 7.03 9.76 6.89 9.85 6.77 9.98 6.67 10.12 6.62 10.29|18.95 13.54 18.9 13.8 18.83 13.96 18.72 14.09 18.51 14.24 18.26 14.31 17.4 14.32 17.4 15.09 17.38 15.25 17.31 15.41 17.22 15.55 17.1 15.66 16.96 15.75 16.8 15.8 16.63 15.82 16.46 15.8 16.31 15.75 16.16 15.66 16.04 15.55 15.95 15.41 15.89 15.25 15.86 15.09 15.86 14.32 14.32 14.32 14.3 15.22 14.27 15.34 14.15 15.57 13.95 15.74 13.71 15.84 13.46 15.85 13.21 15.78 13.1 15.72 12.97 15.6 12.87 15.46 12.8 15.3 12.77 15.13 12.77 14.32 12 14.32 11.83 14.3 11.67 14.24 11.52 14.15 11.4 14.03 11.3 13.88 11.25 13.72 11.23 13.54 11.25 13.37 11.3 13.21 11.4 13.06 11.52 12.94 11.67 12.85 11.83 12.79 12 12.77 12.77 12.77 12.77 11.23 12 11.23 11.83 11.21 11.67 11.15 11.52 11.06 11.4 10.94 11.3 10.79 11.25 10.63 11.23 10.46 11.25 10.29 11.3 10.12 11.4 9.98 11.52 9.85 11.67 9.76 11.83 9.7 12 9.69 12.77 9.69 12.77 8.91 12.82 8.66 12.94 8.43 13.13 8.26 13.25 8.2 13.5 8.14 13.76 8.17 13.99 8.28 14.17 8.47 14.27 8.66 14.31 8.83 14.32 9.69 15.86 9.69 15.86 8.91 15.89 8.75 15.95 8.59 16.04 8.45 16.16 8.34 16.31 8.25 16.46 8.2 16.63 8.18 16.8 8.2 16.96 8.25 17.1 8.34 17.22 8.45 17.31 8.59 17.38 8.75 17.4 8.91 17.4 9.69 18.18 9.69 18.35 9.7 18.51 9.76 18.66 9.85 18.78 9.98 18.87 10.12 18.93 10.29 18.95 10.46 18.93 10.63 18.87 10.79 18.78 10.94 18.66 11.06 18.51 11.15 18.35 11.21 18.18 11.23 17.4 11.23 17.4 12.77 18.26 12.78 18.51 12.85 18.72 13 18.83 13.13 18.93 13.37|15.86 11.23 14.31 11.23 14.31 12.77 15.86 12.77');
            const q = [hex, grow(hex, .89, 12, 12), ...marks.map(m => grow(m, 1.14, 11.1, 12))];
            return slab(place(q, 2.45), .17, .52, k => k < 2 ? [.6, .36, .95, 0] : [.86, .76, 1, 0]);
        };

        const shader = (type, source) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, source);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
            return s;
        };
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
        gl.useProgram(prog);

        const upload = data => {
            const b = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            return b;
        };
        const attr = (name, size, stride, at) => {
            const l = gl.getAttribLocation(prog, name);
            gl.enableVertexAttribArray(l);
            gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, at);
        };
        const U = Object.fromEntries(['time', 'morph', 'aspect', 'scale', 'px', 'offset', 'turn'].map(n => [n, gl.getUniformLocation(prog, n)]));

        const seeds = Float32Array.from({length: N * 4}, R);
        upload(seeds);
        attr('seed', 4, 0, 0);
        const shapes = [code, python, js, csharp].map(f => {
            const data = build(f());
            return {data, buffer: upload(data)};
        });
        const kick = new Float32Array(N * 3), speed = new Float32Array(N * 2);
        const kickBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, kickBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, kick, gl.DYNAMIC_DRAW);
        attr('kick', 3, 0, 0);

        let A, B; // the shapes we are moving between
        const use = (from, to) => {
            A = from.data;
            B = to.data;
            gl.bindBuffer(gl.ARRAY_BUFFER, from.buffer);
            attr('p0', 3, 40, 0);
            attr('n0', 3, 40, 12);
            attr('c0', 4, 40, 24);
            gl.bindBuffer(gl.ARRAY_BUFFER, to.buffer);
            attr('p1', 3, 40, 0);
            attr('n1', 3, 40, 12);
            attr('c1', 4, 40, 24);
        };
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);

        const HOLD = 6.5, MOVE = 2.6;
        const calm = matchMedia('(prefers-reduced-motion: reduce)');
        const mouse = {
            x: 0,
            y: 0,
            tx: 0,
            ty: 0,
            px: 0,
            py: 0,
            on: 0,
            fresh: true
        };
        let now = 0, at = 0, cur = 0, last = 0, frame = 0;
        const start = build(cloud);
        use({data: start, buffer: upload(start)}, shapes[0]);

        const next = () => {
            use(shapes[cur], shapes[cur = (cur + 1) % shapes.length]);
            at = now;
        };
        // Where the figure stands right now; the shader and the simulation share it
        const pose = () => {
            const asp = cv.width / cv.height, wide = asp > 1;
            return {
                asp,
                morph: calm.matches ? 1 : Math.min((now - at) / MOVE, 1),
                scale: wide ? Math.min(1.06, asp * .72) : asp * 1.18,
                ox: wide ? .42 : 0, oy: wide ? .26 : .58,
                ax: .18 + Math.sin(now * .31) * .16 - mouse.y * .15,
                ay: Math.sin(now * .37) * .5 - .15 + mouse.x * .25
            };
        };
        const send = () => {
            gl.bindBuffer(gl.ARRAY_BUFFER, kickBuffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, kick);
        };

        // The cursor works like a bullet: only its movement counts. It punches a channel
        // along its path and drags particles with it, then the channel slowly heals.
        // Units: half the canvas height.
        const TOP_SPEED = 6;
        let awake = false;
        const shoot = dt => {
            const {asp, morph, scale, ox, oy, ax, ay} = pose();
            const mx = mouse.tx * asp, my = mouse.ty;
            if (!mouse.on || mouse.fresh) {
                mouse.px = mx;
                mouse.py = my;
                mouse.fresh = !mouse.on;
            }
            const fromX = mouse.px, fromY = mouse.py, sx0 = mx - fromX,
                sy0 = my - fromY;
            const len2 = sx0 * sx0 + sy0 * sy0, fired = len2 > 1e-7;
            mouse.px = mx;
            mouse.py = my;
            if (!fired && !awake) return;

            // A smaller figure (phones) gets a smaller calibre
            const size = Math.min(1, scale), bore = .2 * size;
            let vx = sx0 / dt, vy = sy0 / dt;
            const v = Math.hypot(vx, vy),
                cap = (v > TOP_SPEED ? TOP_SPEED / v : 1) * size;
            vx *= cap;
            vy *= cap;
            const force = v * cap;
            const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay),
                sy = Math.sin(ay);
            awake = false;
            for (let i = 0; i < N; i++) {
                const a = i * STRIDE, q = i * 4, k = i * 3, w = i * 2;
                let kx = kick[k], ky = kick[k + 1], ux = speed[w],
                    uy = speed[w + 1];
                if (fired) {
                    let x = B[a], y = B[a + 1], z = B[a + 2];
                    if (morph < 1) {
                        let m = Math.max(0, Math.min(1, morph * 1.6 - seeds[q] * .6));
                        m = m * m * (3 - 2 * m);
                        x = A[a] + (x - A[a]) * m;
                        y = A[a + 1] + (y - A[a + 1]) * m;
                        z = A[a + 2] + (z - A[a + 2]) * m;
                    }
                    const x1 = cy * x + sy * z, z1 = cy * z - sy * x;
                    const f = 2 * scale / (4.2 - (sx * y + cx * z1) * scale);
                    const X = x1 * f + ox * asp + kx - fromX,
                        Y = (cx * y - sx * z1) * f + oy + ky - fromY;
                    // Distance to the stretch flown during this frame
                    const t = Math.max(0, Math.min(1, (X * sx0 + Y * sy0) / len2));
                    const dx = X - sx0 * t, dy = Y - sy0 * t,
                        d = Math.sqrt(dx * dx + dy * dy);
                    if (d < bore) {
                        const near = 1 - d / bore,
                            grip = Math.min(1, near * 1.5) * .6,
                            own = .45 + seeds[q + 1] * 1.1;
                        const out = force * .2 * own / (d + .02);
                        ux += (vx * .3 * own + dx * out - ux) * grip;
                        uy += (vy * .3 * own + dy * out - uy) * grip;
                    }
                }
                if (kx === 0 && ky === 0 && ux === 0 && uy === 0) continue;

                // Smoky drift while away, and a spring that differs from particle to particle
                const off = Math.abs(kx) + Math.abs(ky),
                    pull = 2.6 + seeds[q + 2] * 3.4;
                const bend = 3 * Math.sin(B[a] * 3.1 + now * .9) + 3 * Math.cos(B[a + 1] * 3.7 - now * .7);
                const drift = Math.min(off, .4) * 1.3;
                ux += (Math.cos(bend) * drift - kx * pull - ux * 3.6) * dt;
                uy += (Math.sin(bend) * drift - ky * pull - uy * 3.6) * dt;
                kx += ux * dt;
                ky += uy * dt;
                const rush = Math.abs(ux) + Math.abs(uy);
                if (off + rush < .002) kx = ky = ux = uy = 0;
                else awake = true;
                kick[k] = kx;
                kick[k + 1] = ky;
                kick[k + 2] = Math.min(off * .8 + rush * .35, 1);
                speed[w] = ux;
                speed[w + 1] = uy;
            }
            send();
        };
        const draw = () => {
            const {asp, morph, scale, ox, oy, ax, ay} = pose();
            gl.uniform1f(U.time, now);
            gl.uniform1f(U.morph, morph);
            gl.uniform1f(U.aspect, asp);
            gl.uniform1f(U.scale, scale);
            gl.uniform1f(U.px, Math.min(devicePixelRatio || 1, 2));
            gl.uniform2f(U.offset, ox, oy);
            gl.uniform2f(U.turn, ax, ay);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.drawArrays(gl.POINTS, 0, N);
        };
        const tick = ms => {
            const dt = Math.min((ms - last) / 1000, .25),
                k = 1 - Math.exp(-dt * 7);
            last = ms;
            now += dt;
            mouse.x += (mouse.tx - mouse.x) * k;
            mouse.y += (mouse.ty - mouse.y) * k;
            if (now - at > HOLD + MOVE) next();
            shoot(Math.max(.004, Math.min(dt, .033)));
            draw();
            frame = requestAnimationFrame(tick);
        };
        const run = () => {
            cancelAnimationFrame(frame);
            if (calm.matches) {
                kick.fill(0);
                speed.fill(0);
                send();
                draw();
                return;
            }
            last = performance.now();
            frame = requestAnimationFrame(tick);
        };
        const fit = () => {
            const d = Math.min(devicePixelRatio || 1, 2);
            cv.width = Math.max(1, Math.round(cv.clientWidth * d));
            cv.height = Math.max(1, Math.round(cv.clientHeight * d));
            gl.viewport(0, 0, cv.width, cv.height);
            draw();
        };

        addEventListener('pointermove', e => {
            const b = cv.getBoundingClientRect();
            mouse.tx = (e.clientX - b.left) / b.width * 2 - 1;
            mouse.ty = 1 - (e.clientY - b.top) / b.height * 2;
            mouse.on = 1;
        }, {passive: true});
        const leave = () => {
            mouse.on = 0;
        };
        document.documentElement.addEventListener('pointerleave', leave);
        addEventListener('pointerup', e => {
            if (e.pointerType !== 'mouse') leave();
        });
        addEventListener('pointercancel', leave);
        cv.addEventListener('click', () => {
            if (!calm.matches && now - at > MOVE) next();
        });
        cv.addEventListener('webglcontextlost', () => cancelAnimationFrame(frame));
        calm.addEventListener('change', run);

        const sizer = new ResizeObserver(fit);
        sizer.observe(cv);
        run();
    }
}

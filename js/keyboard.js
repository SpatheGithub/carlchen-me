/* Carl Chen, portfolio. The keyboard.

   The plate and the case layers come from Carl's own drawings, baked into assets/mesh/keyboard.bin.
   The keycaps and switches are built here, one for every cutout in his plate. */

(() => {
  'use strict';

  const U = 19.05;                      /* one key unit, mm */
  const CAP_GAP = 5.8;                  /* plate to the bottom edge of a keycap at rest */
  const TRAVEL = 3.6;
  const ATLAS = { cols: 8, rows: 9, w: 192, h: 96 };

  /* Cherry-ish sculpt: height at the middle of the top, and how far the top leans (degrees, back edge up). */
  const ROWS = [{ h: 9.4, tilt: 6 }, { h: 8.0, tilt: 2.5 }, { h: 7.3, tilt: -2 }, { h: 8.0, tilt: -7 }, { h: 8.0, tilt: -7 }];

  function ring(w, d, r, n, cx = 0, cy = 0) {
    const pts = [];
    const corners = [[w / 2 - r, -d / 2 + r, -90], [w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 90], [-w / 2 + r, -d / 2 + r, 180]];
    for (const [x, y, a0] of corners) {
      for (let j = 0; j <= n; j++) {
        const a = (a0 + 90 * j / n) * Math.PI / 180;
        pts.push([cx + x + r * Math.cos(a), cy + y + r * Math.sin(a)]);
      }
    }
    return pts;
  }

  function build(meta) {
    const keys = meta.keys, plateTop = meta.plateTop;
    const pos = [], key = [], uv = [], idx = [], e0 = [], e1 = [], ek = [];
    let n = 0;
    const vert = (x, y, z, k, u = -1, v = -1) => { pos.push(x, y, z); key.push(k[0], k[1], k[2], k[3]); uv.push(u, v); return n++; };
    const tri = (a, b, c) => idx.push(a, b, c);
    const edge = (a, b, k) => { e0.push(a[0], a[1], a[2]); e1.push(b[0], b[1], b[2]); ek.push(k[0], k[1], k[2], k[3]); };

    function cap(k, i) {
      const kind = k.kind === 'a' ? 0 : k.kind === 'm' ? 1 : 2;
      const K = [k.x, k.y, i, kind];
      const row = ROWS[k.row], space = k.code === 'Space';
      const z0 = plateTop + CAP_GAP;
      const wb = k.w * U - 1.0, db = U - 1.0, wt = wb - 5.4, dt = db - 4.4, shift = 0.55;
      const tilt = Math.tan(row.tilt * Math.PI / 180);
      const top = (x, y) => row.h + tilt * (y - shift) + (space ? -0.7 * Math.pow((y - shift) / (dt / 2), 2) : -0.75 * (1 - Math.pow(x / (wt / 2), 2)));
      const seg = 4;
      const B = ring(wb, db, 1.5, seg), T = ring(wt, dt, 2.7, seg, 0, shift);
      const P = B.length;
      const b = B.map((p) => vert(k.x + p[0], k.y + p[1], z0, K));
      const s = T.map((p) => vert(k.x + p[0], k.y + p[1], z0 + top(p[0], p[1] ), K));
      const luv = (x, y) => [0.5 + x / 28, 0.5 - (y - shift) / 14];
      const t = T.map((p) => { const q = luv(p[0], p[1]); return vert(k.x + p[0], k.y + p[1], z0 + top(p[0], p[1]), K, q[0], q[1]); });
      const m = T.map((p) => { const x = p[0] * 0.55, y = shift + (p[1] - shift) * 0.55, q = luv(x, y); return vert(k.x + x, k.y + y, z0 + top(x, y), K, q[0], q[1]); });
      const c = vert(k.x, k.y + shift, z0 + top(0, shift), K, 0.5, 0.5);
      for (let j = 0; j < P; j++) {
        const j1 = (j + 1) % P;
        tri(b[j], b[j1], s[j1]); tri(b[j], s[j1], s[j]);
        tri(t[j], t[j1], m[j1]); tri(t[j], m[j1], m[j]);
        tri(m[j], m[j1], c);
        edge([k.x + B[j][0], k.y + B[j][1], z0], [k.x + B[j1][0], k.y + B[j1][1], z0], K);
        edge([k.x + T[j][0], k.y + T[j][1], z0 + top(T[j][0], T[j][1])], [k.x + T[j1][0], k.y + T[j1][1], z0 + top(T[j1][0], T[j1][1])], K);
      }
    }

    /* a box or a taper, open at the bottom: centre, bottom half sizes, top half sizes, heights */
    function block(K, cx, cy, hx0, hy0, z0, hx1, hy1, z1, lid = true) {
      const lo = [[-hx0, -hy0], [hx0, -hy0], [hx0, hy0], [-hx0, hy0]].map((p) => [cx + p[0], cy + p[1], z0]);
      const hi = [[-hx1, -hy1], [hx1, -hy1], [hx1, hy1], [-hx1, hy1]].map((p) => [cx + p[0], cy + p[1], z1]);
      for (let j = 0; j < 4; j++) {
        const j1 = (j + 1) % 4;
        const a = vert(...lo[j], K), b = vert(...lo[j1], K), c = vert(...hi[j1], K), d = vert(...hi[j], K);
        tri(a, b, c); tri(a, c, d);
        edge(lo[j], lo[j1], K); edge(hi[j], hi[j1], K); edge(lo[j], hi[j], K);
      }
      if (lid) { const q = hi.map((p) => vert(...p, K)); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); }
    }

    function sw(k, i) {
      const H = [k.x, k.y, i, 3], S = [k.x, k.y, i, 4];
      const z = plateTop;
      block(H, k.x, k.y, 1.9, 1.9, z - 8.2, 1.9, 1.9, z - 5.0, false);        /* centre post */
      block(H, k.x, k.y, 6.9, 6.9, z - 5.0, 6.95, 6.95, z, false);              /* body, through the plate */
      block(H, k.x, k.y, 7.8, 7.8, z, 7.8, 7.8, z + 0.9);                       /* the lip that rests on the plate */
      block(H, k.x, k.y, 7.0, 7.0, z + 0.9, 5.2, 5.7, z + 6.2);                 /* top housing */
      block(S, k.x, k.y, 2.05, 0.66, z + 6.2, 2.05, 0.66, z + 9.7);             /* the cross of the stem */
      block(S, k.x, k.y, 0.58, 2.05, z + 6.2, 0.58, 2.05, z + 9.7);
    }

    keys.forEach((k, i) => { sw(k, i); cap(k, i); });
    return { pos: new Float32Array(pos), key: new Float32Array(key), uv: new Float32Array(uv), idx: new Uint32Array(idx), e0: new Float32Array(e0), e1: new Float32Array(e1), ek: new Float32Array(ek) };
  }

  /* The legends, set in Routed Gothic: a font drawn after the engraving machines that cut real keycaps. */
  function legends(keys) {
    const cv = document.createElement('canvas');
    cv.width = ATLAS.cols * ATLAS.w; cv.height = ATLAS.rows * ATLAS.h;
    const c = cv.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    keys.forEach((k, i) => {
      if (!k.legend) return;
      const x = (i % ATLAS.cols + 0.5) * ATLAS.w, y = (Math.floor(i / ATLAS.cols) + 0.5) * ATLAS.h;
      const word = k.legend.length > 1;
      const arrow = /[←-↓]/.test(k.legend);
      c.font = (word ? '27px ' : arrow ? '46px ' : '50px ') + '"Routed Gothic", "Helvetica Neue", Arial, sans-serif';
      c.fillText(word ? k.legend : k.legend.toUpperCase(), x, y + (word ? 1 : 3));
    });
    return cv;
  }

  /* the case layers, bottom to top: [name, apricot, periwinkle, lift when exploded (mm), balloon] */
  const LAYERS = [
    ['base', 0.74, 0.0, -66, 9], ['chanB', 0.56, 0.0, -49, 8], ['chanA', 0.56, 0.0, -34, 8], ['frame', 0.42, 0.0, -17, 7], ['pcb', 0.0, 0.42, -3, 7],
    ['gasket', 0.30, 0.18, 14, 6], ['plate', 0.04, 0.72, 33, 5], ['bezelA', 0.52, 0.0, 53, 4], ['bezelB', 0.74, 0.0, 70, 3],
  ];
  const SWITCH_LIFT = 60, CAP_LIFT = 104;
  /* per kind of key part: apricot, periwinkle, shade strength, legend strength */
  const PAL = new Float32Array([
    0.13, 0.0, 0.9, 1,       /* alphas: cream */
    0.82, 0.0, 0.9, 1,       /* modifiers: apricot */
    0.06, 0.84, 0.8, 1,      /* accents: periwinkle */
    0.0, 0.34, 0.85, 0,      /* switch housings */
    1.0, 0.0, 1.0, 0,        /* stems */
    0, 0, 0, 0,
  ]);

  CC.Keyboard = function (E, mesh) {
    const meta = mesh.meta, keys = meta.keys, N = keys.length;
    const geo = E.keyMesh(build(meta));
    const data = new Float32Array(256 * 4);       /* first half: travel per key; second half: its size while it arrives */
    const tex = E.dataTexture(256);
    const outBack = (t) => { const c = 1.7; t = CC.clamp(t) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };
    const leg = E.imageTexture();
    const paint = () => leg.set(legends(keys));
    paint();
    if (document.fonts && document.fonts.load) document.fonts.load('40px "Routed Gothic"').then(paint, () => {});

    const byCode = {};
    keys.forEach((k, i) => { (byCode[k.code] = byCode[k.code] || []).push(i); });
    byCode.Backquote = byCode.Escape;

    const want = new Float32Array(N), press = new Float32Array(N), glow = new Float32Array(N), hover = new Float32Array(N);
    const capTop = meta.plateTop + CAP_GAP + 8.2;
    const order = keys.map((k) => (k.x + 181) / 362 * 0.72 + (1 - (k.y + 48) / 96) * 0.28);   /* left to right, back row first */

    const kb = {
      meta, keys, N, capTop, busy: false,
      down(code) { const a = byCode[code]; if (a) for (const i of a) want[i] = 1; return !!a; },
      up(code) { const a = byCode[code]; if (a) for (const i of a) want[i] = 0; },
      tap(i, ms = 120) { want[i] = 1; setTimeout(() => { want[i] = 0; }, ms); },
      releaseAll() { want.fill(0); },
      hover(i) { hover.fill(0); if (i >= 0) hover[i] = 1; },
      /* which key is under a point on the plane of the key tops */
      at(x, y) {
        for (let i = 0; i < N; i++) { const k = keys[i]; if (Math.abs(x - k.x) < k.w * U / 2 - 0.4 && Math.abs(y - k.y) < U / 2 - 0.4) return i; }
        return -1;
      },
      /* a wave of key presses across the board */
      ripple(from = 0) { keys.forEach((k, i) => setTimeout(() => kb.tap(i, 90), from + order[i] * 520)); },
      update(dt) {
        let moving = false;
        for (let i = 0; i < N; i++) {
          const t = Math.max(want[i], hover[i] * 0.22);
          const rate = t > press[i] ? 46 : 20;
          const p = press[i] + (t - press[i]) * (1 - Math.exp(-dt * rate));
          if (Math.abs(p - press[i]) > 0.0005) moving = true;
          press[i] = Math.abs(t - p) < 0.001 ? t : p;
          const g = Math.max(want[i], hover[i] * 0.5);
          glow[i] += (g - glow[i]) * (1 - Math.exp(-dt * (g > glow[i] ? 40 : 7)));
          if (Math.abs(g - glow[i]) > 0.004) moving = true;
        }
        kb.busy = moving;
        return moving;
      },
      /* s: explode 0..1, drop 0..1 (keys still arriving), wipe (the section plane), gone (only the plate is left),
         fill and shade (the plate thinning to a line drawing), line ink, shadow */
      draw(s) {
        const ex = s.explode || 0, drop = s.drop || 0;
        for (let i = 0; i < N; i++) {
          /* each key leaves the board a little after the one before it */
          const e = CC.clamp((ex * 1.35 - order[i] * 0.35));
          const ee = e * e * (3 - 2 * e);
          /* and on arrival each one pops in and drops the last few millimetres, left to right */
          const t = 1 - CC.clamp(drop * 1.7 - (1 - order[i]) * 0.7);
          data[i * 4] = press[i]; data[i * 4 + 1] = ee + (1 - outBack(t)) * 0.34; data[i * 4 + 2] = ee; data[i * 4 + 3] = glow[i];
          data[(128 + i) * 4] = CC.smooth(CC.span(t, 0, 0.5));
        }
        tex.set(data);
        const shadow = (s.shadow === undefined ? 1 : s.shadow);
        const f = s.fill === undefined ? 1 : s.fill, sh = s.shade === undefined ? 1 : s.shade;
        E.drawShadow([9, 10, 181, 60.5], -0.6 - ex * 66, 5, 30, 0.5 * shadow * (1 - ex * 0.55));
        for (const [name, a, p, lift] of LAYERS) {
          /* the plate is the drawing: it alone stays whole when the section plane passes, and only it thins to line work */
          const isPlate = name === 'plate';
          if (!isPlate && s.gone) continue;
          const k = isPlate ? f : 1;
          E.drawMesh(mesh, mesh.parts[name], {
            model: CC.mat.translate(0, 0, lift * ex), tint: [a * k, p * k, isPlate ? sh : 1],
            wipe: isPlate ? null : s.wipe, line: s.line === undefined ? 1 : s.line, width: isPlate ? 1.0 : 1.2,
          });
        }
        if (s.gone) return;
        E.drawKeys(geo, { keys: tex, legends: leg, pal: PAL, wipe: s.wipe, lift: [CAP_LIFT, SWITCH_LIFT, TRAVEL], line: s.line === undefined ? 1 : s.line });
      },
    };
    return kb;
  };
})();

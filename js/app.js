/* Carl Chen. The home page's 3D: the keyboard scene at the top and the keyboard above the note. */

(() => {
  'use strict';

  const { mat, camera, clamp } = CC;
  const doc = document, root = doc.documentElement;
  const $ = (s, el = doc) => el.querySelector(s);
  const $$ = (s, el = doc) => Array.from(el.querySelectorAll(s));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SVG = 'http://www.w3.org/2000/svg';
  CC.smooth = smooth; CC.span = span; CC.lerp = lerp;

  /* Without WebGL (or with ?flat, or ?edit while the text is being changed) the page reads as plain text; the stylesheet lays it out. */
  let E = null;
  try { if (!/[?&](flat|edit)\b/.test(location.search)) E = CC.createEngine($('#gl')); } catch (err) { console.error(err); }
  if (!E) { root.classList.add('no-gl'); root.classList.remove('intro', 'intro-name'); return; }
  root.classList.add('gl');

  const app = CC.app = { E, W: 1, H: 1, dirty: true, stages: [], reduced, touch() { app.dirty = true; } };

  function fit() {
    app.W = root.clientWidth; app.H = innerHeight;
    E.resize(app.W, app.H, Math.min(devicePixelRatio || 1, 2));
    app.dirty = true;
  }
  addEventListener('resize', fit); fit();
  addEventListener('scroll', app.touch, { passive: true });

  let last = performance.now();
  function frame(now) { requestAnimationFrame(frame); tick(now); }
  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    let live = false;
    for (const s of app.stages) if (s.update && s.update(dt, now / 1000)) live = true;
    if (!app.dirty && !live) return;
    app.dirty = false;
    E.begin();
    for (const s of app.stages) {
      const r = s.el.getBoundingClientRect();
      s.seen = !(r.bottom <= 0 || r.top >= app.H || r.width < 4 || r.height < 4);
      if (s.seen) s.draw(r, now / 1000, dt);
    }
    E.end();
  }

  /* world point to page pixels */
  function projector(cam, rect) {
    return (p) => { const q = mat.point(cam.vp, p); return [rect.left + (q[0] * 0.5 + 0.5) * rect.width, rect.top + (0.5 - q[1] * 0.5) * rect.height]; };
  }
  /* page pixels to the point on a horizontal plane */
  function onPlane(cam, rect, x, y, z) {
    const nx = (x - rect.left) / rect.width * 2 - 1, ny = 1 - (y - rect.top) / rect.height * 2;
    const a = mat.point(cam.inverse, [nx, ny, -1]), b = mat.point(cam.inverse, [nx, ny, 1]);
    const t = (z - a[2]) / (b[2] - a[2]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /* ---------------------------------------------------------------- the keyboard scene */

  function keyboardStage(mesh) {
    const kb = CC.Keyboard(E, mesh);
    const section = $('.kb'), pin = $('.kb-pin'), el = $('#stage-kb'), ov = $('#kb-ov');
    const cover = $('.panel.cover'), keysPanel = $('.panel.keys');
    const about = $('[data-body="about"]', keysPanel), builds = $('[data-body="builds"]', keysPanel);
    const zt = kb.meta.plateTop;
    /* where along the scroll each view begins and ends */
    const T = { cover: 0.06, planIn: 0.27, planOut: 0.42, stackIn: 0.63, stackOut: 0.84 };

    /* The opening, once, when the page loads at its top: the case settles, the switches seat, the caps land from left
       to right while the camera pulls back to the cover view, and then the keyboard types the name beside it.
       intro runs 0 to 1 over INTRO seconds; drop is how far the caps still have to fall. */
    const INTRO = 2.7;
    let intro = (reduced || window.scrollY > 40) ? 1 : 0, landed = intro === 1;
    let drop = intro === 1 ? 0 : 1, started = 0, cam = null, rect = null, st = null, held = -1;
    const endIntro = () => { intro = 1; drop = 0; landed = true; root.classList.remove('intro', 'intro-name'); };
    if (intro === 1) endIntro();
    const outBack = (t) => { const c = 1.3; t = clamp(t) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };
    const aim = { x: 0, y: 0 }, look = { x: 0, y: 0 };

    function poses(aspect) {
      const wide = app.W > 760;           /* the same line the stylesheet draws between its two layouts */
      const place = (frac, cx, cy, min, mm) => ({ span: Math.max(min, mm / (frac * aspect)), ox: cx * 2 - 1, oy: 1 - cy * 2, cx, cy });
      return {
        /* beside the name */
        cover: Object.assign({ yaw: -0.40, pitch: 0.72, fov: 26, tz: 12 }, wide ? place(0.60, 0.645, 0.61, 240, 404) : place(0.96, 0.5, 0.63, 0, 404)),
        /* where the opening begins: close in and low over the keys. It ends on the cover view above. */
        start: Object.assign({ yaw: -1.08, pitch: 0.34, fov: 32, tz: 12 }, wide ? place(1.12, 0.6, 0.66, 0, 404) : place(1.9, 0.56, 0.66, 0, 404)),
        /* the plate seen from straight above, under the text */
        plan: Object.assign({ yaw: 0, pitch: Math.PI / 2, fov: 4, tz: 16 }, wide ? place(0.46, 0.5, 0.70, 150, 350) : place(0.84, 0.5, 0.74, 0, 350)),
        /* the layers pulled apart */
        stack: Object.assign({ yaw: -0.54, pitch: 0.44, fov: 22, tz: 34 }, wide ? place(0.52, 0.5, 0.65, 400, 430) : place(0.9, 0.5, 0.62, 0, 430)),
        /* back together, on the way out */
        end: Object.assign({ yaw: 0.36, pitch: 0.66, fov: 26, tz: 12 }, wide ? place(0.58, 0.5, 0.56, 240, 404) : place(0.96, 0.5, 0.52, 0, 404)),
      };
    }

    function stateAt(p, aspect) {
      const P = poses(aspect);
      let a, b, t;
      if (p < T.planIn) { a = P.cover; b = P.plan; t = smooth(span(p, T.cover, T.planIn)); }
      else if (p < T.stackIn) { a = P.plan; b = P.stack; t = smooth(span(p, T.planOut, T.stackIn)); }
      else { a = P.stack; b = P.end; t = smooth(span(p, T.stackOut, 0.985)); }
      const c = {};
      for (const k in a) c[k] = lerp(a[k], b[k], t);
      c.tx = 0; c.ty = 0; c.radius = 460;
      /* scan: how far the section plane has crossed the board. flat: how far the plate has thinned to a line drawing. */
      const scan = smooth(span(p, 0.11, T.planIn - 0.025)) * (1 - smooth(span(p, T.planOut + 0.01, 0.525)));
      const flat = smooth(span(p, 0.165, T.planIn - 0.005)) * (1 - smooth(span(p, T.planOut, 0.5)));
      const explode = smooth(span(p, T.planOut + 0.08, T.stackIn)) * (1 - smooth(span(p, T.stackOut, 0.975)));
      return {
        c, flat, scan, explode,
        o: {
          cover: 1 - smooth(span(p, 0.025, 0.095)),
          keys: smooth(span(p, T.planIn - 0.06, T.planIn - 0.005)) * (1 - smooth(span(p, T.stackOut - 0.015, T.stackOut + 0.04))),
          about: smooth(span(p, T.planIn - 0.04, T.planIn + 0.015)) * (1 - smooth(span(p, 0.455, 0.5))),
          builds: smooth(span(p, 0.545, 0.61)) * (1 - smooth(span(p, T.stackOut - 0.015, T.stackOut + 0.04))),
        },
      };
    }

    /* the cutting plane, drawn the way a drawing marks one: a chain line */
    const cutLine = document.createElementNS(SVG, 'path');
    cutLine.setAttribute('class', 'cut'); ov.appendChild(cutLine);
    function overlay(s, pinRect) {
      const cutting = s.scan > 0.004 && s.scan < 0.996;
      cutLine.style.display = cutting ? '' : 'none';
      if (!cutting) return;
      const P = projector(cam, { left: rect.left - pinRect.left, top: rect.top - pinRect.top, width: rect.width, height: rect.height });
      const x = lerp(-196, 196, s.scan), a = P([x, -82, zt + 14]), b = P([x, 82, zt + 14]);
      cutLine.setAttribute('d', `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
      cutLine.style.opacity = Math.min(1, s.scan * 14, (1 - s.scan) * 14).toFixed(3);
    }

    /* typing and pointing press the keys */
    addEventListener('keydown', (e) => { if (e.repeat) return; if (kb.down(e.code)) app.touch(); });
    addEventListener('keyup', (e) => { kb.up(e.code); if (e.key === 'Meta') kb.releaseAll(); app.touch(); });
    addEventListener('blur', () => { kb.releaseAll(); app.touch(); });

    function keyUnder(e) {
      if (!cam || !st || st.explode > 0.02 || st.scan > 0.02) return -1;
      const h = onPlane(cam, rect, e.clientX, e.clientY, kb.capTop);
      return kb.at(h[0], h[1]);
    }
    pin.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      aim.x = e.clientX / app.W - 0.5; aim.y = e.clientY / app.H - 0.5;
      const i = keyUnder(e);
      kb.hover(i);
      el.style.cursor = i >= 0 ? 'pointer' : '';
      app.touch();
    });
    pin.addEventListener('pointerleave', () => { kb.hover(-1); aim.x = aim.y = 0; app.touch(); });
    pin.addEventListener('pointerdown', (e) => { const i = keyUnder(e); if (i >= 0) { held = i; kb.down(kb.keys[held].code); app.touch(); } });
    addEventListener('pointerup', () => { if (held >= 0) { kb.up(kb.keys[held].code); held = -1; app.touch(); } });

    /* the link in the second text is invisible until its part of the scroll: tabbing to it scrolls there */
    $$('a', keysPanel).forEach((a) => a.addEventListener('focus', () => {
      if (st && st.o.builds < 0.5) window.scrollTo({ top: section.offsetTop + (section.offsetHeight - innerHeight) * 0.72, behavior: reduced ? 'auto' : 'smooth' });
    }));

    /* once the keys have landed, the keyboard types the name printed beside it */
    function typeName(from) {
      if (reduced) return;
      'KeyC KeyA KeyR KeyL Space KeyC KeyH KeyE KeyN'.split(' ').forEach((code, i) => {
        setTimeout(() => { if (st && st.o.cover > 0.9 && kb.down(code)) setTimeout(() => kb.up(code), 120); }, from + i * 150);
      });
    }

    const show = (node, o, clickable) => { node.style.setProperty('--o', o.toFixed(3)); if (clickable) node.classList.toggle('on', o > 0.5); };
    let lastKey = '';

    app.stages.push({
      el,
      update(dt, now) {
        let live = kb.update(dt);
        if (intro < 1) {
          if (!started) started = now + 0.15;
          intro = clamp((now - started) / INTRO);
          if (intro > 0) root.classList.remove('intro-name');
          if (intro > 0.6) root.classList.remove('intro');
          drop = 1 - span(intro, 0.14, 0.82);
          if (drop === 0 && !landed) { landed = true; kb.ripple(120); typeName(1000); }
          live = true;
        }
        /* the camera leans a little toward the pointer */
        const k = 1 - Math.exp(-dt * 3.2);
        if (Math.abs(aim.x - look.x) + Math.abs(aim.y - look.y) > 0.0015) { look.x += (aim.x - look.x) * k; look.y += (aim.y - look.y) * k; live = true; }
        return live;
      },
      draw(r) {
        rect = r;
        const sr = section.getBoundingClientRect();
        const p = clamp(-sr.top / Math.max(1, sr.height - app.H));
        const s = st = stateAt(p, r.width / r.height);
        let sunK = 1;
        if (intro < 1) {
          /* The opening is laid over wherever the scroll has got to and fades out of it, so scrolling before it has
             finished never makes the keyboard jump. The caps start landing while the camera is still close, and it
             pulls back as the wave crosses the board. */
          const a = poses(r.width / r.height).start, k = 1 - smooth(span(intro, 0.04, 0.92));
          for (const key of ['yaw', 'pitch', 'fov', 'span', 'ox', 'oy', 'cx', 'cy']) s.c[key] = lerp(s.c[key], a[key], k);
          s.explode = Math.max(s.explode, 0.42 * (1 - smooth(span(intro, 0, 0.24))));
          sunK = outBack(span(intro, 0.22, 0.84));
        }
        const lean = (1 - s.flat) * (1 - s.explode * 0.4);
        s.c.yaw += look.x * 0.11 * lean; s.c.pitch -= look.y * 0.07 * lean;
        cam = camera(s.c, r.width / r.height);
        E.stage(r, cam);
        const sun = Math.min(r.width, r.height) * 0.31 * sunK * lerp(1, 0.2, s.flat) * lerp(1, app.W > 760 ? 0.9 : 1.3, s.explode);
        E.drawDisc(r.left + s.c.cx * r.width, r.top + s.c.cy * r.height, sun, 1 - s.flat);
        /* the section plane crosses left to right and takes everything but the plate with it */
        kb.draw({
          explode: s.explode, drop, wipe: s.scan > 0.001 ? [-1, 0, 0, lerp(-196, 196, s.scan)] : null, gone: s.scan > 0.999,
          fill: lerp(1, 0.22, s.flat), shade: 1 - s.flat * 0.9, line: 1, shadow: (1 - s.scan) * (1 - drop * 0.5),
        });

        const key = p.toFixed(4) + '|' + r.width + '|' + r.height + '|' + (look.x * lean).toFixed(3) + '|' + (look.y * lean).toFixed(3) + '|' + intro.toFixed(3);
        if (key === lastKey) return;
        lastKey = key;
        show(cover, s.o.cover); show(keysPanel, s.o.keys, true); show(about, s.o.about, true); show(builds, s.o.builds, true);
        overlay(s, pin.getBoundingClientRect());
      },
    });
    app.replay = () => { intro = 0; drop = 1; landed = false; started = 0; app.touch(); };

    /* the same keyboard, at rest, above the note at the foot of the page */
    const note = $('#stage-note');
    if (note) {
      let nc = null, nr = null;
      app.stages.push({
        el: note,
        draw(r) {
          const aspect = r.width / r.height;
          const c = { yaw: 0.0, pitch: 0.86, fov: 24, tx: 0, ty: 0, tz: 14, radius: 460, span: Math.max(170, 400 / (Math.min(0.86, 900 / r.width) * aspect)), ox: 0, oy: 0.04 };
          nc = camera(c, aspect); nr = r;
          E.stage(r, nc);
          kb.draw({ explode: 0, drop: 0, shadow: 0.9 });
        },
      });
      /* down here the keys write the note: click or tap one and its letter lands in the box */
      const text = $('#note-text');
      const keyAt = (e) => { if (!nc) return -1; const h = onPlane(nc, nr, e.clientX, e.clientY, kb.capTop); return kb.at(h[0], h[1]); };
      note.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const i = keyAt(e); kb.hover(i); note.style.cursor = i >= 0 ? 'pointer' : ''; app.touch(); });
      note.addEventListener('pointerleave', () => { kb.hover(-1); app.touch(); });
      note.addEventListener('pointerdown', (e) => {
        const i = keyAt(e); if (i < 0) return;
        const k = kb.keys[i];
        kb.tap(i, 130); app.touch();
        let v = text.value || 'Hi Carl, ';
        if (k.code === 'Backspace') v = v.slice(0, -1);
        else if (k.code === 'Space') v += ' ';
        else if (k.code === 'Enter') v += String.fromCharCode(10);
        else if (k.kind === 'a' && k.legend.length === 1) v += k.legend.toLowerCase();
        else return;
        text.value = v; text.dispatchEvent(new Event('input'));
      });
    }
    return kb;
  }

  /* ---------------------------------------------------------------- start */

  E.load('assets/mesh/keyboard.bin').then((mesh) => {
    app.kb = keyboardStage(mesh);
    if (CC.Objects) CC.Objects(app);
    root.classList.add('ready');
    app.touch();
  }).catch((err) => { console.error(err); root.classList.add('no-gl'); root.classList.remove('intro', 'intro-name'); });

  requestAnimationFrame(frame);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(app.touch);
  /* index.html?debug lets the frames be stepped by hand */
  if (/[?&]debug/.test(location.search)) { window.__cc = app; app.tick = tick; }
})();

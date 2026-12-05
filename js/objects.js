/* Carl Chen. The scans and the prototypes.

   Each one has its own small stage in the page (a .view inside an element marked data-obj). It turns slowly and can
   be turned by hand. The scans are drawn from the points the scanner captured; the prototypes are Carl's CAD files. */

(() => {
  'use strict';

  const { mat, camera, clamp } = CC;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  CC.Objects = function (app) {
    const E = app.E, reduced = app.reduced;
    const quarter = Math.PI / 2;
    const T = mat.translate;

    /* fit: the millimetres the view has to show, across and up. scan: the object turns in front of a still camera,
       so the light stays where it is and the dots move over the surface; otherwise the camera goes round the object.
       sway: it rocks from side to side by this much instead of going all the way round. disc: the colour behind it. */
    const defs = {
      drill: {
        file: 'assets/mesh/drill.bin', scan: true, fit: [350, 300], pitch: 0.95, tz: 34, radius: 420, bleed: 0.18, disc: [0, 0.62],
        draw(m, vis, a) {
          E.drawShadow([0, 0, 100, 90], 0, 90, 60, 0.14 * vis);
          E.drawScan(m, m.parts.drill, { model: mat.rotZ(a), wash: [0.66, 0], vis });
        },
      },
      pot: {
        file: 'assets/mesh/pot.bin', scan: true, fit: [124, 178], pitch: 0.34, tz: 72, radius: 260, phase: 1.3, disc: [0.7, 0],
        draw(m, vis, a) {
          E.drawShadow([0, 0, 46, 46], 0, 46, 30, 0.2 * vis);
          E.drawScan(m, m.parts.pot, { model: mat.rotZ(a), wash: [0, 0.6], vis });
        },
      },
      vertebra: {
        file: 'assets/mesh/vertebra.bin', scan: true, fit: [520, 430], pitch: 0.2, tz: 196, radius: 520, sway: 0.5, phase: 2.1, disc: [0.7, 0],
        draw(m, vis, a) {
          E.drawShadow([0, 0, 110, 80], 0, 80, 70, 0.18 * vis);
          E.drawScan(m, m.parts.vertebra, { model: mat.rotZ(a), wash: [0, 0], vis });
        },
      },
      /* the exhibit prototype: base, wheel, gears, and the wheel's top ring set beside it */
      wheel: {
        file: 'assets/mesh/wheel.bin', fit: [300, 215], pitch: 0.6, yaw: -0.62, tz: 26, radius: 420,
        draw(m, vis) {
          const M = T(-371, 44, -3);
          E.drawShadow([-45, 0, 76, 81], 0, 4, 34, 0.5 * vis);
          E.drawShadow([90, 50, 41.5, 41.5], 0, 41.5, 30, 0.45 * vis);
          const parts = [['c4', 0.4, 0.0], ['c0', 0.05, 0.6], ['c1', 0.92, 0.0], ['c3', 0.66, 0.0], ['c5', 0.14, 0.34], ['c6', 0.66, 0.0]];
          for (const [name, a, p] of parts) E.drawMesh(m, m.parts[name], { model: M, tint: [a, p, 1], vis, width: 1.05 });
          E.drawMesh(m, m.parts.c2, { model: mat.mul(M, T(-160, 0, 3)), tint: [0.05, 0.6, 1], vis, width: 1.05 });
        },
      },
      /* all six scaffolds at once, three by two, each 6 x 6 x 3 mm */
      scaf: {
        file: 'assets/mesh/scaffolds.bin', fit: [31, 19], pitch: 0.7, yaw: 0.5, tz: 1.2, radius: 70, sway: 0.42, phase: 0.8,
        draw(m, vis) {
          for (let i = 0; i < 6; i++) {
            const x = (i % 3 - 1) * 9.4, y = (i < 3 ? 1 : -1) * 4.7;
            E.drawShadow([x + 0.5, y + 0.5, 3, 3], -0.02, 0.3, 2.0, 0.5 * vis);
            E.drawMesh(m, m.parts['s' + i], { model: T(x, y, 0), tint: [i % 2 ? 0.34 : 0.8, 0.0, 1], vis, width: 1.0, tone: [0.0, 0.34, 0.66] });
          }
        },
      },
      /* UnSaid: the ring with its back cap, and the wrist pod with its lid lifted */
      ring: {
        file: 'assets/mesh/ring.bin', fit: [96, 66], pitch: 0.52, yaw: 0.36, tz: 11, radius: 190, sway: 0.34, phase: 1.9,
        draw(m, vis) {
          const stand = mat.rotX(-quarter);
          E.drawShadow([-30, 8, 13, 14], 0, 5, 12, 0.5 * vis);
          E.drawShadow([20, 10, 21, 25], 0, 6, 12, 0.5 * vis);
          E.drawMesh(m, m.parts.ring, { model: mat.chain(T(-30, -4, 11.6), stand), tint: [0.9, 0.0, 1], vis, flat: false, width: 1.1 });
          E.drawMesh(m, m.parts.cap, { model: mat.chain(T(-30, -14, 11.6), stand), tint: [0.05, 0.78, 1], vis, flat: false, width: 1.1 });
          E.drawMesh(m, m.parts.pod, { model: T(20, 8, 0), tint: [0.2, 0.0, 1], vis, flat: false, width: 1.1 });
          E.drawMesh(m, m.parts.lid, { model: mat.chain(T(20, 8, 24), mat.rotY(Math.PI)), tint: [0.05, 0.62, 1], vis, flat: false, width: 1.1 });
        },
      },
    };

    $$('[data-obj]').forEach((fig) => {
      const def = defs[fig.dataset.obj], el = $('.view', fig);
      if (!def || !el) return;
      const view = { yaw: 0, pitch: 0, vel: 0, drag: null };
      let mesh = null, fresh = false, asked = false;

      const load = () => {
        if (asked) return; asked = true;
        E.load(def.file).then((m) => { mesh = m; fresh = true; app.touch(); }).catch((err) => console.error(err));
      };
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { load(); io.disconnect(); } }, { rootMargin: '150% 0px' });
        io.observe(el);
      } else load();

      /* turning it by hand */
      el.addEventListener('pointerdown', (e) => {
        view.drag = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch' };
        if (!view.drag.touch) { try { el.setPointerCapture(e.pointerId); } catch (_) {} }
        el.classList.add('drag'); view.vel = 0;
      });
      el.addEventListener('pointermove', (e) => {
        const d = view.drag; if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
        view.yaw -= dx * 0.009; view.vel = -dx * 0.009;
        if (!d.touch) view.pitch = clamp(view.pitch + dy * 0.006, -0.3, 0.6);
        app.touch();
      });
      const drop = () => { view.drag = null; el.classList.remove('drag'); };
      el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
      el.addEventListener('pointerleave', () => { if (view.drag && view.drag.touch) drop(); });

      app.stages.push({
        el,
        update(dt) {
          if (!this.seen || !mesh) return false;
          let live = fresh; fresh = false;
          if (!view.drag) {
            if (!reduced) live = true;
            if (Math.abs(view.vel) > 0.0004) { view.yaw += view.vel; view.vel *= Math.exp(-dt * 5); live = true; }
          }
          return live;
        },
        draw(r, now) {
          if (!mesh) return;
          const t = (reduced ? 0 : now * 0.11) + (def.phase || 0);
          const angle = view.yaw + (def.sway ? Math.sin(t * 2.2) * def.sway : t);
          /* the drawing may run a little past its box, so a long thing can turn without being cropped */
          const b = def.bleed || 0;
          const R = { left: r.left - r.width * b, top: r.top - r.height * b, width: r.width * (1 + 2 * b), height: r.height * (1 + 2 * b) };
          R.bottom = R.top + R.height;
          const c = {
            yaw: (def.yaw || 0) + (def.scan ? 0 : angle), pitch: clamp(def.pitch + view.pitch, 0.06, 1.5), fov: 20, tx: 0, ty: 0, tz: def.tz, radius: def.radius,
            span: Math.max(def.fit[1], def.fit[0] / (r.width / r.height)) * (def.scan ? 1.06 : 1.12) * (1 + 2 * b), ox: 0, oy: 0,
          };
          E.stage(R, camera(c, R.width / R.height));
          if (def.disc) E.drawDisc(r.left + r.width / 2, r.top + r.height / 2, Math.min(r.width * 0.5, r.height * 0.36), def.disc[0], def.disc[1]);
          def.draw(mesh, 1, -angle);
        },
      });
    });
  };
})();

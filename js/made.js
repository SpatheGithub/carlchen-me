/* Carl Chen. Other things I've made, under the prototypes.
   The list of pictures is a plain grid until this runs. Then the prints stand up as boards in a row that runs back to
   the right, the next one tucked behind the last. Nothing moves by itself: point at a board (tap on a phone) and it
   swings round to face you, while the others slide along the row to give it room. It stays a grid in the text editor
   (index.html?edit), where the captions are there to be changed.
   The look is in css/site.css under "other things"; add or remove a picture in index.html and the row refits. */

(() => {
  'use strict';

  const root = document.querySelector('[data-made]');
  if (!root || /[?&]edit\b/.test(location.search)) return;
  if (!window.CSS || !CSS.supports('transform-style', 'preserve-3d')) return;
  const stage = root.querySelector('.made-stage'), list = root.querySelector('.made-prints');
  const boards = Array.from(list.children), figs = boards.map((b) => b.firstElementChild), n = boards.length;
  if (n < 2) return;

  const SHOW = 0.76;        // the share of a board that shows past the one in front of it
  const OPEN = 1;           // the same share for the board that has turned to face you: all of it
  const WIDEST = 340;       // px: a board is never wider than this
  const NARROWEST = 170;    // px: below this the row stops shrinking and slides sideways instead
  const QUICK = 12;         // how fast a board answers the pointer: at 12 it is nearly there in 0.4 s; higher is quicker
  const FIRM = 0.9;         // 1 settles with no overshoot at all; lower lets a board swing a hair past and come back
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const debug = /[?&]debug\b/.test(location.search);

  root.classList.add('stand');

  let picked = -1;          // the board that is turned to face you, or -1
  let slides = [];          // slides[j][i]: how far board i slides along the row while board j faces you
  let middle = [];          // middle[j]: where the middle of board j comes to rest then, measured from the start of the row

  /* Where each board is at this moment: slid x px along the row, and turned o of the way to facing you (0 to 1), with
     the speed of each. The boards are moved as if on springs, so one that is still on its way somewhere can be sent
     somewhere else and carries on smoothly; a fixed-length animation would stop and start again at every change. */
  const pose = boards.map(() => ({ x: 0, vx: 0, o: 0, vo: 0 }));
  const aim = (i) => ({ x: picked < 0 ? 0 : slides[picked][i], o: i === picked ? 1 : 0 });
  const put = (i, x, o) => { boards[i].style.setProperty('--dx', x.toFixed(2) + 'px'); boards[i].style.setProperty('--o', o.toFixed(4)); };
  const show = () => pose.forEach((p, i) => put(i, p.x, p.o));
  const settle = () => { pose.forEach((p, i) => { const a = aim(i); p.x = a.x; p.o = a.o; p.vx = p.vo = 0; }); show(); };
  const advance = (dt) => {                      /* move every board on by dt seconds; false once they have all arrived */
    const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps, k = QUICK * QUICK, c = 2 * FIRM * QUICK;
    let moving = false;
    pose.forEach((p, i) => {
      const a = aim(i);
      for (let s = 0; s < steps; s++) {
        p.vx += (k * (a.x - p.x) - c * p.vx) * h; p.x += p.vx * h;
        p.vo += (k * (a.o - p.o) - c * p.vo) * h; p.o += p.vo * h;
      }
      if (Math.abs(a.x - p.x) < 0.05 && Math.abs(p.vx) < 0.5 && Math.abs(a.o - p.o) < 0.0005 && Math.abs(p.vo) < 0.005) { p.x = a.x; p.o = a.o; p.vx = p.vo = 0; }
      else moving = true;
    });
    show();
    return moving;
  };
  let running = false, last = 0, manual = false;
  const frame = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (!manual && advance(dt)) requestAnimationFrame(frame); else running = false;
  };
  const go = () => {
    if (calm) { settle(); return; }
    if (running || manual) return;
    running = true; last = performance.now(); requestAnimationFrame(frame);
  };

  const pick = (i) => {
    if (i === picked) return;
    picked = i;
    go();
    if (i >= 0 && root.classList.contains('slide')) {     /* on a phone the row also moves so that this board sits in the middle */
      stage.scrollTo({ left: middle[i] - stage.clientWidth / 2, behavior: calm ? 'auto' : 'smooth' });
    }
  };

  /* Fitting the row. The perspective makes the far boards look wider and closer together, so the sizes cannot be
     worked out ahead: a width and the gaps are tried, the result is measured, and they are corrected, a few times over,
     until the row is as wide as the page allows and the same share of every board shows. */
  const boxes = () => figs.map((f) => f.getBoundingClientRect());
  const span = (r) => Math.max(r[0].right, r[n - 1].right) - Math.min(r[0].left, r[n - 1].left);
  const apply = (w, steps) => {
    root.style.setProperty('--w', w.toFixed(1) + 'px');
    steps.forEach((s, i) => boards[i].style.setProperty('--step', s.toFixed(1) + 'px'));
  };
  const even = (steps) => {
    const r = boxes();
    for (let i = 1; i < n; i++) steps[i - 1] = Math.max(8, steps[i - 1] + SHOW * r[i].width - (r[i].right - r[i - 1].right));
  };

  /* Opening the row. A board that faces you is wider than one seen at an angle, and all of it should show, so the
     others have to move over. The two ends of the row stay where they are and the boards between close up a little,
     each still showing the same share as the rest. Worked out the same way, by trying and measuring, once for each
     board that can be picked. */
  const plan = () => {
    const place = (d, j) => boards.forEach((b, i) => put(i, d[i], i === j ? 1 : 0));
    const none = new Array(n).fill(0);
    place(none, -1);
    const r0 = boxes(), from = r0[0].left, to = r0[n - 1].right, s0 = stage.getBoundingClientRect();
    place(none.map(() => 40), -1);     /* how far a board moves across the page for each px it slides along the row */
    const per = boxes().map((r, i) => (r.right - r0[i].right) / 40 || 1);
    middle = [];
    slides = boards.map((b, j) => {
      const d = none.slice();
      for (let k = 0; k < 5; k++) {
        place(d, j);
        const r = boxes();
        let rest = 0;
        for (let i = 1; i < n; i++) if (i !== j) rest += r[i].width;
        const share = (to - from - r[0].width - (j > 0 ? OPEN * r[j].width : 0)) / rest;
        let right = from + r[0].width;
        d[0] += (right - r[0].right) / per[0];
        for (let i = 1; i < n; i++) {
          right += (i === j ? OPEN : share) * r[i].width;
          d[i] += (right - r[i].right) / per[i];
        }
      }
      place(d, j);
      const q = figs[j].getBoundingClientRect();
      middle[j] = (q.left + q.right) / 2 - s0.left + stage.scrollLeft;
      return d;
    });
  };

  const fit = () => {
    picked = -1; settle();
    root.classList.remove('slide');
    const cs = getComputedStyle(stage);
    const room = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let w = room / 4.4, steps = new Array(n - 1).fill(w * SHOW * 0.87);
    for (let k = 0; k < 4; k++) {
      apply(w, steps); even(steps); apply(w, steps);
      const f = room / span(boxes());
      w *= f; steps = steps.map((s) => s * f);
    }
    if (w < NARROWEST) {                        /* too small to read: keep them a good size and let the row slide */
      root.classList.add('slide');
      w = Math.min(230, room * 0.68); steps = new Array(n - 1).fill(w * SHOW * 0.87);
      for (let k = 0; k < 3; k++) { apply(w, steps); even(steps); }
    } else if (w > WIDEST) { steps = steps.map((s) => s * WIDEST / w); w = WIDEST; }
    apply(w, steps);
    /* the perspective pulls the row to one side: put it back in the middle of the page */
    list.style.translate = '';
    if (!root.classList.contains('slide')) {
      const s = stage.getBoundingClientRect(), r = boxes();
      const off = (s.left + s.right) / 2 - (Math.min(r[0].left, r[n - 1].left) + Math.max(r[0].right, r[n - 1].right)) / 2;
      list.style.translate = 'calc(-50% + ' + off.toFixed(1) + 'px) 0';
    }
    plan();
    settle();
  };

  /* which board is under a point, as they stand at this moment: the first one, counting from the near end, whose right
     edge the point has not passed, because each board hides the left of the next. Read from where the boards really
     are, so it stays true while they are moving and after the row has been slid sideways. */
  const at = (x, y) => {
    for (let i = 0; i < n; i++) {
      const r = figs[i].getBoundingClientRect();
      if (i === 0 && x < r.left) return -1;
      if (x <= r.right) return (y >= r.top - 6 && y <= r.bottom + 6) ? i : -1;
    }
    return -1;
  };

  let touch = false;
  stage.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; });
  stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pick(at(e.clientX, e.clientY)); });
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') pick(-1); });
  /* a finger has no hover: a tap turns a board, and a tap on it again, or anywhere else, turns it back */
  document.addEventListener('click', (e) => {
    if (!touch) return;
    const i = stage.contains(e.target) ? at(e.clientX, e.clientY) : -1;
    pick(i === picked ? -1 : i);
  });

  let rs = 0;
  addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(fit, 120); });
  fit();

  /* index.html?debug: turn a board by hand and step the motion, for testing in a tab that is not in front.
     hold(true) stops the boards moving by themselves; step(ms) then moves them on by that much; settle() ends the motion. */
  if (debug) {
    window.__made = {
      pick, at, fit, settle,
      hold: (on) => { manual = !!on; if (!manual) go(); },
      step: (ms) => advance(ms / 1000),
      get state() { return { picked, slides, middle, pose: pose.map((p) => ({ x: +p.x.toFixed(1), o: +p.o.toFixed(3) })), slide: root.classList.contains('slide'), w: root.style.getPropertyValue('--w'), steps: boards.map((b) => b.style.getPropertyValue('--step')) }; },
    };
  }
})();

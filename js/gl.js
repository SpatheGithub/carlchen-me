/* Carl Chen, portfolio. The print engine: raw WebGL2, no libraries.

   Everything 3D on the page is drawn the way a two-colour print is made. Each object is first
   rendered as amounts of ink into an off-screen sheet (apricot, periwinkle, a dotted shade and
   line work), with its depth. One last pass turns the shade into halftone dots, finds the outlines
   from the depth, nudges the colour plates out of register by a pixel and multiplies the inks
   together. The canvas itself is multiplied onto the page, so the drawing overprints the paper. */

window.CC = window.CC || {};

(() => {
  'use strict';

  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

  /* ---------------------------------------------------------------- maths (column-major 4x4, z is up) */

  const mat = {
    ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b, o = new Float32Array(16)) {
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return o;
    },
    translate: (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
    scale: (x, y = x, z = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]),
    rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
    /* product of any number of matrices, left to right */
    chain(...ms) { let o = ms[0]; for (let i = 1; i < ms.length; i++) o = mat.mul(o, ms[i]); return o; },
    invert(m) {
      const o = new Float32Array(16);
      const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
      const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
      const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
      const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return mat.ident();
      det = 1 / det;
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    },
    point(m, p) {
      const x = p[0], y = p[1], z = p[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w];
    },
  };

  /* An orbit camera. yaw 0 looks from the front (the typist's side); pitch is the angle above the desk, a quarter turn
     being straight down. "span" is how many millimetres fit top to bottom at the target, so a long lens (small fov)
     and a short one frame the same thing: the plan view is simply the same camera with a very long lens. */
  function camera(c, aspect) {
    const fov = c.fov * Math.PI / 180;
    const dist = c.span / (2 * Math.tan(fov / 2));
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const eye = [c.tx + dist * sy * cp, c.ty - dist * cy * cp, c.tz + dist * sp];
    const r = [cy, sy, 0], f = [-sy * cp, cy * cp, -sp];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const view = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
    const R = c.radius || 420;
    const near = Math.max(dist - R, dist * 0.04), far = dist + R;
    const t = 1 / Math.tan(fov / 2);
    const proj = new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, -(c.ox || 0), -(c.oy || 0), (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    const vp = mat.mul(proj, view);
    return { vp, inv: null, eye, dist, near, far, right: r, up: u, forward: f, pxPerMm: 0, span: c.span, get inverse() { return this.inv || (this.inv = mat.invert(vp)); } };
  }

  /* ---------------------------------------------------------------- shaders */

  const VIS = `
    uniform float u_vis;
    uniform float u_dpr;
    void screenDoor() {
      if (u_vis < 0.995) {
        vec2 g = fract(gl_FragCoord.xy / (3.4 * u_dpr) + vec2(0.25)) - 0.5;
        if (length(g) * 1.42 > u_vis) discard;
      }
    }`;

  /* A section plane, as in CAD: everything on its far side is cut away. */
  const CUT = `
    uniform vec4 u_wipe;
    void cut(vec3 w) { if (dot(u_wipe.xyz, w) + u_wipe.w > 0.0) discard; }`;

  const TONE = `
    uniform vec3 u_light;
    uniform vec3 u_tone;
    float toneOf(vec3 n) {
      float l = dot(n, u_light);
      float e = fwidth(l) * 0.8 + 0.004;
      float s = mix(u_tone.z, u_tone.y, smoothstep(0.12 - e, 0.12 + e, l));
      return mix(s, u_tone.x, smoothstep(0.58 - e, 0.58 + e, l));
    }`;

  const MESH_VS = `#version 300 es
    layout(location=0) in vec3 a_pos;
    layout(location=1) in vec3 a_nrm;
    layout(location=2) in float a_extra;
    uniform mat4 u_vp, u_model;
    uniform vec3 u_center, u_half;
    out vec3 v_world; out vec3 v_nrm; out float v_extra;
    void main() {
      vec4 w = u_model * vec4(u_center + a_pos * u_half, 1.0);
      v_world = w.xyz; v_nrm = mat3(u_model) * a_nrm; v_extra = a_extra;
      gl_Position = u_vp * w;
    }`;

  const MESH_FS = `#version 300 es
    precision highp float;
    in vec3 v_world; in vec3 v_nrm; in float v_extra;
    uniform vec4 u_tint;      /* apricot, periwinkle, how strongly the shade prints, spare */
    uniform float u_flat;
    ${VIS} ${TONE} ${CUT}
    out vec4 o;
    void main() {
      cut(v_world);
      screenDoor();
      vec3 n = u_flat > 0.5 ? normalize(cross(dFdx(v_world), dFdy(v_world))) : normalize(v_nrm) * (gl_FrontFacing ? 1.0 : -1.0);
      o = vec4(u_tint.r, u_tint.g, toneOf(n) * u_tint.b, 0.0);
    }`;

  /* The keys are one merged mesh. Each vertex knows which key it belongs to and looks up that key's travel
     (how far it is pressed, how far it has been lifted off the board) in a tiny float texture. */
  const KEY_COMMON = `
    uniform sampler2D u_keys;
    uniform vec4 u_lift;          /* cap lift mm, switch lift mm, press depth mm, spare */
    float g_scale = 1.0;
    vec3 keyMove(vec3 p, vec4 key) {
      int id = int(key.z + 0.5);
      vec4 k = texelFetch(u_keys, ivec2(id, 0), 0);
      float kind = key.w;
      bool cap = kind < 2.5, housing = kind > 2.5 && kind < 3.5, stem = kind > 3.5;
      /* a cap that has not arrived yet is drawn at no size at all */
      g_scale = cap ? texelFetch(u_keys, ivec2(id + 128, 0), 0).r : 1.0;
      p.xy = key.xy + (p.xy - key.xy) * g_scale;
      if (cap || stem) p.z -= k.r * u_lift.z;
      p.z += cap ? k.g * u_lift.x : k.b * u_lift.y;
      return p;
    }`;

  const KEY_VS = `#version 300 es
    layout(location=0) in vec3 a_pos;
    layout(location=1) in vec4 a_key;
    layout(location=2) in vec2 a_uv;
    uniform mat4 u_vp;
    ${KEY_COMMON}
    out vec3 v_world; out vec2 v_uv; out float v_kind; out float v_glow; flat out vec2 v_cell;
    void main() {
      vec3 p = keyMove(a_pos, a_key);
      v_world = p; v_uv = a_uv; v_kind = a_key.w;
      v_cell = vec2(mod(a_key.z, 8.0), floor(a_key.z / 8.0));
      v_glow = texelFetch(u_keys, ivec2(int(a_key.z + 0.5), 0), 0).a;
      gl_Position = u_vp * vec4(p, 1.0);
    }`;

  const KEY_FS = `#version 300 es
    precision highp float;
    in vec3 v_world; in vec2 v_uv; in float v_kind; in float v_glow; flat in vec2 v_cell;
    uniform sampler2D u_legends;
    uniform vec4 u_pal[6];        /* per kind: apricot, periwinkle, shade strength, legend strength */
    uniform vec2 u_part;          /* how visible the caps are, how visible the switches are */
    uniform float u_dpr;
    ${TONE} ${CUT}
    out vec4 o;
    void main() {
      cut(v_world);
      float vis = v_kind < 2.5 ? u_part.x : u_part.y;
      if (vis < 0.995) {
        vec2 g = fract(gl_FragCoord.xy / (3.4 * u_dpr) + vec2(0.25)) - 0.5;
        if (length(g) * 1.42 > vis) discard;
      }
      vec4 pal = u_pal[int(v_kind + 0.5)];
      vec3 n = normalize(cross(dFdx(v_world), dFdy(v_world)));
      /* each key has its own cell of the legend sheet; a wide key must not read its neighbour's */
      float inside = step(0.0, v_uv.x) * step(v_uv.x, 1.0) * step(0.0, v_uv.y) * step(v_uv.y, 1.0);
      float leg = texture(u_legends, (v_cell + clamp(v_uv, 0.0, 1.0)) / vec2(8.0, 9.0)).r * pal.a * inside;
      /* a pressed or hovered key takes a little more ink */
      o = vec4(min(1.0, pal.r + v_glow * 0.5), pal.g, min(1.0, toneOf(n) * pal.b + v_glow * 0.35), leg * vis);
    }`;

  const EDGE_VS = (keys) => `#version 300 es
    layout(location=3) in vec2 a_corner;
    layout(location=4) in vec3 a_p0;
    layout(location=5) in vec3 a_p1;
    ${keys ? `layout(location=6) in vec4 a_key; ${KEY_COMMON}` : 'uniform mat4 u_model; uniform vec3 u_center, u_half;'}
    uniform mat4 u_vp;
    uniform vec2 u_res;
    uniform float u_width;
    uniform float u_bias;
    uniform vec4 u_wipe;
    out float v_side; out float v_along; out float v_cut; ${keys ? 'out float v_kind;' : ''}
    void main() {
      ${keys
        ? 'vec4 w0 = vec4(keyMove(a_p0, a_key), 1.0), w1 = vec4(keyMove(a_p1, a_key), 1.0); v_kind = a_key.w;'
        : 'vec4 w0 = u_model * vec4(u_center + a_p0 * u_half, 1.0), w1 = u_model * vec4(u_center + a_p1 * u_half, 1.0);'}
      vec4 c0 = u_vp * w0, c1 = u_vp * w1;
      vec2 s0 = c0.xy / c0.w * u_res * 0.5, s1 = c1.xy / c1.w * u_res * 0.5;
      vec2 d = s1 - s0; float len = length(d);
      d = len > 1e-4 ? d / len : vec2(1.0, 0.0);
      float hw = u_width * 0.5 + 1.0;
      vec4 c = mix(c0, c1, a_corner.x);
      vec2 off = vec2(-d.y, d.x) * a_corner.y * hw + d * (a_corner.x * 2.0 - 1.0) * u_width * 0.5;
      c.xy += off / (u_res * 0.5) * c.w;
      c.z -= u_bias * c.w;
      gl_Position = ${keys ? 'g_scale < 0.05 ? vec4(2.0, 2.0, 2.0, 1.0) : c' : 'c'};
      v_side = a_corner.y * hw; v_along = a_corner.x * len;
      v_cut = mix(dot(u_wipe.xyz, w0.xyz), dot(u_wipe.xyz, w1.xyz), a_corner.x) + u_wipe.w;
    }`;

  const EDGE_FS = (keys) => `#version 300 es
    precision highp float;
    in float v_side; in float v_along; in float v_cut; ${keys ? 'in float v_kind; uniform vec2 u_part;' : ''}
    uniform float u_width, u_ink, u_dash;
    out vec4 o;
    void main() {
      if (v_cut > 0.0) discard;
      float a = 1.0 - smoothstep(u_width * 0.5 - 0.6, u_width * 0.5 + 0.6, abs(v_side));
      if (u_dash > 0.0) a *= step(0.45, fract(v_along / u_dash));
      ${keys ? 'a *= v_kind < 2.5 ? u_part.x : u_part.y;' : ''}
      o = vec4(0.0, 0.0, 0.0, a * u_ink);
    }`;

  /* A soft shape on the desk: the shadow. */
  const BLOB_VS = `#version 300 es
    layout(location=0) in vec2 a_q;
    uniform mat4 u_vp;
    uniform vec4 u_box;           /* centre x, y, half x, half y */
    uniform vec2 u_z;             /* height of the plane, feather mm */
    out vec2 v_p;
    void main() {
      vec2 p = a_q * (u_box.zw + u_z.y * 1.6);
      v_p = p;
      gl_Position = u_vp * vec4(u_box.xy + p, u_z.x, 1.0);
    }`;

  const BLOB_FS = `#version 300 es
    precision highp float;
    in vec2 v_p;
    uniform vec4 u_box; uniform vec2 u_z; uniform vec2 u_round;   /* corner radius, strength */
    out vec4 o;
    void main() {
      vec2 q = abs(v_p) - (u_box.zw - u_round.x);
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_round.x;
      float a = 1.0 - smoothstep(-u_z.y * 0.35, u_z.y, d);
      o = vec4(0.0, 0.0, a * a * u_round.y, 0.0);
    }`;

  /* A scan, drawn from the points the scanner captured. Each point is first a small disc, which gives the object its
     body and its depth. Then some of the points print again as ink dots, more of them where the object is darker.
     The file lists the points in an order that keeps any first share of them evenly spread, so the dots never clump. */
  const SCAN_VS = `#version 300 es
    layout(location=0) in vec4 a_pos;       /* w: the point's place in that order, 0 to 1 */
    layout(location=1) in vec3 a_nrm;
    layout(location=2) in float a_extra;    /* how light the scanner saw it */
    uniform mat4 u_vp, u_model;
    uniform vec3 u_center, u_half, u_light, u_eye;
    uniform vec4 u_dot;                     /* disc px, dot px, distance to the target, 1 when printing the dots */
    uniform vec4 u_ink;                     /* darkest level, lightest level, share of the points at full dark, contrast */
    uniform float u_bias;
    out float v_lum;
    void main() {
      vec4 w = u_model * vec4(u_center + a_pos.xyz * u_half, 1.0);
      gl_Position = u_vp * w;
      float near = u_dot.z / gl_Position.w;
      v_lum = clamp((a_extra - u_ink.x) / (u_ink.y - u_ink.x), 0.0, 1.0);
      if (u_dot.w < 0.5) { gl_PointSize = max(1.5, u_dot.x * near); return; }
      vec3 n = normalize(mat3(u_model) * a_nrm);
      vec3 v = normalize(u_eye - w.xyz);
      float facing = dot(n, v);
      float lit = clamp(dot(n, u_light) * 0.5 + 0.5, 0.0, 1.0);
      float dark = 1.0 - lit * (0.42 + 0.58 * v_lum);
      dark = clamp(dark + pow(1.0 - abs(facing), 3.0) * 0.5, 0.0, 1.0);
      float want = pow(dark, u_ink.w) * u_ink.z;
      float s = clamp((want - a_pos.w) / 0.02 + 0.5, 0.0, 1.0);
      gl_PointSize = u_dot.y * near * s;
      gl_Position.z -= u_bias * gl_Position.w;
      if (s < 0.25 || facing < -0.2) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`;

  const SCAN_FS = `#version 300 es
    precision highp float;
    in float v_lum;
    uniform vec4 u_tint;                    /* apricot, periwinkle, dotted shade, ink of a dot */
    uniform vec4 u_dot;
    ${VIS}
    out vec4 o;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float r = dot(c, c);
      if (r > 0.25) discard;
      screenDoor();
      o = u_dot.w < 0.5 ? vec4(u_tint.r, u_tint.g, u_tint.b * (1.0 - v_lum), 0.0)
                        : vec4(0.0, 0.0, 0.0, u_tint.a * (1.0 - smoothstep(0.14, 0.25, r)));
    }`;

  /* A flat disc of colour, printed before anything else. Whatever is drawn afterwards knocks it out. */
  const DISC_FS = `#version 300 es
    precision highp float;
    uniform vec3 u_disc;          /* centre and radius, in sheet pixels */
    uniform vec2 u_amt;           /* apricot, periwinkle */
    out vec4 o;
    void main() {
      float a = 1.0 - smoothstep(-0.8, 0.8, length(gl_FragCoord.xy - u_disc.xy) - u_disc.z);
      if (a <= 0.0) discard;
      o = vec4(u_amt * a, 0.0, 0.0);
    }`;

  const POST_VS = `#version 300 es
    out vec2 v_uv;
    void main() {
      vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
      v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    }`;

  const POST_FS = `#version 300 es
    precision highp float;
    in vec2 v_uv;
    uniform sampler2D u_ink, u_depth;
    uniform vec2 u_px;            /* one pixel in texture units */
    uniform float u_dpr;
    uniform vec3 u_apricot, u_peri, u_shade, u_line;
    uniform vec2 u_slip;          /* how far the colour plates sit out of register, px */
    out vec4 o;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float dots(vec2 fc, float amt, float cell, float ang) {
      float c = cos(ang), s = sin(ang);
      vec2 g = fract(mat2(c, -s, s, c) * fc / cell) - 0.5;
      float r = sqrt(clamp(amt, 0.0, 1.0)) * 0.74;
      float aa = 0.8 / cell;
      return (1.0 - smoothstep(r - aa, r + aa, length(g))) * step(0.012, amt);
    }
    void main() {
      vec4 ink = texture(u_ink, v_uv);
      vec2 plate = texture(u_ink, v_uv + u_slip * u_px).rg;
      /* outline: wherever something nearer stands just beside this pixel */
      float d0 = texture(u_depth, v_uv).r;
      float w = 1.15 * u_dpr, m = 0.0;
      for (int i = 0; i < 4; i++) {
        vec2 dir = i == 0 ? vec2(1, 0) : i == 1 ? vec2(0, 1) : i == 2 ? vec2(0.707, 0.707) : vec2(0.707, -0.707);
        float a = texture(u_depth, v_uv + dir * w * u_px).r, b = texture(u_depth, v_uv - dir * w * u_px).r;
        m = max(m, 2.0 * d0 - a - b);
      }
      float outline = smoothstep(0.010, 0.022, m);
      float line = max(ink.a, outline);
      vec2 fc = gl_FragCoord.xy;
      float grain = 0.90 + 0.14 * noise(fc / (2.2 * u_dpr)) - 0.06 * noise(fc / (11.0 * u_dpr));
      float tone = dots(fc, ink.b, 4.6 * u_dpr, 0.52);
      vec3 col = vec3(1.0);
      col *= mix(vec3(1.0), u_apricot, clamp(plate.r * grain, 0.0, 1.0));
      col *= mix(vec3(1.0), u_peri, clamp(plate.g * grain, 0.0, 1.0));
      col *= mix(vec3(1.0), u_shade, tone * 0.92);
      col *= mix(vec3(1.0), u_line, line);
      o = vec4(col, 1.0);
    }`;

  /* ---------------------------------------------------------------- engine */

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    function program(vs, fs) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const U = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, ''); U[name] = gl.getUniformLocation(p, name); }
      return { p, U };
    }

    const P = {
      mesh: program(MESH_VS, MESH_FS),
      key: program(KEY_VS, KEY_FS),
      edge: program(EDGE_VS(false), EDGE_FS(false)),
      keyEdge: program(EDGE_VS(true), EDGE_FS(true)),
      blob: program(BLOB_VS, BLOB_FS),
      scan: program(SCAN_VS, SCAN_FS),
      post: program(POST_VS, POST_FS),
      disc: program(POST_VS, DISC_FS),
    };

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const square = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const blobVao = gl.createVertexArray();
    gl.bindVertexArray(blobVao);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const sheet = { fbo: gl.createFramebuffer(), ink: gl.createTexture(), depth: gl.createTexture(), w: 0, h: 0 };
    const state = { dpr: 1, W: 1, H: 1, light: normalize([-0.55, -0.18, 0.82]), cam: null, rect: null, res: [1, 1] };

    function normalize(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

    function resize(cssW, cssH, dpr) {
      const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr));
      state.dpr = dpr; state.W = cssW; state.H = cssH;
      if (w === sheet.w && h === sheet.h) return false;
      canvas.width = w; canvas.height = h; sheet.w = w; sheet.h = h;
      gl.bindTexture(gl.TEXTURE_2D, sheet.ink);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, sheet.depth);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet.ink, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sheet.depth, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    }

    /* ---- geometry on the card */

    function parse(buf) {
      const dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x314d4343) throw new Error('not a mesh file');
      const n = dv.getUint32(4, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
      const base = 8 + n;
      const parts = {};
      for (const p of head.parts) {
        const part = Object.assign({}, p, { count: p.i[1], verts: p.v[1], edges: p.e[1], type: p.u32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT });
        part.vao = gl.createVertexArray();
        gl.bindVertexArray(part.vao);
        const vb = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, base + p.v[0], p.v[1] * 12), gl.STATIC_DRAW);
        /* the fourth number of a position is spare in a mesh; in a scan it is the point's place in its order */
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, true, 12, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 12, 8);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, true, 12, 11);
        if (p.i[1]) {
          const ib = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf, base + p.i[0], p.i[1] * (p.u32 ? 4 : 2)), gl.STATIC_DRAW);
        }
        if (p.e[1]) {
          part.evao = gl.createVertexArray();
          gl.bindVertexArray(part.evao);
          gl.bindBuffer(gl.ARRAY_BUFFER, quad);
          gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
          const eb = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, eb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, base + p.e[0], p.e[1] * 16), gl.STATIC_DRAW);
          gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.SHORT, true, 16, 0); gl.vertexAttribDivisor(4, 1);
          gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.SHORT, true, 16, 8); gl.vertexAttribDivisor(5, 1);
        }
        gl.bindVertexArray(null);
        parts[p.name] = part;
      }
      return { center: head.center, half: head.half, parts, list: head.parts.map((p) => parts[p.name]), meta: head.meta || {} };
    }

    async function load(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(url + ' ' + res.status);
      return parse(await res.arrayBuffer());
    }

    /* a mesh built in script: positions, a vec4 per vertex saying which key, legend coordinates, and its edges */
    function keyMesh(g) {
      const m = { count: g.idx.length, edges: g.e0.length / 3 };
      m.vao = gl.createVertexArray();
      gl.bindVertexArray(m.vao);
      const put = (loc, data, size) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); return b; };
      put(0, g.pos, 3); put(1, g.key, 4); put(2, g.uv, 2);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
      m.evao = gl.createVertexArray();
      gl.bindVertexArray(m.evao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
      put(4, g.e0, 3); gl.vertexAttribDivisor(4, 1);
      put(5, g.e1, 3); gl.vertexAttribDivisor(5, 1);
      put(6, g.ek, 4); gl.vertexAttribDivisor(6, 1);
      gl.bindVertexArray(null);
      return m;
    }

    function dataTexture(width) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, 1, 0, gl.RGBA, gl.FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { t, width, set(arr) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, 1, gl.RGBA, gl.FLOAT, arr); } };
    }

    function imageTexture() {
      const t = gl.createTexture();
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
      return {
        t,
        set(source) {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        },
      };
    }

    /* ---- a frame */

    function begin() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.fbo);
      gl.viewport(0, 0, sheet.w, sheet.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true); gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
    }

    /* Point the next draws at one rectangle of the page (CSS pixels, as getBoundingClientRect gives them). */
    function stage(rect, cam) {
      const d = state.dpr;
      const x = Math.round(rect.left * d), y = Math.round((state.H - rect.bottom) * d), w = Math.round(rect.width * d), h = Math.round(rect.height * d);
      gl.viewport(x, y, w, h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.max(0, x), Math.max(0, y), Math.max(0, Math.min(sheet.w, x + w) - Math.max(0, x)), Math.max(0, Math.min(sheet.h, y + h) - Math.max(0, y)));
      state.cam = cam; state.rect = rect; state.res = [w, h];
    }

    function common(prog, o) {
      gl.useProgram(prog.p);
      const U = prog.U;
      gl.uniformMatrix4fv(U.u_vp, false, state.cam.vp);
      if (U.u_light) gl.uniform3fv(U.u_light, state.light);
      if (U.u_tone) gl.uniform3fv(U.u_tone, o.tone || [0.0, 0.3, 0.62]);
      if (U.u_dpr) gl.uniform1f(U.u_dpr, state.dpr);
      if (U.u_vis) gl.uniform1f(U.u_vis, o.vis === undefined ? 1 : o.vis);
      if (U.u_wipe) gl.uniform4fv(U.u_wipe, o.wipe || NOWIPE);
      return U;
    }

    function fills() {
      gl.colorMask(true, true, true, true); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1.5);
      gl.depthFunc(gl.LEQUAL);
    }

    function lines(hidden) {
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(false, false, false, true); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthFunc(hidden ? gl.GREATER : gl.LEQUAL);
    }

    /* o: model, tint [apricot, periwinkle, shade], vis, flat, line (ink 0..1), width, hidden (ink of the dashed hidden lines) */
    function drawMesh(mesh, part, o = {}) {
      const vis = o.vis === undefined ? 1 : o.vis;
      if (vis <= 0.01 || !part) return;
      const model = o.model || IDENT;
      if (part.count && !o.linesOnly) {
        fills();
        const U = common(P.mesh, o);
        gl.uniformMatrix4fv(U.u_model, false, model);
        gl.uniform3fv(U.u_center, mesh.center); gl.uniform3fv(U.u_half, mesh.half);
        const t = o.tint || [0.5, 0, 1];
        gl.uniform4f(U.u_tint, t[0], t[1], t[2] === undefined ? 1 : t[2], 0);
        gl.uniform1f(U.u_flat, o.flat === false ? 0 : 1);
        gl.bindVertexArray(part.vao);
        gl.drawElements(gl.TRIANGLES, part.count, part.type, 0);
      }
      const ink = (o.line === undefined ? 1 : o.line) * vis;
      if (part.edges && ink > 0.01) {
        const U = common(P.edge, o);
        gl.uniformMatrix4fv(U.u_model, false, model);
        gl.uniform3fv(U.u_center, mesh.center); gl.uniform3fv(U.u_half, mesh.half);
        gl.uniform2f(U.u_res, state.res[0], state.res[1]);
        const width = (o.width || 1.15) * state.dpr;
        gl.uniform1f(U.u_width, width);
        gl.bindVertexArray(part.evao);
        if (o.hidden) {
          lines(true);
          gl.uniform1f(U.u_ink, o.hidden * vis); gl.uniform1f(U.u_dash, 7 * state.dpr); gl.uniform1f(U.u_bias, -0.0006);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, part.edges);
        }
        lines(false);
        gl.uniform1f(U.u_ink, ink); gl.uniform1f(U.u_dash, 0); gl.uniform1f(U.u_bias, 0.0005);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, part.edges);
      }
      gl.bindVertexArray(null);
    }

    /* o: model, scale (the model's own), wash [apricot, periwinkle], most (share of the points that print at full dark),
       contrast, ink (how black a dot is), vis */
    function drawScan(mesh, part, o = {}) {
      const vis = o.vis === undefined ? 1 : o.vis;
      if (vis <= 0.01 || !part) return;
      const U = common(P.scan, o);
      const cam = state.cam, d = state.dpr, k = o.scale || 1;
      const gap = (part.spacing || 1) * k * state.rect.height / cam.span;   /* page pixels between neighbouring points */
      /* a dot never prints smaller than this; on a small screen fewer of the points print instead */
      const dot = Math.max(o.dot || 1.5, gap * 1.2);
      const share = Math.min(1, Math.pow(gap * 1.2 / dot, 2));
      gl.uniformMatrix4fv(U.u_model, false, o.model || IDENT);
      gl.uniform3fv(U.u_center, mesh.center); gl.uniform3fv(U.u_half, mesh.half);
      gl.uniform3fv(U.u_eye, cam.eye);
      const lv = part.levels || [0.05, 0.6];
      gl.uniform4f(U.u_ink, lv[0], lv[1], share * (o.most === undefined ? 0.8 : o.most), o.contrast || 1.5);
      const w = o.wash || [0.3, 0];
      gl.uniform4f(U.u_tint, w[0], w[1], o.shade || 0, (o.ink === undefined ? 1 : o.ink) * vis);
      gl.bindVertexArray(part.vao);
      fills();
      gl.uniform4f(U.u_dot, Math.max(3, gap * 2.7) * d, dot * d, cam.dist, 0);
      gl.uniform1f(U.u_bias, 0);
      gl.drawArrays(gl.POINTS, 0, part.verts);
      /* the dots sit a few millimetres proud of the body, so the discs around a point never hide its dot */
      lines(false);
      gl.uniform4f(U.u_dot, Math.max(3, gap * 2.7) * d, dot * d, cam.dist, 1);
      gl.uniform1f(U.u_bias, (o.proud || 4) * k * 2 * cam.far * cam.near / ((cam.far - cam.near) * cam.dist * cam.dist));
      gl.drawArrays(gl.POINTS, 0, part.verts);
      gl.bindVertexArray(null);
    }

    /* o: keys (data texture), legends, pal (6 x vec4), caps, switches (visibility), lift [caps, switches, press], line */
    function drawKeys(m, o) {
      const caps = o.caps === undefined ? 1 : o.caps, sw = o.switches === undefined ? 1 : o.switches;
      if (caps <= 0.01 && sw <= 0.01) return;
      fills();
      let U = common(P.key, o);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.keys.t); gl.uniform1i(U.u_keys, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, o.legends.t); gl.uniform1i(U.u_legends, 1);
      gl.uniform4fv(U.u_pal, o.pal);
      gl.uniform2f(U.u_part, caps, sw);
      gl.uniform4f(U.u_lift, o.lift[0], o.lift[1], o.lift[2], 0);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
      const ink = o.line === undefined ? 1 : o.line;
      if (ink > 0.01) {
        lines(false);
        U = common(P.keyEdge, o);
        gl.uniform1i(U.u_keys, 0);
        gl.uniform4f(U.u_lift, o.lift[0], o.lift[1], o.lift[2], 0);
        gl.uniform2f(U.u_part, caps, sw);
        gl.uniform2f(U.u_res, state.res[0], state.res[1]);
        gl.uniform1f(U.u_width, (o.width || 1.0) * state.dpr); gl.uniform1f(U.u_ink, ink); gl.uniform1f(U.u_dash, 0); gl.uniform1f(U.u_bias, 0.0005);
        gl.bindVertexArray(m.evao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.edges);
      }
      gl.bindVertexArray(null);
    }

    /* a soft shadow on the plane z: box [cx, cy, hx, hy], corner radius, feather, strength */
    function drawShadow(box, z, radius, feather, strength) {
      if (strength <= 0.005) return;
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(false, false, true, false); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthFunc(gl.LEQUAL);
      const U = common(P.blob, {});
      gl.uniform4fv(U.u_box, box); gl.uniform2f(U.u_z, z, feather); gl.uniform2f(U.u_round, radius, strength);
      gl.bindVertexArray(blobVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, square); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
    }

    /* centre and radius in page pixels */
    function drawDisc(cx, cy, r, apricot, peri = 0) {
      if (r < 1 || apricot + peri <= 0.004) return;
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.colorMask(true, true, false, false); gl.depthMask(false);
      const U = P.disc.U;
      gl.useProgram(P.disc.p);
      gl.uniform3f(U.u_disc, cx * state.dpr, (state.H - cy) * state.dpr, r * state.dpr);
      gl.uniform2f(U.u_amt, apricot, peri);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
    }

    const INKS = { apricot: [1.0, 0.698, 0.49], peri: [0.725, 0.714, 0.949], shade: [0.949, 0.42, 0.24], line: [0.165, 0.149, 0.275] };

    function end() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, sheet.w, sheet.h);
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
      const U = P.post.U;
      gl.useProgram(P.post.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sheet.ink); gl.uniform1i(U.u_ink, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sheet.depth); gl.uniform1i(U.u_depth, 1);
      gl.uniform2f(U.u_px, 1 / sheet.w, 1 / sheet.h);
      gl.uniform1f(U.u_dpr, state.dpr);
      gl.uniform3fv(U.u_apricot, INKS.apricot); gl.uniform3fv(U.u_peri, INKS.peri); gl.uniform3fv(U.u_shade, INKS.shade); gl.uniform3fv(U.u_line, INKS.line);
      gl.uniform2f(U.u_slip, 1.3 * state.dpr, -0.9 * state.dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const IDENT = mat.ident(), NOWIPE = [0, 0, 0, -1];
    return { gl, state, resize, load, keyMesh, dataTexture, imageTexture, begin, stage, drawMesh, drawScan, drawKeys, drawShadow, drawDisc, end, INKS };
  }

  CC.mat = mat; CC.camera = camera; CC.createEngine = create; CC.clamp = clamp;
})();

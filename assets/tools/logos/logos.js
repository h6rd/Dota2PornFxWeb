(function () {
  'use strict';

  const BASE = 'assets/tools/logos/';
  const PAK = 3;
  const N = 512;
  const FORMAT = 'dxt5';
  const DIR = 'materials/models/props_teams/';

  const SIDE = {
    radiant: {
      label: 'Radiant',
      vmat: DIR + 'team_logo_radiant.vmat',
      color: DIR + 'team_logo_radiant_color_psd_75b68508.vtex',
      spec: DIR + 'team_logo_radiant_refl_tga_7a85b4e6.vtex',
      normal: DIR + 'team_logo_radiant_normal_psd_e4231e77.vtex',
      tint: DIR + 'team_logo_radiant_vmat_g_ttintmask_2a5a2fce.vtex',
      origNormal: true, rot: [90, 0, 90]
    },
    dire: {
      label: 'Dire',
      vmat: DIR + 'team_logo_dire.vmat',
      color: DIR + 'team_logo_dire_color_psd_c5a5de9d.vtex',
      spec: DIR + 'team_logo_dire_refl_tga_66db55d3.vtex',
      normal: DIR + 'team_logo_dire_normal_psd_5e1c0a77.vtex',
      tint: null,
      origNormal: false, rot: [90, 0, 0]
    }
  };
  const SIDES = ['radiant', 'dire'];
  const LABEL = { radiant: 'Radiant', dire: 'Dire' };
  const PREVIEW_URL = (s) => BASE + 'template/' + SIDE[s].color.split('/').pop().replace('.vtex', '.png');
  const AUX = [
    { re: /plate/i, color: 'logo_plate_round_00_color_psd_b196dd43.png' },
    { re: /wall|misc/i, normal: 'wall_miscdetails_normal_psd_bf68eeac.png', spec: 'wall_miscdetails_refl_psd_59f9b86f.png' }
  ];
  const isLogoMat = (n) => /team_?logo|^logo$/i.test(n);
  // Mask files are optional and are not shipped with the current template set.
  const MASK_URL = () => null;
  const MODEL_URL = (s) => BASE + 'template/' + s + '.glb';

  const newSide = () => ({
    img: null, name: '', zoom: 1, ox: 0, oy: 0, relief: 1, glow: 1, base: null, mask: null, maskCache: {}, model: null,
    comp: document.createElement('canvas'), data: null, tex: null, mesh: null
  });
  const S = { busy: false, cancel: false, resultBlob: null, sides: { radiant: newSide(), dire: newSide() } };

  let el = {};
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtBytes = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
  const yieldUI = () => new Promise((r) => setTimeout(r, 0));
  const used = (sd) => !!sd.img;
  const source = (sd) => sd.img || sd.base;
  const iw = (img) => img.naturalWidth || img.width;
  const ih = (img) => img.naturalHeight || img.height;

  function toast(msg) { if (window.t) msg = window.t(msg, msg); if (typeof window.showToast === 'function') window.showToast(msg); else console.warn(msg); }
  function setStatus(msg, kind) {
    const raw = msg || ''; if (el.status) el.status.dataset.i18nRaw = raw; if (msg && window.t) msg = window.t(msg, msg); el.status.textContent = msg || ''; el.status.className = 'upload-status bn-status' + (kind ? ' upload-status-' + kind : ''); }

  function loadImageUrl(url) {
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = url;
    });
  }
  async function loadModel(url) {
    try {
      const r = await fetch(url);
      if (!r.ok) return null;
      return parseGLB(await r.arrayBuffer());
    } catch (e) { console.warn('model', url, e); return null; }
  }
  async function loadOptionalAssets() {
    await Promise.all(SIDES.map(async (s) => {
      const sd = S.sides[s];
      if (!sd.base) sd.base = await loadImageUrl(PREVIEW_URL(s));
      if (!sd.mask) {
        const maskUrl = MASK_URL(s);
        if (maskUrl) sd.mask = await loadImageUrl(maskUrl);
      }
      if (!sd.model) sd.model = await loadModel(MODEL_URL(s));
    }));
  }

  function maskAlpha(sd, n) {
    if (!sd.mask) return null;
    if (sd.maskCache[n]) return sd.maskCache[n];
    const c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(sd.mask, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data, a = new Uint8Array(n * n);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] || d[i * 4];
    return (sd.maskCache[n] = a);
  }

  function compose(sd, canvas, n) {
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, n, n);
    const src = source(sd);
    if (!src) return null;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = n < N ? 'low' : 'high';
    if (sd.img) {
      const W = iw(src), H = ih(src), k = Math.max(n / W, n / H) * sd.zoom, w = W * k, h = H * k;
      ctx.drawImage(src, (n - w) / 2 * (1 - sd.ox), (n - h) / 2 * (1 - sd.oy), w, h);
    } else ctx.drawImage(src, 0, 0, n, n);
    const id = ctx.getImageData(0, 0, n, n), m = sd.img ? maskAlpha(sd, n) : null;
    if (m) for (let i = 0; i < m.length; i++) if (m[i] < id.data[i * 4 + 3]) id.data[i * 4 + 3] = m[i];
    ctx.putImageData(id, 0, 0);
    return id;
  }

  function bleed(d, w, h) {
    let filled = new Uint8Array(w * h), n = 0, sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] >= 8) { filled[i] = 1; n++; sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; }
    if (!n) return;
    for (let pass = 0; pass < 32; pass++) {
      const next = filled.slice(); let changed = false;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (filled[i]) continue;
        let r = 0, g = 0, b = 0, c = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (filled[j]) { r += d[j * 4]; g += d[j * 4 + 1]; b += d[j * 4 + 2]; c++; }
        }
        if (c) { d[i * 4] = r / c; d[i * 4 + 1] = g / c; d[i * 4 + 2] = b / c; next[i] = 1; changed = true; }
      }
      filled = next;
      if (!changed) break;
    }
    for (let i = 0; i < w * h; i++) if (!filled[i]) { d[i * 4] = sr / n; d[i * 4 + 1] = sg / n; d[i * 4 + 2] = sb / n; }
  }

  const CW = 960, CH = 720;
  const GL = { gl: null, prog: null, loc: null, yaw: 0, pitch: 0, light: [-0.5, 0.6], boxMesh: null, ok: true };

  const VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec2 aUv;
uniform mat4 uMVP; uniform mat4 uModel;
out vec3 vPos; out vec3 vN; out vec2 vUv;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vPos = w.xyz; vN = mat3(uModel) * aNrm; vUv = aUv;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;
  const FS = `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vN; in vec2 vUv;
uniform sampler2D uColor; uniform sampler2D uNormal; uniform sampler2D uSpec;
uniform vec3 uLight; uniform vec3 uCam;
out vec4 o;
void main() {
  vec4 c = texture(uColor, vUv);
  if (c.a < 0.7) discard;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos);
  vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
  vec3 p2 = cross(dp2, N), p1 = cross(N, dp1);
  vec3 T = p2 * du1.x + p1 * du2.x;
  vec3 B = -(p2 * du1.y + p1 * du2.y);
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  mat3 TBN = mat3(T * inv, B * inv, N);
  vec2 xy = texture(uNormal, vUv).rg * 2.0 - 1.0;
  vec3 nt = vec3(xy * 2.0, sqrt(max(0.0, 1.0 - dot(xy, xy))));
  vec3 n = normalize(TBN * nt);
  vec4 sp = texture(uSpec, vUv);
  vec3 L = normalize(uLight), V = normalize(uCam - vPos), H = normalize(L + V);
  float diff = max(dot(n, L), 0.0);
  float spec = pow(max(dot(n, H), 0.0), 40.0) * sp.r * 1.6;
  vec3 col = c.rgb * (0.32 + 0.85 * diff) + vec3(spec) + c.rgb * sp.b * 0.35;
  o = vec4(col, 1.0);
}`;

  const m4 = {
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
    trans(x, y, z) { const o = m4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    scale(k) { const o = m4.id(); o[0] = o[5] = o[10] = k; return o; },
    id() { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; },
    rotX(a) { const o = m4.id(), c = Math.cos(a), s = Math.sin(a); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
    rotY(a) { const o = m4.id(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
    rotZ(a) { const o = m4.id(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; }
  };

  function boxMesh() {
    const t = 0.07, h = 0.5, v = [], idx = [];
    const quad = (p, n, uv) => { const b = v.length / 8; p.forEach((q, i) => v.push(q[0], q[1], q[2], n[0], n[1], n[2], uv[i][0], uv[i][1])); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    quad([[-h, -h, t], [h, -h, t], [h, h, t], [-h, h, t]], [0, 0, 1], [[0, 1], [1, 1], [1, 0], [0, 0]]);
    const e = [[0.01, 0.5], [0.01, 0.5], [0.01, 0.5], [0.01, 0.5]];
    quad([[h, -h, -t], [h, -h, t], [-h, -h, t], [-h, -h, -t]], [0, -1, 0], e);
    quad([[-h, h, -t], [-h, h, t], [h, h, t], [h, h, -t]], [0, 1, 0], e);
    quad([[-h, -h, -t], [-h, -h, t], [-h, h, t], [-h, h, -t]], [-1, 0, 0], e);
    quad([[h, h, -t], [h, h, t], [h, -h, t], [h, -h, -t]], [1, 0, 0], e);
    return { prims: [{ verts: new Float32Array(v), idx: new Uint32Array(idx), mat: 'logo' }], center: [0, 0, 0], k: 1 };
  }

  function parseGLB(buf) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB');
    let off = 12, json = null, bin = null;
    while (off < buf.byteLength) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      const data = buf.slice(off + 8, off + 8 + len);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(data)); else if (type === 0x004E4942) bin = data;
      off += 8 + len;
    }
    const sizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
    const bdv = new DataView(bin);
    const read = (i) => {
      const a = json.accessors[i], bv = json.bufferViews[a.bufferView], nc = comps[a.type], cs = sizes[a.componentType];
      const stride = bv.byteStride || nc * cs, base = (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Float32Array(a.count * nc);
      for (let e = 0; e < a.count; e++) for (let c = 0; c < nc; c++) {
        const p = base + e * stride + c * cs;
        out[e * nc + c] = a.componentType === 5126 ? bdv.getFloat32(p, true) : a.componentType === 5123 ? bdv.getUint16(p, true)
          : a.componentType === 5125 ? bdv.getUint32(p, true) : a.componentType === 5121 ? bdv.getUint8(p) : a.componentType === 5122 ? bdv.getInt16(p, true) : bdv.getInt8(p);
      }
      return out;
    };
    const nodes = json.nodes || [], list = [];
    const local = (n) => {
      if (n.matrix) return Float32Array.from(n.matrix);
      const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
      return Float32Array.from([
        (1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0,
        2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
        2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0,
        t[0], t[1], t[2], 1]);
    };
    const walk = (i, parent) => {
      const n = nodes[i], M = m4.mul(parent, local(n));
      if (n.mesh != null) list.push([json.meshes[n.mesh], n.skin != null ? m4.id() : M]);
      (n.children || []).forEach(c => walk(c, M));
    };
    const children = new Set(nodes.flatMap(n => n.children || []));
    const roots = json.scenes ? json.scenes[json.scene || 0].nodes : nodes.map((_, i) => i).filter(i => !children.has(i));
    (roots || []).forEach(i => walk(i, m4.id()));
    if (!list.length) (json.meshes || []).forEach(m => list.push([m, m4.id()]));
    const prims = [], mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const [mesh, X] of list) for (const pr of mesh.primitives) {
      const v = [];
      if (pr.attributes.POSITION == null) continue;
      const pos = read(pr.attributes.POSITION), cnt = pos.length / 3;
      const uv = pr.attributes.TEXCOORD_0 != null ? read(pr.attributes.TEXCOORD_0) : new Float32Array(cnt * 2);
      const ind = pr.indices != null ? read(pr.indices) : Float32Array.from({ length: cnt }, (_, i) => i);
      let nrm = pr.attributes.NORMAL != null ? read(pr.attributes.NORMAL) : null;
      if (!nrm) {
        nrm = new Float32Array(cnt * 3);
        for (let t = 0; t < ind.length; t += 3) {
          const [a, b, c] = [ind[t], ind[t + 1], ind[t + 2]], P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
          const A = P(a), B = P(b), C = P(c), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
          const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          [a, b, c].forEach(i => { nrm[i * 3] += n[0]; nrm[i * 3 + 1] += n[1]; nrm[i * 3 + 2] += n[2]; });
        }
        for (let i = 0; i < cnt; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l; }
      }
      for (let i = 0; i < cnt; i++) {
        const p = [0, 1, 2].map(r => X[r] * pos[i * 3] + X[4 + r] * pos[i * 3 + 1] + X[8 + r] * pos[i * 3 + 2] + X[12 + r]);
        const q = [0, 1, 2].map(r => X[r] * nrm[i * 3] + X[4 + r] * nrm[i * 3 + 1] + X[8 + r] * nrm[i * 3 + 2]);
        const l = Math.hypot(q[0], q[1], q[2]) || 1;
        p.forEach((c, k) => { mn[k] = Math.min(mn[k], c); mx[k] = Math.max(mx[k], c); });
        v.push(p[0], p[1], p[2], q[0] / l, q[1] / l, q[2] / l, uv[i * 2], uv[i * 2 + 1]);
      }
      const mat = (json.materials && json.materials[pr.material] || {}).name || '';
      prims.push({ verts: new Float32Array(v), idx: Uint32Array.from(ind), mat });
    }
    if (!prims.length) throw new Error('empty model');
    console.info('GLB materials:', prims.map(p => p.mat));
    if (!prims.some(p => isLogoMat(p.mat))) prims.forEach(p => { p.mat = 'logo'; });
    const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
    return { prims, center: [0, 1, 2].map(k => (mn[k] + mx[k]) / 2), k: 1 / ext };
  }

  function initGL() {
    const gl = el.canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) { GL.ok = false; return false; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aNrm'); gl.bindAttribLocation(p, 2, 'aUv');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    GL.gl = gl; GL.prog = p;
    GL.loc = {};['uMVP', 'uModel', 'uColor', 'uNormal', 'uSpec', 'uLight', 'uCam'].forEach(n => GL.loc[n] = gl.getUniformLocation(p, n));
    GL.boxMesh = boxMesh();
    return true;
  }

  function upload(mesh) {
    const gl = GL.gl;
    const prims = mesh.prims.map((p) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, p.verts, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, count: p.idx.length, mat: p.mat };
    });
    return { prims, center: mesh.center, k: mesh.k };
  }

  const AUXTEX = [];
  let neutral = null;
  async function buildAux() {
    const gl = GL.gl; if (!gl || neutral) return;
    const px = (r, g, b) => makeTex(new Uint8Array([r, g, b, 255]), 1, 1);
    neutral = { color: px(120, 120, 120), normal: px(128, 128, 255), spec: px(40, 0, 0) };
    for (const a of AUX) {
      const tex = Object.assign({}, neutral);
      for (const key of ['color', 'normal', 'spec']) {
        const im = a[key] && await loadImageUrl(BASE + 'template/' + a[key]);
        if (!im) continue;
        const c = document.createElement('canvas'); c.width = iw(im); c.height = ih(im);
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let packed = false;
        if (key === 'normal') for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { packed = true; break; }
        for (let i = 0; i < d.length; i += 4) { if (packed) d[i] = d[i + 3]; if (key === 'spec') d[i + 2] = 0; d[i + 3] = 255; }
        tex[key] = makeTex(new Uint8Array(d.buffer), c.width, c.height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      }
      AUXTEX.push({ re: a.re, tex });
    }
  }

  function makeTex(rgba, w, h, old) {
    const gl = GL.gl, t = old || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }

  function refreshSide(side, n = N) {
    const sd = S.sides[side];
    if (!GL.gl || !source(sd)) { sd.tex = null; return; }
    const id = compose(sd, sd.comp, n);
    const spec = LogoMaps.makeSpec(id.data, n, { glow: sd.glow }), nm = LogoMaps.makeNormal(id.data, n, { relief: sd.relief });
    const nrm = new Uint8Array(n * n * 4), sp = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      nrm[i * 4] = nm.x[i]; nrm[i * 4 + 1] = nm.y[i]; nrm[i * 4 + 2] = 255; nrm[i * 4 + 3] = 255;
      sp[i * 4] = spec.refl[i]; sp[i * 4 + 2] = spec.bloom[i]; sp[i * 4 + 3] = 255;
    }
    const t = sd.tex || {};
    sd.tex = { color: makeTex(new Uint8Array(id.data.buffer), n, n, t.color), normal: makeTex(nrm, n, n, t.normal), spec: makeTex(sp, n, n, t.spec) };
  }

  function drawSide(side, vx, vw) {
    const gl = GL.gl, sd = S.sides[side];
    if (!sd.tex && !sd.model) return;
    if (!sd.mesh || sd.meshSrc !== sd.model) { sd.mesh = upload(sd.model || GL.boxMesh); sd.meshSrc = sd.model; }
    const m = sd.mesh, r = SIDE[side].rot.map(d => d * Math.PI / 180), dist = 3.7;
    let M = m4.mul(m4.scale(m.k), m4.trans(-m.center[0], -m.center[1], -m.center[2]));
    M = m4.mul(m4.rotZ(r[2]), m4.mul(m4.rotY(r[1]), m4.mul(m4.rotX(r[0]), M)));
    M = m4.mul(m4.rotX(GL.pitch), m4.mul(m4.rotY(GL.yaw), M));
    const V = m4.trans(0, 0, -dist), P = m4.persp(28 * Math.PI / 180, vw / CH, 0.1, 20);
    gl.viewport(vx, 0, vw, CH); gl.scissor(vx, 0, vw, CH);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(GL.prog);
    gl.uniformMatrix4fv(GL.loc.uMVP, false, m4.mul(P, m4.mul(V, M)));
    gl.uniformMatrix4fv(GL.loc.uModel, false, M);
    gl.uniform3f(GL.loc.uLight, GL.light[0], GL.light[1], 0.85);
    gl.uniform3f(GL.loc.uCam, 0, 0, dist);
    for (const pr of m.prims) {
      const tex = pr.mat === 'logo' || isLogoMat(pr.mat) ? sd.tex || neutral
        : (AUXTEX.find(a => a.re.test(pr.mat)) || { tex: neutral }).tex;
      if (!tex) continue;
      [['uColor', 'color'], ['uNormal', 'normal'], ['uSpec', 'spec']].forEach(([u, k], i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.uniform1i(GL.loc[u], i);
      });
      gl.bindVertexArray(pr.vao);
      gl.drawElements(gl.TRIANGLES, pr.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  let raf = 0;
  function render() {
    const gl = GL.gl; if (!gl) return;
    gl.enable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST);
    gl.viewport(0, 0, CW, CH); gl.scissor(0, 0, CW, CH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawSide('radiant', 0, CW / 2);
    drawSide('dire', CW / 2, CW / 2);
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };

  const CTRL = [['Zoom', 'zoom'], ['X', 'ox'], ['Y', 'oy'], ['Relief', 'relief'], ['Glow', 'glow']];
  function syncControls(s) {
    const sd = S.sides[s], f = el.fields[s];
    f.adjust.hidden = !sd.img;
    if (!sd.img) return;
    const W = iw(sd.img), H = ih(sd.img);
    CTRL.forEach(([, key]) => { if (f[key]) f[key].value = sd[key] * 100; });
    if (f.ox) f.ox.disabled = sd.zoom <= 1 && W <= H;
    if (f.oy) f.oy.disabled = sd.zoom <= 1 && H <= W;
  }

  function syncUI() {
    for (const s of SIDES) {
      const sd = S.sides[s], f = el.fields[s];
      f.label.textContent = sd.name || (window.t ? window.t('Choose image…', 'Choose image…') : 'Choose image…');
      f.clear.disabled = !sd.img;
      syncControls(s);
    }
    el.drop.hidden = SIDES.some(s => source(S.sides[s]) || S.sides[s].model);
    const tagL = el.stage.querySelector('.lg-tag-l'), tagR = el.stage.querySelector('.lg-tag-r');
    if (tagL) tagL.classList.toggle('active', !!used(S.sides.radiant));
    if (tagR) tagR.classList.toggle('active', !!used(S.sides.dire));
    const parts = SIDES.filter(s => used(S.sides[s])).map(s => {
      const im = S.sides[s].img, sq = iw(im) === ih(im);
      return `${LABEL[s]} ${iw(im)}×${ih(im)}${sq ? '' : ' (cropped to a square)'}`;
    });
    updateGenerateBtn(); redraw();
  }

  function updateGenerateBtn() {
    const any = SIDES.some(s => used(S.sides[s])), b = S.busy;
    el.generate.classList.toggle('is-cancel', b);
    el.genIcon.textContent = b ? 'close' : 'flag';
    el.genText.textContent = window.t ? window.t(b ? (S.cancel ? 'Cancelling…' : 'Cancel') : 'Create VPK', b ? (S.cancel ? 'Cancelling…' : 'Cancel') : 'Create VPK') : (b ? (S.cancel ? 'Cancelling…' : 'Cancel') : 'Create VPK');
    el.generate.disabled = b ? S.cancel : !any;
  }

  function setBusy(b) {
    S.busy = b;
    el.modal.classList.toggle('bn-busy', b);
    if (!b) el.progressWrap.style.display = 'none';
    updateGenerateBtn();
  }
  function setProgress(p) { el.progressWrap.style.display = ''; el.progressBar.value = p; el.progressPct.textContent = Math.round(p) + '%'; }

  function setResult(blob, name, count) {
    S.resultBlob = blob;
    el.result.style.display = blob ? '' : 'none';
    if (!blob) return;
    el.download.dataset.name = name;
    el.resultText.textContent = `${name} · ${fmtBytes(blob.size)}`;
  }

  async function decodeImage(file) {
    try { return await createImageBitmap(file); }
    catch {
      return await new Promise((res, rej) => {
        const u = URL.createObjectURL(file), im = new Image();
        im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(u), 1000); };
        im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Cannot read this image.')); };
        im.src = u;
      });
    }
  }

  async function loadFile(file, side) {
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) { toast('Please choose an image file.'); return; }
    if (file.size > 60 * 1024 * 1024) { toast('The image is too large (60 MB max).'); return; }
    try {
      const img = await decodeImage(file), sd = S.sides[side];
      if (sd.img && sd.img.close) sd.img.close();
      sd.img = img; sd.name = file.name; sd.zoom = 1; sd.ox = 0; sd.oy = 0;
      refreshSide(side); setResult(null); setStatus(''); syncUI();
    } catch (e) { console.error(e); toast(e.message || 'Cannot read this image.'); }
  }

  function clearSide(side) {
    const sd = S.sides[side];
    if (sd.img && sd.img.close) sd.img.close();
    sd.img = null; sd.name = '';
    refreshSide(side); setResult(null); syncUI();
  }

  const dirty = new Set(), sharpen = {};
  function adjust(side) {
    if (!dirty.size) requestAnimationFrame(() => { dirty.forEach(s => refreshSide(s, N / 2)); dirty.clear(); render(); });
    dirty.add(side);
    clearTimeout(sharpen[side]);
    sharpen[side] = setTimeout(() => { refreshSide(side); redraw(); }, 250);
    setResult(null);
  }

  function bindStage() {
    const st = el.stage;
    let drag = null;
    const rect = () => st.getBoundingClientRect();
    const sideAt = (x) => (x - rect().left) < rect().width / 2 ? 'radiant' : 'dire';

    st.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      st.setPointerCapture(e.pointerId); st.classList.add('dragging');
      drag = { x: e.clientX, y: e.clientY };
    });
    st.addEventListener('pointermove', (e) => {
      const r = rect();
      if (drag) {
        GL.yaw = clamp(GL.yaw + (e.clientX - drag.x) * 0.01, -1.3, 1.3);
        GL.pitch = clamp(GL.pitch + (e.clientY - drag.y) * 0.01, -0.9, 0.9);
        drag.x = e.clientX; drag.y = e.clientY;
      } else {
        const lx = (e.clientX - r.left) / r.width, ly = (e.clientY - r.top) / r.height;
        GL.light = [(lx - 0.5) * 2.4, (0.5 - ly) * 2.4];
      }
      redraw();
    });
    const end = () => { drag = null; st.classList.remove('dragging'); };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    st.addEventListener('dblclick', () => { GL.yaw = 0; GL.pitch = 0; redraw(); });

    ['dragenter', 'dragover'].forEach(ev => st.addEventListener(ev, (e) => { e.preventDefault(); st.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => st.addEventListener(ev, (e) => { e.preventDefault(); st.classList.remove('over'); }));
    st.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0], sideAt(e.clientX)));
  }

  const CANCELLED = 'cancelled';
  const checkCancel = () => { if (S.cancel) throw new Error(CANCELLED); };

  function checkSupport() {
    if (typeof VPKBuilder === 'undefined') return 'vpk.js failed to load.';
    if (typeof VTexCompiler === 'undefined') return 'vtex.js failed to load.';
    if (typeof VMatCompiler === 'undefined') return 'vmat.js failed to load.';
    if (typeof LogoMaps === 'undefined') return 'logomaps.js failed to load.';
    return null;
  }

  function compileTexture(rgba, w, h, opts) {
    const sync = () => VTexCompiler.compile(rgba, w, h, opts);
    return new Promise((resolve, reject) => {
      let worker, url;
      const done = () => { worker?.terminate(); if (url) URL.revokeObjectURL(url); };
      const fallback = () => { done(); try { resolve(sync()); } catch (e) { reject(e); } };
      try {
        const lib = new URL('assets/tools/lib/vtex.js', document.baseURI).href;
        const code = `importScripts(${JSON.stringify(lib)});
          onmessage = (e) => {
            const out = VTexCompiler.compile(e.data.rgba, e.data.w, e.data.h, e.data.opts);
            postMessage(out, [out.buffer]);
          };`;
        url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        worker = new Worker(url);
        worker.onmessage = (e) => { done(); resolve(e.data); };
        worker.onerror = (e) => { e.preventDefault(); fallback(); };
        const copy = new Uint8Array(rgba);
        worker.postMessage({ rgba: copy, w, h, opts }, [copy.buffer]);
      } catch (e) { fallback(); }
    });
  }

  function vmatParams(side, genNormal) {
    const c = SIDE[side];
    const hasNormal = genNormal || c.origNormal, hasTint = !!c.tint;
    const ints = [];
    if (hasNormal) ints.push({ name: 'F_NORMAL_MAP', value: 1 });
    ints.push({ name: 'F_SPECULAR', value: 1 });
    if (hasTint) ints.push({ name: 'F_TINT_MASK', value: 1 });
    ints.push({ name: 'F_ALPHA_TEST', value: 1 });
    const floats = [];
    if (hasNormal) floats.push({ name: 'g_flBumpStrength', value: 2 });
    floats.push({ name: 'g_flSpecularBloom', value: 1 }, { name: 'g_flSpecularIntensity', value: 1 }, { name: 'g_flAlphaTestReference', value: 0.7 });
    const vectors = [{ name: 'g_vColorTint', value: [1, 1, 1, 0] }];
    if (hasTint) vectors.push({ name: 'g_vColorTint2', value: [1, 1, 1, 0] });
    vectors.push({ name: 'g_vTexCoordOffset', value: [0, 0, 0, 0] }, { name: 'g_vTexCoordScale', value: [1, 1, 0, 0] });
    const textures = [{ name: 'g_tColor', path: c.color }];
    if (hasTint) textures.push({ name: 'g_tTintMask', path: c.tint });
    textures.push({ name: 'g_tSpecular', path: c.spec });
    if (hasNormal) textures.push({ name: 'g_tNormal', path: c.normal });
    return { name: c.vmat, shader: 'global_lit_simple.vfx', ints, floats, vectors, textures, intAttrs: [{ name: 'CustomTextureTeamBaseLogoOnProp', value: 1 }] };
  }

  async function generate() {
    if (S.busy) return;
    const unsupported = checkSupport();
    if (unsupported) { setStatus(unsupported, 'error'); return; }
    const list = SIDES.filter(s => used(S.sides[s]));
    if (!list.length) { setStatus('Choose an image for at least one team.', 'error'); return; }

    S.cancel = false;
    setResult(null); setStatus(''); setBusy(true); setProgress(0);
    try {
      const files = [];
      let step = 0;
      const total = list.length * 3;
      const tick = () => { step++; setProgress(Math.min(88, (step / total) * 88)); };
      for (const side of list) {
        checkCancel();
        const sd = S.sides[side], c = SIDE[side];
        setStatus(`${LABEL[side]}: preparing…`);
        await yieldUI();
        const canvas = document.createElement('canvas');
        const id = compose(sd, canvas, N);
        bleed(id.data, N, N);
        const rgba = id.data;

        setStatus(`${LABEL[side]}: color…`);
        const color = await compileTexture(rgba, N, N, { format: FORMAT, mips: true });
        checkCancel(); files.push({ path: c.color + '_c', data: color }); tick();

        setStatus(`${LABEL[side]}: reflection and glow…`);
        await yieldUI();
        const M = N >> 1;
        const spec = LogoMaps.makeSpec(rgba, N, { glow: sd.glow });
        const packed = LogoMaps.packSpec(LogoMaps.half(spec.refl, N), LogoMaps.half(spec.bloom, N), M);
        const specTex = await compileTexture(packed, M, M, { format: FORMAT, mips: true, alphaWeighted: false });
        checkCancel(); files.push({ path: c.spec + '_c', data: specTex }); tick();

        setStatus(`${LABEL[side]}: relief…`);
        await yieldUI();
        const nm = LogoMaps.makeNormal(rgba, N, { relief: sd.relief });
        const nTex = await compileTexture(LogoMaps.packNormal(nm.x, nm.y, N), N, N, { format: 'dxt5', mips: true, alphaWeighted: false });
        checkCancel(); files.push({ path: c.normal + '_c', data: nTex }); tick();

        files.push({ path: c.vmat + '_c', data: VMatCompiler.compile(vmatParams(side, true)) });
      }
      checkCancel();
      setStatus('Building VPK…'); setProgress(94);
      await yieldUI();
      const vpk = VPKBuilder.build(files);
      const name = `pak${pad2(PAK)}_dir.vpk`;
      setProgress(100);
      setResult(new Blob([vpk], { type: 'application/octet-stream' }), name, files.length);
      setStatus('');
      toast('Logo VPK is ready');
    } catch (e) {
      if (e && e.message === CANCELLED) setStatus('Cancelled');
      else { console.error(e); setStatus(e.message || 'Failed to build the VPK.', 'error'); }
    } finally {
      S.cancel = false;
      setBusy(false);
    }
  }

  function download() {
    if (!S.resultBlob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(S.resultBlob);
    a.download = el.download.dataset.name || `pak${pad2(PAK)}_dir.vpk`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  async function open() {
    el.modal.classList.add('active');
    const unsupported = checkSupport();
    if (unsupported) setStatus(unsupported, 'error');
    if (!GL.gl && GL.ok) {
      try { initGL(); } catch (e) { console.error(e); GL.ok = false; }
      if (!GL.ok) setStatus('3D preview needs WebGL2, but you can still create the VPK.', 'error');
    }
    syncUI();
    await loadOptionalAssets();
    await buildAux();
    for (const s of SIDES) refreshSide(s);
    syncUI();
  }

  function init() {
    el = {
      modal: $('logosModal'),
      fields: {
        radiant: { file: $('lgFileRadiant'), label: $('lgLabelRadiant'), clear: $('lgClearRadiant') },
        dire: { file: $('lgFileDire'), label: $('lgLabelDire'), clear: $('lgClearDire') }
      },
      generate: $('lgGenerate'), genIcon: $('lgGenIcon'), genText: $('lgGenText'),
      progressWrap: $('lgProgressWrap'), progressBar: $('lgProgressBar'), progressPct: $('lgProgressPct'),
      status: $('lgStatus'), stage: $('lgStage'), canvas: $('lgCanvas'), info: $('lgInfo'), drop: $('lgDrop'),
      result: $('lgResult'), resultText: $('lgResultText'), installHint: $('lgInstallHint'), download: $('lgDownload')
    };
    if (!el.modal) return;
    if (el.modal.dataset.lgInit) return;
    el.modal.dataset.lgInit = '1';
    el.stage.style.setProperty('background', 'var(--md-sys-color-surface-container-highest, var(--tl-card, #2b2930))', 'important');


    SIDES.forEach(s => {
      const f = el.fields[s];
      f.file.addEventListener('change', () => { loadFile(f.file.files[0], s); f.file.value = ''; });
      f.clear.addEventListener('click', () => clearSide(s));
      const name = LABEL[s], sd = S.sides[s];
      f.adjust = $('lgAdjust' + name);
      const controlIds = { zoom: 'Zoom', ox: 'X', oy: 'Y', relief: 'Relief', glow: 'Glow' };
      CTRL.forEach(([, key]) => {
        f[key] = $('lg' + controlIds[key] + name);
        if (f[key]) f[key].addEventListener('input', () => { sd[key] = f[key].value / 100; syncControls(s); adjust(s); });
      });
      $('lgReset' + name)?.addEventListener('click', () => { sd.zoom = 1; sd.ox = 0; sd.oy = 0; sd.relief = 1; sd.glow = 1; syncControls(s); adjust(s); });
    });

    const canScroll = (node, dy) => {
      for (; node && node !== el.modal.parentNode; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY) &&
          (dy < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1)) return true;
      }
      return false;
    };
    el.modal.setAttribute('data-lenis-prevent', '');
    el.modal.addEventListener('wheel', (e) => { e.stopPropagation(); if (!canScroll(e.target, e.deltaY)) e.preventDefault(); }, { passive: false });

    bindStage();
    el.generate.addEventListener('click', () => { if (S.busy) { S.cancel = true; updateGenerateBtn(); return; } generate(); });
    el.download.addEventListener('click', download);

    window.openLogoModal = open;
  }

  document.addEventListener('i18n:change', () => {
    document.querySelectorAll('[data-i18n-raw]').forEach((node) => { node.textContent = window.t ? window.t(node.dataset.i18nRaw, node.dataset.i18nRaw) : node.dataset.i18nRaw; });
    document.querySelectorAll('[data-i18nRaw]').forEach((node) => { node.textContent = window.t ? window.t(node.dataset.i18nRaw, node.dataset.i18nRaw) : node.dataset.i18nRaw; });
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

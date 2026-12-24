(function () {
  'use strict';

  const BASE = 'assets/tools/banners/';
  const LAYOUT_URL = { radiant: BASE + 'template/layout.png', dire: BASE + 'template/layout_dire.png' };
  const MODEL_URL = { radiant: BASE + 'template/banner_radiant.glb', dire: BASE + 'template/banner_dire_small.glb' };
  const GALLERY = BASE + 'gallery/';
  const ATLAS = 512;
  const DEFAULT_PAK = 2;

  const DIR = 'materials/models/props_teams/';
  const WIND_MASK = DIR + 'team_banner_radiant_wind_psd_b9d33f01.vtex';
  const WIND_NOISE = 'materials/dev/two_channel_noise_psd_93f8d443.vtex';

  const SIDE = {
    radiant: {
      color: DIR + 'team_banner_radiant_custom_color.vtex',
      normal: DIR + 'team_banner_radiant_custom_normal.vtex',
      spec: DIR + 'team_banner_radiant_custom_refl.vtex',
      tint: null,
      dire: false,
      defNormal: 'image',
      baseColor: [150, 128, 78],
      baseSpec: 110
    },
    dire: {
      color: DIR + 'team_banner_dire_custom_color.vtex',
      normal: DIR + 'team_banner_dire_custom_normal.vtex',
      spec: DIR + 'team_banner_dire_custom_refl.vtex',
      tint: DIR + 'team_banner_dire_vmat_g_ttintmask_2a5a2fce.vtex',
      dire: true,
      defNormal: 'image',
      baseColor: [72, 66, 62],
      baseSpec: 70
    }
  };

  const VMAT_PATHS = {
    radiant: [
      'materials/models/props_teams/bannerbase_radiant.vmat_c',
      'materials/models/props_teams/team_banner_radiant.vmat_c',
      'materials/models/props_teams/team_banner_radiant_autumn.vmat_c',
      'materials/models/props_teams/team_banner_radiant_carnival.vmat_c',
      'materials/models/props_teams/team_banner_radiant_coloseum.vmat_c',
      'materials/models/props_teams/team_banner_radiant_desert.vmat_c',
      'materials/models/props_teams/team_banner_radiant_newyear.vmat_c',
      'materials/models/props_teams/team_banner_radiant_spring.vmat_c',
      'materials/models/props_teams/team_banner_radiant_winter.vmat_c',
      'maps/cavern_assets/models/teams/team_banner_radiant_cavern.vmat_c',
      'maps/jungle_assets/teams/team_banner_radiant_jungle.vmat_c',
      'maps/reef_assets/props/teams/team_banner_radiant_reef.vmat_c',
      'maps/summer_assets/teams/team_banner_radiant_summer.vmat_c',
      'maps/ti10_assets/banners/team_banner_radiant_ti10.vmat_c',
      'maps/journey_assets/props/teams/team_banner_journey_radiant.vmat_c',
      'maps/crownfall_assets/banners/crownfall_banner_radiant.vmat_c',
      'materials/models/props_carnival/carnival_banner/carnival_team_banner_radiant.vmat_c',
      'materials/models/props/creep_banners/creep_banner_radiant_pole.vmat_c',
      'materials/models/props_teams/team_diretide_banner_radiant.vmat_c'
    ],
    dire: [
      'materials/models/props_teams/bannerbase_dire.vmat_c',
      'materials/models/props_teams/team_banner_dire.vmat_c',
      'materials/models/props_teams/team_banner_dire_autumn.vmat_c',
      'materials/models/props_teams/team_banner_dire_burnt.vmat_c',
      'materials/models/props_teams/team_banner_dire_coloseum.vmat_c',
      'materials/models/props_teams/team_banner_dire_desert.vmat_c',
      'materials/models/props_teams/team_banner_dire_spring.vmat_c',
      'materials/models/props_teams/team_banner_dire_winter.vmat_c',
      'maps/cavern_assets/models/teams/team_banner_dire_cavern.vmat_c',
      'maps/jungle_assets/teams/team_banner_dire_jungle.vmat_c',
      'maps/reef_assets/props/teams/team_banner_dire_reef.vmat_c',
      'maps/summer_assets/teams/team_banner_dire_summer.vmat_c',
      'maps/ti10_assets/banners/team_banner_dire_ti10.vmat_c',
      'maps/journey_assets/props/teams/team_banner_journey_dire.vmat_c',
      'maps/crownfall_assets/banners/crownfall_banner_dire.vmat_c',
      'materials/models/props_carnival/carnival_banner/carnival_team_banner_dire.vmat_c',
      'materials/models/props/creep_banners/creep_banner_dire_pole.vmat_c',
      'materials/models/props_teams/team_diretide_banner_dire.vmat_c'
    ]
  };

  const VMDL_SOURCE = {
    radiant: BASE + 'template/banner_radiant.vmdl_c',
    dire: BASE + 'template/banner_dire_small.vmdl_c'
  };

  const VMDL_PATHS = {
    radiant: ['models/props_teams/banner_radiant.vmdl_c'],
    dire: ['models/props_teams/banner_dire_small.vmdl_c']
  };

  async function loadOriginalVmdl(side) {
    const path = VMDL_SOURCE[side];
    const url = new URL(path, document.baseURI).href;
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`Missing original ${LABEL[side]} model: ${path} (HTTP ${response.status}). Put the original model file in the banners/template folder.`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  async function appendVmdlFiles(files, sides) {
    if (!S.includeModels) return;
    for (const side of sides) {
      checkCancel();
      logLine(`${LABEL[side]}: loading original standard model…`, 'info');
      const data = await loadOriginalVmdl(side);
      for (const path of VMDL_PATHS[side]) files.push({ path, data });
      logLine(`${LABEL[side]}: added standard model`, 'success');
    }
  }

  const LABEL = { radiant: 'Radiant', dire: 'Dire' };
  const SIDES = ['radiant', 'dire'];
  const NRM_MODES = [['off', 'Off'], ['image', 'Image']];
  const SLIDERS = [
    ['relief', 'Relief', 0, 300, 'nrm'],
    ['bump', 'Bump', 0, 400, 'nrm'],
    ['shine', 'Shine', 0, 300, 'refl'],
    ['glow', 'Glow', 0, 300, 'refl'],
    ['specI', 'Intensity', 0, 300, 'refl']
  ];

  const newSide = (side) => ({
    img: null, name: '', tpl: null, tplName: '', mode: 'fit', zoom: 1, cx: 0.5, cy: 0.5,
    atlas: document.createElement('canvas'),
    mat: false, nrm: SIDE[side].defNormal, relief: 1, bump: 1, refl: true, shine: 1, glow: 1, specI: 1,
    tex: null, mesh: null, meshSrc: null
  });
  const S = {
    side: 'radiant', view: 'model', format: 'dxt5', pak: DEFAULT_PAK, seasonal: true, includeModels: false,
    busy: false, cancel: false, resultBlob: null,
    sides: { radiant: newSide('radiant'), dire: newSide('dire') },
    layout: null, models: {}
  };

  let el = {}, rafId = 0, primary = '#d0bcff';
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtBytes = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
  const yieldUI = () => new Promise((r) => setTimeout(r, 0));
  const cur = () => S.sides[S.side];
  const used = (sd) => !!(sd.img || sd.tpl);
  const nrmOn = (sd) => sd.mat && sd.nrm === 'image';
  const reflOn = (sd) => sd.mat && sd.refl;
  const iw = (img) => img.naturalWidth || img.width;
  const ih = (img) => img.naturalHeight || img.height;

  function toast(msg) { if (window.t) msg = window.t(msg, msg); if (typeof window.showToast === 'function') window.showToast(msg); else console.warn(msg); }
  function setStatus(msg, kind) {
    const raw = msg || ''; if (el.status) el.status.dataset.i18nRaw = raw; if (msg && window.t) msg = window.t(msg, msg); el.status.textContent = msg || ''; el.status.className = 'upload-status bn-status' + (kind ? ' upload-status-' + kind : ''); }
  function logLine(msg, kind) {
    if (msg && window.t) msg = window.t(msg, msg);
    if (!el.logBody) return;
    const row = document.createElement('div');
    row.className = 'upload-preview-log-entry ' + (kind || '');
    row.innerHTML = '<span class="material-symbols-rounded">' +
      ({ info: 'info', success: 'check_circle', error: 'error', warn: 'warning' }[kind] || 'chevron_right') + '</span><span></span>';
    row.lastChild.textContent = msg; row.lastChild.dataset.i18nRaw = raw;
    el.logBody.appendChild(row);
    el.logBody.scrollTop = el.logBody.scrollHeight;
  }

  function loadTemplate(url) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = ATLAS;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(im, 0, 0, ATLAS, ATLAS);
        const d = x.getImageData(0, 0, ATLAS, ATLAS).data;
        const alpha = new Uint8Array(ATLAS * ATLAS);
        for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
        resolve({ canvas: c, alpha });
      };
      im.onerror = () => reject(new Error('Banner template is missing: ' + url));
      im.src = url;
    });
  }
  async function loadLayout() {
    if (S.layout) return;
    const [radiant, dire] = await Promise.all([loadTemplate(LAYOUT_URL.radiant), loadTemplate(LAYOUT_URL.dire)]);
    S.layout = { radiant, dire };
  }

  function place(sd) {
    const W = iw(sd.img), H = ih(sd.img);
    const s = Math.max(256 / W, 512 / H) * sd.zoom;
    const w = W * s, h = H * s;
    const x = clamp(128 - sd.cx * w, Math.min(0, 256 - w), Math.max(0, 256 - w));
    const y = clamp(256 - sd.cy * h, Math.min(0, 512 - h), Math.max(0, 512 - h));
    return { x, y, w, h, s };
  }
  const settle = (sd) => { const r = place(sd); sd.cx = (128 - r.x) / r.w; sd.cy = (256 - r.y) / r.h; };

  function applyMask(ctx, sd) {
    const id = ctx.getImageData(0, 0, ATLAS, ATLAS), d = id.data, a = sd.tpl && sd.tplAlpha ? sd.tplAlpha : S.layout[sd === S.sides.dire ? 'dire' : 'radiant'].alpha;
    for (let i = 0; i < a.length; i++) d[i * 4 + 3] = a[i];
    ctx.putImageData(id, 0, 0);
  }

  function compose(sd) {
    const c = sd.atlas; c.width = c.height = ATLAS;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, ATLAS, ATLAS);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (!used(sd)) return;

    if (sd.mode === 'fit' || !sd.img) {
      ctx.fillStyle = '#1b1b21'; ctx.fillRect(0, 0, ATLAS, ATLAS);
      ctx.drawImage(sd.tpl || S.layout[sd === S.sides.dire ? 'dire' : 'radiant'].canvas, 0, 0, ATLAS, ATLAS);
      if (sd.img) {
        const r = place(sd);
        for (const [ox, height] of [[0, 512], [256, 512]]) {
          ctx.save(); ctx.beginPath(); ctx.rect(ox, 0, 256, height); ctx.clip();
          ctx.drawImage(sd.img, ox + r.x, r.y, r.w, r.h);
          ctx.restore();
        }
      }
      applyMask(ctx, sd);
    } else {
      ctx.drawImage(sd.img, 0, 0, ATLAS, ATLAS);
      const id = ctx.getImageData(0, 0, ATLAS, ATLAS), d = id.data;
      let minA = 255;
      for (let i = 3; i < d.length; i += 4) if (d[i] < minA) minA = d[i];
      sd.rawOpaque = minA === 255;
      if (sd.rawOpaque) applyMask(ctx, sd);
    }
  }

  function bleed(d, w, h) {
    let filled = new Uint8Array(w * h), n = 0, sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] >= 8) { filled[i] = 1; n++; sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; }
    if (!n) return;
    for (let pass = 0; pass < 32; pass++) {
      const next = filled.slice(); let changed = false;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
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
      }
      filled = next;
      if (!changed) break;
    }
    for (let i = 0; i < w * h; i++) if (!filled[i]) { d[i * 4] = sr / n; d[i * 4 + 1] = sg / n; d[i * 4 + 2] = sb / n; }
  }

  function pixels(cv, n) {
    const c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(cv, 0, 0, n, n);
    return x.getImageData(0, 0, n, n);
  }

  function buildMaps(side, n, data) {
    const sd = S.sides[side], live = used(sd);
    const out = { normal: null, spec: null };
    if (live && nrmOn(sd)) out.normal = LogoMaps.makeNormal(data, n, { relief: sd.relief });
    if (live && reflOn(sd)) out.spec = LogoMaps.makeSpec(data, n, { shine: sd.shine, glow: sd.glow });
    return out;
  }

  const CW = 960, CH = 720;

  const sideSource = (side) => used(S.sides[side]) ? S.sides[side].atlas : S.layout[side].canvas;

  function drawBanner(ctx, src, cx, top, k) {
    ctx.drawImage(src, 0, 0, 256, 512, cx - 128 * k, top, 256 * k, 512 * k);
  }

  function pill(ctx, text, cx, cy, active) {
    ctx.font = '600 24px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 40, h = 40;
    ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 20);
    ctx.fillStyle = active ? primary : 'rgba(255,255,255,0.10)'; ctx.fill();
    ctx.fillStyle = active ? '#111' : 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, cx, cy + 1);
  }

  const VIEW = { bannerK: 540 / 512, atlasK: 440 / 512, modelK: 0.83 };

  function render2D() {
    const ctx = el.ctx;
    ctx.clearRect(0, 0, CW, CH);
    if (!S.layout) return;

    const cells = [{ side: 'radiant', cx: 240 }, { side: 'dire', cx: 720 }];
    if (S.view === 'banner') {
      const pole = ctx.createLinearGradient(0, 58, 0, 78);
      pole.addColorStop(0, '#7a6a4c'); pole.addColorStop(0.5, '#4a3f2c'); pole.addColorStop(1, '#2a2418');
      ctx.fillStyle = pole; ctx.beginPath(); ctx.roundRect(40, 58, CW - 80, 20, 10); ctx.fill();
      for (const c of cells) {
        const k = VIEW.bannerK;
        drawBanner(ctx, sideSource(c.side), c.cx, 74, k);
        pill(ctx, LABEL[c.side], c.cx, 686, S.side === c.side);
      }
    } else {
      const size = 512 * VIEW.atlasK, top = 120;
      for (const c of cells) {
        const x0 = c.cx - size / 2;
        ctx.save(); ctx.beginPath(); ctx.rect(x0, top, size, size); ctx.clip();
        for (let y = 0; y < size; y += 16) for (let x = 0; x < size; x += 16) {
          ctx.fillStyle = ((x + y) / 16) % 2 ? 'rgba(128,128,128,0.22)' : 'rgba(128,128,128,0.12)'; ctx.fillRect(x0 + x, top + y, 16, 16);
        }
        ctx.drawImage(sideSource(c.side), x0, top, size, size);
        ctx.restore();
        ctx.strokeStyle = S.side === c.side ? primary : 'rgba(255,255,255,.12)'; ctx.lineWidth = S.side === c.side ? 3 : 1;
        ctx.strokeRect(x0, top, size, size);
        pill(ctx, LABEL[c.side] + ' · 512×512', c.cx, 686, S.side === c.side);
      }
    }
  }

  const GL = { gl: null, prog: null, loc: null, yaw: 0, light: [-0.5, 0.6], ok: true, base: null };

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
uniform vec3 uLight; uniform vec3 uCam; uniform float uBump; uniform float uSpecI;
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
  vec3 nt = vec3(xy * uBump, sqrt(max(0.0, 1.0 - dot(xy, xy))));
  vec3 n = normalize(TBN * nt);
  vec4 sp = texture(uSpec, vUv);
  vec3 L = normalize(uLight), V = normalize(uCam - vPos), H = normalize(L + V);
  float diff = max(dot(n, L), 0.0);
  float spec = pow(max(dot(n, H), 0.0), 40.0) * sp.r * 1.6 * uSpecI;
  vec3 col = c.rgb * (0.32 + 0.85 * diff) + vec3(spec) + c.rgb * sp.b * 0.35 * uSpecI;
  o = vec4(col, 1.0);
}`;

  const m4 = {
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
    trans(x, y, z) { const o = m4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    scale(k) { const o = m4.id(); o[0] = o[5] = o[10] = k; return o; },
    id() { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; },
    rotY(a) { const o = m4.id(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; }
  };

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
    const prims = [];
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
        v.push(p[0], p[1], p[2], q[0] / l, q[1] / l, q[2] / l, uv[i * 2], uv[i * 2 + 1]);
      }
      const mat = (json.materials && json.materials[pr.material] || {}).name || '';
      prims.push({ verts: new Float32Array(v), idx: Uint32Array.from(ind), kind: /bannerbase/i.test(mat) ? 'base' : 'cloth' });
    }
    if (!prims.length) throw new Error('empty model');

    const box = (list) => {
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (const p of list) for (let j = 0; j < p.idx.length; j++) for (let k = 0; k < 3; k++) {
        const v = p.verts[p.idx[j] * 8 + k];
        mn[k] = Math.min(mn[k], v); mx[k] = Math.max(mx[k], v);
      }
      return { mn, mx };
    };
    const cloth = box(prims.filter(p => p.kind === 'cloth')), all = box(prims);
    const yMin = cloth.mn[1] - 0.5, yMax = all.mx[1];
    return {
      prims,
      center: [(cloth.mn[0] + cloth.mx[0]) / 2, (yMin + yMax) / 2, (cloth.mn[2] + cloth.mx[2]) / 2],
      k: 1.5 / Math.max(yMax - yMin, 1e-3)
    };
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

  function initGL() {
    const gl = el.gl.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) { GL.ok = false; return false; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aNrm'); gl.bindAttribLocation(p, 2, 'aUv');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    GL.gl = gl; GL.prog = p;
    GL.loc = {};
    ['uMVP', 'uModel', 'uColor', 'uNormal', 'uSpec', 'uLight', 'uCam', 'uBump', 'uSpecI'].forEach(n => GL.loc[n] = gl.getUniformLocation(p, n));
    const px = (r, g, b) => makeTex(new Uint8Array([r, g, b, 255]), 1, 1);
    GL.base = {};
    for (const s of SIDES) {
      const c = SIDE[s];
      GL.base[s] = { color: px(c.baseColor[0], c.baseColor[1], c.baseColor[2]), normal: px(128, 128, 255), spec: px(c.baseSpec, 0, 0) };
    }
    GL.flatNormal = px(128, 128, 255);
    GL.noSpec = px(0, 0, 0);
    return true;
  }

  function upload(model) {
    const gl = GL.gl;
    const prims = model.prims.map((p) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, p.verts, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); });
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, count: p.idx.length, kind: p.kind };
    });
    return { prims, center: model.center, k: model.k };
  }

  function refreshSide(side, n = ATLAS) {
    if (!GL.gl || !S.layout) return;
    const sd = S.sides[side];
    const id = pixels(sideSource(side), n);
    const m = buildMaps(side, n, id.data);
    const nrm = new Uint8Array(n * n * 4), sp = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      nrm[i * 4] = m.normal ? m.normal.x[i] : 128; nrm[i * 4 + 1] = m.normal ? m.normal.y[i] : 128; nrm[i * 4 + 2] = 255; nrm[i * 4 + 3] = 255;
      sp[i * 4] = m.spec ? m.spec.refl[i] : 0; sp[i * 4 + 2] = m.spec ? m.spec.bloom[i] : 0; sp[i * 4 + 3] = 255;
    }
    const t = sd.tex || {};
    sd.tex = { color: makeTex(new Uint8Array(id.data.buffer), n, n, t.color), normal: makeTex(nrm, n, n, t.normal), spec: makeTex(sp, n, n, t.spec) };
  }

  function drawSide(side, vx, vw) {
    const gl = GL.gl, sd = S.sides[side], model = S.models[side];
    gl.viewport(vx, 0, vw, CH); gl.scissor(vx, 0, vw, CH);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!model || !sd.tex) return;
    if (!sd.mesh || sd.meshSrc !== model) { sd.mesh = upload(model); sd.meshSrc = model; }
    const m = sd.mesh, dist = 3.7, live = used(sd);
    let M = m4.mul(m4.scale(m.k), m4.trans(-m.center[0], -m.center[1], -m.center[2]));
    M = m4.mul(m4.rotY(GL.yaw), M);
    const V = m4.trans(0, 0, -dist), P = m4.persp(28 * Math.PI / 180, vw / CH, 0.1, 20);
    gl.useProgram(GL.prog);
    gl.uniformMatrix4fv(GL.loc.uMVP, false, m4.mul(P, m4.mul(V, M)));
    gl.uniformMatrix4fv(GL.loc.uModel, false, M);
    gl.uniform3f(GL.loc.uLight, GL.light[0], GL.light[1], 0.85);
    gl.uniform3f(GL.loc.uCam, 0, 0, dist);
    for (const pr of m.prims) {
      const cloth = pr.kind === 'cloth', tex = cloth ? sd.tex : GL.base[side];
      gl.uniform1f(GL.loc.uBump, cloth ? (live && nrmOn(sd) ? sd.bump : 1) : 1);
      gl.uniform1f(GL.loc.uSpecI, cloth ? (live && reflOn(sd) ? sd.specI : 1) : 1);
      [['uColor', 'color'], ['uNormal', 'normal'], ['uSpec', 'spec']].forEach(([u, k], i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.uniform1i(GL.loc[u], i);
      });
      gl.bindVertexArray(pr.vao);
      gl.drawElements(gl.TRIANGLES, pr.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  function renderGL() {
    const gl = GL.gl; if (!gl) return;
    gl.enable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST);
    drawSide('radiant', 0, CW / 2);
    drawSide('dire', CW / 2, CW / 2);
  }

  function render() {
    if (S.view === 'model') renderGL(); else render2D();
  }

  const redraw = () => { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; render(); }); };
  const stopLoop = () => { cancelAnimationFrame(rafId); rafId = 0; };

  const dirty = new Set(), sharpen = {};
  function adjust(side) {
    if (!GL.gl) { redraw(); return; }
    if (!dirty.size) requestAnimationFrame(() => { dirty.forEach(s => refreshSide(s, ATLAS / 2)); dirty.clear(); render(); });
    dirty.add(side);
    clearTimeout(sharpen[side]);
    sharpen[side] = setTimeout(() => { refreshSide(side); redraw(); }, 250);
    setResult(null);
  }

  function injectUI() {
    const stage = el.stage;
    el.modal.querySelectorAll('#bnGL, .bn-tag, .bn-mat, .bn-pos').forEach(n => n.remove());
    const glc = document.createElement('canvas');
    glc.id = 'bnGL'; glc.width = CW; glc.height = CH;
    stage.insertBefore(glc, stage.firstChild);
    el.gl = glc;
    el.tags = SIDES.map((s, i) => {
      const t = document.createElement('span');
      t.className = 'bn-tag ' + (i ? 'bn-tag-r' : 'bn-tag-l');
      t.dataset.side = s; t.textContent = LABEL[s];
      stage.appendChild(t);
      return t;
    });

    const viewBox = $('bnView');
    if (viewBox && !viewBox.querySelector('[data-view="model"]')) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.view = 'model'; b.textContent = '3D';
      viewBox.insertBefore(b, viewBox.firstChild);
    }
    el.viewBtns = [...document.querySelectorAll('#bnView [data-view]')];

    const wrap = document.createElement('div');
    wrap.className = 'bn-mat';
    wrap.innerHTML =
      '<div class="bn-mat-head"><strong>Material</strong><span class="bn-val" id="bnMatSide"></span></div>' +
      '<label class="bn-check"><input type="checkbox" id="bnMatOn"><span>Custom normals and reflection</span></label>' +
      '<div class="bn-mat-body" id="bnMatBody">' +
      '<div class="bn-mat-title">Normals</div>' +
      '<div class="bn-seg bn-seg-sm" id="bnNrm"></div>' +
      '<div class="bn-rng-list" id="bnNrmRng"></div>' +
      '<label class="bn-check"><input type="checkbox" id="bnRefl"><span>Reflection (refl)</span></label>' +
      '<div class="bn-rng-list" id="bnReflRng"></div>' +
      '<div class="bn-mat-foot"><button type="button" class="bn-chip" id="bnMatReset"><span class="material-symbols-rounded">restart_alt</span>Reset material</button></div>' +
      '</div>';
    const anchor = (el.seasonal && el.seasonal.closest('.bn-check')) || null;
    const form = el.modal.querySelector('.bn-form');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(wrap, anchor);
    else if (form) form.appendChild(wrap);
    else el.modal.appendChild(wrap);

    el.matSide = wrap.querySelector('#bnMatSide');
    el.refl = wrap.querySelector('#bnRefl');
    el.matOn = wrap.querySelector('#bnMatOn');
    el.matBody = wrap.querySelector('#bnMatBody');
    el.matOn.addEventListener('change', () => { cur().mat = el.matOn.checked; syncMat(); adjust(S.side); });
    el.nrmBtns = [];
    const seg = wrap.querySelector('#bnNrm');
    for (const [mode, label] of NRM_MODES) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.mode = mode; b.textContent = label;
      b.addEventListener('click', () => { cur().nrm = mode; syncMat(); adjust(S.side); });
      seg.appendChild(b); el.nrmBtns.push(b);
    }
    el.rng = {};
    for (const [key, label, min, max, group] of SLIDERS) {
      const row = document.createElement('label');
      row.className = 'bn-rng';
      row.innerHTML = '<span></span><input type="range" step="1"><b class="bn-val"></b>';
      row.firstChild.textContent = label;
      const input = row.querySelector('input'), val = row.querySelector('b');
      input.min = min; input.max = max;
      input.addEventListener('input', () => { cur()[key] = input.value / 100; syncMat(); adjust(S.side); });
      wrap.querySelector(group === 'nrm' ? '#bnNrmRng' : '#bnReflRng').appendChild(row);
      el.rng[key] = { input, val, group };
    }
    const zr = el.zoom && (el.zoom.closest('.bn-zoom-row') || el.zoom.parentNode);
    const pos = document.createElement('div');
    pos.className = 'bn-pos bn-rng-list';
    el.pos = { box: pos };
    for (const [key, label] of [['cx', 'X'], ['cy', 'Y']]) {
      const row = document.createElement('label');
      row.className = 'bn-rng';
      row.innerHTML = '<span></span><input type="range" min="0" max="100" step="1"><b class="bn-val"></b>';
      row.firstChild.textContent = label;
      const input = row.querySelector('input'), val = row.querySelector('b');
      input.addEventListener('input', () => {
        const sd = cur(); if (!sd.img || sd.mode !== 'fit') return;
        sd[key] = input.value / 100;
        settle(sd); compose(sd); setResult(null);
        syncPos(); adjust(S.side);
      });
      pos.appendChild(row);
      el.pos[key] = { input, val };
    }
    if (zr && zr.parentNode) zr.parentNode.insertBefore(pos, zr.nextSibling);
    else wrap.insertBefore(pos, wrap.firstChild);

    el.refl.addEventListener('change', () => { cur().refl = el.refl.checked; syncMat(); adjust(S.side); });
    wrap.querySelector('#bnMatReset').addEventListener('click', () => {
      Object.assign(cur(), { nrm: SIDE[S.side].defNormal, relief: 1, bump: 1, refl: true, shine: 1, glow: 1, specI: 1 });
      syncMat(); adjust(S.side);
    });
  }

  function syncMat() {
    if (!el.rng) return;
    const sd = cur();
    el.matSide.textContent = LABEL[S.side];
    el.matOn.checked = sd.mat;
    el.matBody.style.display = sd.mat ? '' : 'none';
    el.nrmBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === sd.nrm));
    const gen = sd.nrm === 'image';
    for (const [key] of SLIDERS) {
      const r = el.rng[key];
      r.input.value = Math.round(sd[key] * 100);
      r.val.textContent = Math.round(sd[key] * 100) + '%';
      r.input.disabled = r.group === 'nrm' ? (key === 'relief' ? !gen : sd.nrm === 'off') : !sd.refl;
    }
    el.refl.checked = sd.refl;
  }

  function syncPos() {
    if (!el.pos) return;
    const sd = cur(), on = !!sd.img && sd.mode === 'fit';
    el.pos.box.style.display = on ? '' : 'none';
    if (!on) return;
    const r = place(sd);
    for (const [key, can] of [['cx', r.w > 256.5], ['cy', r.h > 512.5]]) {
      const f = el.pos[key];
      f.input.value = Math.round(sd[key] * 100);
      f.val.textContent = Math.round(sd[key] * 100) + '%';
      f.input.disabled = !can;
    }
  }

  function syncUI() {
    const sd = cur();
    el.sideBtns.forEach(b => b.classList.toggle('active', b.dataset.side === S.side));
    for (const s of SIDES) { const d = el.dots[s]; if (d) d.classList.toggle('on', used(S.sides[s])); }
    el.sideName.textContent = LABEL[S.side];
    el.fileLabel.textContent = sd.name || (window.t ? window.t('Choose image…', 'Choose image…') : 'Choose image…');
    el.modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === sd.mode));
    el.fitOnly.forEach(n => { n.style.display = sd.mode === 'fit' ? '' : 'none'; });
    el.modeHint.textContent = sd.mode === 'fit'
      ? 'The picture fills the banner cloth, the banner shape is kept. Drag the preview to move it, scroll to zoom. Transparent areas become dark cloth.'
      : 'Use a ready 512×512 texture laid out like the original (banner on the left, top flap on the right). Its own alpha is kept.';
    el.zoom.value = Math.round(sd.zoom * 100);
    el.zoomVal.textContent = Math.round(sd.zoom * 100) + '%';
    el.clear.disabled = !sd.img;
    el.clearTpl.disabled = !sd.tpl;
    const model = S.view === 'model';
    el.viewBtns.forEach(b => {
      b.classList.toggle('active', b.dataset.view === S.view);
      if (b.dataset.view === 'model') b.disabled = !GL.ok;
    });
    el.canvas.style.display = model ? 'none' : '';
    el.gl.style.display = model ? '' : 'none';
    el.tags.forEach(t => { t.style.display = model ? '' : 'none'; t.classList.toggle('active', t.dataset.side === S.side); });
    syncMat(); syncPos();
    updateInfo(); updateGenerateBtn(); redraw();
  }

  function updateInfo() {
    const sd = cur();
    const tail = S.view === 'model' ? ' · drag to spin, Shift+drag moves the picture' : '';
    if (!sd.img) { el.info.textContent = (sd.tpl ? `Template: ${sd.tplName}` : `Showing the original ${LABEL[S.side]} banner.`) + tail; return; }
    const W = iw(sd.img), H = ih(sd.img);
    let t = `${sd.name} · ${W}×${H}`;
    if (sd.mode === 'fit') { if (place(sd).s > 1) t += ' · upscaled, may look soft'; }
    else if (W !== H) t += ' · will be stretched to 512×512';
    else if (W !== ATLAS) t += ' · will be resized to 512×512';
    el.info.textContent = t + tail;
  }

  function updateGenerateBtn() {
    const any = used(S.sides.radiant) || used(S.sides.dire);
    const b = S.busy;
    el.generate.classList.toggle('is-cancel', b);
    el.genIcon.textContent = b ? 'close' : 'flag';
    el.genText.textContent = b ? (S.cancel ? 'Cancelling…' : 'Cancel') : 'Create VPK';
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

  function hasAlpha(img) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }

  async function loadFile(file, side) {
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) { toast('Please choose an image file.'); return; }
    if (file.size > 60 * 1024 * 1024) { toast('The image is too large (60 MB max).'); return; }
    try {
      await loadLayout();
      const img = await decodeImage(file);
      const sd = S.sides[side];
      if (sd.img && sd.img.close) sd.img.close();
      sd.img = img; sd.name = file.name; sd.zoom = 1; sd.cx = 0.5; sd.cy = 0.5;
      const ready = iw(img) === ih(img) && (iw(img) === ATLAS || hasAlpha(img));
      sd.mode = ready && !sd.tpl ? 'raw' : 'fit';
      compose(sd);
      S.side = side;
      setResult(null);
      logLine(`${LABEL[side]}: ${file.name} (${iw(img)}×${ih(img)})` + (ready ? ', looks like a ready texture, using full-texture mode' : ''), 'info');
      syncUI(); adjust(side);
    } catch (e) {
      console.error(e);
      toast(e.message || 'Cannot read this image.');
    }
  }

  function setMode(m) {
    const sd = cur(); if (sd.mode === m) return;
    sd.mode = m;
    if (used(sd)) { compose(sd); setResult(null); }
    syncUI(); adjust(S.side);
  }
  function setZoom(z) {
    const sd = cur(); if (!sd.img || sd.mode !== 'fit') return;
    sd.zoom = clamp(z, 0.2, 4);
    settle(sd);
    compose(sd); setResult(null);
    el.zoom.value = Math.round(sd.zoom * 100); el.zoomVal.textContent = Math.round(sd.zoom * 100) + '%';
    syncPos(); updateInfo(); adjust(S.side);
  }
  function pan(dx, dy) {
    const sd = cur(); if (!sd.img || sd.mode !== 'fit') return;
    const r = place(sd);
    sd.cx -= dx / r.w; sd.cy -= dy / r.h;
    settle(sd); setResult(null); syncPos();
    schedulePan(sd);
  }
  let panId = 0;
  function schedulePan(sd) {
    if (!panId) panId = requestAnimationFrame(() => { panId = 0; compose(sd); adjust(S.side); });
  }

  function bindStage() {
    const st = el.stage;
    let drag = null;
    const canvasScale = () => CW / st.getBoundingClientRect().width;
    const viewK = () => S.view === 'banner' ? VIEW.bannerK : S.view === 'model' ? VIEW.modelK : VIEW.atlasK;
    const sideAt = (clientX) => (clientX - st.getBoundingClientRect().left) < st.getBoundingClientRect().width / 2 ? 'radiant' : 'dire';

    st.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      st.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    });
    st.addEventListener('pointermove', (e) => {
      if (!drag) {
        if (S.view === 'model') {
          const r = st.getBoundingClientRect();
          GL.light = [((e.clientX - r.left) / r.width - 0.5) * 2.4, (0.5 - (e.clientY - r.top) / r.height) * 2.4];
          redraw();
        }
        return;
      }
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) { drag.moved = true; st.classList.add('dragging'); }
      if (drag.moved) {
        const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
        if (S.view === 'model' && !e.shiftKey) {
          GL.yaw += dx * 0.012;
          redraw();
        } else {
          const k = canvasScale() / viewK();
          pan(dx * k, dy * k);
        }
      }
      drag.lx = e.clientX; drag.ly = e.clientY;
    });
    const end = (e) => {
      if (!drag) return;
      if (!drag.moved) { const s = sideAt(e.clientX); if (s !== S.side) { S.side = s; syncUI(); } }
      drag = null; st.classList.remove('dragging');
    };
    st.addEventListener('pointerup', end);
    st.addEventListener('pointercancel', end);
    st.addEventListener('dblclick', () => { if (S.view === 'model') { GL.yaw = 0; redraw(); } });

    ['dragenter', 'dragover'].forEach(ev => st.addEventListener(ev, (e) => { e.preventDefault(); st.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => st.addEventListener(ev, (e) => { e.preventDefault(); st.classList.remove('over'); }));
    st.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0], sideAt(e.clientX)));
  }

  let galleryLoaded = false;
  async function loadGallery() {
    if (galleryLoaded) return;
    const box = $('bnGallery');
    try {
      const res = await fetch(GALLERY + 'index.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const items = await res.json();
      box.textContent = items.length ? '' : (window.t ? window.t('No presets yet.', 'No presets yet.') : 'No presets yet.');
      const PAGE = 24;
      let shown = 0;
      const more = document.createElement('button');
      more.type = 'button'; more.className = 'bn-more'; more.textContent = window.t ? window.t('Show more', 'Show more') : 'Show more';
      const addPage = () => {
        more.remove();
        for (const it of items.slice(shown, shown + PAGE)) {
          const b = document.createElement('button'); b.type = 'button'; b.title = it.name;
          const im = document.createElement('img'); im.loading = 'lazy'; im.decoding = 'async'; im.alt = it.name;
          im.src = GALLERY + encodeURIComponent(it.file);
          b.appendChild(im);
          b.addEventListener('click', () => pickPreset(it));
          box.appendChild(b);
        }
        shown += PAGE;
        if (shown < items.length) box.appendChild(more);
      };
      more.addEventListener('click', addPage);
      addPage();
      galleryLoaded = true;
    } catch (e) { console.error(e); box.textContent = 'Could not load the gallery.'; }
  }
  async function pickPreset(it) {
    if (S.busy) return;
    const side = S.side, sd = S.sides[side];
    try {
      await loadLayout();
      const res = await fetch(GALLERY + encodeURIComponent(it.file));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const img = await decodeImage(await res.blob());
      const c = document.createElement('canvas'); c.width = c.height = ATLAS;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0, ATLAS, ATLAS);
      const d = x.getImageData(0, 0, ATLAS, ATLAS).data;
      const alpha = new Uint8Array(ATLAS * ATLAS);
      let min = 255;
      for (let i = 0; i < alpha.length; i++) { alpha[i] = d[i * 4 + 3]; if (alpha[i] < min) min = alpha[i]; }
      sd.tpl = c; sd.tplName = it.name; sd.tplAlpha = min < 250 ? alpha : null; sd.mode = 'fit';
      compose(sd); setResult(null); syncUI(); adjust(side);
    } catch (e) { console.error(e); toast('Could not load this template.'); }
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

  function vmatParams(side, path) {
    const c = SIDE[side], sd = S.sides[side];
    const normalPath = nrmOn(sd) ? c.normal : null;
    const hasNormal = !!normalPath, hasSpec = reflOn(sd), hasTint = !!c.tint;

    const ints = [{ name: 'F_ENABLE_WIND', value: 1 }];
    if (hasNormal) ints.push({ name: 'F_NORMAL_MAP', value: 1 });
    if (hasSpec) ints.push({ name: 'F_SPECULAR', value: 1 });
    if (hasTint) ints.push({ name: 'F_TINT_MASK', value: 1 });
    ints.push({ name: 'F_ALPHA_TEST', value: 1 });

    const floats = [];
    if (hasNormal) floats.push({ name: 'g_flBumpStrength', value: sd.bump });
    if (hasSpec) floats.push({ name: 'g_flSpecularBloom', value: 1 }, { name: 'g_flSpecularIntensity', value: sd.specI });
    floats.push(
      { name: 'g_flAlphaTestReference', value: 0.7 },
      { name: 'g_flWindFlexibility', value: 0.66 },
      { name: 'g_flWindHighFrequencyEffects', value: 2 }
    );
    if (c.dire) floats.push({ name: 'g_flWindLinearity', value: 0 });
    floats.push({ name: 'g_flWindLowFrequencyEffects', value: 0 }, { name: 'g_flWindSpeedMultiplier', value: 0.5 });

    const vectors = [{ name: 'g_vColorTint', value: [1, 1, 1, 0] }];
    if (hasTint) vectors.push({ name: 'g_vColorTint2', value: [1, 1, 1, 0] });
    vectors.push({ name: 'g_vTexCoordOffset', value: [0, 0, 0, 0] }, { name: 'g_vTexCoordScale', value: [1, 1, 0, 0] });
    if (hasTint) vectors.push({ name: 'TextureTintMask', value: [0, 0, 0, 0] });

    const textures = [{ name: 'g_tWindMask', path: WIND_MASK }, { name: 'g_tWindNoise', path: WIND_NOISE }, { name: 'g_tColor', path: c.color }];
    if (hasTint) textures.push({ name: 'g_tTintMask', path: c.tint });
    if (hasNormal) textures.push({ name: 'g_tNormal', path: normalPath });
    if (hasSpec) textures.push({ name: 'g_tSpecular', path: c.spec });

    return {
      name: path.replace(/_c$/, ''), shader: 'global_lit_simple.vfx', ints, floats, vectors, textures,
      intAttrs: [{ name: 'CustomTextureTeamBannerLogoOnProp', value: 1 }]
    };
  }

  async function appendVmatFiles(files, sides) {
    for (const side of sides) {
      checkCancel();
      const cloth = VMAT_PATHS[side].filter(p => !/bannerbase|_pole\.vmat_c$/.test(p));
      const paths = S.seasonal ? cloth : cloth.slice(0, 1);
      logLine(`${LABEL[side]}: building materials…`, 'info');
      for (const path of paths) files.push({ path, data: VMatCompiler.compile(vmatParams(side, path)) });
      logLine(`${LABEL[side]}: generated ${paths.length} material file${paths.length > 1 ? 's' : ''}`, 'success');
    }
  }

  async function generate() {
    if (S.busy) return;
    const unsupported = checkSupport();
    if (unsupported) { setStatus(unsupported, 'error'); return; }
    const list = SIDES.filter(s => used(S.sides[s]));
    if (!list.length) { setStatus('Choose an image for at least one team.', 'error'); return; }

    S.cancel = false;
    if (el.logBody) el.logBody.innerHTML = '';
    setResult(null); setStatus(''); setBusy(true); setProgress(0);
    const t0 = performance.now();

    try {
      const files = [];
      let step = 0;
      const total = list.length * 3;
      const tick = () => { step++; setProgress(Math.min(85, (step / total) * 85)); };
      for (const side of list) {
        checkCancel();
        const sd = S.sides[side], c = SIDE[side];
        logLine(`${LABEL[side]}: preparing 512×512 texture…`, 'info');
        await yieldUI();
        compose(sd);
        const ctx = sd.atlas.getContext('2d', { willReadFrequently: true });
        const id = ctx.getImageData(0, 0, ATLAS, ATLAS);
        const maps = buildMaps(side, ATLAS, id.data);
        if (sd.mode === 'raw' || sd.tpl) bleed(id.data, ATLAS, ATLAS);
        if (sd.mode === 'raw' && sd.rawOpaque) logLine(`${LABEL[side]}: the file has no transparency, the banner shape from the original was applied.`, 'info');
        await yieldUI(); checkCancel();

        logLine(`${LABEL[side]}: compiling ${S.format === 'dxt5' ? 'DXT5' : 'RGBA8888'} color texture with mipmaps…`, 'info');
        const color = await compileTexture(id.data, ATLAS, ATLAS, { format: S.format, mips: true });
        checkCancel();
        files.push({ path: c.color + '_c', data: color });
        logLine(`${LABEL[side]}: color ${fmtBytes(color.length)}`, 'success');
        tick(); await yieldUI();

        if (nrmOn(sd) && maps.normal) {
          logLine(`${LABEL[side]}: compiling normal map…`, 'info');
          const nTex = await compileTexture(LogoMaps.packNormal(maps.normal.x, maps.normal.y, ATLAS), ATLAS, ATLAS, { format: 'dxt5', mips: true, alphaWeighted: false });
          checkCancel();
          files.push({ path: c.normal + '_c', data: nTex });
          logLine(`${LABEL[side]}: normal ${fmtBytes(nTex.length)}`, 'success');
        }
        tick(); await yieldUI();

        if (maps.spec) {
          logLine(`${LABEL[side]}: compiling reflection and glow…`, 'info');
          const M = ATLAS >> 1;
          const packed = LogoMaps.packSpec(LogoMaps.half(maps.spec.refl, ATLAS), LogoMaps.half(maps.spec.bloom, ATLAS), M);
          const sTex = await compileTexture(packed, M, M, { format: 'dxt5', mips: true, alphaWeighted: false });
          checkCancel();
          files.push({ path: c.spec + '_c', data: sTex });
          logLine(`${LABEL[side]}: refl ${fmtBytes(sTex.length)}`, 'success');
        }
        tick(); await yieldUI();
      }
      checkCancel();
      await appendVmatFiles(files, list);
      await appendVmdlFiles(files, list);
      checkCancel();
      setStatus('Building VPK…');
      setProgress(92);
      await yieldUI();
      const vpk = VPKBuilder.build(files);
      const name = `pak${pad2(S.pak)}_dir.vpk`;
      const blob = new Blob([vpk], { type: 'application/octet-stream' });
      setProgress(100);
      setResult(blob, name, files.length);
      logLine(`${name} built (${fmtBytes(vpk.length)}, ${files.length} files) in ${((performance.now() - t0) / 1000).toFixed(1)}s`, 'success');
      setStatus('');
      toast('Banner VPK is ready');
    } catch (e) {
      if (e && e.message === CANCELLED) { logLine('Cancelled', 'warn'); setStatus('Cancelled'); }
      else { console.error(e); logLine(e.message || String(e), 'error'); setStatus(e.message || 'Failed to build the VPK.', 'error'); }
    } finally {
      S.cancel = false;
      setBusy(false);
    }
  }

  function download() {
    if (!S.resultBlob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(S.resultBlob);
    a.download = el.download.dataset.name || `pak${pad2(DEFAULT_PAK)}_dir.vpk`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  async function loadModels() {
    await Promise.all(SIDES.map(async (s) => {
      if (S.models[s] !== undefined) return;
      try {
        const r = await fetch(MODEL_URL[s]);
        S.models[s] = r.ok ? parseGLB(await r.arrayBuffer()) : null;
      } catch (e) { console.warn('model', MODEL_URL[s], e); S.models[s] = null; }
    }));
  }

  async function open() {
    el.modal.classList.add('active');
    primary = getComputedStyle(el.modal).getPropertyValue('--md-sys-color-primary').trim() || primary;
    try { await loadLayout(); } catch (e) { setStatus(e.message, 'error'); return; }
    const unsupported = checkSupport();
    if (unsupported) setStatus(unsupported, 'error');
    if (!GL.gl && GL.ok) {
      try { initGL(); } catch (e) { console.error(e); GL.ok = false; }
    }
    if (!GL.ok) {
      if (S.view === 'model') S.view = 'banner';
      setStatus('3D preview needs WebGL2, but you can still create the VPK.', 'error');
    }
    syncUI();
    loadGallery();
    if (GL.ok) {
      await loadModels();
      if (!S.models.radiant && !S.models.dire) {
        S.view = 'banner';
        setStatus('3D models not found in ' + BASE + 'template/, showing the flat view.', 'error');
      }
      for (const s of SIDES) refreshSide(s);
      syncUI();
    }
  }

  function init() {
    el = {
      modal: $('bannersModal'),
      sideBtns: [...document.querySelectorAll('#bnSide [data-side]')],
      dots: { radiant: document.querySelector('[data-dot="radiant"]'), dire: document.querySelector('[data-dot="dire"]') },
      sideName: $('bnSideName'), file: $('bnFile'), fileLabel: $('bnFileLabel'),
      modeBtns: [...document.querySelectorAll('#bnMode [data-mode]')], modeHint: $('bnModeHint'),
      fitOnly: [...document.querySelectorAll('.bn-fit-only')],
      zoom: $('bnZoom'), zoomVal: $('bnZoomVal'), reset: $('bnReset'), clear: $('bnClear'), clearTpl: $('bnClearTpl'),
      format: $('bnFormat'), pak: $('bnPak'), seasonal: $('bnSeasonal'), includeModels: $('bnIncludeModels'),
      generate: $('bnGenerate'), genIcon: $('bnGenIcon'), genText: $('bnGenText'),
      progressWrap: $('bnProgressWrap'), progressBar: $('bnProgressBar'), progressPct: $('bnProgressPct'),
      status: $('bnStatus'), stage: $('bnStage'), canvas: $('bnCanvas'), info: $('bnInfo'),
      viewBtns: [],
      result: $('bnResult'), resultText: $('bnResultText'), installHint: $('bnInstallHint'), download: $('bnDownload'),
      logBody: $('bnLogBody')
    };
    if (!el.modal) return;
    if (el.modal.dataset.bnInit) return;
    el.modal.dataset.bnInit = '1';
    el.stage.style.setProperty('background', 'var(--md-sys-color-surface-container-highest, var(--tl-card, #2b2930))', 'important');
    el.ctx = el.canvas.getContext('2d');
    injectUI();

    el.sideBtns.forEach(b => b.addEventListener('click', () => { S.side = b.dataset.side; syncUI(); }));
    el.file.addEventListener('change', () => { loadFile(el.file.files[0], S.side); el.file.value = ''; });
    el.modeBtns.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    el.zoom.addEventListener('input', () => setZoom(el.zoom.value / 100));
    el.reset.addEventListener('click', () => { const sd = cur(); sd.zoom = 1; sd.cx = sd.cy = 0.5; if (sd.img) compose(sd); syncUI(); adjust(S.side); });
    el.clear.addEventListener('click', () => {
      const sd = cur(); if (sd.img && sd.img.close) sd.img.close();
      Object.assign(sd, { img: null, name: '', mode: 'fit', zoom: 1, cx: 0.5, cy: 0.5 });
      compose(sd); setResult(null); syncUI(); adjust(S.side);
    });
    el.clearTpl.addEventListener('click', () => {
      const sd = cur(); sd.tpl = null; sd.tplAlpha = null; sd.tplName = '';
      compose(sd); setResult(null); syncUI(); adjust(S.side);
    });
    el.viewBtns.forEach(b => b.addEventListener('click', () => { S.view = b.dataset.view; syncUI(); }));

    el.pak.innerHTML = '';
    for (let i = 2; i <= 99; i++) { const o = document.createElement('option'); o.value = o.textContent = pad2(i); el.pak.appendChild(o); }
    el.pak.value = pad2(DEFAULT_PAK);
    if (window.MD3Select) el.modal.querySelectorAll('select.settings-select').forEach((s) => window.MD3Select.enhance(s));
    else el.modal.querySelectorAll('select.settings-select').forEach((s) => s.classList.add('md3-field'));
    el.pak.addEventListener('change', () => { S.pak = clamp(parseInt(el.pak.value, 10) || DEFAULT_PAK, 2, 99); setResult(null); });
    el.format.addEventListener('change', () => { S.format = el.format.value; setResult(null); });
    el.seasonal.addEventListener('change', () => { S.seasonal = el.seasonal.checked; setResult(null); });
    el.includeModels.addEventListener('change', () => { S.includeModels = el.includeModels.checked; setResult(null); });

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

    window.openBannerModal = open;
    window.pauseBannerTool = stopLoop;
  }

  document.addEventListener('i18n:change', () => {
    document.querySelectorAll('[data-i18n-raw]').forEach((node) => { node.textContent = window.t ? window.t(node.dataset.i18nRaw, node.dataset.i18nRaw) : node.dataset.i18nRaw; });
    document.querySelectorAll('[data-i18nRaw]').forEach((node) => { node.textContent = window.t ? window.t(node.dataset.i18nRaw, node.dataset.i18nRaw) : node.dataset.i18nRaw; });
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
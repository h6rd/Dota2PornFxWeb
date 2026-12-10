(function (root) {
  'use strict';

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function luma(rgba, n) {
    const L = new Float32Array(n * n);
    for (let i = 0; i < L.length; i++) L[i] = (rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114) / 255;
    return L;
  }

  function percentile(arr, p) {
    const bins = new Uint32Array(1024);
    for (let i = 0; i < arr.length; i++) bins[Math.min(1023, Math.max(0, (arr[i] * 1023) | 0))]++;
    const target = arr.length * p;
    let acc = 0;
    for (let i = 0; i < 1024; i++) { acc += bins[i]; if (acc >= target) return i / 1023; }
    return 1;
  }

  function blur(src, n) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, a = src[y * n + Math.max(0, x - 1)], c = src[y * n + Math.min(n - 1, x + 1)];
      tmp[i] = (a + 2 * src[i] + c) / 4;
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const a = tmp[Math.max(0, y - 1) * n + x], c = tmp[Math.min(n - 1, y + 1) * n + x];
      out[y * n + x] = (a + 2 * tmp[y * n + x] + c) / 4;
    }
    return out;
  }

  function makeSpec(rgba, n, opts) {
    opts = opts || {};
    const shine = opts.shine == null ? 1 : opts.shine, glow = opts.glow == null ? 1 : opts.glow;
    const L = luma(rgba, n);
    const lo = percentile(L, 0.05), hi = percentile(L, 0.99);
    const flat = hi - lo < 0.03;
    const refl = new Uint8Array(n * n), bloom = new Uint8Array(n * n);
    for (let i = 0; i < L.length; i++) {
      const t = flat ? L[i] : clamp((L[i] - lo) / (hi - lo), 0, 1);
      const r0 = Math.pow(t, 0.85) * 0.95;
      refl[i] = Math.round(clamp(r0 * shine, 0, 1) * 255);
      bloom[i] = Math.round(clamp(smooth(0.15, 1, r0) * 0.75 * glow, 0, 1) * 255);
    }
    return { refl, bloom };
  }

  function makeNormal(rgba, n, opts) {
    opts = opts || {};
    const relief = opts.relief == null ? 1 : opts.relief;
    const H = blur(luma(rgba, n), n);
    const gx = new Float32Array(n * n), gy = new Float32Array(n * n);
    let sum = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      gx[i] = (H[y * n + Math.min(n - 1, x + 1)] - H[y * n + Math.max(0, x - 1)]) * 0.5;
      gy[i] = (H[Math.min(n - 1, y + 1) * n + x] - H[Math.max(0, y - 1) * n + x]) * 0.5;
      sum += gx[i] * gx[i] + gy[i] * gy[i];
    }
    const std = Math.sqrt(sum / (2 * n * n));
    const k = std > 1e-5 ? 0.26 / std * relief : 0;
    const X = new Uint8Array(n * n), Y = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) {
      let nx = -gx[i] * k, ny = gy[i] * k;
      if (rgba[i * 4 + 3] < 128) { nx = 0; ny = 0; }
      const len = Math.hypot(nx, ny, 1);
      X[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
      Y[i] = Math.round((ny / len * 0.5 + 0.5) * 255);
    }
    return { x: X, y: Y };
  }

  function half(src, n) {
    const m = n >> 1, out = new Uint8Array(m * m);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      const i = y * 2 * n + x * 2;
      out[y * m + x] = (src[i] + src[i + 1] + src[i + n] + src[i + n + 1] + 2) >> 2;
    }
    return out;
  }

  function packSpec(refl, bloom, n) {
    const out = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { out[i * 4] = refl[i]; out[i * 4 + 1] = 0; out[i * 4 + 2] = bloom[i]; out[i * 4 + 3] = 255; }
    return out;
  }

  function packNormal(nx, ny, n) {
    const out = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { out[i * 4] = 0; out[i * 4 + 1] = ny[i]; out[i * 4 + 2] = 0; out[i * 4 + 3] = nx[i]; }
    return out;
  }

  function shade(rgba, normal, spec, n) {
    const out = new Uint8ClampedArray(n * n * 4);
    const l = [-0.45, -0.55, 0.7], ll = Math.hypot(l[0], l[1], l[2]); l[0] /= ll; l[1] /= ll; l[2] /= ll;
    const h = [l[0], l[1], l[2] + 1]; const hl = Math.hypot(h[0], h[1], h[2]); h[0] /= hl; h[1] /= hl; h[2] /= hl;
    for (let i = 0; i < n * n; i++) {
      const x = normal.x[i] / 127.5 - 1, y = normal.y[i] / 127.5 - 1, z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
      const diff = Math.max(0, x * l[0] + y * l[1] + z * l[2]);
      const sp = Math.pow(Math.max(0, x * h[0] + y * h[1] + z * h[2]), 28) * (spec.refl[i] / 255) * 1.4;
      const g = 0.3 + 0.8 * diff;
      for (let c = 0; c < 3; c++) out[i * 4 + c] = rgba[i * 4 + c] * g + sp * 255 + spec.bloom[i] * 0.12;
      out[i * 4 + 3] = rgba[i * 4 + 3];
    }
    return out;
  }

  const api = { makeSpec, makeNormal, half, packSpec, packNormal, shade, luma };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LogoMaps = api;
})(typeof self !== 'undefined' ? self : this);

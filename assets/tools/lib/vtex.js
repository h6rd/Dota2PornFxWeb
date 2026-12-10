(function (root) {
  'use strict';

  const FORMAT = { DXT5: 2, RGBA8888: 4 };

  function downsample(src, w, h, weighted) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
    const dst = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let sr = 0, sg = 0, sb = 0, sa = 0, pr = 0, pg = 0, pb = 0, n = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = Math.min(w - 1, x * 2 + dx), sy = Math.min(h - 1, y * 2 + dy);
            const i = (sy * w + sx) * 4;
            const a = src[i + 3];
            const wt = weighted === false ? 1 : a;
            sr += src[i] * wt; sg += src[i + 1] * wt; sb += src[i + 2] * wt; sa += a;
            pr += src[i]; pg += src[i + 1]; pb += src[i + 2]; n++;
          }
        }
        const o = (y * nw + x) * 4;
        const wsum = weighted === false ? n : sa;
        if (wsum > 0) { dst[o] = sr / wsum; dst[o + 1] = sg / wsum; dst[o + 2] = sb / wsum; }
        else { dst[o] = pr / n; dst[o + 1] = pg / n; dst[o + 2] = pb / n; }
        dst[o + 3] = sa / n;
      }
    }
    return { w: nw, h: nh, data: dst };
  }

  function buildMips(rgba, w, h, full, weighted) {
    const out = [{ w, h, data: rgba }];
    if (!full) return out;
    let cur = out[0];
    while (cur.w > 1 || cur.h > 1) { cur = downsample(cur.data, cur.w, cur.h, weighted); out.push(cur); }
    return out;
  }

  const e5 = (v) => (v << 3) | (v >> 2);
  const e6 = (v) => (v << 2) | (v >> 4);

  function encodeBlock(src, w, h, bx, by, out, o) {
    const R = new Float32Array(16), G = new Float32Array(16), B = new Float32Array(16), A = new Uint8Array(16);
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const x = Math.min(w - 1, bx * 4 + i), y = Math.min(h - 1, by * 4 + j);
        const p = (y * w + x) * 4, k = j * 4 + i;
        R[k] = src[p]; G[k] = src[p + 1]; B[k] = src[p + 2]; A[k] = src[p + 3];
      }
    }

    let amin = 255, amax = 0;
    for (let k = 0; k < 16; k++) { if (A[k] < amin) amin = A[k]; if (A[k] > amax) amax = A[k]; }
    out[o] = amax; out[o + 1] = amin;
    if (amax === amin) {
      for (let k = 2; k < 8; k++) out[o + k] = 0;
    } else {
      const pal = [amax, amin];
      for (let i = 1; i <= 6; i++) pal.push(((7 - i) * amax + i * amin) / 7);
      let bits = 0n;
      for (let k = 0; k < 16; k++) {
        let best = 0, bd = 1e9;
        for (let q = 0; q < 8; q++) { const d = Math.abs(A[k] - pal[q]); if (d < bd) { bd = d; best = q; } }
        bits |= BigInt(best) << BigInt(3 * k);
      }
      for (let k = 0; k < 6; k++) out[o + 2 + k] = Number((bits >> BigInt(8 * k)) & 0xFFn);
    }

    let mr = 0, mg = 0, mb = 0;
    for (let k = 0; k < 16; k++) { mr += R[k]; mg += G[k]; mb += B[k]; }
    mr /= 16; mg /= 16; mb /= 16;
    let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
    for (let k = 0; k < 16; k++) {
      const r = R[k] - mr, g = G[k] - mg, b = B[k] - mb;
      cxx += r * r; cxy += r * g; cxz += r * b; cyy += g * g; cyz += g * b; czz += b * b;
    }
    let vx = 0.57735, vy = 0.57735, vz = 0.57735;
    for (let it = 0; it < 6; it++) {
      const nx = cxx * vx + cxy * vy + cxz * vz;
      const ny = cxy * vx + cyy * vy + cyz * vz;
      const nz = cxz * vx + cyz * vy + czz * vz;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-6) break;
      vx = nx / len; vy = ny / len; vz = nz / len;
    }
    let tmin = 1e9, tmax = -1e9;
    for (let k = 0; k < 16; k++) {
      const t = (R[k] - mr) * vx + (G[k] - mg) * vy + (B[k] - mb) * vz;
      if (t < tmin) tmin = t; if (t > tmax) tmax = t;
    }
    const q565 = (r, g, b) => {
      const cl = (v) => Math.max(0, Math.min(255, v));
      const r5 = Math.round(cl(r) * 31 / 255), g6 = Math.round(cl(g) * 63 / 255), b5 = Math.round(cl(b) * 31 / 255);
      return (r5 << 11) | (g6 << 5) | b5;
    };
    let c0 = q565(mr + vx * tmax, mg + vy * tmax, mb + vz * tmax);
    let c1 = q565(mr + vx * tmin, mg + vy * tmin, mb + vz * tmin);
    const flip = c0 < c1;
    if (flip) { const t = c0; c0 = c1; c1 = t; }
    const dec = (c) => [e5(c >> 11), e6((c >> 5) & 63), e5(c & 31)];
    const p0 = dec(c0), p1 = dec(c1);
    const pal = [p0, p1,
      [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3, (2 * p0[2] + p1[2]) / 3],
      [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3, (p0[2] + 2 * p1[2]) / 3]];
    let idx = 0;
    if (c0 !== c1) {
      for (let k = 0; k < 16; k++) {
        let best = 0, bd = 1e12;
        for (let q = 0; q < 4; q++) {
          const dr = R[k] - pal[q][0], dg = G[k] - pal[q][1], db = B[k] - pal[q][2];
          const d = dr * dr + dg * dg + db * db;
          if (d < bd) { bd = d; best = q; }
        }
        idx |= best << (2 * k);
      }
    }
    out[o + 8] = c0 & 255; out[o + 9] = c0 >> 8;
    out[o + 10] = c1 & 255; out[o + 11] = c1 >> 8;
    out[o + 12] = idx & 255; out[o + 13] = (idx >>> 8) & 255; out[o + 14] = (idx >>> 16) & 255; out[o + 15] = (idx >>> 24) & 255;
  }

  function encodeDXT5(m) {
    const bw = Math.max(1, (m.w + 3) >> 2), bh = Math.max(1, (m.h + 3) >> 2);
    const out = new Uint8Array(bw * bh * 16);
    let o = 0;
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 16) encodeBlock(m.data, m.w, m.h, bx, by, out, o);
    return out;
  }

  function concat(parts) {
    let n = 0; parts.forEach(p => n += p.length);
    const out = new Uint8Array(n); let o = 0;
    parts.forEach(p => { out.set(p, o); o += p.length; });
    return out;
  }
  const pad16 = (n) => (16 - (n % 16)) % 16;

  function buildRedi() {
    const b = new Uint8Array(80), dv = new DataView(b.buffer);
    for (let i = 0; i < 10; i++) { dv.setUint32(i * 8, 80 - i * 8, true); dv.setUint32(i * 8 + 4, 0, true); }
    return b;
  }

  function buildData(w, h, fmt, numMips, refl) {
    const META = 128;
    const b = new Uint8Array(40 + 12 + META), dv = new DataView(b.buffer);
    dv.setUint16(0, 1, true);
    dv.setUint16(2, 0, true);
    for (let i = 0; i < 4; i++) dv.setFloat32(4 + i * 4, refl[i], true);
    dv.setUint16(20, w, true); dv.setUint16(22, h, true); dv.setUint16(24, 1, true);
    dv.setUint8(26, fmt); dv.setUint8(27, numMips);
    dv.setUint32(28, 0, true);
    dv.setUint32(32, 8, true);
    dv.setUint32(36, 1, true);
    dv.setUint32(40, 3, true);
    dv.setUint32(44, 8, true);
    dv.setUint32(48, META, true);
    const m = 52;
    dv.setUint16(m + 2, w, true); dv.setUint16(m + 4, h, true);
    dv.setInt16(m + 6, 0, true);
    for (let i = 0; i < 4; i++) { dv.setFloat32(m + 8 + i * 4, 0, true); dv.setFloat32(m + 24 + i * 4, 1, true); }
    return b;
  }

  function compile(rgba, w, h, opts) {
    opts = opts || {};
    if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192)) throw new Error('VTEX: bad size');
    const fmtName = (opts.format || 'dxt5').toLowerCase();
    const fmt = fmtName === 'rgba8888' ? FORMAT.RGBA8888 : FORMAT.DXT5;
    const mips = buildMips(rgba, w, h, opts.mips !== false, opts.alphaWeighted);

    const bufs = mips.map(m => fmt === FORMAT.DXT5 ? encodeDXT5(m) : new Uint8Array(m.data.buffer, m.data.byteOffset, m.w * m.h * 4));
    const texData = concat(bufs.slice().reverse());

    let r = 0, g = 0, b = 0, n = w * h;
    for (let i = 0; i < n; i++) { r += rgba[i * 4]; g += rgba[i * 4 + 1]; b += rgba[i * 4 + 2]; }
    const refl = [r / n / 255, g / n / 255, b / n / 255, 1];

    const redi = buildRedi();
    const data = buildData(w, h, fmt, mips.length, refl);

    const tableEnd = 16 + 2 * 12;
    const rediOff = tableEnd + pad16(tableEnd);
    const dataOff = rediOff + redi.length + pad16(rediOff + redi.length);
    const dataEnd = dataOff + data.length;
    const total = dataEnd + texData.length;

    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, dataEnd, true);
    dv.setUint16(4, 12, true);
    dv.setUint16(6, 1, true);
    dv.setUint32(8, 8, true);
    dv.setUint32(12, 2, true);
    const tag = (s) => s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24);
    dv.setUint32(16, tag('REDI'), true); dv.setUint32(20, rediOff - 20, true); dv.setUint32(24, redi.length, true);
    dv.setUint32(28, tag('DATA'), true); dv.setUint32(32, dataOff - 32, true); dv.setUint32(36, data.length, true);
    out.set(redi, rediOff);
    out.set(data, dataOff);
    out.set(texData, dataEnd);
    return out;
  }

  const api = { compile, FORMAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VTexCompiler = api;
})(typeof self !== 'undefined' ? self : this);
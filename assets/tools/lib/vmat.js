(function (root) {
  'use strict';
  const NTRO_B64 = 'BAAAABAAAAAIAAAAAAAAAAAAAAAEAAAAv1mLZ6oBAAAlQabgAAAAAGgABAAAAAAAsAEAAA4AAAAAAAAABAAAAIubbtMhBAAAN9ZimgAAAAAIAAQAAYFZ/CAEAAABAAAAAAAAAAQAAAABgVn8nAQAAE5v7l4AAAAABAAEAAAAAACYBAAAAQAAAAAAAAAEAAAAXpZKU/kAAAD6254cAAAAAAgABAABgVn8/AAAAAEAAAAAAAAABAAAAKmUYPcUBAAAI5swNAAAAAAUAAQAAYFZ/BgEAAABAAAAAAAAAAQAAACqj/IrcAAAAM/kSBwAAAAAEAAIAAGBWfx0AAAAAQAAAAAAAAAEAAAAFt0leB8DAAAXVxPMAAAAAAwABAABgVn8JAMAAAEAAAAAAAAABAAAAAzql+9lAwAARgtE4gAAAAAIAAQAAYFZ/GgDAAABAAAAAAAAAE1hdGVyaWFsUGFyYW1UZXh0dXJlX3QAABgAAAAAAAgAAAAAAAAAAAB2dGV4AwAAAG1fcFZhbHVlAE1hdGVyaWFsUGFyYW1GbG9hdF90AAAAGAAAAAAABAAAAAAAAAAAAAAAAAASAAAAbV9mbFZhbHVlAE1hdGVyaWFsUmVzb3VyY2VEYXRhX3QAAAAAUAEAAAAAAAAAAAAAAAAAAAAAAAAfAAAARwEAAAAABAAAAAAAAAAAAAAAAAAfAAAAPAEAAAAACABAAQAAAQAAAIubbtMBAAAAMQEAAAAAEAA3AQAAAQAAAF6WSlMBAAAAKAEAAAAAGAAvAQAAAQAAAKmUYPcBAAAAIAEAAAAAIAAoAQAAAQAAAKqP8isBAAAAGQEAAAAAKAAhAQAAAQAAABbdJXgBAAAAEgEAAAAAMAAhAQAAAQAAABbdJXgBAAAAEgEAAAAAOAAaAQAAAQAAAIubbtMBAAAACwEAAAAAQAAVAQAAAQAAAF6WSlMBAAAABgEAAAAASAARAQAAAQAAAKmUYPcBAAAAAgEAAAAAUAAOAQAAAQAAAKqP8isBAAAA/wAAAAAAWAAKAQAAAQAAAAzql+8BAAAA+wAAAAAAYAAKAQAAAQAAAAAAAAAfAAAAbV9tYXRlcmlhbE5hbWUAbV9zaGFkZXJOYW1lAG1faW50UGFyYW1zAARtX2Zsb2F0UGFyYW1zAARtX3ZlY3RvclBhcmFtcwAEbV90ZXh0dXJlUGFyYW1zAARtX2R5bmFtaWNQYXJhbXMABG1fZHluYW1pY1RleHR1cmVQYXJhbXMABG1faW50QXR0cmlidXRlcwAEbV9mbG9hdEF0dHJpYnV0ZXMABG1fdmVjdG9yQXR0cmlidXRlcwAEbV90ZXh0dXJlQXR0cmlidXRlcwAEbV9zdHJpbmdBdHRyaWJ1dGVzAARtX3JlbmRlckF0dHJpYnV0ZXNVc2VkAARNYXRlcmlhbFBhcmFtQnVmZmVyX3QAAAAAGAAAAAAABAAYAAAAAQAAAAAAAAALAAAAbV92YWx1ZQAETWF0ZXJpYWxQYXJhbUludF90ABgAAAAAAAQAAAAAAAAAAAAAAAAADgAAAG1fblZhbHVlAE1hdGVyaWFsUGFyYW1TdHJpbmdfdAAAGAAAAAAABAAAAAAAAAAAAAAAAAAfAAAAbV92YWx1ZQBNYXRlcmlhbFBhcmFtVmVjdG9yX3QAAAAYAAAAAAAEAAAAAAAAAAAAAAAAABcAAABtX3ZhbHVlAE1hdGVyaWFsUGFyYW1fdAAYAAAAAAAAAAAAAAAAAAAAAAAAAB8AAABtX25hbWUA';

  const b64 = (s) => {
    if (typeof atob === 'function') { const t = atob(s), o = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; }
    return new Uint8Array(Buffer.from(s, 'base64'));
  };
  const utf8 = (s) => new TextEncoder().encode(s);
  const align = (n, a) => (n + a - 1) & ~(a - 1);

  function resourceId(name) {
    let h = 0xcbf29ce484222325n;
    const b = utf8(name.toLowerCase());
    for (let i = 0; i < b.length; i++) { h ^= BigInt(b[i]); h = (h * 0x100000001b3n) & 0xFFFFFFFFFFFFFFFFn; }
    return h === 0n ? 1n : h;
  }

  function buildData(m) {
    const HEAD = 0x68;
    let buf = new Uint8Array(4096), dv = new DataView(buf.buffer), pos = HEAD;
    const ensure = (n) => {
      if (pos + n <= buf.length) return;
      const nb = new Uint8Array(Math.max(buf.length * 2, pos + n)); nb.set(buf); buf = nb; dv = new DataView(buf.buffer);
    };
    const padTo = (a) => { const t = align(pos, a); ensure(t - pos); pos = t; };
    const str = (fieldOff, s) => {
      const b = utf8(s); ensure(b.length + 1);
      dv.setUint32(fieldOff, pos - fieldOff, true);
      buf.set(b, pos); pos += b.length; buf[pos++] = 0;
    };

    str(0, m.name);
    str(4, m.shader);

    const arrays = [
      [0x08, m.ints, 8, 4, (o, it) => { str(o, it.name); dv.setInt32(o + 4, it.value, true); }],
      [0x10, m.floats, 8, 4, (o, it) => { str(o, it.name); dv.setFloat32(o + 4, it.value, true); }],
      [0x18, m.vectors, 20, 4, (o, it) => { str(o, it.name); for (let i = 0; i < 4; i++) dv.setFloat32(o + 4 + i * 4, it.value[i] || 0, true); }],
      [0x20, m.textures, 16, 8, (o, it) => { str(o, it.name); dv.setBigUint64(o + 8, resourceId(it.path), true); }],
      [0x38, m.intAttrs, 8, 4, (o, it) => { str(o, it.name); dv.setInt32(o + 4, it.value, true); }],
      [0x40, m.floatAttrs, 8, 4, (o, it) => { str(o, it.name); dv.setFloat32(o + 4, it.value, true); }],
      [0x58, m.stringAttrs, 8, 4, (o, it) => { str(o, it.name); str(o + 4, it.value); }],
      [0x60, m.renderAttrs, 4, 4, (o, it) => { str(o, it); }]
    ].sort((a, b) => a[0] - b[0]);

    for (const [field, items, size, al, write] of arrays) {
      if (!items || !items.length) continue;
      padTo(al);
      ensure(items.length * size);
      const start = pos;
      dv.setUint32(field, start - field, true);
      dv.setUint32(field + 4, items.length, true);
      pos += items.length * size;
      items.forEach((it, i) => write(start + i * size, it));
    }
    padTo(8);
    return buf.slice(0, pos);
  }

  const VS_SIGNATURE = "<!-- schema text {7e125a45-3d83-4043-b292-9e24f8ef27b4} generic {198980d8-3a93-4919-b4c6-dd1fb07a3a4b} -->\nVsInputSignature_t VsInputSignature_t_0\n{\n\tVsInputSignatureElement_t[] m_elems = \n\t[\n\t\tVsInputSignatureElement_t\n\t\t{\n\t\t\tstring m_pName = \"vBlendIndices\"\n\t\t\tstring m_pSemantic = \"BlendIndices\"\n\t\t\tstring m_pD3DSemanticName = \"BLENDINDICES\"\n\t\t\tint m_nD3DSemanticIndex = 0\n\t\t},\n\t\tVsInputSignatureElement_t\n\t\t{\n\t\t\tstring m_pName = \"vBlendWeight\"\n\t\t\tstring m_pSemantic = \"BlendWeight\"\n\t\t\tstring m_pD3DSemanticName = \"BLENDWEIGHT\"\n\t\t\tint m_nD3DSemanticIndex = 0\n\t\t},\n\t\tVsInputSignatureElement_t\n\t\t{\n\t\t\tstring m_pName = \"vNormalOs\"\n\t\t\tstring m_pSemantic = \"OptionallyCompressedTangentFrame\"\n\t\t\tstring m_pD3DSemanticName = \"NORMAL\"\n\t\t\tint m_nD3DSemanticIndex = 0\n\t\t},\n\t\tVsInputSignatureElement_t\n\t\t{\n\t\t\tstring m_pName = \"vPositionOs\"\n\t\t\tstring m_pSemantic = \"PosXyz\"\n\t\t\tstring m_pD3DSemanticName = \"POSITION\"\n\t\t\tint m_nD3DSemanticIndex = 0\n\t\t},\n\t\tVsInputSignatureElement_t\n\t\t{\n\t\t\tstring m_pName = \"vTexCoord\"\n\t\t\tstring m_pSemantic = \"LowPrecisionUv\"\n\t\t\tstring m_pD3DSemanticName = \"TEXCOORD\"\n\t\t\tint m_nD3DSemanticIndex = 0\n\t\t},\n\t\tVsInputSignatureElement_t\n\t\t{\n\t\t\tstring m_pName = \"vTransformTextureUV\"\n\t\t\tstring m_pSemantic = \"InstanceTransformUv\"\n\t\t\tstring m_pD3DSemanticName = \"TEXCOORD\"\n\t\t\tint m_nD3DSemanticIndex = 13\n\t\t}\n\t]\n}";

  function buildRedi() {
    const key = utf8('VSInputSignature'), val = utf8(VS_SIGNATURE);
    const b = new Uint8Array(80 + 8 + key.length + 1 + val.length + 1), dv = new DataView(b.buffer);
    for (let i = 0; i < 9; i++) dv.setUint32(i * 8, 80 - i * 8, true);   // empty lists
    dv.setUint32(72, 8, true); dv.setUint32(76, 1, true);                // ExtraStringData: one entry
    const e = 80, keyPos = 88, valPos = keyPos + key.length + 1;
    dv.setUint32(e, keyPos - e, true); dv.setUint32(e + 4, valPos - (e + 4), true);
    b.set(key, keyPos); b.set(val, valPos);
    return b;
  }

  function buildRerl(refs) {
    if (!refs.length) return new Uint8Array(8).fill(0);
    const names = refs.map(r => utf8(r.name));
    const entries = 16 * refs.length;
    let total = 8 + entries; names.forEach(n => total += n.length + 1);
    const b = new Uint8Array(total), dv = new DataView(b.buffer);
    dv.setUint32(0, 8, true); dv.setUint32(4, refs.length, true);
    let strOff = 0;
    refs.forEach((r, i) => {
      const e = 8 + i * 16;
      dv.setBigUint64(e, resourceId(r.path), true);
      dv.setUint32(e + 8, (entries - i * 16 - 8) + strOff, true);
      dv.setUint32(e + 12, 0, true);
      b.set(names[i], 8 + entries + strOff); strOff += names[i].length + 1;
    });
    return b;
  }

  function compile(m) {
    m = Object.assign({ ints: [], floats: [], vectors: [], textures: [], intAttrs: [], floatAttrs: [], stringAttrs: [], renderAttrs: [] }, m);
    const rerl = buildRerl(m.textures.map(t => ({ name: t.path, path: t.path })));
    const redi = buildRedi(), ntro = b64(NTRO_B64), data = buildData(m);

    const tableEnd = 16 + 4 * 12;
    const rerlOff = tableEnd, rediOff = rerlOff + rerl.length, ntroOff = rediOff + redi.length;
    const dataOff = align(ntroOff + ntro.length, 16), total = dataOff + data.length;
    const out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, total, true); dv.setUint16(4, 12, true); dv.setUint16(6, 0, true);
    dv.setUint32(8, 8, true); dv.setUint32(12, 4, true);
    [['RERL', rerlOff, rerl.length], ['REDI', rediOff, redi.length], ['NTRO', ntroOff, ntro.length], ['DATA', dataOff, data.length]].forEach(([t, off, len], i) => {
      const e = 16 + i * 12;
      for (let k = 0; k < 4; k++) out[e + k] = t.charCodeAt(k);
      dv.setUint32(e + 4, off - (e + 4), true); dv.setUint32(e + 8, len, true);
    });
    out.set(rerl, rerlOff); out.set(redi, rediOff); out.set(ntro, ntroOff); out.set(data, dataOff);
    return out;
  }

  const api = { compile, buildData, resourceId };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VMatCompiler = api;
})(typeof self !== 'undefined' ? self : this);

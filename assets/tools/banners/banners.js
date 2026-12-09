(function () {
  'use strict';

  const BASE = 'assets/tools/banners/';
  const LAYOUT_URL = { radiant: BASE + 'template/layout.png', dire: BASE + 'template/layout_dire.png' };
  const GALLERY = BASE + 'gallery/';
  const ATLAS = 512;
  const DEFAULT_PAK = 2;

  const TEX = {
    radiant: [
      'materials/models/props_teams/team_banner_radiant_color_psd_2f5b8982.vtex_c',
      'maps/cavern_assets/models/teams/team_banner_radiant_cavern_color_psd_2a975198.vtex_c',
      'maps/crownfall_assets/banners/banner_radiant_crownfall_color_psd_52c1a4c.vtex_c',
      'maps/jungle_assets/teams/team_banner_radiant_jungle_color_psd_e89e27f9.vtex_c',
      'maps/reef_assets/props/teams/team_banner_radiant_reef_color_psd_f602da22.vtex_c',
      'maps/summer_assets/teams/team_banner_radiant_summer_color_psd_d024980b.vtex_c',
      'maps/ti10_assets/banners/team_banner_radiant_ti10_color_psd_5efae7d7.vtex_c',
      'materials/models/props_carnival/carnival_banner/carnival_banner_radiant_color_psd_6729defb.vtex_c',
      'materials/models/props_teams/team_banner_radiant_autumn_color_psd_df86358f.vtex_c',
      'materials/models/props_teams/team_banner_radiant_coloseum_color_psd_67c50988.vtex_c',
      'materials/models/props_teams/team_banner_radiant_desert_color_psd_64f83b2f.vtex_c',
      'materials/models/props_teams/team_banner_radiant_spring_color_psd_a27f431d.vtex_c',
      'materials/models/props_teams/team_banner_radiant_winter_color_psd_37a5efcf.vtex_c',
      'materials/models/promotional/team_banner_radiant_artifact_color_psd_511407e9.vtex_c',
      'materials/models/props_teams/team_banner_radiant_newyear_color_psd_591afd06.vtex_c',
    ],
    dire: [
      'materials/models/props_teams/team_banner_dire_color_psd_92d1e7b6.vtex_c',
      'maps/cavern_assets/models/teams/team_banner_dire_cavern_color_psd_57b4b3c.vtex_c',
      'maps/crownfall_assets/banners/banner_dire_crownfall_color_psd_bbe0bd0e.vtex_c',
      'maps/jungle_assets/teams/team_banner_dire_jungle_color_psd_ef99a24a.vtex_c',
      'maps/reef_assets/props/teams/team_banner_dire_reef_color_psd_ff9c573f.vtex_c',
      'maps/summer_assets/teams/team_banner_dire_summer_color_psd_fd21ed08.vtex_c',
      'maps/ti10_assets/banners/team_banner_dire_ti10_color_psd_eb38bd62.vtex_c',
      'materials/models/props_carnival/carnival_banner/carnival_banner_dire_color_psd_a39ff8a8.vtex_c',
      'materials/models/props_teams/team_banner_dire_autumn_color_psd_2b7eb4ad.vtex_c',
      'materials/models/props_teams/team_banner_dire_coloseum_color_psd_ec6191aa.vtex_c',
      'materials/models/props_teams/team_banner_dire_desert_color_psd_11099b0.vtex_c',
      'materials/models/props_teams/team_banner_dire_spring_color_psd_119a24d0.vtex_c',
      'materials/models/props_teams/team_banner_dire_winter_color_psd_4b526e.vtex_c',
      'materials/models/props_teams/team_banner_dire_burnt_color_psd_6f4959d1.vtex_c',
      'materials/models/props_teams/team_diretide_banner_dire_color_psd_718241c1.vtex_c',
    ]
  };

  const VMAT_SOURCE = {
    radiant: BASE + 'template/team_banner_radiant.vmat_c',
    dire: BASE + 'template/team_banner_dire.vmat_c'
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

  async function loadOriginalVmat(side) {
    const path = VMAT_SOURCE[side];
    const url = new URL('/' + path, location.origin).href;
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`Missing original ${LABEL[side]} material: ${path} (HTTP ${response.status}). Put the original material file in the banners/template folder.`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  async function appendVmatFiles(files, sides) {
    for (const side of sides) {
      checkCancel();
      logLine(`${LABEL[side]}: loading original compiled material…`, 'info');
      const data = await loadOriginalVmat(side);
      for (const path of VMAT_PATHS[side]) files.push({ path, data });
      logLine(`${LABEL[side]}: added ${VMAT_PATHS[side].length} material files`, 'success');
    }
  }

  const VMDL_SOURCE = {
    radiant: BASE + 'template/banner_radiant.vmdl_c',
    dire: BASE + 'template/banner_dire_small.vmdl_c'
  };

  const VMDL_PATHS = {
    radiant: ['models/props_teams/banner_radiant.vmdl_c'],
    dire: ['models/props_teams/banner_dire.vmdl_c']
  };

  async function loadOriginalVmdl(side) {
    const path = VMDL_SOURCE[side];
    const url = new URL('/' + path, location.origin).href;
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

  const texPaths = (side, all) => all ? TEX[side] : TEX[side].slice(0, 1);

  const newSide = () => ({ img: null, name: '', tpl: null, tplName: '', mode: 'fit', zoom: 1, cx: 0.5, cy: 0.5, atlas: document.createElement('canvas') });
  const S = {
    side: 'radiant', view: 'banner', format: 'dxt5', pak: DEFAULT_PAK, seasonal: true, includeModels: false,
    busy: false, cancel: false, resultBlob: null,
    sides: { radiant: newSide(), dire: newSide() },
    layout: null
  };

  let el = {}, rafId = 0, primary = '#d0bcff';
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtBytes = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
  const yieldUI = () => new Promise((r) => setTimeout(r, 0));
  const cur = () => S.sides[S.side];
  const used = (sd) => !!(sd.img || sd.tpl);
  const iw = (img) => img.naturalWidth || img.width;
  const ih = (img) => img.naturalHeight || img.height;

  function toast(msg) { if (typeof window.showToast === 'function') window.showToast(msg); else console.warn(msg); }
  function setStatus(msg, kind) { el.status.textContent = msg || ''; el.status.className = 'upload-status bn-status' + (kind ? ' upload-status-' + kind : ''); }
  function logLine(msg, kind) {
    if (!el.logBody) return;
    const row = document.createElement('div');
    row.className = 'upload-preview-log-entry ' + (kind || '');
    row.innerHTML = '<span class="material-symbols-rounded">' +
      ({ info: 'info', success: 'check_circle', error: 'error', warn: 'warning' }[kind] || 'chevron_right') + '</span><span></span>';
    row.lastChild.textContent = msg;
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

  const VIEW = { bannerK: 540 / 512, atlasK: 440 / 512 };

  function render() {
    const ctx = el.ctx;
    ctx.clearRect(0, 0, CW, CH);
    const bg = ctx.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#17171d'); bg.addColorStop(1, '#0b0b0f');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, CW, CH);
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
          ctx.fillStyle = ((x + y) / 16) % 2 ? '#2c2c33' : '#24242a'; ctx.fillRect(x0 + x, top + y, 16, 16);
        }
        ctx.drawImage(sideSource(c.side), x0, top, size, size);
        ctx.restore();
        ctx.strokeStyle = S.side === c.side ? primary : 'rgba(255,255,255,.12)'; ctx.lineWidth = S.side === c.side ? 3 : 1;
        ctx.strokeRect(x0, top, size, size);
        pill(ctx, LABEL[c.side] + ' · 512×512', c.cx, 686, S.side === c.side);
      }
    }
  }

  const redraw = () => { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; render(); }); };
  const stopLoop = () => { cancelAnimationFrame(rafId); rafId = 0; };

  function syncUI() {
    const sd = cur();
    el.sideBtns.forEach(b => b.classList.toggle('active', b.dataset.side === S.side));
    for (const s of ['radiant', 'dire']) { const d = el.dots[s]; if (d) d.classList.toggle('on', used(S.sides[s])); }
    el.sideName.textContent = LABEL[S.side];
    el.fileLabel.textContent = sd.name || 'Choose file…';
    el.modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === sd.mode));
    el.fitOnly.forEach(n => { n.style.display = sd.mode === 'fit' ? '' : 'none'; });
    el.modeHint.textContent = sd.mode === 'fit'
      ? 'The picture fills the banner cloth, the banner shape is kept. Drag the preview to move it, scroll to zoom. Transparent areas become dark cloth.'
      : 'Use a ready 512×512 texture laid out like the original (banner on the left, top flap on the right). Its own alpha is kept.';
    el.zoom.value = Math.round(sd.zoom * 100);
    el.zoomVal.textContent = Math.round(sd.zoom * 100) + '%';
    el.clear.disabled = !sd.img;
    el.clearTpl.disabled = !sd.tpl;
    el.viewBtns.forEach(b => b.classList.toggle('active', b.dataset.view === S.view));
    updateInfo(); updateGenerateBtn(); redraw();
  }

  function updateInfo() {
    const sd = cur();
    if (!sd.img) { el.info.textContent = sd.tpl ? `Template: ${sd.tplName}` : `Showing the original ${LABEL[S.side]} banner.`; return; }
    const W = iw(sd.img), H = ih(sd.img);
    let t = `${sd.name} · ${W}×${H}`;
    if (sd.mode === 'fit') { if (place(sd).s > 1) t += ' · upscaled, may look soft'; }
    else if (W !== H) t += ' · will be stretched to 512×512';
    else if (W !== ATLAS) t += ' · will be resized to 512×512';
    el.info.textContent = t;
  }

  function updateGenerateBtn() {
    const any = used(S.sides.radiant) || used(S.sides.dire);
    const b = S.busy;
    el.generate.classList.toggle('is-cancel', b);
    el.genIcon.textContent = b ? 'close' : 'flag';
    el.genText.textContent = b ? (S.cancel ? 'Cancelling…' : 'Cancel') : 'Generate VPK';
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
    el.installHint.textContent = `${count} VPK files (textures, materials and models). Put ${name} into your game language folder, like any other VPK mod.`;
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
      syncUI();
    } catch (e) {
      console.error(e);
      toast(e.message || 'Cannot read this image.');
    }
  }

  function setMode(m) {
    const sd = cur(); if (sd.mode === m) return;
    sd.mode = m;
    if (used(sd)) { compose(sd); setResult(null); }
    syncUI();
  }
  function setZoom(z) {
    const sd = cur(); if (!sd.img || sd.mode !== 'fit') return;
    sd.zoom = clamp(z, 0.2, 4);
    settle(sd);
    compose(sd); setResult(null);
    el.zoom.value = Math.round(sd.zoom * 100); el.zoomVal.textContent = Math.round(sd.zoom * 100) + '%';
    updateInfo(); redraw();
  }
  function pan(dx, dy) {
    const sd = cur(); if (!sd.img || sd.mode !== 'fit') return;
    const r = place(sd);
    sd.cx -= dx / r.w; sd.cy -= dy / r.h;
    settle(sd); setResult(null);
    schedulePan(sd);
  }
  let panId = 0;
  function schedulePan(sd) {
    if (!panId) panId = requestAnimationFrame(() => { panId = 0; compose(sd); redraw(); });
  }

  function bindStage() {
    const st = el.stage;
    let drag = null;
    const canvasScale = () => CW / st.getBoundingClientRect().width;
    const viewK = () => S.view === 'banner' ? VIEW.bannerK : VIEW.atlasK;
    const sideAt = (clientX) => (clientX - st.getBoundingClientRect().left) < st.getBoundingClientRect().width / 2 ? 'radiant' : 'dire';

    st.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      st.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    });
    st.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) { drag.moved = true; st.classList.add('dragging'); }
      if (drag.moved) {
        const k = canvasScale() / viewK();
        pan((e.clientX - drag.lx) * k, (e.clientY - drag.ly) * k);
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
    st.addEventListener('wheel', (e) => {
      const sd = cur(); if (!sd.img || sd.mode !== 'fit') return;
      e.preventDefault();
      setZoom(sd.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    }, { passive: false });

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
      box.textContent = items.length ? '' : 'No presets yet.';
      const PAGE = 24;
      let shown = 0;
      const more = document.createElement('button');
      more.type = 'button'; more.className = 'bn-more'; more.textContent = 'Show more';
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
      compose(sd); setResult(null); syncUI();
    } catch (e) { console.error(e); toast('Could not load this template.'); }
  }

  const CANCELLED = 'cancelled';
  const checkCancel = () => { if (S.cancel) throw new Error(CANCELLED); };

  function checkSupport() {
    if (typeof VPKBuilder === 'undefined') return 'vpk.js failed to load.';
    if (typeof VTexCompiler === 'undefined') return 'vtex.js failed to load.';
    return null;
  }

  // compile off the main thread so the progress animation keeps running
  function compileTexture(rgba, format) {
    const sync = () => VTexCompiler.compile(rgba, ATLAS, ATLAS, { format, mips: true });
    return new Promise((resolve, reject) => {
      let worker, url;
      const done = () => { worker?.terminate(); if (url) URL.revokeObjectURL(url); };
      const fallback = () => { done(); try { resolve(sync()); } catch (e) { reject(e); } };
      try {
        const lib = new URL(BASE + 'vtex.js', document.baseURI).href;
        const code = `importScripts(${JSON.stringify(lib)});
          onmessage = (e) => {
            const out = VTexCompiler.compile(e.data.rgba, e.data.size, e.data.size, { format: e.data.format, mips: true });
            postMessage(out, [out.buffer]);
          };`;
        url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        worker = new Worker(url);
        worker.onmessage = (e) => { done(); resolve(e.data); };
        worker.onerror = (e) => { e.preventDefault(); fallback(); };
        worker.postMessage({ rgba, size: ATLAS, format });
      } catch (e) { fallback(); }
    });
  }

  async function generate() {
    if (S.busy) return;
    const unsupported = checkSupport();
    if (unsupported) { setStatus(unsupported, 'error'); return; }
    const list = ['radiant', 'dire'].filter(s => used(S.sides[s]));
    if (!list.length) { setStatus('Choose an image for at least one team.', 'error'); return; }

    S.cancel = false;
    if (el.logBody) el.logBody.innerHTML = '';
    setResult(null); setStatus(''); setBusy(true); setProgress(0);
    const t0 = performance.now();

    try {
      const files = [];
      let done = 0;
      for (const side of list) {
        checkCancel();
        const sd = S.sides[side];
        logLine(`${LABEL[side]}: preparing 512×512 texture…`, 'info');
        await yieldUI();
        compose(sd);
        const ctx = sd.atlas.getContext('2d', { willReadFrequently: true });
        const id = ctx.getImageData(0, 0, ATLAS, ATLAS);
        if (sd.mode === 'raw' || sd.tpl) bleed(id.data, ATLAS, ATLAS);
        if (sd.mode === 'raw' && sd.rawOpaque) logLine(`${LABEL[side]}: the file has no transparency, the banner shape from the original was applied.`, 'info');
        setProgress(((done + 0.3) / list.length) * 85);
        await yieldUI(); checkCancel();

        logLine(`${LABEL[side]}: compiling ${S.format === 'dxt5' ? 'DXT5' : 'RGBA8888'} texture with mipmaps…`, 'info');
        const tex = await compileTexture(id.data, S.format);
        checkCancel();
        const paths = texPaths(side, S.seasonal);
        paths.forEach(p => files.push({ path: p, data: tex }));
        logLine(`${LABEL[side]}: ${fmtBytes(tex.length)} × ${paths.length} file${paths.length > 1 ? 's' : ''}`, 'success');
        done++;
        setProgress((done / list.length) * 85);
        await yieldUI();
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

  async function open() {
    el.overlay.classList.add('active');
    el.modal.classList.add('active');
    if (typeof window.openModal === 'function') window.openModal();
    else document.body.classList.add('modal-open');
    primary = getComputedStyle(el.modal).getPropertyValue('--md-sys-color-primary').trim() || primary;
    try { await loadLayout(); } catch (e) { setStatus(e.message, 'error'); return; }
    const unsupported = checkSupport();
    if (unsupported) setStatus(unsupported, 'error');
    syncUI();
    loadGallery();
  }

  function close() {
    if (S.busy && !confirm('Generation is in progress. Cancel it and close?')) return;
    S.cancel = true;
    el.overlay.classList.remove('active');
    el.modal.classList.remove('active');
    if (typeof window.closeModal === 'function') window.closeModal();
    else document.body.classList.remove('modal-open');
    stopLoop();
  }

  function init() {
    el = {
      overlay: $('bannersOverlay'), modal: $('bannersModal'), closeBtn: $('closeBannersModal'),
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
      viewBtns: [...document.querySelectorAll('#bnView [data-view]')],
      result: $('bnResult'), resultText: $('bnResultText'), installHint: $('bnInstallHint'), download: $('bnDownload'),
      logBody: $('bnLogBody')
    };
    if (!el.modal) return;
    el.ctx = el.canvas.getContext('2d');

    el.closeBtn.addEventListener('click', close);
    el.overlay.addEventListener('click', close);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.modal.classList.contains('active')) close(); });

    el.sideBtns.forEach(b => b.addEventListener('click', () => { S.side = b.dataset.side; syncUI(); }));
    el.file.addEventListener('change', () => { loadFile(el.file.files[0], S.side); el.file.value = ''; });
    el.modeBtns.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    el.zoom.addEventListener('input', () => setZoom(el.zoom.value / 100));
    el.reset.addEventListener('click', () => { const sd = cur(); sd.zoom = 1; sd.cx = sd.cy = 0.5; if (sd.img) compose(sd); syncUI(); });
    el.clear.addEventListener('click', () => {
      const sd = cur(); if (sd.img && sd.img.close) sd.img.close();
      Object.assign(sd, { img: null, name: '', mode: 'fit', zoom: 1, cx: 0.5, cy: 0.5 });
      compose(sd); setResult(null); syncUI();
    });
    el.clearTpl.addEventListener('click', () => {
      const sd = cur(); sd.tpl = null; sd.tplAlpha = null; sd.tplName = '';
      compose(sd); setResult(null); syncUI();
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
    el.overlay.addEventListener('wheel', (e) => { e.stopPropagation(); e.preventDefault(); }, { passive: false });

    bindStage();
    el.generate.addEventListener('click', () => { if (S.busy) { S.cancel = true; updateGenerateBtn(); return; } generate(); });
    el.download.addEventListener('click', download);

    window.openBannerModal = open;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
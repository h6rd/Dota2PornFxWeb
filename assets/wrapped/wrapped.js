(() => {
  document.fonts.ready.then(() => document.documentElement.classList.add('fonts-loaded'));
  const now = new Date();
  const YEAR = Number(new URLSearchParams(location.search).get('year')) || (now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const SLIDE_MS = 7000;

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fmt = (n) => new Intl.NumberFormat('en-US').format(n);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const BASE = (() => {
    const h = location.hostname;
    const own = ['d2pfx.onrender.com', 'd2pfx.netlify.app', 'hrdq.codeberg.page', 'd2pfx.vercel.app', '127.0.0.1', 'localhost'];
    return own.some((x) => h === x || h.endsWith('.' + x)) ? '' : 'https://raw.githubusercontent.com/h6rd/Dota2PornFxWeb/main';
  })();

  const DATA_BASE = BASE ? `${BASE}/assets/data` : 'assets/data';
  const GITHUB_DATA = 'https://raw.githubusercontent.com/h6rd/Dota2PornFxWeb/main/assets/data';
  const API_DATA = 'https://d2pfx-counter.hrdqfck.workers.dev';
  const TOPOJSON_URL = 'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js';
  const LAND_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json';
  const CENTROIDS = (() => {
    const raw = 'RU,61,99;UA,49,32;BY,53.7,27.9;PL,52,19.4;DE,51.2,10.4;FR,46.6,2.5;GB,54,-2.5;IE,53.2,-8;ES,40,-3.7;PT,39.6,-8;IT,42.8,12.5;NL,52.2,5.5;BE,50.6,4.7;LU,49.8,6.1;CH,46.8,8.2;AT,47.6,14.1;CZ,49.8,15.5;SK,48.7,19.5;HU,47.2,19.5;RO,45.9,25;BG,42.7,25.5;GR,39,22;RS,44,21;HR,45.1,15.2;SI,46.1,14.8;BA,44,17.7;ME,42.7,19.3;MK,41.6,21.7;AL,41.1,20;XK,42.6,20.9;MD,47.2,28.4;LT,55.3,23.9;LV,56.9,24.9;EE,58.7,25.5;FI,64,26;SE,62,15;NO,61,9;DK,56,10;IS,64.9,-18.6;MT,35.9,14.4;CY,35,33;TR,39,35;GE,42.2,43.5;AM,40.2,45;AZ,40.3,47.7;KZ,48,67;UZ,41.4,64.5;KG,41.5,74.6;TJ,38.9,71;TM,39,59;MN,46.9,103.8;CN,35,103;JP,36.2,138.3;KR,36.5,127.9;KP,40,127;TW,23.7,121;HK,22.3,114.2;IN,22,79;PK,30,70;BD,23.7,90.3;LK,7.9,80.7;NP,28.4,84;MM,21.9,96;TH,15.5,101;VN,16,107.8;LA,18.2,103.9;KH,12.6,104.9;MY,4.2,102;SG,1.35,103.8;ID,-2.5,118;PH,12.9,122.8;BN,4.5,114.7;IL,31.4,35;PS,31.9,35.2;LB,33.9,35.9;JO,31,36.5;SY,35,38.5;IQ,33,43.7;IR,32.4,53.7;SA,24,45;AE,24,54;QA,25.3,51.2;KW,29.3,47.5;BH,26,50.5;OM,21.5,55.9;YE,15.6,48;AF,33.9,67.7;EG,26.8,30.8;LY,27,17;TN,34,9;DZ,28,2.6;MA,31.8,-7;SD,15,30;ET,9,40;KE,0.2,37.9;TZ,-6.4,34.9;UG,1.4,32.3;NG,9.1,8.7;GH,7.9,-1;CI,7.5,-5.5;SN,14.5,-14.5;CM,5.7,12.7;AO,-11.2,17.9;ZA,-29,24;ZW,-19,29.9;ZM,-13.1,27.8;MZ,-18.7,35.5;MG,-19,46.9;NA,-22,17;BW,-22.3,24.7;CD,-2.9,23.6;ML,17.6,-4;NE,17.6,8;TD,15.5,18.7;MR,20,-10.9;SO,5,46;RW,-1.9,29.9;MU,-20.3,57.6;US,39.8,-98.6;CA,56,-96;MX,23.6,-102.5;GT,15.7,-90.2;HN,14.8,-86.6;SV,13.8,-88.9;NI,12.9,-85;CR,9.9,-84;PA,8.5,-80;CU,21.5,-79.5;DO,18.9,-70.5;HT,19,-72.7;JM,18.1,-77.3;PR,18.2,-66.5;TT,10.5,-61.3;CO,4.6,-74.3;VE,7,-66;EC,-1.4,-78.4;PE,-9.2,-75;BO,-16.7,-64.7;BR,-10,-52;PY,-23.4,-58.4;UY,-32.8,-56;AR,-34,-64;CL,-30,-71;AU,-25.7,134;NZ,-41,172;PG,-6.3,143.9;FJ,-17.7,178';
    const map = {};
    raw.split(';').forEach((s) => { const [cc, la, lo] = s.split(','); if (cc) map[cc.trim()] = [Number(la), Number(lo)]; });
    return map;
  })();
  let LAND = null, GLOBE_C = [];

  function loadScriptOnce(url, globalName) {
    return new Promise((resolve, reject) => {
      if (globalName && window[globalName]) return resolve();
      const s = document.createElement('script');
      s.src = url; s.onload = () => resolve(); s.onerror = () => reject(new Error('Failed to load ' + url));
      document.head.appendChild(s);
    });
  }
  function buildLandDots(landGeo, total = 16000) {
    const W = 720, H = 360, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.beginPath();
    const geoms = [];
    const collect = (o) => {
      if (!o) return;
      if (o.type === 'FeatureCollection') o.features.forEach(collect);
      else if (o.type === 'Feature') collect(o.geometry);
      else if (o.type === 'GeometryCollection') o.geometries.forEach(collect);
      else geoms.push(o);
    };
    collect(landGeo);
    geoms.forEach((gm) => {
      const polys = gm.type === 'Polygon' ? [gm.coordinates] : gm.type === 'MultiPolygon' ? gm.coordinates : [];
      polys.forEach((rings) => rings.forEach((ring) => {
        ring.forEach(([lon, lat], i) => {
          const x = ((lon + 180) / 360) * W, y = ((90 - lat) / 180) * H;
          if (i) g.lineTo(x, y); else g.moveTo(x, y);
        });
        g.closePath();
      }));
    });
    g.fill('evenodd');
    const px = g.getImageData(0, 0, W, H).data, out = [], golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < total; i++) {
      const lat = Math.asin(1 - 2 * ((i + .5) / total)) * 180 / Math.PI;
      let lon = (i * golden * 180 / Math.PI) % 360;
      if (lon > 180) lon -= 360;
      const x = Math.min(W - 1, Math.floor(((lon + 180) / 360) * W)), y = Math.min(H - 1, Math.floor(((90 - lat) / 180) * H));
      if (px[(y * W + x) * 4] > 128) out.push(lat, lon);
    }
    return out;
  }
  async function loadLand() {
    const job = (async () => {
      await loadScriptOnce(TOPOJSON_URL, 'topojson');
      const res = await fetch(LAND_URL);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const topo = await res.json();
      const dots = buildLandDots(window.topojson.feature(topo, topo.objects.land));
      return dots.length ? dots : null;
    })();
    try { return await Promise.race([job, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000))]); }
    catch (e) { console.warn('Globe unavailable:', e); return null; }
  }

  function createGlobe(slide, countries, onFocus) {
    const stage = slide.querySelector('.wr-globe'), canvas = stage.querySelector('canvas'), ctx = canvas.getContext('2d');
    const DEG = Math.PI / 180, TAU = Math.PI * 2;
    const pre = (lat, lon) => [Math.sin(lon * DEG), Math.cos(lon * DEG), Math.cos(lat * DEG), Math.sin(lat * DEG)];
    const dots = new Float32Array((LAND.length / 2) * 4);
    for (let i = 0, j = 0; i < LAND.length; i += 2, j += 4) dots.set(pre(LAND[i], LAND[i + 1]), j);
    const dotCount = dots.length / 4;
    const dotX = new Float32Array(dotCount), dotY = new Float32Array(dotCount), dotZ = new Float32Array(dotCount);
    const DOT_BUCKETS = 6;
    const hot = countries.slice(0, 5).map((c) => ({ ...c, p: pre(c.lat, c.lon), hl: 0 }));
    const tour = hot;
    const wrap = (d) => ((d + 540) % 360) - 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    let w = 0, h = 0, cx = 0, cy = 0, baseR = 0, col = {}, font = 'sans-serif';
    let lon, tilt, zoom, target, cur, time, lastT, raf = 0;

    function measure() {
      w = stage.offsetWidth; h = stage.offsetHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = w / 2; cy = h / 2; baseR = Math.max(40, (Math.min(w, h) / 2 - 16) / 1.1);
      const cs = getComputedStyle(slide), v = (n) => cs.getPropertyValue(n).trim();
      col = { ac: v('--ac'), fg: v('--fg'), bg: v('--bg'), on: v('--on-ac') };
      font = cs.fontFamily;
    }
    function spring(s, to, dt, k) {
      const d = s.x - to, e = Math.exp(-k * dt), t = (s.v + k * d) * dt;
      s.x = to + (d + t) * e; s.v = (s.v - k * t) * e;
    }
    function update(dt) {
      time += dt;
      const idx = Math.min(tour.length - 1, Math.floor((time - .7) / 1.25));
      if (idx >= 0 && idx !== cur) {
        cur = idx;
        const c = tour[idx];
        target = { lon: lon.x + wrap(c.lon - lon.x), tilt: clamp(c.lat * .8, -45, 50) };
        if (onFocus) onFocus(idx);
      }
      if (target) { spring(lon, target.lon, dt, 5.5); spring(tilt, target.tilt, dt, 5.5); spring(zoom, 1.1, dt, 4); }
      else lon.x += dt * 12;
      const k = 1 - Math.exp(-dt * 8);
      hot.forEach((o, i) => { o.hl += ((i === cur ? 1 : 0) - o.hl) * k; });
    }
    const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };
    function draw() {
      if (!w || !h) return;
      ctx.clearRect(0, 0, w, h);
      const R = baseR * zoom.x, a = lon.x * DEG, b = tilt.x * DEG;
      const sc = Math.sin(a), cc = Math.cos(a), st = Math.sin(b), ct = Math.cos(b);
      ctx.globalAlpha = 1; ctx.fillStyle = col.bg; circle(cx, cy, R); ctx.fill();
      ctx.fillStyle = col.fg; ctx.globalAlpha = .08; ctx.fill();
      ctx.strokeStyle = col.ac;
      ctx.globalAlpha = .07; ctx.lineWidth = 14; circle(cx, cy, R + 7); ctx.stroke();
      ctx.globalAlpha = .14; ctx.lineWidth = 3; circle(cx, cy, R + 1.5); ctx.stroke();

      const s = Math.max(1.3, R / 150);
      let visibleDots = 0;
      for (let i = 0, j = 0; i < dots.length; i += 4, j++) {
        const sl = dots[i], cl = dots[i + 1], cp = dots[i + 2], sp = dots[i + 3];
        const z0 = cp * (cl * cc + sl * sc), z = sp * st + z0 * ct;
        if (z <= 0) continue;
        dotX[visibleDots] = cx + R * cp * (sl * cc - cl * sc) - s / 2;
        dotY[visibleDots] = cy - R * (sp * ct - z0 * st) - s / 2;
        dotZ[visibleDots] = z;
        visibleDots++;
      }
      // Batch dots into a few opacity buckets to reduce per-dot fill calls.
      ctx.fillStyle = col.fg;
      for (let b = 0; b < DOT_BUCKETS; b++) {
        const lo = b / DOT_BUCKETS, hi = (b + 1) / DOT_BUCKETS;
        let any = false;
        ctx.beginPath();
        for (let i = 0; i < visibleDots; i++) {
          const z = dotZ[i];
          if (z < lo || (b < DOT_BUCKETS - 1 && z >= hi)) continue;
          ctx.rect(dotX[i], dotY[i], s, s);
          any = true;
        }
        if (any) {
          ctx.globalAlpha = .12 + .55 * (lo + (hi - lo) * .5);
          ctx.fill();
        }
      }

      let label = null;
      for (let i = 0; i < hot.length; i++) {
        const o = hot[i], [sl, cl, cp, sp] = o.p, z0 = cp * (cl * cc + sl * sc), z = sp * st + z0 * ct;
        if (z <= .02) continue;
        const x = cx + R * cp * (sl * cc - cl * sc), y = cy - R * (sp * ct - z0 * st);
        const r = baseR / 190 * (3.2 + 5 * o.hl), al = (.35 + .65 * z) * (.55 + .45 * o.hl);
        ctx.fillStyle = col.ac; ctx.strokeStyle = col.ac;
        ctx.globalAlpha = .09 * al; circle(x, y, r * 1.8); ctx.fill();
        ctx.globalAlpha = .9 * al; circle(x, y, r); ctx.fill();
        if (o.hl > .3) {
          const ph = (time / 1.8 + i * .33) % 1;
          ctx.globalAlpha = (1 - ph) * .45 * al * o.hl; ctx.lineWidth = 1.4;
          circle(x, y, r + ph * r * 1.8); ctx.stroke();
        }
        if (o.hl > .5 && (!label || o.hl > label.o.hl)) label = { o, x, y, r, fade: Math.min(1, z * 4) };
      }
      if (label) {
        const { o, x, y, r } = label, fs = clamp(baseR / 11, 13, 24);
        ctx.font = `750 ${fs}px ${font}`;
        const pw = ctx.measureText(o.name).width + fs * 2, ph = fs * 2.3;
        const px = clamp(x - pw / 2, 4, w - pw - 4), py = clamp(y - r - ph - 12, 4, h - ph - 4);
        ctx.globalAlpha = (o.hl - .5) * 2 * label.fade; ctx.fillStyle = col.ac; ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, ph / 2); else ctx.rect(px, py, pw, ph);
        ctx.fill();
        ctx.fillStyle = col.on; ctx.textBaseline = 'middle'; ctx.fillText(o.name, px + fs, py + ph / 2 + 1);
      }
      ctx.globalAlpha = 1;
    }
    function loop(now) {
      const dt = Math.min(.05, (now - (lastT || now)) / 1000); lastT = now;
      if (!slide.closest('.paused')) update(dt);
      draw();
      raf = requestAnimationFrame(loop);
    }
    if (window.ResizeObserver) new ResizeObserver(() => { if (raf) measure(); }).observe(stage);
    else addEventListener('resize', () => { if (raf) measure(); });
    return {
      start() {
        cancelAnimationFrame(raf); measure();
        lon = { x: (tour[0].lon || 0) - 70, v: 0 }; tilt = { x: 20, v: 0 }; zoom = { x: 1, v: 0 };
        target = null; cur = -1; time = 0; lastT = 0; hot.forEach((o) => { o.hl = 0; });
        raf = requestAnimationFrame(loop);
      },
      stop() { cancelAnimationFrame(raf); raf = 0; },
    };
  }

  const AUTHOR_URLS = new Map();
  const linked = (name, html = esc(name)) => AUTHOR_URLS.has(name.toLowerCase())
    ? `<a class="wr-a" href="${esc(AUTHOR_URLS.get(name.toLowerCase()))}" target="_blank" rel="noopener noreferrer">${html}</a>`
    : html;
  const chip = (name) => {
    const inner = `<span class="material-symbols-rounded">person</span><span class="n">${esc(name)}</span>`;
    return AUTHOR_URLS.has(name.toLowerCase())
      ? `<a class="wr-who" href="${esc(AUTHOR_URLS.get(name.toLowerCase()))}" target="_blank" rel="noopener noreferrer">${inner}</a>`
      : `<span class="wr-who off">${inner}</span>`;
  };
  const byline = (x) => x.authors.length ? `<span class="wr-bys">${x.authors.map(chip).join('')}</span>` : '';

  function flatten(modsData, labels) {
    const out = [];
    for (const [cat, raw] of Object.entries(modsData)) {
      const add = (group, m) => {
        if (!m || !m.name || m.type === 'guide' || m.type === 'pack') return;
        const links = Array.isArray(m.links) ? m.links : (m.linkType ? [{ type: m.linkType, url: m.linkUrl }] : []);
        out.push({
          cat, group, mod: m, label: labels[cat] || cat,
          ts: m.meta && m.meta.date ? m.meta.date * 1000 : 0,
          authors: links.filter((l) => l.type === 'author').map((l) => {
            const name = l.name || l.url;
            if (name && /^https?:\/\//i.test(l.url || '') && !AUTHOR_URLS.has(name.toLowerCase())) AUTHOR_URLS.set(name.toLowerCase(), l.url);
            return name;
          }).filter(Boolean),
        });
      };
      if (raw && Array.isArray(raw.groups)) raw.groups.forEach((g) => (g.mods || []).forEach((m) => add(g.id, m)));
      else if (Array.isArray(raw)) raw.forEach((m) => add(null, m));
    }
    return out;
  }

  let COUNTS = null;
  const statKey = (...p) => p.filter(Boolean).join('/');
  const styleName = (st) => String(st && st.label != null ? st.label : '').replace('Style ', '').trim() || 'Default';
  function modKey(cat, group, mod, i) {
    return mod.styles && mod.styles.length > 1
      ? statKey(cat, group, mod.name, styleName(mod.styles[i]))
      : statKey(cat, group, mod.name);
  }
  function downloadsOf(it) {
    if (!COUNTS) return 0;
    const m = it.mod, n = m.styles && m.styles.length > 1 ? m.styles.length : 1;
    let t = 0;
    for (let i = 0; i < n; i++) t += Number(COUNTS[modKey(it.cat, it.group, m, i)]) || 0;
    return t;
  }
  async function loadStat(file) {
    for (const base of [GITHUB_DATA, API_DATA]) {
      try {
        const r = await fetch(`${base}/${file}`, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) continue;
        const d = await r.json();
        if (d && typeof d === 'object' && Object.keys(d.countries || d).length) return d;
      } catch (_) { }
    }
    return null;
  }
  const loadCounts = () => loadStat('downloads.json');
  async function geo() {
    try {
      let d = await loadStat('geo.json');
      if (!d) return [];
      if (d.countries && typeof d.countries === 'object') d = d.countries;
      const dn = new Intl.DisplayNames(['en'], { type: 'region' });
      const nameOf = (c) => { try { return dn.of(c) || c; } catch (_) { return c; } };
      const flag = (c) => c.replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
      return Object.entries(d).map(([c, n]) => {
        const code = c.toUpperCase(), ll = CENTROIDS[code];
        return { code, name: nameOf(code), flag: flag(code), n: Number(n) || 0, lat: ll ? ll[0] : null, lon: ll ? ll[1] : null };
      }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    } catch (_) { return []; }
  }
  function top(map, k = 1) { return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, k); }
  const bump = (m, k, v = 1) => m.set(k, (m.get(k) || 0) + v);

  const sq = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const HERO_CATS = ['heroes', 'hero-sounds', 'herofx', 'hero-items', 'hero-icons'];
  const STOP = new Set('the of and for with from his her ru en ii iii iv dota mod new by to in on a an at'.split(' '));
  function extras(y, months, heroNames) {
    const hsq = new Map(heroNames.map((h) => [sq(h), h]));
    const heroOf = (name) => {
      const w = name.split(/\s+/); let best = null;
      for (let a = 0; a < w.length; a++) {
        let acc = '';
        for (let b = a; b < w.length; b++) { acc += sq(w[b]); const h = hsq.get(acc); if (h && (!best || acc.length > best.len)) best = { h, len: acc.length }; }
      }
      return best && best.h;
    };
    const heroes = new Map(), heroDl = new Map();
    y.filter((x) => HERO_CATS.includes(x.cat)).forEach((x) => {
      const h = heroOf(x.mod.name); if (!h) return;
      bump(heroes, h); if (x.dl) bump(heroDl, h, x.dl);
    });
    const heroTok = new Set(heroNames.flatMap((h) => h.toLowerCase().match(/[a-z]+/g) || []));
    const words = new Map();
    y.forEach((x) => new Set((x.mod.name.toLowerCase().match(/[a-z]+/g) || []).filter((w) => w.length > 2 && !STOP.has(w) && !heroTok.has(w))).forEach((w) => bump(words, w)));
    const byCat = new Map();
    y.forEach((x) => { if (!x.dl) return; const c = byCat.get(x.label) || { label: x.label, dl: 0, best: null }; c.dl += x.dl; if (!c.best || x.dl > c.best.dl) c.best = x; byCat.set(x.label, c); });
    const topCats = [...byCat.values()].sort((a, b) => b.dl - a.dl).slice(0, 4).map((c) => ({ label: c.label, dl: c.dl, mod: c.best.mod.name, authors: c.best.authors, modDl: c.best.dl }));
    const byDl = heroDl.size > 0;
    const heroTop = [...heroes.keys()].map((name) => ({ name, n: heroes.get(name), dl: heroDl.get(name) || 0 })).sort((a, b) => (byDl ? b.dl - a.dl : b.n - a.n)).slice(0, 3);
    return { heroTop, words: top(words, 9), topCats };
  }

  function compute(all, hasCounts, countries, heroNames) {
    const y = all.filter((x) => x.ts && new Date(x.ts).getFullYear() === YEAR);
    const months = Array(12).fill(0);
    y.forEach((x) => months[new Date(x.ts).getMonth()]++);
    const cats = new Map(), authors = new Map();
    y.forEach((x) => { bump(cats, x.label); x.authors.forEach((a) => bump(authors, a)); });
    const firstSeen = new Map();
    all.forEach((x) => x.ts && x.authors.forEach((a) => { if (!firstSeen.has(a) || x.ts < firstSeen.get(a)) firstSeen.set(a, x.ts); }));
    const rookies = new Map([...authors].filter(([a]) => new Date(firstSeen.get(a)).getFullYear() === YEAR));
    let mods = [], total = 0;
    if (hasCounts) {
      all.forEach((x) => { x.dl = downloadsOf(x); total += x.dl; });
      mods = y.filter((x) => x.dl > 0).sort((a, b) => b.dl - a.dl).slice(0, 5);
    }
    const reach = new Map();
    if (hasCounts) y.forEach((x) => x.dl && new Set(x.authors).forEach((a) => bump(reach, a, x.dl)));
    const bm = months.indexOf(Math.max(...months));
    return {
      ...extras(y, months, heroNames),
      authorSum: [...authors.values()].reduce((a, n) => a + n, 0),
      reach: top(reach, 5),
      count: y.length, months, bestMonth: bm, bestMonthCount: months[bm],
      cats: top(cats, 3), authors: top(authors, 5), authorsTotal: authors.size,
      rookie: top(rookies, 1)[0], mods, total, countries: countries.slice(0, 5),
    };
  }

  const K = (ic, t) => `<div class="wr-k"><span class="material-symbols-rounded">${ic}</span>${t}</div>`;
  const W = (t) => esc(t).split(' ').map((w, i) => `<span class="w" style="--i:${i}">${w}</span>`).join(' ');
  const LIST = (rows, cls = '') => `<ol class="wr-list ${cls}">${rows.map((r) => `<li${r[2] != null ? ` style="--p:${r[2]}%"` : ''}><b>${r[0]}</b>${r[3] || ''}<em>${r[1]}</em></li>`).join('')}</ol>`;
  const compact = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  function buildSlides(s) {
    const L = [];
    L.push(`${K('auto_awesome', 'Dota2PornFx')}<div class="wr-big" style="--ch:4">${YEAR}</div><div class="wr-title">${W('Year in mods')}</div><div class="wr-sub">Everything the community made and shared this year.</div>`);
    L.push(`${K('library_add', 'This year the catalog grew by')}<div class="wr-big" data-count="${s.count}" style="--ch:${fmt(s.count).length}">0</div><div class="wr-title">${W('new mods')}</div><div class="wr-sub">from ${fmt(s.authorsTotal)} authors.</div>`);
    const max = Math.max(...s.months, 1);
    L.push(`${K('calendar_month', 'Month by month')}<div class="wr-title">${W(MONTHS_FULL[s.bestMonth] + ' was the busiest')}</div>
    <div class="wr-chart">${s.months.map((n, i) => `<div class="${i === s.bestMonth ? 'top' : ''}"><span style="--h:${Math.max(3, n / max * 100)}%;--m:${i}"></span>${MONTHS[i][0]}</div>`).join('')}</div>
    <div class="wr-sub">${fmt(s.bestMonthCount)} mods landed that month.</div>`);
    if (s.mods.length) {
      const m = s.mods[0];
      L.push(`${K('emoji_events', 'Mod of the year')}<div class="wr-title">${W(m.mod.name)}</div>${byline(m)}<div class="wr-big" data-count="${m.dl}" style="--ch:${fmt(m.dl).length}">0</div><div class="wr-sub">downloads · ${esc(m.label)}</div>`);
      if (s.mods.length > 1) L.push(`${K('trending_up', 'New releases people loved most')}<div class="wr-title">${W('Top 5 of ' + YEAR)}</div>${LIST(s.mods.map((x) => [esc(x.mod.name), fmt(x.dl), null, byline(x)]), 'mods')}`);
    }
    if (s.heroTop.length) {
      const h = s.heroTop[0], byDl = h.dl > 0, v = (x) => (byDl ? x.dl : x.n);
      const next = s.heroTop.slice(1).filter((x) => v(x) > 0);
      L.push(`${K('military_tech', 'Hero of the year')}<div class="wr-title">${W(h.name)}</div><div class="wr-big" data-count="${v(h)}" style="--ch:${fmt(v(h)).length}">0</div><div class="wr-sub">${byDl ? `downloads across ${h.n} new mods` : 'new mods'}</div>${next.length ? LIST(next.map((x) => [esc(x.name), fmt(v(x)), Math.round(v(x) / v(h) * 100)]), 'bars after') : ''}`);
    }
    if (s.cats.length) L.push(`${K('category', 'Favorite category')}<div class="wr-title">${W(s.cats[0][0])}</div><div class="wr-sub">${fmt(s.cats[0][1])} new mods.${s.cats[1] ? ` Next up: ${esc(s.cats[1][0])}${s.cats[2] ? ' and ' + esc(s.cats[2][0]) : ''}.` : ''}</div>`);
    if (s.words.length > 2) {
      const mx = s.words[1][1];
      L.push(`${K('abc', 'Word of the year')}<div class="wr-title">${W(cap(s.words[0][0]))}</div><div class="wr-sub">Appears in ${fmt(s.words[0][1])} new mod names.</div>
      <div class="wr-cloud">${s.words.slice(1).map(([w, n]) => `<span class="wr-chip" style="--z:${(.9 + 1.1 * n / mx).toFixed(2)}">${esc(cap(w))}</span>`).join('')}</div>`);
    }
    if (s.topCats.length >= 3) {
      L.push(`${K('category', 'Most downloaded categories')}<div class="wr-title">${W('Champions')}</div><div class="wr-bento">${s.topCats.map((c) => `<div class="wr-tile"><div class="th"><span class="tc">${esc(c.label)}</span><span class="tt">${compact(c.dl)} total</span></div><b class="tn">${esc(c.mod)}</b>${byline(c)}<div class="tb"><span class="tv" data-count="${c.modDl}">0</span><span class="tl">downloads</span></div></div>`).join('')}</div>`);
    }
    if (s.authors.length) {
      L.push(`${K('person', 'Author of the year')}<div class="wr-title">${linked(s.authors[0][0], W(s.authors[0][0]))}</div><div class="wr-big" data-count="${s.authors[0][1]}" style="--ch:${fmt(s.authors[0][1]).length}">0</div><div class="wr-sub">mods released in ${YEAR}.</div>`);
      const A = s.authors.slice(0, 5), rest = Math.max(0, s.authorSum - A.reduce((a, x) => a + x[1], 0));
      const parts = [...A, ...(rest > 0 ? [['Others', rest]] : [])], R0 = 84, C = 2 * Math.PI * R0;
      let off = 0;
      const segs = parts.map(([, v], i) => { const len = v / s.authorSum * C, o = off; off += len; return `<circle class="seg" r="${R0}" cx="100" cy="100" style="--C:${C.toFixed(1)};--i:${i}" stroke-dasharray="${Math.max(len - 3, 1).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-o).toFixed(1)}"/>`; });
      L.push(`${K('groups', 'Who built the year')}<div class="wr-title">${W('A team effort')}</div><div class="wr-split"><div class="wr-donut"><svg viewBox="0 0 200 200"><g><circle class="trk" r="${R0}" cx="100" cy="100"/>${segs.join('')}</g></svg><div class="wr-donut-c"><b>${Math.round(A[0][1] / s.authorSum * 100)}%</b><span>${linked(A[0][0])}</span></div></div>${LIST(parts.map((p, i) => [i < A.length ? linked(p[0]) : esc(p[0]), fmt(p[1]) + ' mods']))}</div>`);
    }
    if (s.reach.length) {
      const mx = s.reach[0][1];
      L.push(`${K('campaign', 'Biggest reach')}<div class="wr-title">${W('Most downloaded authors')}</div><div class="wr-sub">Downloads of mods released in ${YEAR}.</div>${LIST(s.reach.map(([a, n]) => [linked(a), fmt(n), Math.round(n / mx * 100)]), 'bars')}`);
    }
    if (s.rookie) L.push(`${K('rocket_launch', 'Newcomer of the year')}<div class="wr-title">${linked(s.rookie[0], W(s.rookie[0]))}</div><div class="wr-sub">Joined in ${YEAR} and already shipped ${s.rookie[1]} mods.</div>`);
    if (LAND && GLOBE_C.length >= 3) {
      const g5 = GLOBE_C.slice(0, 5), mx = g5[0].count;
      L.push(`${K('public', 'Where downloads came from')}<div class="wr-title">${W('Around the world')}</div><div class="wr-sub">${fmt(s.geoTotal)} downloads with a known location.</div>${LIST(g5.map((c) => [`${c.flag} ${esc(c.name)}`, fmt(c.count), Math.round(c.count / mx * 100)]), 'bars globe-list')}<i data-globe hidden></i>`);
    } else if (s.countries.length) {
      L.push(`${K('public', 'Where downloads came from')}${LIST(s.countries.map((c) => [`${c.flag} ${esc(c.name)}`, fmt(c.n)]))}`);
    }
    if (s.total) L.push(`${K('download', 'All time')}<div class="wr-big" data-count="${s.total}" style="--ch:${fmt(s.total).length}">0</div><div class="wr-title">${W('downloads')}</div><div class="wr-sub">Thank you for being here.</div>`);
    L.push(`${K('celebration', "That's a wrap")}<div class="wr-title">${W(YEAR + ', in one card')}</div><div class="wr-sub">Save it and send it to a friend.</div>
    <div class="wr-btns"><button class="wr-btn" id="wrDownload"><span class="material-symbols-rounded">download</span>Download card</button><button class="wr-btn alt" id="wrAgain"><span class="material-symbols-rounded">replay</span>Watch again</button></div>`);
    return L;
  }

  function drawCard(s) {
    const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), cs = getComputedStyle(document.documentElement);
    const col = (v, d) => cs.getPropertyValue(v).trim() || d;
    const bg = PAL.bg, pc = PAL.glow;
    const grad = g.createRadialGradient(W, 0, 0, W, 0, 1500); grad.addColorStop(0, pc); grad.addColorStop(1, bg);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    const fg = PAL.ac;
    const blob = (cx, cy, r, n, amp, rot) => { g.beginPath(); for (let k = 0; k <= 360; k += 2) { const a = k * Math.PI / 180, rr = r * (1 + amp * Math.cos(n * a + rot)); g[k ? 'lineTo' : 'moveTo'](cx + rr * Math.cos(a), cy + rr * Math.sin(a)); } g.closePath(); g.fillStyle = fg; g.globalAlpha = .1; g.fill(); g.globalAlpha = 1; };
    blob(W, 330, 560, 12, .06, 0); blob(W - 60, H - 120, 640, 8, .07, .4);
    const font = '"Google Sans Flex", system-ui, sans-serif';
    const t = (txt, x, y, size, w = 700, a = 1) => { g.globalAlpha = a; g.fillStyle = PAL.fg; g.font = `${w} ${size}px ${font}`; g.fillText(String(txt).slice(0, 26), x, y); g.globalAlpha = 1; };
    t('Dota2PornFx', 80, 150, 44, 600, .8);
    t(YEAR, 80, 330, 190, 850);
    t('wrapped', 80, 410, 60, 600, .8);
    const rows = [['New mods', fmt(s.count)], ['Busiest month', MONTHS_FULL[s.bestMonth]], ['Top category', s.cats[0] ? s.cats[0][0] : '-'],
    ['Author of the year', s.authors[0] ? s.authors[0][0] : '-'], ['Mod of the year', s.mods[0] ? s.mods[0].mod.name : '-'],
    ['Hero of the year', s.heroTop[0] ? s.heroTop[0].name : '-'], ['Word of the year', s.words[0] ? cap(s.words[0][0]) : '-'], ['All-time downloads', s.total ? fmt(s.total) : '-']];
    rows.forEach(([k, v], i) => { const y = 560 + i * 160; t(k, 80, y, 34, 500, .65); t(v, 80, y + 72, 64, 750); });
    t('d2pfx', 80, H - 90, 36, 500, .5);
    return c;
  }
  function downloadCard(s) {
    drawCard(s).toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `Dota2PornFx-${YEAR}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  const FALLBACK_SEEDS = { ursa: '#7b00ff', brew: '#ff6f00', storm: '#0073ff', fura: '#04ff00', meepo: '#ff006f', bh: '#ffd000', od: '#00ff99', axe: '#ff0000' };
  function hueOf(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round((h * 60 + 360) % 360);
  }
  function themeHues() {
    const seeds = window.THEME_SEEDS || {};
    const ok = (k) => seeds[k] ? seeds[k].variant !== 'monochrome' : !!FALLBACK_SEEDS[k];
    const order = ['ursa', 'brew', 'storm', 'fura', 'meepo', 'bh', 'od', 'axe'].filter(ok);
    Object.keys(seeds).forEach((k) => { if (!order.includes(k) && seeds[k].variant !== 'monochrome') order.push(k); });
    return order.map((k) => hueOf((seeds[k] && seeds[k].color) || FALLBACK_SEEDS[k]));
  }
  let PAL = { bg: '#141218', fg: '#fff', ac: '#d0bcff', onac: '#381e72', glow: '#4a2a80' };
  function palette(h) {
    const light = document.documentElement.getAttribute('data-theme') === 'light';
    return light
      ? { bg: `hsl(${h} 45% 94%)`, fg: `hsl(${h} 35% 12%)`, ac: `hsl(${h} 65% 38%)`, onac: `hsl(${h} 40% 98%)`, glow: `hsl(${h} 60% 82%)` }
      : { bg: `hsl(${h} 32% 11%)`, fg: `hsl(${h} 30% 93%)`, ac: `hsl(${h} 70% 73%)`, onac: `hsl(${h} 55% 14%)`, glow: `hsl(${h} 50% 28%)` };
  }
  const palStyle = (p) => `--bg:${p.bg};--fg:${p.fg};--ac:${p.ac};--on-ac:${p.onac}`;

  const R = (a, b) => a + Math.random() * (b - a);
  const sign = () => (Math.random() < .5 ? -1 : 1);
  const shuffled = (n) => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ENTRANCES = [
    () => ({ dx: '0px', dy: R(40, 100) + 'px', r: R(-5, 5) + 'deg', s: .9, bl: '0px' }),
    () => ({ dx: sign() * R(90, 220) + 'px', dy: '0px', r: '0deg', s: 1, bl: '6px' }),
    () => ({ dx: '0px', dy: -R(60, 120) + 'px', r: R(-8, 8) + 'deg', s: .8, bl: '0px' }),
    () => ({ dx: R(-60, 60) + 'px', dy: R(30, 90) + 'px', r: sign() * R(10, 25) + 'deg', s: .5, bl: '8px' }),
    () => ({ dx: sign() * R(70, 150) + 'px', dy: R(-50, 50) + 'px', r: '0deg', s: .7, bl: '0px' }),
  ];
  const fx = () => ENTRANCES[Math.floor(Math.random() * ENTRANCES.length)]();
  function setVars(el, o) { for (const k in o) el.style.setProperty('--' + k, o[k]); }
  function randomize(slide) {
    const kids = [...slide.querySelector('.wr-in').children], ord = shuffled(kids.length);
    kids.forEach((el, n) => {
      setVars(el, { ...fx(), dl: (.05 + ord[n] * R(.1, .2)).toFixed(2) + 's', d: R(.7, 1.1).toFixed(2) + 's' });
      if (el.classList.contains('wr-big')) setVars(el, { s: R(.3, .55), r: sign() * R(6, 14) + 'deg' });
    });
    const words = [...slide.querySelectorAll('.w')], wo = shuffled(words.length);
    words.forEach((el, n) => setVars(el, { ...fx(), dl: (.1 + wo[n] * R(.07, .13)).toFixed(2) + 's', d: R(.6, 1).toFixed(2) + 's' }));
    const bars = [...slide.querySelectorAll('.wr-chart span')], bo = shuffled(bars.length);
    bars.forEach((el, n) => el.style.setProperty('--dl', (.3 + bo[n] * R(.04, .09)).toFixed(2) + 's'));
    const rows = [...slide.querySelectorAll('.wr-list li')], ro = shuffled(rows.length);
    rows.forEach((el, n) => setVars(el, { ...fx(), dl: (.25 + ro[n] * R(.07, .14)).toFixed(2) + 's' }));
    const bits = [...slide.querySelectorAll('.wr-tile,.wr-chip')], bto = shuffled(bits.length);
    bits.forEach((el, n) => setVars(el, { ...fx(), dl: (.3 + bto[n] * R(.08, .15)).toFixed(2) + 's' }));
    const sh = slide.querySelector('.wr-shape');
    if (sh) setVars(sh, { sr: sign() * R(60, 200) + 'deg', sp: sign() * 360 + 'deg', sd: R(40, 80).toFixed(0) + 's' });
  }

  const SHAPES = ['sunny', '4-sided-cookie', 'very-sunny', 'pentagon', 'soft-boom', '8-leaf-clover', 'triangle', 'bun', 'pill', 'square', 'gem', 'arrow', '4-leaf-clover', 'flower'];
  function play(slidesHtml, s) {
    const stage = document.getElementById('wrStage'), bars = document.getElementById('wrBars'), wr = document.getElementById('wr');
    const hues = themeHues(), pals = slidesHtml.map((_, n) => palette(hues[n % hues.length]));
    stage.innerHTML = slidesHtml.map((h, n) => { const gl = h.includes('data-globe'); return `<section class="wr-slide${gl ? ' has-globe' : ''}" style="${palStyle(pals[n])}"><m3e-shape class="wr-shape" name="${SHAPES[n % SHAPES.length]}"></m3e-shape><div class="wr-in">${h}</div>${gl ? '<div class="wr-globe"><canvas></canvas></div>' : ''}</section>`; }).join('');
    bars.innerHTML = slidesHtml.map(() => '<i><b></b></i>').join('');
    bars.style.setProperty('--dur', SLIDE_MS + 'ms');
    const sl = [...stage.children], bs = [...bars.children];
    let i = -1;
    const gi = sl.findIndex((e) => e.classList.contains('has-globe'));
    const globe = gi >= 0 && LAND && GLOBE_C.length >= 3
      ? createGlobe(sl[gi], GLOBE_C, (k) => sl[gi].querySelectorAll('.globe-list li').forEach((li, q) => li.classList.toggle('hl', q === k)))
      : null;
    const mobile = window.matchMedia('(max-width:700px)');
    const fit = () => {
      sl.forEach((e) => {
        const inn = e.querySelector('.wr-in');
        if (!inn) return;
        if (e.classList.contains('has-globe') && mobile.matches) { inn.style.setProperty('--fit', 1); return; }
        inn.style.setProperty('--fit', 1);
        const cs = getComputedStyle(e), avail = e.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), need = inn.offsetHeight;
        inn.style.setProperty('--fit', (need > avail && avail > 0 ? Math.max(.4, avail / need) : 1).toFixed(3));
      });
    };
    fit();
    document.fonts.ready.then(fit);
    let ft = 0;
    addEventListener('resize', () => { clearTimeout(ft); ft = setTimeout(fit, 120); });
    addEventListener('orientationchange', () => setTimeout(fit, 250));
    const countUp = (el) => {
      const to = Number(el.dataset.count), t0 = performance.now();
      const step = (t) => { const p = Math.min(1, (t - t0) / 1300); el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 4)))) + (el.dataset.suffix || ''); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    const go = (n, x, y) => {
      n = Math.max(0, Math.min(sl.length - 1, n));
      if (n === i) return;
      const old = sl[i];
      sl.forEach((e) => e.classList.remove('prev'));
      if (old) { old.classList.remove('on'); old.classList.add('prev'); setTimeout(() => old.classList.remove('prev'), 900); }
      i = n;
      stage.style.setProperty('--ox', x != null ? x + 'px' : '85%');
      stage.style.setProperty('--oy', y != null ? y + 'px' : '85%');
      randomize(sl[i]);
      PAL = pals[i]; wr.setAttribute('style', palStyle(PAL));
      sl[i].classList.remove('on'); void sl[i].offsetWidth; sl[i].classList.add('on');
      if (globe) { globe.stop(); if (i === gi) { sl[gi].querySelectorAll('.globe-list li.hl').forEach((li) => li.classList.remove('hl')); globe.start(); } }
      bs.forEach((b, k) => { b.classList.remove('on', 'done'); void b.offsetWidth; if (k < i) b.classList.add('done'); if (k === i && i < sl.length - 1) b.classList.add('on'); });
      sl[i].querySelectorAll('[data-count]').forEach(countUp);
      if (i === sl.length - 1) bs[i].classList.add('done');
      document.getElementById('wrHint').classList.add('gone');
    };
    bars.addEventListener('animationend', (e) => { if (e.target.parentElement.classList.contains('on')) go(i + 1); });
    let held = 0;
    wr.addEventListener('pointerdown', (e) => { if (e.target.closest('button,a')) return; held = setTimeout(() => { held = -1; wr.classList.add('paused'); }, 220); });
    wr.addEventListener('pointerup', (e) => {
      if (!held) return; const was = held; clearTimeout(was); held = 0; wr.classList.remove('paused');
      if (was === -1 || (e.target.closest && e.target.closest('button,a'))) return;
      go(e.clientX < innerWidth * 0.3 ? i - 1 : i + 1, e.clientX, e.clientY);
    });
    wr.addEventListener('pointercancel', () => { clearTimeout(held); held = 0; wr.classList.remove('paused'); });
    addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === 'Escape') location.href = 'stats.html';
    });
    document.getElementById('wrPrev').addEventListener('click', () => go(i - 1));
    document.getElementById('wrNext').addEventListener('click', () => go(i + 1));
    document.getElementById('wrDownload').addEventListener('click', () => downloadCard(s));
    document.getElementById('wrAgain').addEventListener('click', () => go(0));
    go(0);
  }

  const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const addUrls = (map) => Object.entries(map || {}).forEach(([name, url]) => { if (url) AUTHOR_URLS.set(name.toLowerCase(), url); });
  const slim = (x) => ({ mod: { name: x.mod.name }, label: x.label, authors: x.authors, dl: x.dl });

  async function collect() {
    const [mf, cf] = await Promise.all([fetch(`${DATA_BASE}/mods.json`).then((r) => r.json()), fetch(`${DATA_BASE}/constants.json`).then((r) => r.json())]);
    const tr = cf.translations || {}, labels = {};
    (cf.categories || []).forEach((c) => { labels[c.id] = tr[c.key] || c.id; });
    addUrls(cf.MOD_AUTHOR);
    const all = flatten(mf.modsData, labels);
    const [counts, countries] = await Promise.all([loadCounts(), geo()]);
    COUNTS = counts;
    const globe = countries.filter((c) => c.lat != null).map((c) => ({ code: c.code, name: c.name, flag: c.flag, count: c.n, lat: c.lat, lon: c.lon }));
    const stats = compute(all, !!counts, countries, ((mf.modsData['hero-items'] || {}).groups || []).map((g) => g.name));
    stats.geoTotal = countries.reduce((a, c) => a + c.n, 0);
    stats.mods = stats.mods.map(slim);
    return { year: YEAR, created: new Date().toISOString(), stats, globe, authorUrls: Object.fromEntries(AUTHOR_URLS), raw: { downloads: counts, countries } };
  }

  async function init() {
    try {
      let data = await getJson(`${DATA_BASE}/wrapped/${YEAR}.json`);
      if (data) {
        addUrls(data.authorUrls);
        addUrls(((await getJson(`${DATA_BASE}/constants.json`)) || {}).MOD_AUTHOR);
      } else data = await collect();
      LAND = await loadLand();
      GLOBE_C = data.globe;
      document.getElementById('wrLoad').remove();
      play(buildSlides(data.stats), data.stats);
    } catch (e) {
      console.error(e);
      document.getElementById('wrLoad').innerHTML = '<div class="wr-title" style="text-align:center">Could not load data</div>';
    }
  }

  if (window.WRAPPED_EXPORT) window.WRAPPED_EXPORT(collect);
  else init();
})();
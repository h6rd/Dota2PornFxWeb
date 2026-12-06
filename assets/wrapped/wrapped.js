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

  function flatten(modsData, labels) {
    const out = [];
    for (const [cat, raw] of Object.entries(modsData)) {
      const add = (group, m) => {
        if (!m || !m.name || m.type === 'guide' || m.type === 'pack') return;
        const links = Array.isArray(m.links) ? m.links : (m.linkType ? [{ type: m.linkType, url: m.linkUrl }] : []);
        out.push({
          cat, group, mod: m, label: labels[cat] || cat,
          ts: m.meta && m.meta.date ? m.meta.date * 1000 : 0,
          authors: links.filter((l) => l.type === 'author').map((l) => l.name || l.url).filter(Boolean),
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
  async function loadCounts() {
    try {
      const r = await fetch(`${DATA_BASE}/downloads.json`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) return null;
      const d = await r.json();
      return d && typeof d === 'object' && Object.keys(d).length ? d : null;
    } catch (_) { return null; }
  }
  async function geo() {
    try {
      const r = await fetch(`${DATA_BASE}/geo.json`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) return [];
      let d = await r.json(); if (d && d.countries && typeof d.countries === 'object') d = d.countries;
      const dn = new Intl.DisplayNames(['en'], { type: 'region' });
      const flag = (c) => c.replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));
      return Object.entries(d).map(([c, n]) => ({ name: dn.of(c.toUpperCase()), flag: flag(c.toUpperCase()), n: Number(n) || 0 }))
        .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    } catch (_) { return []; }
  }
  function top(map, k = 1) { return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, k); }
  const bump = (m, k, v = 1) => m.set(k, (m.get(k) || 0) + v);

  function compute(all, hasCounts, countries) {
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
    const bm = months.indexOf(Math.max(...months));
    return {
      count: y.length, months, bestMonth: bm, bestMonthCount: months[bm],
      cats: top(cats, 3), authors: top(authors, 5), authorsTotal: authors.size,
      rookie: top(rookies, 1)[0], mods, total, countries: countries.slice(0, 5),
    };
  }

  const K = (ic, t) => `<div class="wr-k"><span class="material-symbols-rounded">${ic}</span>${t}</div>`;
  const W = (t) => esc(t).split(' ').map((w, i) => `<span class="w" style="--i:${i}">${w}</span>`).join(' ');
  const LIST = (rows) => `<ol class="wr-list">${rows.map((r) => `<li><b>${r[0]}</b><em>${r[1]}</em></li>`).join('')}</ol>`;
  function buildSlides(s) {
    const L = [];
    L.push(`${K('auto_awesome', 'Dota2PornFx')}<div class="wr-big">${YEAR}</div><div class="wr-title">${W('Year in mods')}</div><div class="wr-sub">Everything the community made and shared this year.</div>`);
    L.push(`${K('library_add', 'This year the catalog grew by')}<div class="wr-big" data-count="${s.count}">0</div><div class="wr-title">${W('new mods')}</div><div class="wr-sub">from ${fmt(s.authorsTotal)} authors.</div>`);
    const max = Math.max(...s.months, 1);
    L.push(`${K('calendar_month', 'Month by month')}<div class="wr-title">${W(MONTHS_FULL[s.bestMonth] + ' was the busiest')}</div>
    <div class="wr-chart">${s.months.map((n, i) => `<div class="${i === s.bestMonth ? 'top' : ''}"><span style="--h:${Math.max(3, n / max * 100)}%;--m:${i}"></span>${MONTHS[i][0]}</div>`).join('')}</div>
    <div class="wr-sub">${fmt(s.bestMonthCount)} mods landed that month.</div>`);
    if (s.mods.length) {
      const m = s.mods[0];
      L.push(`${K('emoji_events', 'Mod of the year')}<div class="wr-title">${W(m.mod.name)}</div><div class="wr-big" data-count="${m.dl}">0</div><div class="wr-sub">downloads · ${esc(m.label)}</div>`);
      if (s.mods.length > 1) L.push(`${K('trending_up', 'New releases people loved most')}<div class="wr-title">${W('Top 5 of ' + YEAR)}</div>${LIST(s.mods.map((x) => [esc(x.mod.name), fmt(x.dl)]))}`);
    }
    if (s.cats.length) L.push(`${K('category', 'Favorite category')}<div class="wr-title">${W(s.cats[0][0])}</div><div class="wr-sub">${fmt(s.cats[0][1])} new mods.${s.cats[1] ? ` Next up: ${esc(s.cats[1][0])}${s.cats[2] ? ' and ' + esc(s.cats[2][0]) : ''}.` : ''}</div>`);
    if (s.authors.length) {
      L.push(`${K('person', 'Author of the year')}<div class="wr-title">${W(s.authors[0][0])}</div><div class="wr-big" data-count="${s.authors[0][1]}">0</div><div class="wr-sub">mods released in ${YEAR}.</div>`);
      L.push(`${K('leaderboard', 'The most productive authors')}${LIST(s.authors.map((a) => [esc(a[0]), a[1] + ' mods']))}`);
    }
    if (s.rookie) L.push(`${K('rocket_launch', 'Newcomer of the year')}<div class="wr-title">${W(s.rookie[0])}</div><div class="wr-sub">Joined in ${YEAR} and already shipped ${s.rookie[1]} mods.</div>`);
    if (s.countries.length) L.push(`${K('public', 'Where downloads came from')}${LIST(s.countries.map((c) => [`${c.flag} ${esc(c.name)}`, fmt(c.n)]))}`);
    if (s.total) L.push(`${K('download', 'All time')}<div class="wr-big" data-count="${s.total}">0</div><div class="wr-title">${W('downloads')}</div><div class="wr-sub">Thank you for being here.</div>`);
    L.push(`${K('celebration', "That's a wrap")}<div class="wr-title">${W(YEAR + ', in one card')}</div><div class="wr-sub">Save it and send it to a friend.</div>
    <div class="wr-btns"><button class="wr-btn" id="wrShare"><span class="material-symbols-rounded">ios_share</span>Share card</button><button class="wr-btn alt" id="wrAgain"><span class="material-symbols-rounded">replay</span>Watch again</button></div>`);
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
    ['Author of the year', s.authors[0] ? s.authors[0][0] : '-'], ['Mod of the year', s.mods[0] ? s.mods[0].mod.name : '-'], ['All-time downloads', s.total ? fmt(s.total) : '-']];
    rows.forEach(([k, v], i) => { const y = 600 + i * 190; t(k, 80, y, 38, 500, .65); t(v, 80, y + 80, 72, 750); });
    t('d2pfx · tap to see yours', 80, H - 90, 36, 500, .5);
    return c;
  }
  function share(s) {
    drawCard(s).toBlob(async (blob) => {
      const file = new File([blob], `d2pfx-wrapped-${YEAR}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (_) { /* fall through */ } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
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
    const sh = slide.querySelector('.wr-shape');
    if (sh) setVars(sh, { sr: sign() * R(60, 200) + 'deg', sp: sign() * 360 + 'deg', sd: R(40, 80).toFixed(0) + 's' });
  }

  const SHAPES = ['sunny', '4-sided-cookie', 'very-sunny', 'pentagon'];
  function play(slidesHtml, s) {
    const stage = document.getElementById('wrStage'), bars = document.getElementById('wrBars'), wr = document.getElementById('wr');
    const hues = themeHues(), pals = slidesHtml.map((_, n) => palette(hues[n % hues.length]));
    stage.innerHTML = slidesHtml.map((h, n) => `<section class="wr-slide" style="${palStyle(pals[n])}"><m3e-shape class="wr-shape" name="${SHAPES[n % 4]}"></m3e-shape><div class="wr-in">${h}</div></section>`).join('');
    bars.innerHTML = slidesHtml.map(() => '<i><b></b></i>').join('');
    bars.style.setProperty('--dur', SLIDE_MS + 'ms');
    const sl = [...stage.children], bs = [...bars.children];
    let i = -1;
    const countUp = (el) => {
      const to = Number(el.dataset.count), t0 = performance.now();
      const step = (t) => { const p = Math.min(1, (t - t0) / 1300); el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 4)))); if (p < 1) requestAnimationFrame(step); };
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
    document.getElementById('wrShare').addEventListener('click', () => share(s));
    document.getElementById('wrAgain').addEventListener('click', () => go(0));
    go(0);
  }

  (async () => {
    const dataBase = DATA_BASE;
    try {
      const [mf, cf] = await Promise.all([fetch(`${dataBase}/mods.json`).then((r) => r.json()), fetch(`${dataBase}/constants.json`).then((r) => r.json())]);
      const tr = cf.translations || {}, labels = {};
      (cf.categories || []).forEach((c) => { labels[c.id] = tr[c.key] || c.id; });
      const all = flatten(mf.modsData, labels);
      const [counts, countries] = await Promise.all([loadCounts(), geo()]);
      COUNTS = counts;
      const s = compute(all, !!counts, countries);
      document.getElementById('wrLoad').remove();
      play(buildSlides(s), s);
    } catch (e) {
      console.error(e);
      document.getElementById('wrLoad').innerHTML = '<div class="wr-title" style="text-align:center">Could not load data</div>';
    }
  })();
})();
const PREVIEWS_CDN = 'https://cdn.jsdelivr.net/gh/h6rd/Dota2PornFxWeb@mirror/assets/previews';
const PREVIEWS_FALLBACK = 'https://raw.githubusercontent.com/h6rd/Dota2PornFxWeb/mirror/assets/previews';

const PREVIEWS_BASE = (window.location.hostname.endsWith('github.io') ||
    new URLSearchParams(location.search).get('previews') === 'cdn')
    ? PREVIEWS_CDN : 'assets/previews';

function resolvePreviewUrl(path) {
    if (!path || typeof path !== 'string') return path;
    if (/^https?:\/\//i.test(path)) return path;
    let rel = path.replace(/^\/+/, '');
    if (rel.startsWith('assets/previews/')) rel = rel.slice('assets/previews/'.length);
    const encoded = rel.split('/').map(seg => encodeURIComponent(seg)).join('/');
    // hueta is shipped with the site — always prefer local
    if (rel === 'hueta' || rel.startsWith('hueta/')) {
        return `assets/previews/${encoded}`;
    }
    return `${PREVIEWS_BASE}/${encoded}`;
}

function rewritePreviewPathsInData() {
    if (window.GIF_CONFIG?.gifs) {
        window.GIF_CONFIG.gifs = window.GIF_CONFIG.gifs.map(resolvePreviewUrl);
    }
    if (Array.isArray(window.CONTENT_CREATORS)) {
        window.CONTENT_CREATORS.forEach(c => {
            if (c && c.avatar) c.avatar = resolvePreviewUrl(c.avatar);
        });
    }
}

function resolveMediaLinkUrl(url) {
    if (!url || typeof url !== 'string') return url;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('assets/previews/') || url.startsWith('/assets/previews/')) {
        return resolvePreviewUrl(url);
    }
    if (/\.(mp4|webm|webp|gif|png|jpg|jpeg)$/i.test(url) && !url.includes('://')) {
        return resolvePreviewUrl(url.replace(/^\/+/, ''));
    }
    return url;
}

document.addEventListener('error', e => {
    const el = e.target;
    if (!el || (el.tagName !== 'IMG' && el.tagName !== 'VIDEO')) return;
    const src = el.getAttribute('src') || el.getAttribute('data-src') || '';
    if (!src || el.dataset.cdnRetried) return;

    if (!/^https?:\/\//i.test(src) && (src.includes('assets/previews/') || src.startsWith('assets/previews'))) {
        el.dataset.cdnRetried = '1';
        e.stopImmediatePropagation();
        el.src = resolvePreviewUrl(src);
        return;
    }

    if (src.startsWith(PREVIEWS_CDN + '/')) {
        el.dataset.cdnRetried = '1';
        e.stopImmediatePropagation();
        el.src = PREVIEWS_FALLBACK + src.slice(PREVIEWS_CDN.length);
    }
}, true);

const SOURCE_URLS = {
    github: 'https://raw.githubusercontent.com/h6rd/Dota2PornFxWeb/main',
    hf: 'https://huggingface.co/datasets/hrdq/Dota2PornFx/resolve/main',
    local: ''
};

const RELEASES = 'releases';
const DOWNLOAD_PROXY = 'https://release-proxy.law4lus88.workers.dev';
const RELEASES_MANIFEST_URLS = [
    'https://raw.githubusercontent.com/h6rd/Dota2PornFx/main/manifest.json',
    'https://huggingface.co/datasets/hrdq/Dota2PornFx/resolve/main/manifest.json',
    'https://cdn.jsdelivr.net/gh/h6rd/Dota2PornFx@main/manifest.json'
];

const DATA_SOURCES = (() => {
    const host = window.location.hostname;
    const matches = list => list.some(h => host === h || host.endsWith('.' + h));
    const { github, hf, local } = SOURCE_URLS;

    if (matches(['d2pfx.onrender.com', 'd2pfx.netlify.app', 'd2pfx.vercel.app'])) return [hf, github, local];
    if (matches(['127.0.0.1', 'localhost'])) return [local, hf, github];
    if (matches(['gitlab.io'])) return [github, hf];
    return [github, hf];
})();

const FILE_SOURCES = (() => {
    const host = window.location.hostname;
    const matches = list => list.some(h => host === h || host.endsWith('.' + h));
    const { github, hf, local } = SOURCE_URLS;

    if (matches(['d2pfx.onrender.com', 'd2pfx.netlify.app', 'd2pfx.vercel.app'])) return [RELEASES, hf, local, github];
    if (matches(['127.0.0.1', 'localhost'])) return [local, RELEASES, hf, github];
    return [RELEASES, hf, github];
})();

const FILES_BASE_URL = FILE_SOURCES[0];

function buildSourceUrl(base, path) {
    return base ? `${base}/${path}` : path;
}

const releaseIndex = new Map();
const releaseUrls = new Set();
let manifestPromise = null;

function manifestKey(s) {
    let v = String(s || '').replace(/\\/g, '/').replace(/^\/+/, '');
    try { v = decodeURIComponent(v); } catch (_) { }
    return v.toLowerCase().replace(/\s+/g, '.');
}

function registerReleaseFile(path, url) {
    if (!path || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
    const segs = manifestKey(path).split('/').filter(Boolean);
    if (!segs.length) return;
    releaseUrls.add(url);
    for (let i = 0; i < segs.length; i++) {
        const key = segs.slice(i).join('/');
        if (i === 0 || !releaseIndex.has(key)) releaseIndex.set(key, url);
    }
}

const MANIFEST_URL_FIELDS = ['url', 'download_url', 'browser_download_url', 'downloadUrl', 'href', 'link'];
const MANIFEST_NAME_FIELDS = ['path', 'file', 'filename', 'fileName', 'name'];

function indexManifest(node, trail = [], baseUrl = '') {
    if (node == null) return;

    if (Array.isArray(node)) {
        node.forEach(n => indexManifest(n, trail, baseUrl));
        return;
    }

    if (typeof node === 'string') {
        if (!trail.length) return;
        const url = /^https?:\/\//i.test(node) ? node : (baseUrl ? `${baseUrl.replace(/\/+$/, '')}/${node.replace(/^\/+/, '')}` : '');
        if (url) registerReleaseFile(trail.join('/'), url);
        return;
    }

    if (typeof node !== 'object') return;

    const urlField = MANIFEST_URL_FIELDS.find(f => typeof node[f] === 'string');
    if (urlField) {
        const nameField = MANIFEST_NAME_FIELDS.find(f => typeof node[f] === 'string');
        const category = typeof node.category === 'string' ? node.category : (typeof node.categoryId === 'string' ? node.categoryId : '');
        const nameFromUrl = node[urlField].split('?')[0].split('/').pop();
        const name = nameField ? node[nameField] : (trail.length ? trail.join('/') : nameFromUrl);
        const full = category && !String(name).includes('/') ? `${category}/${name}` : name;
        const url = /^https?:\/\//i.test(node[urlField]) ? node[urlField]
            : (baseUrl ? `${baseUrl.replace(/\/+$/, '')}/${node[urlField].replace(/^\/+/, '')}` : '');
        if (url) {
            registerReleaseFile(full, url);
            if (typeof node.asset === 'string') {
                registerReleaseFile(category ? `${category}/${node.asset}` : node.asset, url);
            }
            if (!nameField && trail.length) registerReleaseFile(trail.join('/'), url);
        }
        return;
    }

    for (const [key, value] of Object.entries(node)) {
        if (['version', 'generated', 'updated', 'tag', 'base_url', 'baseUrl', 'base'].includes(key) && typeof value !== 'object') continue;
        indexManifest(value, [...trail, key], baseUrl);
    }
}

function loadReleaseManifest() {
    if (manifestPromise) return manifestPromise;
    manifestPromise = (async () => {
        for (const url of RELEASES_MANIFEST_URLS) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 8000);
            try {
                const r = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                const raw = await r.json();
                const baseUrl = [raw.base_url, raw.baseUrl, raw.base].find(v => typeof v === 'string') || '';
                const root = raw.files ?? raw.assets ?? raw.mods ?? raw;
                indexManifest(root, [], baseUrl);
                console.info(`[Manifest] Loaded ${releaseIndex.size} keys from ${url}`);
                return true;
            } catch (err) {
                console.warn(`[Manifest] ${url} failed (${err.message})`);
            } finally {
                clearTimeout(timer);
            }
        }
        console.warn('[Manifest] Releases unavailable, using fallback sources');
        return false;
    })();
    return manifestPromise;
}

function getReleaseUrl(categoryId, filename) {
    return releaseIndex.get(manifestKey(`${categoryId}/${filename}`))
        || releaseIndex.get(manifestKey(filename))
        || null;
}

function isReleaseUrl(url) {
    return releaseUrls.has(url);
}

function proxifyReleaseUrl(url) {
    return DOWNLOAD_PROXY ? `${DOWNLOAD_PROXY}/?url=${encodeURIComponent(url)}` : url;
}

function getFileUrls(categoryId, filename, forFetch = false) {
    if (filename.startsWith('http')) return [filename];
    const path = `assets/files/${categoryId}/${encodeURIComponent(filename)}`;
    const urls = [];
    for (const base of FILE_SOURCES) {
        if (base === RELEASES) {
            const url = getReleaseUrl(categoryId, filename);
            if (url) urls.push(forFetch ? proxifyReleaseUrl(url) : url);
        } else {
            urls.push(buildSourceUrl(base, path));
        }
    }
    return urls;
}

function getFileUrl(categoryId, filename) {
    return getFileUrls(categoryId, filename)[0];
}

function getSourceLabel(url) {
    if (!url || !/^https?:/.test(url)) return 'this site';
    if (DOWNLOAD_PROXY && url.startsWith(DOWNLOAD_PROXY)) return 'GitHub Releases';
    if (url.includes('huggingface.co')) return 'Hugging Face';
    if (isReleaseUrl(url) || /github\.com\/[^/]+\/[^/]+\/releases\//.test(url) || url.includes('objects.githubusercontent.com')) return 'GitHub Releases';
    if (url.includes('githubusercontent.com') || url.includes('github.com')) return 'GitHub';
    return new URL(url).hostname;
}

async function pickWorkingUrl(urls, timeoutMs = 2500) {
    if (urls.length < 2) return urls[0];
    if (isReleaseUrl(urls[0])) return urls[0];
    for (const url of urls) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const r = await fetch(url, { method: 'HEAD', signal: controller.signal });
            const type = (r.headers.get('Content-Type') || '').toLowerCase();
            if (r.ok && !type.includes('text/html')) return url;
        } catch (_) {
        } finally {
            clearTimeout(timer);
        }
    }
    return urls[0];
}

document.fonts.ready.then(() => {
    document.documentElement.classList.add('fonts-loaded');
});

window.addEventListener('DOMContentLoaded', () => {
    document.body.classList.add('loaded');
    const NO_TRANSLATE_SELECTOR = '.material-symbols-rounded, .material-symbols-outlined, .material-symbols-sharp';
    const markNoTranslate = (root) => {
        const icons = root.querySelectorAll(NO_TRANSLATE_SELECTOR);
        for (let i = 0; i < icons.length; i++) {
            icons[i].setAttribute('translate', 'no');
        }
    };

    markNoTranslate(document);

    new MutationObserver(mutations => {
        for (let m = 0; m < mutations.length; m++) {
            const added = mutations[m].addedNodes;
            for (let i = 0; i < added.length; i++) {
                const node = added[i];
                if (node.nodeType !== 1) continue;
                if (node.matches(NO_TRANSLATE_SELECTOR)) {
                    node.setAttribute('translate', 'no');
                }
                markNoTranslate(node);
            }
        }
    }).observe(document.body, { childList: true, subtree: true });
});

function _preventScrollWheel(e) {
    let el = e.target;
    while (el && el !== document.documentElement) {
        if (el.scrollHeight > el.clientHeight + 1) {
            const oy = window.getComputedStyle(el).overflowY;
            if (oy === 'scroll' || oy === 'auto') return;
        }
        el = el.parentElement;
    }
    e.preventDefault();
}

const _scrollLockKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
function _preventScrollKey(e) {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
    if (_scrollLockKeys.has(e.key)) e.preventDefault();
}

function openModal() {
    document.body.classList.add('modal-open');
    document.addEventListener('wheel', _preventScrollWheel, { passive: false });
    document.addEventListener('touchmove', _preventScrollWheel, { passive: false });
    document.addEventListener('keydown', _preventScrollKey);
}

function closeModal() {
    document.body.classList.remove('modal-open');
    document.removeEventListener('wheel', _preventScrollWheel);
    document.removeEventListener('touchmove', _preventScrollWheel);
    document.removeEventListener('keydown', _preventScrollKey);
}

const state = {
    currentCategory: null,
    searchQuery: '',
    scrollPosition: 0,
    sortMode: 'default',
    currentSortModeIndex: 0,
    carouselPosition: 0,
    itemsPerPage: 3,
    isCollapsed: false,
    isClosing: false
};

const elements = {
    homePage: document.getElementById('homePage'),
    categoryPage: document.getElementById('categoryPage'),
    categoriesGrid: document.getElementById('categoriesGrid'),
    modsGrid: document.getElementById('modsGrid'),
    categoryTitle: document.getElementById('categoryTitle'),
    categoryDescription: document.getElementById('categoryDescription'),
    backButton: document.getElementById('backButton'),
    searchInput: document.getElementById('searchInput'),
    searchClear: document.getElementById('searchClear')
};

function replayHomeCards() {
    const vh = window.innerHeight;
    const cards = [...elements.categoriesGrid.querySelectorAll('.card')]
        .filter(c => {
            if (c.offsetParent === null) return false;
            const r = c.getBoundingClientRect();
            return r.bottom > 0 && r.top < vh;
        })
        .slice(0, 24);
    cards.forEach((card, i) => {
        card.style.setProperty('--m3-enter-y', '-24px');
        card.style.setProperty('--m3-i', Math.min(i, 8));
        card.style.setProperty('--m3-stagger-step', '18ms');
        card.classList.remove('fade-in');
    });
    void elements.categoriesGrid.offsetWidth;
    cards.forEach(card => card.classList.add('fade-in'));
}

const M3Nav = (() => {
    const area = () => document.querySelector('.main-content-area');
    const pages = () => [elements.homePage, elements.categoryPage];
    const CLASS_RE = /^m3-page-(exit|enter)-/;

    let enabled = false;
    let token = 0;
    let hinted = null;

    const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function currentPage() {
        return pages().find(p => !p.classList.contains('hidden')) || null;
    }

    function resetPages() {
        pages().forEach(p => {
            [...p.classList].filter(c => CLASS_RE.test(c)).forEach(c => p.classList.remove(c));
        });
        const a = area();
        if (a) {
            a.classList.remove('m3-navigating');
            delete a.dataset.m3Dir;
        }
    }

    const animationNamed = (el, name) =>
        el.getAnimations().find(a => a.animationName === name);

    async function go({ to }, swap) {
        const hint = hinted;
        hinted = null;
        const myToken = ++token;

        const target = to === 'home' ? elements.homePage : elements.categoryPage;
        const outgoing = currentPage();
        resetPages();

        const sameHome = outgoing === target && to === 'home';
        if (!enabled || !outgoing || document.hidden || sameHome) {
            swap();
            return;
        }

        const pattern = (hint === 'top-level' || outgoing === target || reducedMotion())
            ? 'fade'
            : (to === 'home' ? 'backward' : 'forward');

        const a = area();
        a.classList.add('m3-navigating');
        a.dataset.m3Dir = pattern;

        const exitClass = `m3-page-exit-${pattern}`;
        outgoing.classList.add(exitClass);
        const fadeOut = animationNamed(outgoing, 'm3-fade-out');
        if (fadeOut) {
            try { await fadeOut.finished; } catch (_) { return; }
        }
        if (myToken !== token) return;

        try {
            swap();
        } finally {
            outgoing.classList.remove(exitClass);
        }

        if (pattern === 'backward' && to === 'home') replayHomeCards();
        const enterClass = `m3-page-enter-${pattern}`;
        target.classList.add(enterClass);
        const running = target.getAnimations().filter(an => an.animationName && an.animationName.startsWith('m3-'));
        await Promise.allSettled(running.map(an => an.finished));
        if (myToken !== token) return;

        target.classList.remove(enterClass);
        a.classList.remove('m3-navigating');
        delete a.dataset.m3Dir;
    }

    return {
        go,
        enable() { enabled = true; },
        hint(pattern) { hinted = pattern; }
    };
})();

document.addEventListener('animationend', (e) => {
    const el = e.target;
    if (!el.classList?.contains('fade-in')) return;
    if (!e.animationName?.startsWith('m3-enter')) return;
    el.classList.remove('fade-in');
    el.style.removeProperty('will-change');
}, { passive: true });

(function setupCardEnterStagger() {
    const grid = elements.modsGrid;
    if (!grid) return;
    const MAX_STEPS = 10;
    const LAST_ANIMATED = 30;

    new MutationObserver(mutations => {
        if (!mutations.some(m => [...m.addedNodes].some(n => !(n.dataset && n.dataset.hydrated)))) return;
        const anchor = grid.dataset.m3Anchor !== undefined ? parseInt(grid.dataset.m3Anchor, 10) : null;
        delete grid.dataset.m3Anchor;
        grid.querySelectorAll('.card').forEach((card, i) => {
            if (anchor !== null && anchor >= 0) {
                if (i >= anchor - 4 && i <= anchor + 12) {
                    card.style.setProperty('--m3-i', Math.min(Math.abs(i - anchor), MAX_STEPS));
                } else card.setAttribute('data-m3-late', '');
            } else if (i < LAST_ANIMATED) card.style.setProperty('--m3-i', Math.min(i, MAX_STEPS));
            else card.setAttribute('data-m3-late', '');
        });
    }).observe(grid, { childList: true });
})();

const styleIndexMap = (() => {
    try { return JSON.parse(localStorage.getItem('styleIndexMap') || '{}'); }
    catch { return {}; }
})();

function saveStyleIndex(modName, index) {
    styleIndexMap[modName] = index;
    try {
        localStorage.setItem('styleIndexMap', JSON.stringify(styleIndexMap));
    } catch (e) {
        console.error('Failed to save style index to localStorage:', e);
    }
}

function getStyleIndex(modName) {
    return styleIndexMap[modName] ?? 0;
}

const debounce = (func, wait) => {
    let timeout;
    return function executedFunction(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
};

const vibrate = (pattern = 10) => {
    if ('vibrate' in navigator) {
        navigator.vibrate(pattern);
    }
};

const formatTime = (seconds) => {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
};

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"'`]/g, (ch) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[ch]
    ));
}

function resolveNickname(value, map) {
    if (Object.prototype.hasOwnProperty.call(map, value)) return map[value];
    return value;
}

function goTo404() {
    window.location.href = '404.html';
}

const HERO_NAME_EXCEPTIONS = ['Kez'];

const HERO_DISPLAY_NAMES = {
    'Keeper of the Light': 'Kotl'
};

const getHeroDisplayName = (hero) => HERO_DISPLAY_NAMES[hero] || hero;

const HERO_SEARCH_ALIASES = {
    'kotl': 'Keeper of the Light',
    'sf': 'Shadow Fiend',
    'bh': 'Bounty Hunter',
    'am': 'Anti-Mage',
    'bs': 'Bloodseeker',
    'cm': 'Crystal Maiden',
    'pl': 'Phantom Lancer',
    'sk': 'Sand King',
    'wr': 'Windranger',
    'lc': 'Legion Commander',
    'tb': 'Terrorblade',
    'wk': 'Wraith King',
    'pa': 'Phantom Assassin',
    'ta': 'Templar Assassin',
    'dk': 'Dragon Knight',
    'ds': 'Dark Seer',
    'od': 'Outworld Destroyer',
    'ck': 'Chaos Knight',
    'mk': 'Monkey King',
    'db': 'Dawnbreaker',
    'qop': 'Queen of Pain'
};

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SEARCH_RANK_WORD = 0;
const SEARCH_RANK_ALIAS = 1;
const SEARCH_RANK_SUBSTRING = 2;
const SEARCH_RANK_NONE = -1;

const _searchQueryCache = new Map();
const getSearchQueryInfo = (query) => {
    let info = _searchQueryCache.get(query);
    if (info) return info;
    const q = query.toLowerCase();
    const alias = HERO_SEARCH_ALIASES[q];
    info = {
        q,
        alias: alias ? alias.toLowerCase() : null,
        wordRegex: new RegExp(`\\b${escapeRegExp(q)}\\b`, 'i')
    };
    if (_searchQueryCache.size >= 64) _searchQueryCache.clear();
    _searchQueryCache.set(query, info);
    return info;
};

const getSearchMatchRank = (text, query, queryInfo) => {
    if (!text || !query) return SEARCH_RANK_NONE;
    const info = queryInfo || getSearchQueryInfo(query);
    const lower = text.toLowerCase();

    if (info.wordRegex.test(lower)) return SEARCH_RANK_WORD;

    if (info.alias && lower.includes(info.alias)) return SEARCH_RANK_ALIAS;

    if (lower.includes(info.q)) return SEARCH_RANK_SUBSTRING;

    return SEARCH_RANK_NONE;
};

const bestSearchRank = (...ranks) => {
    let best = SEARCH_RANK_NONE;
    for (let i = 0; i < ranks.length; i++) {
        const r = ranks[i];
        if (r !== SEARCH_RANK_NONE && (best === SEARCH_RANK_NONE || r < best)) best = r;
    }
    return best;
};

const matchesSearchQuery = (text, query) => {
    if (!text) return false;
    if (!query) return true;
    return getSearchMatchRank(text, query) !== SEARCH_RANK_NONE;
};

const _heroRegexCache = new Map();
const _heroMatchCache = new Map();

const getHeroRegex = (hero) => {
    let rx = _heroRegexCache.get(hero);
    if (!rx) {
        rx = HERO_NAME_EXCEPTIONS.includes(hero)
            ? new RegExp(hero, 'i')
            : new RegExp(`\\b${hero}\\b`, 'i');
        _heroRegexCache.set(hero, rx);
    }
    return rx;
};

const findHeroMatch = (text) => {
    if (!text) return null;
    if (_heroMatchCache.has(text)) return _heroMatchCache.get(text);

    let firstMatch = null;
    let firstMatchIndex = text.length;
    let firstMatchHero = null;

    for (const hero of HEROES_LIST) {
        const match = text.match(getHeroRegex(hero));
        if (match && match.index < firstMatchIndex) {
            firstMatchIndex = match.index;
            firstMatch = match[0];
            firstMatchHero = hero;
        }
    }

    const result = firstMatch ? { match: firstMatch, hero: firstMatchHero } : null;
    _heroMatchCache.set(text, result);
    return result;
};

const applyHeroDisplayName = (text) => {
    if (!text) return text;

    const found = findHeroMatch(text);
    if (!found) return text;

    const displayName = getHeroDisplayName(found.hero);
    if (displayName === found.match) return text;

    return text.replace(getHeroRegex(found.hero), displayName);
};

const _heroHighlightCache = new Map();

const highlightHeroNames = (text) => {
    if (!text) return text;
    const cached = _heroHighlightCache.get(text);
    if (cached !== undefined) return cached;

    let out = text;
    const found = findHeroMatch(text);
    if (found) {
        const displayName = getHeroDisplayName(found.hero);
        out = text.replace(getHeroRegex(found.hero), () =>
            `<span style="color: var(--md-sys-color-primary); font-weight: bold;">${displayName}</span>`);
    }
    _heroHighlightCache.set(text, out);
    return out;
};

// FAB Menu
function closeFABMenu() {
    const fab = document.getElementById('fab');
    const fabMenu = document.getElementById('fabMenu');
    const fabMenuBackground = document.getElementById('fabMenuBackground');

    if (fab) fab.classList.remove('active');
    if (fabMenu) fabMenu.classList.remove('active');
    if (fabMenuBackground) {
        fabMenuBackground.classList.remove('active');
        fabMenuBackground.style.height = '0px';
    }
}

function setupFAB() {
    const fab = document.getElementById('fab');
    const fabMenu = document.getElementById('fabMenu');
    const fabMenuBackground = document.getElementById('fabMenuBackground');
    const infoButton = document.getElementById('infoButton');
    const infoModal = document.getElementById('infoModal');
    const infoOverlay = document.getElementById('infoOverlay');
    const closeModalBtn = document.getElementById('closeModal');

    if (!fab || !fabMenu) return;

    const toggleFAB = () => {
        const isActive = fab.classList.toggle('active');
        fabMenu.classList.toggle('active');
        fabMenuBackground.classList.toggle('active');

        if (isActive) {
            const menuItems = fabMenu.querySelectorAll('.fab-menu-item');
            const itemCount = menuItems.length;
            const itemHeight = 48;
            const gap = 12;
            const bottomOffset = 68;
            const totalHeight = (itemHeight * itemCount) + (gap * (itemCount - 1)) + bottomOffset;
            fabMenuBackground.style.height = `${totalHeight}px`;
        } else {
            fabMenuBackground.style.height = '0px';
        }
    };

    const closeInfoModal = () => {
        infoModal.classList.remove('active');
        infoOverlay.classList.remove('active');

        const guideModal = document.getElementById('guideModal');
        if (!guideModal || !guideModal.classList.contains('active')) {
            closeModal();
        }

        setTimeout(() => {
            const infoContent = infoModal.querySelector('.info-modal-content');
            if (infoContent) {
                infoContent.scrollTop = 0;
            }
        }, 300);
    };

    fab.addEventListener('click', toggleFAB);

    if (infoButton) {
        infoButton.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            infoModal.classList.add('active');
            infoOverlay.classList.add('active');
            openModal();
            closeFABMenu();
        });
    }

    closeModalBtn?.addEventListener('click', closeInfoModal);
    infoOverlay?.addEventListener('click', closeInfoModal);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && infoModal?.classList.contains('active')) {
            closeInfoModal();
        }
    });

    document.addEventListener('click', (e) => {
        if (!fab.contains(e.target) && !fabMenu.contains(e.target)) {
            closeFABMenu();
        }
    });
}

// Scroll to top
function setupScrollToTop() {
    const scrollFab = document.getElementById('scrollToTopFab');
    const fab = document.getElementById('fab');

    if (!scrollFab) return;

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const updateScrollButton = () => {
        const isFabActive = fab?.classList.contains('active');
        scrollFab.classList.toggle('visible', window.scrollY > 300 && !isFabActive);
    };

    let scrollRaf = 0;
    const onScroll = () => {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
            scrollRaf = 0;
            updateScrollButton();
        });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    if (fab) {
        const observer = new MutationObserver(updateScrollButton);
        observer.observe(fab, { attributes: true, attributeFilter: ['class'] });
    }

    scrollFab.addEventListener('click', scrollToTop);
}

// Copy Link
function generateModLink(categoryId, modName, groupId = null) {
    const baseUrl = window.location.origin + window.location.pathname;
    const params = new URLSearchParams();
    params.set('category', categoryId);
    params.set('mod', modName);
    if (groupId) params.set('group', groupId);
    return `${baseUrl}?${params.toString()}`;
}

function generateCategoryLink(categoryId) {
    const baseUrl = window.location.origin + window.location.pathname;
    return `${baseUrl}?category=${categoryId}`;
}

function copyToClipboard(text, successMessage = 'Link copied!') {
    navigator.clipboard.writeText(text).then(() => {
        showToast(successMessage);
        vibrate(20);
    }).catch(err => {
        console.error('Failed to copy:', err);
        showToast('Failed to copy link');
    });
}

function showToast(message) {
    const existingToast = document.querySelector('.toast');
    if (existingToast) {
        existingToast.remove();
    }

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add('show');
    });

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

function handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const categoryId = params.get('category');
    const modName = params.get('mod');
    const groupId = params.get('group');

    if (categoryId) {
        const category = categories.find(cat => cat.id === categoryId);
        if (!category) {
            console.warn(`Category "${categoryId}" not found`);
            showToast('Category not found');
            window.history.replaceState({}, '', window.location.pathname);
            return;
        }

        if (modName) {
            const categoryData = modsData[categoryId];
            let modExists = false;

            if (categoryData?.groups && Array.isArray(categoryData.groups)) {
                for (const group of categoryData.groups) {
                    if (group.mods.some(m => m.name === modName)) {
                        modExists = true;
                        break;
                    }
                }
            } else if (Array.isArray(categoryData)) {
                modExists = categoryData.some(m => m.name === modName);
            }

            if (!modExists) {
                console.warn(`Mod "${modName}" not found in category "${categoryId}"`);
                showToast('Mod not found');
                showCategoryPage(categoryId);
                return;
            }

            openCategoryAndHighlightMod(categoryId, modName);
        } else {
            showCategoryPage(categoryId);
        }
    }
}

// Guide modal
function setupGuideModal() {
    const guideModal = document.getElementById('guideModal');
    const guideOverlay = document.getElementById('guideOverlay');
    const closeGuideModal = document.getElementById('closeGuideModal');
    const guideModalContent = document.getElementById('guideModalContent');
    const guideModalTitle = document.getElementById('guideModalTitle');

    if (!guideModal || !guideOverlay) return;

    const closeGuideWindow = () => {
        guideModal.classList.remove('active');
        guideOverlay.classList.remove('active');

        const infoModal = document.getElementById('infoModal');
        if (!infoModal || !infoModal.classList.contains('active')) {
            closeModal();
        }

        setTimeout(() => {
            if (guideModalContent) {
                guideModalContent.scrollTop = 0;
            }
        }, 300);
    };

    closeGuideModal?.addEventListener('click', closeGuideWindow);
    guideOverlay.addEventListener('click', closeGuideWindow);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && guideModal.classList.contains('active')) {
            closeGuideWindow();
        }
    });

    window.openGuideModal = (guideData) => {
        guideModalTitle.textContent = guideData.title;
        guideModalContent.innerHTML = '';
        guideModalContent.scrollTop = 0;

        const languageToggle = createLanguageToggle();
        guideModalContent.appendChild(languageToggle);

        ['en', 'ru'].forEach(lang => {
            const contentDiv = createGuideContent(guideData, lang);
            guideModalContent.appendChild(contentDiv);
        });

        setupLanguageToggleListeners(languageToggle, guideModalContent);

        guideModal.classList.add('active');
        guideOverlay.classList.add('active');
        openModal();

        requestAnimationFrame(() => {
            guideModalContent.scrollTop = 0;
        });
    };
}

function createLanguageToggle() {
    const toggle = document.createElement('div');
    toggle.className = 'guide-language-toggle';
    toggle.innerHTML = `
        <button class="guide-language-btn active" data-lang="en">English</button>
        <button class="guide-language-btn" data-lang="ru">Русский</button>
    `;
    return toggle;
}

function createGuideContent(guideData, lang) {
    const contentDiv = document.createElement('div');
    contentDiv.className = `guide-content ${lang === 'en' ? 'active' : ''}`;
    contentDiv.setAttribute('data-lang', lang);

    guideData.content[lang].forEach(section => {
        const sectionDiv = createGuideSection(section);
        contentDiv.appendChild(sectionDiv);
    });

    const warningSection = guideData.content[lang].find(s => s.warning);
    if (warningSection?.warning) {
        const warningDiv = document.createElement('div');
        warningDiv.className = 'guide-warning';
        warningDiv.innerHTML = `
            <span class="material-symbols-rounded">warning</span>
            <p class="guide-warning-text">${warningSection.warning}</p>
        `;
        contentDiv.appendChild(warningDiv);
    }

    return contentDiv;
}

function createGuideSection(section) {
    const sectionDiv = document.createElement('div');
    sectionDiv.className = 'info-modal-section';

    if (section.title) {
        const sectionTitle = document.createElement('h3');
        sectionTitle.className = 'guide-section-title';
        sectionTitle.innerHTML = section.icon
            ? `<span class="material-symbols-rounded">${section.icon}</span>${section.title}`
            : section.title;
        sectionDiv.appendChild(sectionTitle);
    }

    if (section.info && (!section.infoPosition || section.infoPosition === 'top')) {
        sectionDiv.appendChild(createInfoBlock(section.info));
    }

    if (section.image && (!section.imagePosition || section.imagePosition === 'top')) {
        const imageDiv = document.createElement('div');
        imageDiv.className = 'guide-image';
        imageDiv.innerHTML = `<img src="${section.image}" alt="${section.title || 'Guide illustration'}">`;
        sectionDiv.appendChild(imageDiv);
    }

    section.steps.forEach((step, index) => {
        const stepDiv = createGuideStep(step, index);
        sectionDiv.appendChild(stepDiv);
    });

    if (section.result) {
        const resultDiv = document.createElement('div');
        resultDiv.className = 'guide-result';
        resultDiv.innerHTML = `
            <span class="material-symbols-rounded">check_circle</span>
            <p class="guide-result-text">${section.result}</p>
        `;
        sectionDiv.appendChild(resultDiv);
    }

    if (section.info && section.infoPosition === 'bottom') {
        sectionDiv.appendChild(createInfoBlock(section.info));
    }

    if (section.image && section.imagePosition === 'bottom') {
        const imageDiv = document.createElement('div');
        imageDiv.className = 'guide-image';
        imageDiv.innerHTML = `<img src="${section.image}" alt="${section.title || 'Guide illustration'}">`;
        sectionDiv.appendChild(imageDiv);
    }

    return sectionDiv;
}

function createInfoBlock(info) {
    const infoDiv = document.createElement('div');
    infoDiv.className = 'guide-info';
    infoDiv.innerHTML = `
        <span class="material-symbols-rounded">info</span>
        <p class="guide-info-text">${info}</p>
    `;
    return infoDiv;
}

function createGuideStep(step, index) {
    const stepDiv = document.createElement('div');
    stepDiv.className = 'guide-step';

    const stepText = typeof step === 'object' && step.icon ? step.text :
        typeof step === 'object' && step.text ? step.text : step;
    const stepNumber = typeof step === 'object' && step.icon
        ? `<span class="material-symbols-rounded">${step.icon}</span>`
        : index + 1;

    stepDiv.innerHTML = `
        <div class="guide-step-number">${stepNumber}</div>
        <div class="guide-step-content">
            <p class="guide-step-text">${stepText}</p>
            ${typeof step === 'object' && step.image ? `<img src="${step.image}" class="guide-step-image" alt="Guide step illustration">` : ''}
        </div>
    `;

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = stepText;
    const link = tempDiv.querySelector('a');

    if (link) {
        stepDiv.classList.add('has-link');
        const href = link.getAttribute('href');
        const target = link.getAttribute('target');
        stepDiv.addEventListener('click', (e) => {
            e.preventDefault();
            if (href) window.open(href, target || '_self');
        });
    }

    return stepDiv;
}

function setupLanguageToggleListeners(toggle, content) {
    const langButtons = toggle.querySelectorAll('.guide-language-btn');
    const contentSections = content.querySelectorAll('.guide-content');

    langButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetLang = btn.getAttribute('data-lang');
            langButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            contentSections.forEach(section => {
                section.classList.toggle('active', section.getAttribute('data-lang') === targetLang);
            });

            vibrate(10);
        });
    });
}

// Copy
document.addEventListener('click', (e) => {
    if (e.target.tagName === 'CODE') {
        const codeText = e.target.textContent.trim();
        navigator.clipboard.writeText(codeText).then(() => {
            e.target.classList.add('copied');
            vibrate(20);
            setTimeout(() => e.target.classList.remove('copied'), 1200);
        }).catch(err => console.error('Failed to copy:', err));
    }
});

// Sorting
function getModTotalDownloads(categoryId, groupId, mod) {
    if (!categoryId || !mod) return 0;
    if (typeof getDownloadCount !== 'function' || typeof modStatKey !== 'function') return 0;

    if (mod.styles && mod.styles.length > 1) {
        let total = 0;
        for (let i = 0; i < mod.styles.length; i++) {
            total += getDownloadCount(modStatKey(categoryId, groupId, mod, i));
        }
        return total;
    }
    return getDownloadCount(modStatKey(categoryId, groupId, mod, 0));
}

function sortMods(mods, mode, categoryId = null, groupId = null) {
    const sortedMods = [...mods];
    switch (mode) {
        case 'popular':
            return sortedMods.sort((a, b) =>
                getModTotalDownloads(categoryId, groupId, b) -
                getModTotalDownloads(categoryId, groupId, a)
            );
        case 'name':
            if (state.currentCategory === 'heroes') {
                return sortedMods.sort((a, b) => {
                    const getHeroName = (modName) => {
                        const foundHeroes = HEROES_LIST.filter(hero =>
                            modName.toLowerCase().includes(hero.toLowerCase())
                        );

                        if (foundHeroes.length === 0) {
                            return modName;
                        }

                        let earliestHero = foundHeroes[0];
                        let earliestPosition = modName.toLowerCase().indexOf(earliestHero.toLowerCase());

                        foundHeroes.forEach(hero => {
                            const position = modName.toLowerCase().indexOf(hero.toLowerCase());
                            if (position < earliestPosition) {
                                earliestPosition = position;
                                earliestHero = hero;
                            }
                        });

                        return earliestHero;
                    };

                    const aHero = getHeroName(a.name);
                    const bHero = getHeroName(b.name);

                    const heroComparison = aHero.localeCompare(bHero);

                    if (heroComparison === 0) {
                        return a.name.localeCompare(b.name);
                    }

                    return heroComparison;
                });
            }
            return sortedMods.sort((a, b) => a.name.localeCompare(b.name));
        case 'date':
            return sortedMods.reverse();
        default:
            return sortedMods;
    }
}

function setupSortToggle() {
    const sortToggle = document.getElementById('sortToggle');
    const sortLabel = document.getElementById('sortLabel');
    const sortIcon = sortToggle?.querySelector('.material-symbols-rounded');

    if (!sortToggle || !sortLabel || !sortIcon) return;

    sortToggle.addEventListener('click', () => {
        state.currentSortModeIndex = (state.currentSortModeIndex + 1) % SORT_MODES.length;
        const mode = SORT_MODES[state.currentSortModeIndex];

        state.sortMode = mode.key;
        sortLabel.textContent = mode.label;
        sortIcon.textContent = mode.icon;

        if (state.currentCategory) {
            renderMods(state.currentCategory);
        }

        vibrate(10);
    });
}

// Video modal
function setupVideoModal() {
    const videoModal = document.getElementById('videoModal');
    const videoOverlay = document.getElementById('videoOverlay');
    const closeVideoModal = document.getElementById('closeVideoModal');
    const modalVideo = document.getElementById('modalVideo');
    const playPauseBtn = document.getElementById('playPauseBtn');
    const fullscreenBtn = document.getElementById('fullscreenBtn');
    const progressBar = document.querySelector('.video-progress-bar');
    const progressFilled = document.querySelector('.video-progress-filled');
    const playIcon = playPauseBtn?.querySelector('.material-symbols-rounded');
    const videoSpinner = document.querySelector('.video-loading-spinner');
    const volumeBtn = document.getElementById('volumeBtn');
    const volumeIcon = document.getElementById('volumeIcon');
    const currentTimeDisplay = document.getElementById('videoCurrentTime');
    const totalTimeDisplay = document.getElementById('videoTotalTime');

    if (!videoModal || !modalVideo) return;

    let clickTimer = null;
    let isDoubleClick = false;

    const closeVideoWindow = () => {
        state.isClosing = true;
        if (spinnerTimeout) {
            clearTimeout(spinnerTimeout);
            spinnerTimeout = null;
        }
        if (hideSpinnerTimeout) {
            clearTimeout(hideSpinnerTimeout);
            hideSpinnerTimeout = null;
        }
        if (videoSpinner) {
            videoSpinner.classList.add('hidden');
        }

        videoModal.classList.remove('active');
        videoOverlay.classList.remove('active');
        closeModal();
        modalVideo.pause();
        modalVideo.currentTime = 0;
        if (playIcon) playIcon.textContent = 'play_arrow';

        setTimeout(() => {
            modalVideo.src = '';
            state.isClosing = false;
        }, 150);
    };

    closeVideoModal?.addEventListener('click', closeVideoWindow);
    videoOverlay?.addEventListener('click', closeVideoWindow);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && videoModal.classList.contains('active')) {
            closeVideoWindow();
        }
    });

    let spinnerTimeout = null;
    let hideSpinnerTimeout = null;

    const showSpinner = () => {
        if (state.isClosing) return;
        if (hideSpinnerTimeout) {
            clearTimeout(hideSpinnerTimeout);
            hideSpinnerTimeout = null;
        }
        if (spinnerTimeout) clearTimeout(spinnerTimeout);
        spinnerTimeout = setTimeout(() => {
            if (!state.isClosing && videoSpinner) {
                videoSpinner.classList.remove('hidden');
            }
            spinnerTimeout = null;
        }, 200);
    };

    const hideSpinner = () => {
        if (spinnerTimeout) {
            clearTimeout(spinnerTimeout);
            spinnerTimeout = null;
        }
        if (hideSpinnerTimeout) clearTimeout(hideSpinnerTimeout);
        hideSpinnerTimeout = setTimeout(() => {
            if (videoSpinner) {
                videoSpinner.classList.add('hidden');
            }
            hideSpinnerTimeout = null;
        }, 100);
    };

    modalVideo.addEventListener('loadstart', showSpinner);
    modalVideo.addEventListener('waiting', showSpinner);
    modalVideo.addEventListener('canplay', hideSpinner);
    modalVideo.addEventListener('playing', hideSpinner);
    modalVideo.addEventListener('loadeddata', hideSpinner);
    modalVideo.addEventListener('stalled', showSpinner);

    modalVideo.addEventListener('click', (e) => {
        e.preventDefault();

        if (clickTimer) {
            clearTimeout(clickTimer);
            clickTimer = null;
            isDoubleClick = true;
            const videoContainer = document.querySelector('.video-modal-content');
            if (!document.fullscreenElement) {
                videoContainer.requestFullscreen();
            } else {
                document.exitFullscreen();
            }
        } else {
            isDoubleClick = false;
            clickTimer = setTimeout(() => {
                if (!isDoubleClick) {
                    modalVideo.paused ? modalVideo.play() : modalVideo.pause();
                }
                clickTimer = null;
            }, 250);
        }
    });

    playPauseBtn?.addEventListener('click', () => {
        if (modalVideo.paused) {
            modalVideo.play();
            if (playIcon) playIcon.textContent = 'pause';
        } else {
            modalVideo.pause();
            if (playIcon) playIcon.textContent = 'play_arrow';
        }
    });

    fullscreenBtn?.addEventListener('click', () => {
        const videoContainer = document.querySelector('.video-modal-content');
        if (!document.fullscreenElement) {
            videoContainer.requestFullscreen();
        } else {
            document.exitFullscreen();
        }
    });

    volumeBtn?.addEventListener('click', () => {
        if (modalVideo.muted || modalVideo.volume === 0) {
            modalVideo.muted = false;
            modalVideo.volume = 1;
            if (volumeIcon) volumeIcon.textContent = 'volume_up';
        } else {
            modalVideo.muted = true;
            if (volumeIcon) volumeIcon.textContent = 'volume_off';
        }
    });

    modalVideo.addEventListener('loadedmetadata', () => {
        if (totalTimeDisplay) totalTimeDisplay.textContent = formatTime(modalVideo.duration);
    });

    modalVideo.addEventListener('timeupdate', () => {
        const percent = (modalVideo.currentTime / modalVideo.duration) * 100;
        if (progressFilled) progressFilled.style.width = `${percent}%`;
        if (currentTimeDisplay) currentTimeDisplay.textContent = formatTime(modalVideo.currentTime);
    });

    progressBar?.addEventListener('click', (e) => {
        const rect = progressBar.getBoundingClientRect();
        const percent = (e.clientX - rect.left) / rect.width;
        modalVideo.currentTime = percent * modalVideo.duration;
    });

    modalVideo.addEventListener('play', () => {
        if (playIcon) playIcon.textContent = 'pause';
    });

    modalVideo.addEventListener('pause', () => {
        if (playIcon) playIcon.textContent = 'play_arrow';
    });

    window.openVideoModal = (videoUrl) => {
        if (spinnerTimeout) clearTimeout(spinnerTimeout);
        if (hideSpinnerTimeout) clearTimeout(hideSpinnerTimeout);

        if (videoSpinner) {
            videoSpinner.classList.remove('hidden');
        }
        videoModal.classList.add('no-transition', 'active');
        videoOverlay.classList.add('active');
        openModal();
        modalVideo.src = videoUrl;

        const enableAndShow = () => {
            modalVideo.removeEventListener('loadedmetadata', enableAndShow);
            modalVideo.removeEventListener('canplay', enableAndShow);

            setTimeout(() => {
                videoModal.classList.remove('no-transition');
                videoModal.offsetHeight;
                videoModal.classList.add('active');
                videoSpinner?.classList.add('hidden');
                if (playIcon) playIcon.textContent = 'pause';
            }, 40);
        };

        modalVideo.addEventListener('loadedmetadata', enableAndShow, { once: true });
        modalVideo.addEventListener('canplay', enableAndShow, { once: true });

        setTimeout(() => {
            if (!videoModal.classList.contains('active')) enableAndShow();
        }, 700);
    };
}

const ANNOUNCEMENT_TYPE_ICONS = {
    update: 'release_alert',
    warning: 'warning',
    info: 'campaign',
    star: 'kid_star'
};

const ANNOUNCEMENT_TOAST_SHAPES = {
    update: 'sunny',
    warning: 'burst',
    info: '9-sided-cookie',
    star: '4-sided-cookie'
};

const ANNOUNCEMENT_SEEN_KEY = 'lastSeenAnnouncementTime';
const ANNOUNCEMENT_VIEWED_KEY = 'lastViewedAnnouncementTime';

function isEmptyAnnouncementTime(value) {
    return value === undefined || value === null || value === '';
}

function resolveAnnouncementTimes(announcements) {
    if (!Array.isArray(announcements)) return announcements;
    const now = Math.floor(Date.now() / 1000);
    return announcements.map(note =>
        isEmptyAnnouncementTime(note.time) ? { ...note, time: now } : note
    );
}

function parseAnnouncementTime(value) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : 0;
}

function getSortedAnnouncements() {
    const data = Array.isArray(window.ANNOUNCEMENTS_DATA) ? window.ANNOUNCEMENTS_DATA : [];
    return data.slice().sort((a, b) => parseAnnouncementTime(b.time) - parseAnnouncementTime(a.time));
}

function getAnnouncementIcon(type) {
    return ANNOUNCEMENT_TYPE_ICONS[type] || ANNOUNCEMENT_TYPE_ICONS.info;
}

function formatAnnouncementDate(value) {
    const ts = parseAnnouncementTime(value);
    if (!ts) return '';
    try {
        return new Date(ts * 1000).toLocaleDateString(undefined, {
            year: 'numeric', month: 'short', day: 'numeric'
        });
    } catch (e) {
        return '';
    }
}

const ANNOUNCEMENT_TOOLS = {
    'tool:banners': { label: 'Open Banner Editor', icon: 'flag', href: 'tools.html#banners' },
    'tool:logos': { label: 'Open Logo Editor', icon: 'shield', href: 'tools.html#logos' }
};

document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-open-tool]');
    if (!button) return;
    button.closest('.announcement-toast')?.remove();
});

const ANNOUNCEMENT_ACTIONS = {
    'action:hide-recent-backgrounds': {
        label: 'Hide backgrounds',
        icon: 'visibility_off',
        patch: { hideRecentBackgrounds: true },
        message: 'Backgrounds are now hidden from Latest Updates'
    }
};

document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-announcement-action]');
    if (!button) return;
    e.preventDefault();
    const action = ANNOUNCEMENT_ACTIONS[button.dataset.announcementAction];
    if (!action) return;
    saveSettings(action.patch);
    applySettings(loadSettings());
    setupRecentlyAdded();
    showToast(action.message);
    button.closest('.announcement-toast')?.remove();
});

function renderAnnouncementLinks(urls) {
    if (!Array.isArray(urls) || urls.length === 0) return '';
    const chips = urls.map(url => {
        const action = ANNOUNCEMENT_ACTIONS[url];
        if (action) {
            return `<a href="#" class="note-link-chip" role="button" data-announcement-action="${url}"><span class="material-symbols-rounded">${action.icon}</span><span>${action.label}</span></a>`;
        }
        const tool = ANNOUNCEMENT_TOOLS[url];
        if (tool) {
            return `<a href="${tool.href}" class="note-link-chip" data-open-tool="${url}"><span class="material-symbols-rounded">${tool.icon}</span><span>${tool.label}</span></a>`;
        }
        const platform = typeof getPlatformInfo === 'function' ? getPlatformInfo(url) : null;
        const iconHtml = platform
            ? (platform.svg ? platform.svg : `<i class="bi ${platform.icon}"></i>`)
            : `<span class="material-symbols-rounded">open_in_new</span>`;
        const label = platform ? platform.label : 'Open link';
        return `<a href="${url}" target="_blank" rel="noopener" class="note-link-chip">${iconHtml}<span>${label}</span></a>`;
    }).join('');
    return `<div class="note-links">${chips}</div>`;
}

function renderAnnouncementVersions(versions) {
    if (!Array.isArray(versions) || versions.length === 0) return '';
    const chips = versions.map(v => `<span class="note-version-chip">v${v}</span>`).join('');
    return `<div class="note-versions">${chips}</div>`;
}

function showAnnouncementToast(onViewAll) {
    const announcements = getSortedAnnouncements();
    if (announcements.length === 0) return;

    const latest = announcements[0];
    const latestTime = parseAnnouncementTime(latest.time);
    const lastSeen = parseInt(localStorage.getItem(ANNOUNCEMENT_SEEN_KEY) || '0', 10);

    if (latestTime <= lastSeen) return;

    localStorage.setItem(ANNOUNCEMENT_SEEN_KEY, String(latestTime));

    document.querySelectorAll('.announcement-toast').forEach(el => el.remove());

    const type = latest.type || 'info';
    const toast = document.createElement('div');
    toast.className = `announcement-toast ${type}`;
    const typeLabel = {
        update: 'Update',
        warning: 'Important',
        info: 'Info',
        star: 'star'
    }[type] || 'Info';
    toast.setAttribute('role', 'status');
    toast.innerHTML = `
        <div class="announcement-toast-head">
            <div class="announcement-toast-icon">
                <m3e-shape name="${ANNOUNCEMENT_TOAST_SHAPES[type] || ANNOUNCEMENT_TOAST_SHAPES.info}"></m3e-shape>
                <span class="material-symbols-rounded">${getAnnouncementIcon(type)}</span>
            </div>
            <span class="announcement-toast-label">${typeLabel}</span>
            <button class="announcement-toast-close" type="button" aria-label="Dismiss">
                <span class="material-symbols-rounded">close</span>
            </button>
        </div>
        <div class="announcement-toast-body">
            <p class="announcement-toast-text">${latest.text || ''}</p>
            ${renderAnnouncementLinks(latest.urls)}
            <button class="announcement-toast-viewall" type="button">See all updates</button>
        </div>
    `;

    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));

    let dismissTimer = setTimeout(dismiss, 9000);

    function dismiss() {
        clearTimeout(dismissTimer);
        toast.classList.remove('show');
        toast.classList.add('hide');
        setTimeout(() => toast.remove(), 300);
    }

    toast.querySelector('.announcement-toast-close').addEventListener('click', dismiss);
    toast.querySelector('.announcement-toast-viewall').addEventListener('click', () => {
        dismiss();
        if (typeof onViewAll === 'function') onViewAll();
    });
}

// News Modal
function setupNotesModal() {
    const notesButton = document.getElementById('notesButton');
    const notesModal = document.getElementById('notesModal');
    const notesOverlay = document.getElementById('notesOverlay');
    const closeNotesModal = document.getElementById('closeNotesModal');
    const notesContent = document.getElementById('notesContent');
    const notesBadge = document.getElementById('notesBadge');
    const mobileNotesBadge = document.getElementById('mobileNotesBadge');

    if (!notesModal || !notesButton) return;

    const updateBadge = () => {
        const announcements = getSortedAnnouncements();
        const latestTime = announcements.length ? parseAnnouncementTime(announcements[0].time) : 0;
        const lastViewed = parseInt(localStorage.getItem(ANNOUNCEMENT_VIEWED_KEY) || '0', 10);
        const hasUnread = announcements.length > 0 && latestTime > lastViewed;

        notesBadge?.classList.toggle('show', hasUnread);
        mobileNotesBadge?.classList.toggle('show', hasUnread);
    };

    const notesSub = document.getElementById('notesSub');
    const NOTE_TYPE_LABELS = {
        update: 'Update',
        warning: 'Important',
        info: 'Info',
        star: 'star'
    };

    const renderNotesList = () => {
        const announcements = getSortedAnnouncements();
        const lastViewed = parseInt(localStorage.getItem(ANNOUNCEMENT_VIEWED_KEY) || '0', 10);
        notesContent.innerHTML = '';

        if (notesSub) {
            notesSub.textContent = announcements.length
                ? `${announcements.length} ${announcements.length === 1 ? 'post' : 'posts'}`
                : '';
        }

        if (announcements.length === 0) {
            notesContent.innerHTML = `
                <div class="notes-empty">
                    <div class="notes-empty-icon"><span class="material-symbols-rounded">notifications_off</span></div>
                    <h3 class="notes-empty-title">All caught up</h3>
                    <p>Nothing new at the moment.<br>Check back later for updates!</p>
                </div>
            `;
            return;
        }

        announcements.forEach((note, index) => {
            const type = note.type || 'info';
            const isNew = parseAnnouncementTime(note.time) > lastViewed;
            const noteItem = document.createElement('article');
            noteItem.className = `note-item ${type}`;
            noteItem.style.setProperty('--i', Math.min(index, 8));
            noteItem.innerHTML = `
                <div class="note-header">
                    <div class="note-icon">
                        <span class="material-symbols-rounded">${getAnnouncementIcon(type)}</span>
                    </div>
                    <div class="note-meta">
                        <span class="note-type">${NOTE_TYPE_LABELS[type] || NOTE_TYPE_LABELS.info}</span>
                        <span class="note-date">${formatAnnouncementDate(note.time)}</span>
                    </div>
                    ${isNew ? '<span class="note-new">New</span>' : ''}
                </div>
                <p class="note-text">${note.text || ''}</p>
                ${renderAnnouncementVersions(note.versions)}
                ${renderAnnouncementLinks(note.urls)}
            `;
            notesContent.appendChild(noteItem);
        });
    };

    const openNotesModal = () => {
        renderNotesList();

        notesModal.classList.add('active');
        notesOverlay.classList.add('active');
        openModal();

        const announcements = getSortedAnnouncements();
        if (announcements.length) {
            localStorage.setItem(ANNOUNCEMENT_VIEWED_KEY, String(parseAnnouncementTime(announcements[0].time)));
        }
        updateBadge();

        setTimeout(() => {
            const modalContent = notesContent;
            if (modalContent) modalContent.scrollTop = 0;
        }, 100);
    };

    const closeNotesWindow = () => {
        notesModal.classList.remove('active');
        notesOverlay.classList.remove('active');
        closeModal();

        setTimeout(() => {
            const modalContent = notesContent;
            if (modalContent) modalContent.scrollTop = 0;
        }, 300);
    };

    notesButton.addEventListener('click', openNotesModal);
    closeNotesModal?.addEventListener('click', closeNotesWindow);
    notesOverlay?.addEventListener('click', closeNotesWindow);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && notesModal.classList.contains('active')) {
            closeNotesWindow();
        }
    });

    updateBadge();
    showAnnouncementToast(openNotesModal);
}

// Hueta
function setupGifSwitcher() {
    const gifElement = document.getElementById('clickable-gif');
    const hintElement = document.getElementById('click-hint');
    const html = document.documentElement;

    if (!gifElement) return;

    let currentIndex = 0;
    const savedIndex = localStorage.getItem('gifIndex');
    if (savedIndex !== null) {
        currentIndex = parseInt(savedIndex, 10);
        gifElement.src = GIF_CONFIG.gifs[currentIndex];
        try {
            localStorage.setItem('gifSrc', GIF_CONFIG.gifs[currentIndex]);
        } catch (e) { }
    }

    const syncGifIndex = () => {
        const idx = parseInt(localStorage.getItem('gifIndex') || '0');
        if (idx !== currentIndex) {
            currentIndex = idx;
        }
    };

    const hasClicked = localStorage.getItem('gifClicked') === 'true';
    if (!hasClicked && hintElement) {
        hintElement.classList.add('show');
    }

    let switching = false;
    const switchToIndex = (nextIndex) => {
        if (switching) return;
        switching = true;
        gifElement.classList.add('clicked', 'no-hover');

        setTimeout(() => {
            gifElement.classList.remove('clicked');
            currentIndex = nextIndex;
            const newTheme = GIF_CONFIG.themes[currentIndex];
            html.classList.add('no-transition');
            gifElement.src = GIF_CONFIG.gifs[currentIndex];
            html.setAttribute('data-gif-theme', newTheme);
            localStorage.setItem('gifIndex', currentIndex.toString());
            try {
                localStorage.setItem('gifSrc', GIF_CONFIG.gifs[currentIndex]);
            } catch (e) { }
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    html.classList.remove('no-transition');
                });
            });
            gifElement.classList.add('appear');
            setTimeout(() => {
                gifElement.classList.remove('appear');
                setTimeout(() => {
                    gifElement.classList.remove('no-hover');
                    switching = false;
                }, 400);
            }, 400);
        }, 400);

        vibrate(10);
    };

    gifElement.addEventListener('click', () => {
        syncGifIndex();
        if (hintElement && !hasClicked) {
            hintElement.classList.remove('show');
            setTimeout(() => hintElement.style.display = 'none', 300);
            localStorage.setItem('gifClicked', 'true');
        }
        switchToIndex((currentIndex + 1) % GIF_CONFIG.gifs.length);
    });

    if (!window.matchMedia('(hover: hover)').matches) return;

    let popup = null;
    let showTimer = 0;
    let hideTimer = 0;

    const buildPopup = () => {
        popup = document.createElement('div');
        popup.className = 'gif-picker';
        popup.setAttribute('role', 'listbox');
        popup.setAttribute('aria-label', 'Theme');
        GIF_CONFIG.gifs.forEach((src, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'gif-picker-item';
            btn.dataset.index = String(i);
            btn.setAttribute('aria-label', GIF_CONFIG.themes[i]);
            btn.setAttribute('role', 'option');
            const img = document.createElement('img');
            img.src = src;
            img.alt = GIF_CONFIG.themes[i];
            img.draggable = false;
            btn.appendChild(img);
            popup.appendChild(btn);
        });
        popup.addEventListener('mouseenter', () => clearTimeout(hideTimer));
        popup.addEventListener('mouseleave', scheduleHide);
        popup.addEventListener('click', (e) => {
            const btn = e.target.closest('.gif-picker-item');
            if (!btn) return;
            e.stopPropagation();
            syncGifIndex();
            const idx = parseInt(btn.dataset.index, 10);
            hidePopup();
            if (idx !== currentIndex) switchToIndex(idx);
        });
        document.body.appendChild(popup);
    };

    const positionPopup = () => {
        const r = gifElement.getBoundingClientRect();
        const w = popup.offsetWidth;
        const h = popup.offsetHeight;
        const gap = 14;
        let side = 'top';
        let top = r.top - gap - h;
        if (top < 8) {
            side = 'bottom';
            top = r.bottom + gap;
        }
        const cx = r.left + r.width / 2;
        const left = Math.min(Math.max(8, cx - w / 2), Math.max(8, window.innerWidth - w - 8));
        const arrowX = Math.min(Math.max(cx - left, 20), w - 20);
        if (side === 'top') delete popup.dataset.side;
        else popup.dataset.side = 'bottom';
        popup.style.left = `${left}px`;
        popup.style.top = `${top}px`;
        popup.style.setProperty('--arrow-x', `${arrowX}px`);
    };

    const showPopup = () => {
        if (switching) return;
        clearTimeout(hideTimer);
        if (!popup) buildPopup();
        syncGifIndex();
        popup.querySelectorAll('.gif-picker-item').forEach(b => {
            b.classList.toggle('active', parseInt(b.dataset.index, 10) === currentIndex);
        });
        positionPopup();
        requestAnimationFrame(() => popup.classList.add('open'));
    };

    function hidePopup() {
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
        popup?.classList.remove('open');
    }

    function scheduleHide() {
        clearTimeout(showTimer);
        clearTimeout(hideTimer);
        hideTimer = setTimeout(hidePopup, 200);
    }

    gifElement.addEventListener('mouseenter', () => {
        clearTimeout(hideTimer);
        showTimer = setTimeout(showPopup, 200);
    });
    gifElement.addEventListener('mouseleave', scheduleHide);

    window.addEventListener('scroll', hidePopup, { passive: true });
    window.addEventListener('resize', hidePopup);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePopup(); });
}

function setupThemeToggle() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', window.resolveTheme ? window.resolveTheme(savedTheme) : savedTheme);
}

// Mobile Menu
function setupMobileMenu() {
    const mobileMenuToggle = document.getElementById('mobileMenuToggle');
    const mobileMenu = document.getElementById('mobileMenu');
    const mobileSearchInput = document.getElementById('mobileSearchInput');
    const mobileSearchClear = document.getElementById('mobileSearchClear');
    const mobileNotesButton = document.getElementById('mobileNotesButton');
    const mobileToolsButton = document.getElementById('mobileToolsButton');
    const mobileSettingsButton = document.getElementById('mobileSettingsButton');
    const mobileCartButton = document.getElementById('mobileCartButton');

    if (!mobileMenuToggle || !mobileMenu) return;

    mobileMenuToggle.addEventListener('click', () => {
        mobileMenu.classList.toggle('active');
        document.querySelectorAll('.language-menu.open').forEach(menu => menu.classList.remove('open'));
        vibrate(10);
    });

    if (mobileSearchInput) {
        mobileSearchInput.addEventListener('input', (e) => {
            state.searchQuery = e.target.value.toLowerCase().trim();
            if (mobileSearchClear) {
                mobileSearchClear.style.display = state.searchQuery ? 'flex' : 'none';
            }
            if (elements.searchInput) elements.searchInput.value = e.target.value;
            window.debouncedSearch();
        });
    }

    if (mobileSearchClear) {
        mobileSearchClear.addEventListener('click', () => {
            mobileSearchInput.value = '';
            if (elements.searchInput) elements.searchInput.value = '';
            state.searchQuery = '';
            mobileSearchClear.style.display = 'none';
            showHomePage();
        });
    }

    if (mobileNotesButton) {
        mobileNotesButton.addEventListener('click', () => {
            mobileMenu.classList.remove('active');
            setTimeout(() => {
                const notesButton = document.getElementById('notesButton');
                if (notesButton) notesButton.click();
            }, 150);
            vibrate(10);
        });
    }

    if (mobileToolsButton) {
        mobileToolsButton.addEventListener('click', () => {
            mobileMenu.classList.remove('active');
        });
    }

    if (mobileSettingsButton) {
        mobileSettingsButton.addEventListener('click', () => {
            mobileMenu.classList.remove('active');
            setTimeout(() => {
                const settingsButton = document.getElementById('settingsButton');
                if (settingsButton) settingsButton.click();
            }, 150);
            vibrate(10);
        });
    }

    if (mobileCartButton) {
        mobileCartButton.addEventListener('click', () => {
            mobileMenu.classList.remove('active');
            setTimeout(() => {
                const cartButton = document.getElementById('cartButton');
                if (cartButton) cartButton.click();
            }, 150);
            vibrate(10);
        });
    }

    document.addEventListener('click', (e) => {
        if (!mobileMenu.contains(e.target) && !mobileMenuToggle.contains(e.target)) {
            mobileMenu.classList.remove('active');
        }
    });

    syncMobileBadges();
}

function syncMobileBadges() {
    const notesBadge = document.getElementById('notesBadge');
    const mobileNotesBadge = document.getElementById('mobileNotesBadge');
    const cartBadge = document.getElementById('cartBadge');
    const mobileCartBadge = document.getElementById('mobileCartBadge');

    if (notesBadge && mobileNotesBadge) {
        mobileNotesBadge.className = notesBadge.className;
        mobileNotesBadge.style.display = notesBadge.style.display;
    }

    if (cartBadge && mobileCartBadge) {
        mobileCartBadge.textContent = cartBadge.textContent;
        mobileCartBadge.className = cartBadge.className;
        if (parseInt(cartBadge.textContent) > 0) {
            mobileCartBadge.classList.add('show');
        }
    }
}

// Recently Added Carousel
function calculateItemsPerPage() {
    const width = window.innerWidth;
    if (width < 768) return 1;
    if (width < 1024 && document.body.classList.contains('compact-category-view')) return 2;
    return 3;
}

let carouselBound = false;
let fillCarousel = () => { };

function getActiveTrack() {
    fillCarousel();
    const compact = document.body.classList.contains('compact-category-view');
    return document.getElementById(compact ? 'carouselTrackCompact' : 'carouselTrack');
}

function updateCarouselButtons() {
    const prevBtn = document.getElementById('carouselPrev');
    const nextBtn = document.getElementById('carouselNext');
    const controls = document.querySelector('.carousel-controls');
    const track = getActiveTrack();

    if (!prevBtn || !nextBtn || !track) return;

    const total = track.children.length;
    prevBtn.disabled = state.carouselPosition === 0;
    nextBtn.disabled = state.carouselPosition + state.itemsPerPage >= total;

    if (controls) {
        controls.style.display = total <= state.itemsPerPage ? 'none' : 'flex';
    }

    updateCarouselDots(total);
}

function updateCarouselDots(total) {
    const section = document.getElementById('recentlyAddedSection');
    if (!section) return;

    let dots = document.getElementById('carouselDots');
    if (!dots) {
        dots = document.createElement('div');
        dots.id = 'carouselDots';
        dots.className = 'carousel-dots';
        section.appendChild(dots);
    }

    const pages = Math.ceil(total / state.itemsPerPage);
    dots.hidden = pages <= 1;

    if (dots.childElementCount !== pages) {
        dots.replaceChildren(...Array.from({ length: pages }, (_, page) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-dot';
            dot.setAttribute('aria-label', `Page ${page + 1} / ${pages}`);
            dot.addEventListener('click', () => {
                const next = page * state.itemsPerPage;
                if (next === state.carouselPosition) return;
                const direction = next > state.carouselPosition ? 1 : -1;
                state.carouselPosition = next;
                applyCarouselState(direction);
                updateCarouselButtons();
                vibrate(10);
            });
            return dot;
        }));
    }

    const current = Math.ceil(state.carouselPosition / state.itemsPerPage);
    const last = pages - 1;
    const start = Math.max(1, Math.min(current - 2, pages - 6));
    const end = Math.min(last - 1, start + 4);
    [...dots.children].forEach((dot, page) => {
        const inWindow = page >= start && page <= end;
        dot.classList.toggle('collapsed', page !== 0 && page !== last && !inWindow);
        dot.classList.toggle('edge', (page === start && start > 1) || (page === end && end < last - 1));
        dot.classList.toggle('active', page === current);
        dot.setAttribute('aria-current', String(page === current));
    });
}

function applyCarouselState(direction = 1) {
    const track = getActiveTrack();
    if (!track || !track.children.length) return;

    const cards = Array.from(track.children);
    const pos = Math.min(state.carouselPosition, cards.length - 1);
    const per = state.itemsPerPage;

    const offset = pos ? cards[pos].offsetLeft - cards[0].offsetLeft : 0;
    track.style.transform = `translateX(${-offset}px)`;

    cards.forEach((card, i) => {
        const inView = i >= pos && i < pos + per;
        const rel = inView ? i - pos : 0;
        const order = direction >= 0 ? rel : per - 1 - rel;
        card.style.setProperty('--stagger', `${order * 45}ms`);
        card.classList.toggle('is-offscreen', !inView);
    });

    cards.slice(Math.max(0, pos - per), pos + per * 2).forEach(card => {
        card.querySelectorAll('img[loading="lazy"]').forEach(img => {
            img.loading = 'eager';
            img.decode?.().catch(() => { });
        });
    });
}

function moveCarousel(direction) {
    const track = getActiveTrack();
    if (!track) return;

    const total = track.children.length;
    const maxPos = Math.max(0, Math.floor((total - 1) / state.itemsPerPage) * state.itemsPerPage);
    const next = Math.max(0, Math.min(state.carouselPosition + direction * state.itemsPerPage, maxPos));
    if (next === state.carouselPosition) return;

    state.carouselPosition = next;
    applyCarouselState(direction);
    updateCarouselButtons();
    vibrate(10);
}

function openCategoryAndHighlightMod(categoryId, modName) {
    state.scrollPosition = window.pageYOffset;
    state.currentCategory = categoryId;

    const category = categories.find(cat => cat.id === categoryId);
    if (!category) return;

    resetSort();

    elements.categoryTitle.textContent = translations[category.key];

    const descriptionText = translations[category.key + '-desc'];
    if (category.guideId) {
        elements.categoryDescription.innerHTML = `${descriptionText} <span class="category-guide-link" data-guide-id="${category.guideId}">${translations['how-to-install']}</span>`;
        const guideLink = elements.categoryDescription.querySelector('.category-guide-link');
        guideLink.addEventListener('click', () => {
            openGuideForMod({ guideId: category.guideId });
            vibrate(10);
        });
    } else {
        elements.categoryDescription.textContent = descriptionText;
    }

    renderMods(categoryId);

    elements.homePage.classList.add('hidden');
    elements.categoryPage.classList.remove('hidden');
    elements.backButton.style.display = 'flex';

    elements.modsGrid.classList.add('cv-off');

    let targetCard = elements.modsGrid.querySelector(
        `[data-mod-name="${CSS.escape(modName)}"][data-category-id="${CSS.escape(categoryId)}"]`
    );
    if (!targetCard) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        return null;
    }

    const allCards = [...elements.modsGrid.querySelectorAll('.card')];
    const anchorIdx = allCards.indexOf(targetCard);
    for (let i = Math.max(0, anchorIdx - 4); i <= Math.min(allCards.length - 1, anchorIdx + 12); i++) {
        if (stubData.has(allCards[i])) hydrateStub(allCards[i], true);
    }
    syncStubHeight();
    elements.modsGrid.dataset.m3Anchor = String(anchorIdx);

    targetCard = elements.modsGrid.querySelector(
        `[data-mod-name="${CSS.escape(modName)}"][data-category-id="${CSS.escape(categoryId)}"]`
    );

    let y = 0;
    for (let el = targetCard; el; el = el.offsetParent) y += el.offsetTop;
    window.scrollTo({
        top: Math.max(0, y - (window.innerHeight - targetCard.offsetHeight) / 2),
        behavior: 'instant'
    });
    return targetCard;
}

let cardVideoObserver = null;
function getCardVideoObserver() {
    if (!cardVideoObserver) {
        cardVideoObserver = new IntersectionObserver(entries => {
            entries.forEach(({ target, isIntersecting }) => {
                if (!target.isConnected) { cardVideoObserver.unobserve(target); return; }
                if (isIntersecting) target.play().catch(() => { });
                else target.pause();
            });
        }, { rootMargin: '150px' });
    }
    return cardVideoObserver;
}

function setupRecentlyAdded() {
    const section = document.getElementById('recentlyAddedSection');
    const track = document.getElementById('carouselTrack');
    const prevBtn = document.getElementById('carouselPrev');
    const nextBtn = document.getElementById('carouselNext');
    const categoriesTitle = document.getElementById('categoriesTitle');

    const { hideRecentBackgrounds, hideRecentlyAdded } = loadSettings();
    const visibleMods = (window.recentlyAddedMods || []).filter(m => !(hideRecentBackgrounds && m.category === 'backgrounds'));

    if (hideRecentlyAdded || visibleMods.length === 0) {
        section?.classList.add('hidden');
        return;
    }

    section?.classList.remove('hidden');
    if (track) track.innerHTML = '';

    let trackC = document.getElementById('carouselTrackCompact');
    if (!trackC && track) {
        trackC = document.createElement('div');
        trackC.id = 'carouselTrackCompact';
        trackC.className = 'carousel-track carousel-track--compact';
        track.after(trackC);
    }
    if (trackC) trackC.innerHTML = '';

    state.isCollapsed = false;

    const buildTrack = (track, compact) => {
        visibleMods.forEach(recentMod => {
            if (recentMod.category === 'news') {
                const newsItem = (modsData['news'] || []).find(n => n.name === recentMod.name);
                if (newsItem && track) {
                    const card = document.createElement('div');
                    card.className = 'card fade-in';
                    card.style.cursor = 'pointer';
                    card.innerHTML = `
                <div class="card-media">
                    <img src="${newsItem.preview}" alt="${newsItem.name}" style="width:100%; height:100%; object-fit:cover;">
                </div>
                <div class="card-content">
                    <h3 class="card-title">${newsItem.name}</h3>
                    <div class="card-subtitle-wrapper">
                        <p class="card-subtitle">${newsItem.description || ''}</p>
                    </div>
                </div>
            `;
                    card.addEventListener('click', () => window.open(newsItem.url, '_blank'));
                    track.appendChild(card);
                }
                return;
            }

            const category = categories.find(cat => cat.id === recentMod.category);
            if (!category) return;

            const categoryData = modsData[recentMod.category];
            let mod = null;
            let groupId = null;

            if (categoryData?.groups && Array.isArray(categoryData.groups)) {
                for (const group of categoryData.groups) {
                    mod = group.mods.find(m => m.name === recentMod.name);
                    if (mod) {
                        groupId = group.id;
                        break;
                    }
                }
            } else {
                const mods = categoryData || [];
                mod = mods.find(m => m.name === recentMod.name);
            }

            if (mod && track) {
                const card = createModCard(mod, recentMod.category, groupId);
                const newCard = card.cloneNode(true);
                if (mod.tags?.adult && loadSettings().hideAdultMods) {
                    const media = newCard.querySelector('.card-media img, .card-media video');
                    if (media) media.style.filter = 'blur(10px)';
                }

                const subtitleElement = newCard.querySelector('.card-subtitle');
                if (subtitleElement && mod.type !== 'guide') {
                    subtitleElement.textContent = translations[category.key];
                }

                if (recentMod.category === 'backgrounds' && mod.preview && mod.preview.endsWith('.mp4')) {
                    const video = newCard.querySelector('video');
                    if (video) {
                        newCard.addEventListener('mouseenter', () => {
                            video.play().catch(err => console.log('Play failed:', err));
                        });
                        newCard.addEventListener('mouseleave', () => {
                            video.pause();
                            video.currentTime = 0;
                        });
                    }
                }

                newCard.querySelector('.copy-link-btn')?.remove();

                // compact
                if (compact) {
                    const cardContent = newCard.querySelector('.card-content');
                    const cartBtn = newCard.querySelector('.add-to-cart-btn');
                    const styleCirclesEl = newCard.querySelector('.style-circles');
                    const linkButtons = newCard.querySelector('.link-buttons');
                    if (cardContent) {
                        const row = document.createElement('div');
                        row.style.cssText = 'display:flex; align-items:center; gap:6px; margin-top:auto; flex-wrap:wrap;';
                        if (linkButtons) row.appendChild(linkButtons);
                        const statBadgeEl = styleCirclesEl?.querySelector('.dl-count');
                        if (statBadgeEl) newCard.querySelector('.card-media')?.appendChild(statBadgeEl);
                        if (styleCirclesEl) row.appendChild(styleCirclesEl);
                        if (cartBtn) row.appendChild(cartBtn);
                        cardContent.appendChild(row);
                    }
                }

                if (!compact && !track.children.length && window.matchMedia('(min-width: 768px)').matches) {
                    const badge = newCard.querySelector('.dl-count');
                    if (badge) newCard.querySelector('.card-buttons-group')?.appendChild(badge);
                }

                const linkButtonElements = newCard.querySelectorAll('.link-button');
                linkButtonElements.forEach(button => {
                    button.addEventListener('click', (e) => {
                        e.stopPropagation();

                        const guideId = button.getAttribute('data-guide-id');
                        if (guideId) {
                            openGuideForMod({ guideId });
                            return;
                        }
                        const url = button.getAttribute('data-url');
                        if (!url) {
                            goTo404();
                            return;
                        }
                        const isVideo = button.getAttribute('data-video') === 'true';
                        if (isVideo) {
                            window.openVideoModal(url);
                        } else {
                            openLinkWithAuthorNotice(url, button.getAttribute('data-author'));
                        }
                    });
                });

                const copyLinkBtn = newCard.querySelector('.copy-link-btn');
                if (copyLinkBtn) {
                    copyLinkBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const link = generateModLink(recentMod.category, recentMod.name, groupId);
                        copyToClipboard(link, 'Mod link copied!');
                    });
                }

                newCard.addEventListener('click', (e) => {
                    if (e.target.classList.contains('link-button') ||
                        e.target.closest('.link-button') ||
                        e.target.classList.contains('copy-link-btn') ||
                        e.target.closest('.copy-link-btn') ||
                        e.target.classList.contains('style-circle') ||
                        e.target.closest('.style-circle') ||
                        e.target.classList.contains('add-to-cart-btn') ||
                        e.target.closest('.add-to-cart-btn')) {
                        return;
                    }
                    openCategoryAndHighlightMod(recentMod.category, recentMod.name);
                    vibrate(10);
                });

                const styleCircles = newCard.querySelectorAll('.style-circle');
                styleCircles.forEach(circle => {
                    circle.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const idx = +circle.dataset.styleIndex;
                        mod._styleIndex = idx;
                        saveStyleIndex(mod.name, idx);

                        const newName = mod.name + ' ' + mod.styles[idx].label.replace('Style ', '');
                        const newId = groupId ? `${recentMod.category}-${groupId}-${newName}` : `${recentMod.category}-${newName}`;

                        document.querySelectorAll(`.card[data-mod-name="${CSS.escape(mod.name)}"]`).forEach(otherCard => {
                            const otherImg = otherCard.querySelector('.card-media img, .card-media video');
                            if (otherImg) otherImg.src = resolvePreviewUrl(`${recentMod.category}/${mod.styles[idx].preview}`);

                            const otherCartBtn = otherCard.querySelector('.add-to-cart-btn');
                            if (otherCartBtn) {
                                otherCartBtn.setAttribute('data-mod', JSON.stringify({
                                    name: newName,
                                    file: mod.styles[idx].file,
                                    preview: mod.styles[idx].preview
                                }));
                            }

                            otherCard.querySelectorAll('.style-circle').forEach(c => {
                                c.classList.toggle('active', +c.dataset.styleIndex === idx);
                            });

                            const otherBadge = otherCard.querySelector('.dl-count');
                            if (otherBadge) otherBadge.dataset.stat = modStatKey(recentMod.category, groupId, mod, idx);
                        });
                        if (typeof refreshDownloadBadges === 'function') refreshDownloadBadges();

                        for (let si = 0; si < mod.styles.length; si++) {
                            const sName = mod.name + ' ' + mod.styles[si].label.replace('Style ', '');
                            const sId = groupId ? `${recentMod.category}-${groupId}-${sName}` : `${recentMod.category}-${sName}`;
                            const existingIdx = cart.findIndex(item => item.id === sId);
                            if (existingIdx !== -1) {
                                cart[existingIdx] = {
                                    ...cart[existingIdx],
                                    id: newId,
                                    name: newName,
                                    file: mod.styles[idx].file,
                                    preview: mod.styles[idx].preview
                                };
                                saveCart();
                                updateCartBadge();
                                renderCartItems();
                                updateCartButtons();
                                break;
                            }
                        }
                    });
                });

                const addToCartBtn = newCard.querySelector('.add-to-cart-btn');
                if (addToCartBtn) {
                    addToCartBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const modData = JSON.parse(addToCartBtn.getAttribute('data-mod'));
                        const category = addToCartBtn.getAttribute('data-category');
                        addToCart(modData, category);
                        updateCartButtons();
                    });
                }

                track.appendChild(newCard);
            }
        });
    };

    fillCarousel = () => {
        const compact = document.body.classList.contains('compact-category-view');
        const target = compact ? trackC : track;
        if (state.isCollapsed || !target || target.childElementCount) return;
        buildTrack(target, compact);
    };
    fillCarousel();

    state.itemsPerPage = calculateItemsPerPage();
    state.carouselPosition = 0;
    if (track) track.style.transform = 'translateX(0)';
    if (trackC) trackC.style.transform = 'translateX(0)';
    applyCarouselState(1);
    updateCarouselButtons();

    if (carouselBound) return;
    carouselBound = true;

    const carouselContainer = document.getElementById('carouselContainer');
    if (window.ResizeObserver && carouselContainer) {
        let lastW = carouselContainer.clientWidth;
        new ResizeObserver(() => {
            const w = carouselContainer.clientWidth;
            if (!w || w === lastW) return;
            lastW = w;
            const t = getActiveTrack();
            if (!t) return;
            t.style.transition = 'none';
            applyCarouselState(1);
            t.offsetWidth;
            t.style.transition = '';
        }).observe(carouselContainer);
    }

    prevBtn?.addEventListener('click', () => moveCarousel(-1));
    nextBtn?.addEventListener('click', () => moveCarousel(1));

    window.addEventListener('resize', debounce(() => {
        const perPage = calculateItemsPerPage();
        if (perPage !== state.itemsPerPage) {
            state.itemsPerPage = perPage;
            state.carouselPosition = 0;
        }
        applyCarouselState(1);
        updateCarouselButtons();
    }, 250));
}

function init() {
    document.body.classList.toggle('compact-category-view', !!loadSettings().compactCategoryView);
    elements.homePage.classList.remove('hidden');
    elements.categoryPage.classList.add('hidden');
    elements.backButton.style.display = 'none';

    state.currentCategory = null;
    state.searchQuery = '';
    state.sortMode = 'default';
    state.currentSortModeIndex = 0;

    renderCategories();
    setupEventListeners();
    setupSearch();
    setupSortToggle();
    setupFAB();
    setupScrollToTop();
    setupGuideModal();
    setupVideoModal();
    setupNotesModal();
    setupRecentlyAdded();
    setupGifSwitcher();
    setupThemeToggle();
    setupMobileMenu();
    setupSettingsModal();
    setupCategoryNavRail();
    document.addEventListener('i18n:change', () => {
        renderCategories();
        if (state.currentCategory) showCategoryPage(state.currentCategory);
        document.querySelectorAll('.card[data-category-id] .card-subtitle').forEach(subtitle => {
            const category = categories.find(entry => entry.id === subtitle.closest('.card')?.dataset.categoryId);
            if (category) subtitle.textContent = window.t(category.key, category.key);
        });
        document.querySelectorAll('.mod-group-title[data-category-id]').forEach(title => {
            const category = categories.find(entry => entry.id === title.dataset.categoryId);
            if (category) title.textContent = window.t(category.key, category.key);
        });
        const rail = document.getElementById('categoryNavRail');
        rail?.querySelectorAll('m3e-nav-item[data-category-id]').forEach(item => {
            const category = categories.find(entry => entry.id === item.dataset.categoryId);
            if (category) item.childNodes[item.childNodes.length - 1].textContent = translations[category.key] || category.key;
        });
        const sortLabel = document.getElementById('sortLabel');
        if (sortLabel) sortLabel.textContent = window.t(`sort-${state.sortMode}`, 'Default');
        if (typeof renderCartItems === 'function') renderCartItems();
        if (typeof updateCartButtons === 'function') updateCartButtons();
    });
    handleUrlParams();
    //setupWelcomeModal();
    if (window.requestIdleCallback) requestIdleCallback(setupCreatorsTicker, { timeout: 1000 });
    else setTimeout(setupCreatorsTicker, 200);

    if (typeof loadCart === 'function') {
        loadCart();
        updateCartBadge();
        renderCartItems();
        updateCartButtons();
    }
}

// navigation rail
const NAV_RAIL_ICONS = {
    'shaders': 'gradient',
    'ti-bp-effects': 'auto_awesome',
    'heroes': 'person',
    'hero-items': 'checkroom',
    'herofx': 'bolt',
    'hero-sounds': 'hearing',
    'terrains': 'landscape',
    'trees': 'forest',
    'creeps': 'bug_report',
    'creep-deny': 'gps_fixed',
    'emblems': 'award_star',
    'backgrounds': 'wallpaper',
    'river': 'water',
    'item-effects': 'wand_stars',
    'item-sounds': 'volume_up',
    'item-icons': 'image',
    'ranged-attack': 'swords',
    'pings': 'location_on',
    'huds': 'dashboard',
    'packs': 'inventory_2',
    'versus-screens': 'compare',
    'mega-kill': 'trophy',
    'announcers': 'record_voice_over',
    'music': 'music_note',
    'sounds': 'surround_sound',
    'roshan': 'raven',
    'ancient': 'account_balance',
    'tormentor': 'sentiment_very_dissatisfied',
    'towers': 'chess_rook',
    'pedestal': 'gallery_thumbnail',
    'wards': 'visibility',
    'couriers': 'delivery_truck_speed',
    'ranks': 'military_tech',
    'cursors': 'arrow_selector_tool',
    'fonts': 'font_download',
    'weather': 'partly_cloudy_day',
    'high-five': 'back_hand',
    'optimization': 'speed',
    'sites': 'language',
    'tools': 'build',
    'guides': 'menu_book',
    'news': 'newspaper',
    'other': 'more_horiz',
};

function setupCategoryNavRail() {
    const rail = document.getElementById('categoryNavRail');
    const wrapper = document.getElementById('navRailWrapper');
    const toggleBtn = document.getElementById('navRailToggleBtn');
    const toggleIcon = document.getElementById('navRailToggleIcon');
    if (!rail || !categories) return;

    if (localStorage.getItem('navRailCollapsed') === 'false') {
        wrapper?.classList.remove('collapsed');
    }

    function updateToggleIcon() {
        if (toggleIcon) {
            toggleIcon.textContent = wrapper?.classList.contains('collapsed')
                ? 'chevron_right'
                : 'chevron_left';
        }
    }

    updateToggleIcon();

    const header = document.querySelector('.header');

    function syncHeaderHeight() {
        if (!header) return;
        document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
    }
    requestAnimationFrame(syncHeaderHeight);
    window.addEventListener('resize', syncHeaderHeight);
    document.fonts?.ready.then(syncHeaderHeight);
    if (window.ResizeObserver && header) new ResizeObserver(syncHeaderHeight).observe(header);

    function syncRailWidth() {
        const w = wrapper ? wrapper.offsetWidth : 0;
        const open = w > 0 && !wrapper.classList.contains('collapsed');
        document.documentElement.style.setProperty('--rail-w', `${w}px`);
        document.documentElement.classList.toggle('rail-open', open);
    }
    requestAnimationFrame(syncRailWidth);
    window.addEventListener('resize', syncRailWidth);
    if (window.ResizeObserver && wrapper) new ResizeObserver(syncRailWidth).observe(wrapper);
    wrapper?.addEventListener('transitionend', syncRailWidth);

    function updateHeaderClass() {
        const isCollapsed = wrapper?.classList.contains('collapsed');
        header?.classList.toggle('nav-open', !isCollapsed);
    }

    toggleBtn?.addEventListener('click', () => {
        const isNowCollapsed = wrapper?.classList.toggle('collapsed');
        localStorage.setItem('navRailCollapsed', isNowCollapsed ? 'true' : 'false');
        updateToggleIcon();
        updateHeaderClass();
    });

    updateHeaderClass();

    rail.querySelectorAll('m3e-nav-item:not(#navAllCategories)').forEach(el => el.remove());

    const visibleCats = categories.filter(c => !c.hidden);
    visibleCats.forEach(category => {
        const label = translations[category.key] || category.key;
        const iconName = NAV_RAIL_ICONS[category.id] || 'folder';

        const item = document.createElement('m3e-nav-item');
        item.dataset.categoryId = category.id;

        const icon = document.createElement('span');
        icon.setAttribute('slot', 'icon');
        icon.className = 'material-symbols-rounded';
        icon.setAttribute('translate', 'no');
        icon.textContent = iconName;
        item.appendChild(icon);

        item.appendChild(document.createTextNode(label));
        rail.appendChild(item);
    });

    setNavRailSelection(null);

    rail.addEventListener('click', (e) => {
        if (e.target.closest('#navRailToggleBtn')) return;

        const item = e.target.closest('m3e-nav-item');
        if (!item) return;

        const categoryId = item.dataset.categoryId;
        M3Nav.hint('top-level');
        if (!categoryId) {
            showHomePage();
        } else {
            showCategoryPage(categoryId);
        }
    });
}

function setNavRailSelection(categoryId) {
    const rail = document.getElementById('categoryNavRail');
    if (!rail) return;

    rail.querySelectorAll('m3e-nav-item').forEach(item => {
        const isCat = item.dataset.categoryId;
        const shouldBeSelected = categoryId ? isCat === categoryId : !isCat;
        if (shouldBeSelected) {
            item.setAttribute('selected', '');
        } else {
            item.removeAttribute('selected');
        }
    });
}

const _origShowHomePage = showHomePage;
showHomePage = function () {
    const args = arguments;
    setNavRailSelection(null);
    return M3Nav.go({ to: 'home' }, () => _origShowHomePage.apply(this, args));
};

const _origShowCategoryPage = showCategoryPage;
showCategoryPage = function (categoryId) {
    const args = arguments;
    setNavRailSelection(categoryId);
    return M3Nav.go({ to: 'category' }, () => _origShowCategoryPage.apply(this, args));
};

const _origOpenCategoryAndHighlightMod = openCategoryAndHighlightMod;
function pinCardInView(card, duration = 1500) {
    let active = true;
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    const stop = () => { active = false; };
    events.forEach(ev => window.addEventListener(ev, stop, { once: true, passive: true }));
    const t0 = performance.now();

    (function tick() {
        if (!active || !card.isConnected || performance.now() - t0 > duration) {
            events.forEach(ev => window.removeEventListener(ev, stop));
            return;
        }
        let y = 0;
        for (let el = card; el; el = el.offsetParent) y += el.offsetTop;
        const want = Math.max(0, y - (window.innerHeight - card.offsetHeight) / 2);
        if (Math.abs(window.scrollY - want) > 2) window.scrollTo({ top: want, behavior: 'instant' });
        requestAnimationFrame(tick);
    })();
}

openCategoryAndHighlightMod = async function (categoryId, modName) {
    let card = null;
    const footer = document.querySelector('footer');
    footer?.getAnimations().forEach(animation => animation.cancel());
    if (footer) footer.style.visibility = 'hidden';
    try {
        await M3Nav.go({ to: 'category' }, () => {
            card = _origOpenCategoryAndHighlightMod(categoryId, modName);
            if (card) pinCardInView(card);
        });
    } finally {
        if (footer) {
            footer.style.visibility = '';
            footer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
        }
    }
    if (!card) return;

    card.classList.add('cv-pinned');
    requestAnimationFrame(() => {
        card.classList.add('highlighted');
        vibrate([50, 100, 50]);
        setTimeout(() => {
            card.classList.remove('highlighted');
        }, 1500);
    });
};

function setupEventListeners() {
    setupModsGridEventDelegation();
    elements.backButton.addEventListener('click', showHomePage);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.currentCategory) {
            showHomePage();
        }
    });

    window.addEventListener('d2pfx:counts-loaded', () => {
        if (state.sortMode === 'popular' && state.currentCategory) {
            renderMods(state.currentCategory);
        }
    });
}

function setupSearch() {
    window.debouncedSearch = debounce(() => {
        if (state.searchQuery) {
            if (!state.currentCategory && state.scrollPosition === 0) {
                state.scrollPosition = window.pageYOffset;
            }
            state.currentCategory = null;
            if (state.searchQuery.startsWith("#")) {
                renderFileSearch(state.searchQuery.substring(1));
            } else if (state.searchQuery.startsWith("@")) {
                renderAuthorSearch(state.searchQuery.substring(1));
            } else {
                renderAllModsSearch();
            }
        } else {
            showHomePage();
        }
    }, 360);

    elements.searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value.toLowerCase().trim();
        elements.searchClear.style.display = state.searchQuery ? "flex" : "none";
        window.debouncedSearch();
    });

    elements.searchClear.addEventListener("click", () => {
        elements.searchInput.value = "";
        state.searchQuery = "";
        elements.searchClear.style.display = "none";
        showHomePage();
        elements.searchInput.focus();
    });

    const searchHints = document.getElementById('searchHints');

    if (searchHints) {
        elements.searchInput.addEventListener('focus', () => {
            if (!state.searchQuery) searchHints.classList.add('visible');
        });

        elements.searchInput.addEventListener('input', () => {
            if (state.searchQuery) {
                searchHints.classList.remove('visible');
            } else {
                searchHints.classList.add('visible');
            }
        });

        searchHints.querySelectorAll('.search-hint-item').forEach(item => {
            item.addEventListener('click', () => {
                const prefix = item.querySelector('.search-hint-prefix').textContent;
                elements.searchInput.value = prefix;
                elements.searchInput.focus();
                state.searchQuery = prefix;
                elements.searchClear.style.display = 'flex';
                searchHints.classList.remove('visible');
                window.debouncedSearch();
            });
        });

        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-container')) {
                searchHints.classList.remove('visible');
            }
        });
    }
}

function resetSort() {
    state.sortMode = 'default';
    state.currentSortModeIndex = 0;

    const sortLabel = document.getElementById('sortLabel');
    const sortIcon = document.querySelector('#sortToggle .material-symbols-rounded');
    const sortToggle = document.getElementById('sortToggle');

    if (sortLabel) sortLabel.textContent = 'Default';
    if (sortIcon) sortIcon.textContent = 'sort';
    if (sortToggle) sortToggle.style.display = 'flex';
}

function renderCategories() {
    elements.categoriesGrid.innerHTML = '';
    let filteredCategories = categories.filter(c => !c.hidden);

    if (state.searchQuery) {
        filteredCategories = categories.filter(c => !c.hidden).filter(category =>
            translations[category.key].toLowerCase().includes(state.searchQuery) ||
            translations[category.key + '-desc'].toLowerCase().includes(state.searchQuery)
        );
    }

    if (filteredCategories.length === 0) {
        elements.categoriesGrid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--md-sys-color-on-surface-variant); padding: 40px;">
                <p>No results found</p>
            </div>
        `;
        return;
    }

    const isCompact = document.body.classList.contains('compact-category-view');
    const frag = document.createDocumentFragment();

    filteredCategories.forEach((category, index) => {
        const card = createCategoryCard(category, isCompact);
        card.classList.add(isCompact ? 'cat-compact' : 'cat-full');
        if (index < 12) {
            card.style.setProperty('--m3-i', Math.min(index, 8));
        } else {
            card.setAttribute('data-m3-late', '');
        }

        frag.appendChild(card);
    });

    elements.categoriesGrid.appendChild(frag);
}

function getFirstModPreview(categoryId) {
    const data = modsData[categoryId];
    if (!data) return null;
    let mod = null;
    if (data.groups && Array.isArray(data.groups)) {
        for (const group of data.groups) {
            if (group.mods && group.mods.length > 0) { mod = group.mods[0]; break; }
        }
    } else if (Array.isArray(data) && data.length > 0) {
        mod = data[0];
    }
    if (!mod || !mod.preview) return null;
    const p = mod.preview;
    return {
        src: p.startsWith('http') ? p : resolvePreviewUrl(`${categoryId}/${p}`),
        isVideo: p.endsWith('.mp4')
    };
}

function createCategoryCard(category, isCompact = false) {
    const card = document.createElement('div');

    if (isCompact) {
        card.className = 'card fade-in card--compact';

        const preview = getFirstModPreview(category.id);
        const thumb = document.createElement('div');
        thumb.className = 'compact-thumb';

        if (preview) {
            const media = document.createElement(preview.isVideo ? 'video' : 'img');
            media.crossOrigin = 'anonymous';
            media.src = preview.src;
            media.className = 'compact-thumb-media';
            if (preview.isVideo) { media.muted = true; media.loop = true; media.playsInline = true; media.preload = 'metadata'; }
            media.onerror = () => { thumb.innerHTML = `<span class="compact-thumb-emoji">${category.emoji}</span>`; };
            thumb.appendChild(media);
            if (preview.isVideo) {
                card.addEventListener('mouseenter', () => media.play().catch(() => { }));
                card.addEventListener('mouseleave', () => { media.pause(); media.currentTime = 0; });
            }
        } else {
            thumb.innerHTML = `<span class="compact-thumb-emoji">${category.emoji}</span>`;
        }

        const content = document.createElement('div');
        content.className = 'compact-content';

        const title = document.createElement('h3');
        title.className = 'compact-title';
        title.textContent = translations[category.key];

        const subtitle = document.createElement('p');
        subtitle.className = 'compact-subtitle';
        subtitle.textContent = translations[category.key + '-desc'];

        content.appendChild(title);
        content.appendChild(subtitle);
        card.appendChild(thumb);
        card.appendChild(content);

    } else {
        card.className = 'card fade-in';

        let mediaContent;
        if (category.preview) {
            const isVideo = category.preview.endsWith('.mp4');
            const mediaElement = isVideo ? 'video' : 'img';
            const mediaAttrs = isVideo ? 'data-autoplay muted loop playsinline preload="metadata" crossorigin="anonymous"' : 'crossorigin="anonymous"';
            mediaContent = `<${mediaElement} src="${resolvePreviewUrl('categories/' + category.preview)}" ${mediaAttrs} onerror="this.parentElement.innerHTML='<span style=\\'font-size: 64px; opacity: 0.7;\\'>${category.emoji}</span>'"></${mediaElement}>`;
        } else {
            mediaContent = `<span style="font-size: 64px;">${category.emoji}</span>`;
        }

        card.innerHTML = `
            <div class="card-media">${mediaContent}</div>
            <div class="card-content">
                <h3 class="card-title">${translations[category.key]}</h3>
                <div class="card-subtitle-wrapper">
                    <p class="card-subtitle">${translations[category.key + '-desc']}</p>
                    <button class="copy-category-link-btn" title="Copy link">
                        <span class="material-symbols-rounded">link</span>
                    </button>
                </div>
            </div>
        `;

        const catVideo = card.querySelector('video[data-autoplay]');
        if (catVideo) getCardVideoObserver().observe(catVideo);

        const copyBtn = card.querySelector('.copy-category-link-btn');
        if (copyBtn) {
            copyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                copyToClipboard(generateCategoryLink(category.id), 'Category link copied!');
            });
        }
    }

    card.addEventListener('click', () => showCategoryPage(category.id));
    return card;
}

// seo
const seoDefaults = (() => {
    const get = (sel, attr) => document.querySelector(sel)?.getAttribute(attr) || '';
    return {
        title: document.title,
        description: get('meta[name="description"]', 'content'),
        canonical: get('link[rel="canonical"]', 'href')
    };
})();

function setSeoMeta({ title, description, canonical }) {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', canonical);
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', title);
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', description);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical);
}

const PLAIN_SEO_CATEGORIES = new Set(['tools', 'guides', 'sites', 'packs', 'ti-bp-effects']);

function updateSeoForCategory(category) {
    const name = translations[category.key];
    if (!name) return;
    const plain = PLAIN_SEO_CATEGORIES.has(category.id);
    const rawDesc = String(translations[category.key + '-desc'] || '').replace(/<[^>]+>/g, '').trim();
    const desc = rawDesc && !/[.!?…]$/.test(rawDesc) ? rawDesc + '.' : rawDesc;
    const hasStaticPage = !category.hidden && !!modsData[category.id] && (
        Array.isArray(modsData[category.id])
            ? modsData[category.id].length > 0
            : (modsData[category.id].groups || []).some(g => g.mods && g.mods.length)
    );
    const base = seoDefaults.canonical || (window.location.origin + window.location.pathname);
    setSeoMeta({
        title: plain
            ? `Dota 2 ${name} | Dota2PornFx (D2PFX)`
            : `Dota 2 ${name} Mods – Free Download | Dota2PornFx (D2PFX)`,
        description: (desc ? desc + ' ' : '') + `Free Dota 2 ${name.toLowerCase()} on Dota2PornFx (D2PFX).`,
        canonical: hasStaticPage ? new URL(`category-${category.id}.html`, base).href : seoDefaults.canonical
    });
}

function resetSeoMeta() {
    setSeoMeta(seoDefaults);
}

function showCategoryPage(categoryId) {
    state.scrollPosition = window.pageYOffset;
    state.currentCategory = categoryId;

    const category = categories.find(cat => cat.id === categoryId);
    if (!category) return;

    resetSort();

    elements.categoryTitle.textContent = translations[category.key];

    const descriptionText = translations[category.key + '-desc'];
    if (category.guideId) {
        elements.categoryDescription.innerHTML = `${descriptionText} <span class="category-guide-link" data-guide-id="${category.guideId}">${translations['how-to-install']}</span>`;

        const guideLink = elements.categoryDescription.querySelector('.category-guide-link');
        guideLink.addEventListener('click', () => {
            openGuideForMod({ guideId: category.guideId });
            vibrate(10);
        });
    } else {
        elements.categoryDescription.textContent = descriptionText;
    }

    const existingNote = document.querySelector('.category-note');
    if (existingNote) {
        existingNote.remove();
    }

    if (categoryNotes[categoryId] && categoryNotes[categoryId].enabled) {
        const noteDiv = document.createElement('div');
        noteDiv.className = 'category-note';
        noteDiv.innerHTML = `
        <span class="material-symbols-rounded">info</span>
        <p>${categoryNotes[categoryId].text}</p>
    `;
        const categoryHeader = document.querySelector('.category-header');
        if (categoryHeader && categoryHeader.parentElement) {
            categoryHeader.parentElement.insertBefore(noteDiv, categoryHeader.nextSibling);
        }
    }

    renderMods(categoryId);
    updateSeoForCategory(category);

    elements.homePage.classList.add('hidden');
    elements.categoryPage.classList.remove('hidden');
    elements.backButton.style.display = 'flex';

    window.scrollTo({ top: 0, behavior: 'instant' });
}

// Lazy cards
const LAZY_EAGER_COUNT = 18;
const stubData = new WeakMap();
let lazyBuilt = 0;
let cardHydrator = null;

function resetLazyCards() {
    lazyBuilt = 0;
    if (cardHydrator) cardHydrator.disconnect();
}

function hydrateStub(stub, animate = false) {
    const d = stubData.get(stub);
    if (!d || !stub.isConnected) return null;
    stubData.delete(stub);
    if (cardHydrator) cardHydrator.unobserve(stub);

    const card = createModCard(d.mod, d.categoryId, d.groupId);
    if (d.onCreate) d.onCreate(card);
    card.dataset.hydrated = '1';
    if (!animate) card.classList.remove('fade-in');
    stub.replaceWith(card);
    return card;
}

function getCardHydrator() {
    if (!cardHydrator) {
        cardHydrator = new IntersectionObserver(entries => {
            let any = false;
            entries.forEach(({ target, isIntersecting }) => {
                if (isIntersecting && hydrateStub(target)) any = true;
            });
            if (any && typeof updateCartButtons === 'function') updateCartButtons();
        }, { rootMargin: '500px 0px' });
    }
    return cardHydrator;
}

function createLazyCard(mod, categoryId, groupId = null, onCreate = null) {
    if (lazyBuilt++ < LAZY_EAGER_COUNT) {
        const card = createModCard(mod, categoryId, groupId);
        if (onCreate) onCreate(card);
        return card;
    }
    const stub = document.createElement('div');
    stub.className = 'card card-stub';
    stub.setAttribute('data-mod-name', mod.name);
    stub.setAttribute('data-category-id', categoryId);
    if (groupId) stub.setAttribute('data-group-id', groupId);
    stubData.set(stub, { mod, categoryId, groupId, onCreate });
    getCardHydrator().observe(stub);
    return stub;
}

function syncStubHeight() {
    const real = elements.modsGrid.querySelector('.card:not(.card-stub)');
    const h = real && real.offsetHeight;
    if (h) elements.modsGrid.style.setProperty('--stub-h', h + 'px');
}

function renderMods(categoryId) {
    elements.modsGrid.classList.remove('cv-off');
    if (cardVideoObserver) cardVideoObserver.disconnect();
    resetLazyCards();
    elements.modsGrid.innerHTML = '';
    elements.modsGrid.style.display = '';
    let mods = modsData[categoryId] || [];

    const sortToggle = document.getElementById('sortToggle');
    if (sortToggle) sortToggle.style.display = 'flex';

    const isGroupedCategory = mods.groups && Array.isArray(mods.groups);

    const { hideAnimeMods, hideAdultMods } = loadSettings();

    if (isGroupedCategory) {
        renderGroupedMods(categoryId, mods.groups);
    } else {
        const query = state.searchQuery;
        const queryInfo = query ? getSearchQueryInfo(query) : null;
        const searchRanks = query ? new Map() : null;
        if (query) {
            mods = mods.filter(mod => {
                const rank = getSearchMatchRank(mod.name, query, queryInfo);
                if (rank === SEARCH_RANK_NONE) return false;
                searchRanks.set(mod, rank);
                return true;
            });
        }

        if (hideAnimeMods) mods = mods.filter(mod => !mod.tags?.anime);
        if (hideAdultMods) mods = mods.filter(mod => !mod.tags?.adult);

        mods = sortMods(mods, state.sortMode, categoryId, null);

        if (query) {
            mods = mods
                .map((mod, index) => ({ mod, index, rank: searchRanks.get(mod) }))
                .sort((a, b) => a.rank - b.rank || a.index - b.index)
                .map(entry => entry.mod);
        }

        if (mods.length === 0) {
            const message = state.searchQuery
                ? 'No results found'
                : 'No mods available in this category yet.';

            elements.modsGrid.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; color: var(--md-sys-color-on-surface-variant); padding: 40px;">
                    <p>${message}</p>
                </div>
            `;
            return;
        }

        const frag = document.createDocumentFragment();
        mods.forEach(mod => frag.appendChild(createLazyCard(mod, categoryId)));
        elements.modsGrid.appendChild(frag);
        syncStubHeight();
    }

    if (typeof updateCartButtons === 'function') {
        updateCartButtons();
    }
}

function renderGroupedMods(categoryId, groups) {
    const { hideAnimeMods, hideAdultMods } = loadSettings();
    const query = state.searchQuery;
    const queryInfo = query ? getSearchQueryInfo(query) : null;
    const groupRankCache = new Map();

    groups.forEach(group => {
        let filteredMods = group.mods;
        const searchRanks = query ? new Map() : null;

        if (query) {
            let groupRank = groupRankCache.get(group);
            if (groupRank === undefined) {
                groupRank = getSearchMatchRank(group.name, query, queryInfo);
                groupRankCache.set(group, groupRank);
            }
            filteredMods = filteredMods.filter(mod => {
                const rank = bestSearchRank(
                    getSearchMatchRank(mod.name, query, queryInfo),
                    groupRank
                );
                if (rank === SEARCH_RANK_NONE) return false;
                searchRanks.set(mod, rank);
                return true;
            });
        }

        if (hideAnimeMods) filteredMods = filteredMods.filter(mod => !mod.tags?.anime);
        if (hideAdultMods) filteredMods = filteredMods.filter(mod => !mod.tags?.adult);

        if (filteredMods.length === 0) return;

        const groupHeader = document.createElement('div');
        groupHeader.className = 'mod-group-header';
        groupHeader.innerHTML = `
            <h3 class="mod-group-title">${categoryId === 'hero-items' ? highlightHeroNames(group.name) : group.name}</h3>
            <div class="mod-group-divider"></div>
        `;
        elements.modsGrid.appendChild(groupHeader);

        const groupContainer = document.createElement('div');
        groupContainer.className = 'mod-group-container';
        groupContainer.setAttribute('data-group-id', group.id);

        let sortedMods = sortMods(filteredMods, state.sortMode, categoryId, group.id);

        if (query) {
            sortedMods = sortedMods
                .map((mod, index) => ({
                    mod,
                    index,
                    rank: searchRanks.get(mod)
                }))
                .sort((a, b) => a.rank - b.rank || a.index - b.index)
                .map(entry => entry.mod);
        }

        sortedMods.forEach(mod => {
            groupContainer.appendChild(createLazyCard(mod, categoryId, group.id));
        });

        elements.modsGrid.appendChild(groupContainer);
    });
    syncStubHeight();
}

function renderAllModsSearch() {
    resetLazyCards();
    elements.modsGrid.innerHTML = '';
    elements.modsGrid.style.display = '';
    elements.homePage.classList.add('hidden');
    elements.categoryPage.classList.remove('hidden');
    elements.backButton.style.display = 'flex';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const sortToggle = document.getElementById('sortToggle');
    if (sortToggle) sortToggle.style.display = 'none';

    const existingGuideLink = document.querySelector('.category-guide-link');
    if (existingGuideLink) {
        existingGuideLink.remove();
    }

    const query = state.searchQuery;
    const queryInfo = query ? getSearchQueryInfo(query) : null;
    const { hideAnimeMods, hideAdultMods } = loadSettings();
    let allResults = [];

    for (const category of categories) {
        const categoryData = modsData[category.id];
        const isGroupedCategory = categoryData?.groups && Array.isArray(categoryData.groups);

        if (isGroupedCategory) {
            categoryData.groups.forEach(group => {
                const groupRank = getSearchMatchRank(group.name, query, queryInfo);
                group.mods.forEach(mod => {
                    if (hideAnimeMods && mod.tags?.anime) return;
                    if (hideAdultMods && mod.tags?.adult) return;
                    const rank = bestSearchRank(
                        getSearchMatchRank(mod.name, query, queryInfo),
                        groupRank
                    );
                    if (rank === SEARCH_RANK_NONE) return;
                    allResults.push({
                        mod,
                        category,
                        groupId: group.id,
                        groupName: group.name,
                        rank
                    });
                });
            });
        } else {
            const mods = categoryData || [];
            mods.forEach(mod => {
                if (hideAnimeMods && mod.tags?.anime) return;
                if (hideAdultMods && mod.tags?.adult) return;
                const rank = getSearchMatchRank(mod.name, query, queryInfo);
                if (rank === SEARCH_RANK_NONE) return;
                allResults.push({ mod, category, rank });
            });
        }
    }

    if (allResults.length === 0) {
        elements.modsGrid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--md-sys-color-on-surface-variant); padding: 40px;">
                <p>No results found</p>
            </div>
        `;
        elements.categoryTitle.textContent = 'Search results';
        elements.categoryDescription.textContent = '';
        return;
    }

    if (state.sortMode === 'name') {
        allResults.sort((a, b) => a.mod.name.localeCompare(b.mod.name));
    } else if (state.sortMode === 'date') {
        allResults.reverse();
    } else if (state.sortMode === 'popular') {
        allResults.sort((a, b) =>
            getModTotalDownloads(b.category.id, b.groupId, b.mod) -
            getModTotalDownloads(a.category.id, a.groupId, a.mod)
        );
    }

    if (state.searchQuery) {
        allResults = allResults
            .map((entry, index) => ({ entry, index }))
            .sort((a, b) => a.entry.rank - b.entry.rank || a.index - b.index)
            .map(({ entry }) => entry);
    }

    elements.categoryTitle.textContent = 'Search results';
    elements.categoryDescription.textContent = `Found ${allResults.length} mods`;

    const fragment = document.createDocumentFragment();
    allResults.forEach(({ mod, category, groupId }) => {
        fragment.appendChild(createLazyCard(mod, category.id, groupId, card => {
            const subtitleElement = card.querySelector('.card-subtitle');
            if (subtitleElement && mod.type !== 'guide') {
                subtitleElement.textContent = translations[category.key];
            }
        }));
    });
    elements.modsGrid.appendChild(fragment);
    syncStubHeight();

    if (typeof updateCartButtons === 'function') {
        updateCartButtons();
    }
}

function renderFileSearch(filename) {
    resetLazyCards();
    elements.modsGrid.innerHTML = '';
    elements.modsGrid.style.display = '';
    elements.homePage.classList.add('hidden');
    elements.categoryPage.classList.remove('hidden');
    elements.backButton.style.display = 'flex';
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const sortToggle = document.getElementById('sortToggle');
    if (sortToggle) sortToggle.style.display = 'none';

    const existingGuideLink = document.querySelector('.category-guide-link');
    if (existingGuideLink) {
        existingGuideLink.remove();
    }

    const resultsByCategory = {};
    const filenameLower = filename.toLowerCase();

    for (const category of categories) {
        const categoryData = modsData[category.id];
        const isGroupedCategory = categoryData?.groups && Array.isArray(categoryData.groups);

        if (isGroupedCategory) {
            categoryData.groups.forEach(group => {
                const matchingMods = group.mods.filter(mod =>
                    mod.file && mod.file.toLowerCase().includes(filenameLower)
                );

                if (matchingMods.length > 0) {
                    if (!resultsByCategory[category.id]) {
                        resultsByCategory[category.id] = {
                            category: category,
                            mods: []
                        };
                    }
                    matchingMods.forEach(mod => {
                        resultsByCategory[category.id].mods.push({
                            mod,
                            groupId: group.id,
                            groupName: group.name
                        });
                    });
                }
            });
        } else {
            const mods = categoryData || [];
            const matchingMods = mods.filter(mod =>
                mod.file && mod.file.toLowerCase().includes(filenameLower)
            );

            if (matchingMods.length > 0) {
                resultsByCategory[category.id] = {
                    category: category,
                    mods: matchingMods.map(mod => ({ mod }))
                };
            }
        }
    }

    const totalResults = Object.values(resultsByCategory).reduce(
        (sum, cat) => sum + cat.mods.length,
        0
    );

    if (totalResults === 0) {
        elements.modsGrid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--md-sys-color-on-surface-variant); padding: 40px;">
                <p>No mods found using file: <code>${filename}</code></p>
            </div>
        `;
        elements.categoryTitle.textContent = 'File search results';
        elements.categoryDescription.textContent = '';
        return;
    }

    elements.categoryTitle.textContent = `${translations['file-search-results']} ${filename}`;
    elements.categoryDescription.textContent = `Found ${totalResults} mod${totalResults !== 1 ? 's' : ''} in ${Object.keys(resultsByCategory).length} categor${Object.keys(resultsByCategory).length !== 1 ? 'ies' : 'y'}`;

    Object.values(resultsByCategory).forEach(({ category, mods }) => {
        const categoryHeader = document.createElement('div');
        categoryHeader.className = 'mod-group-header';
        categoryHeader.innerHTML = `
            <h3 class="mod-group-title">${translations[category.key]}</h3>
            <div class="mod-group-divider"></div>
        `;
        elements.modsGrid.appendChild(categoryHeader);

        const categoryContainer = document.createElement('div');
        categoryContainer.className = 'mod-group-container';
        categoryContainer.setAttribute('data-category-id', category.id);

        mods.forEach(({ mod, groupId }) => {
            categoryContainer.appendChild(createLazyCard(mod, category.id, groupId));
        });

        elements.modsGrid.appendChild(categoryContainer);
    });
    syncStubHeight();

    if (typeof updateCartButtons === 'function') {
        updateCartButtons();
    }
}

function renderAuthorSearch(nickname) {
    resetLazyCards();
    elements.modsGrid.innerHTML = "";
    elements.modsGrid.style.display = "";
    elements.homePage.classList.add("hidden");
    elements.categoryPage.classList.remove("hidden");
    elements.backButton.style.display = "flex";
    window.scrollTo({ top: 0, behavior: "smooth" });
    const sortToggle = document.getElementById("sortToggle");
    if (sortToggle) sortToggle.style.display = "none";

    const existingGuideLink = document.querySelector(".category-guide-link");
    if (existingGuideLink) existingGuideLink.remove();

    const nicknameLower = nickname.toLowerCase();
    const authorKeys = Object.keys(MOD_AUTHOR);
    function modMatchesAuthor(mod) {
        const links =
            mod.links ||
            (mod.linkType && mod.linkUrl
                ? [{ type: mod.linkType, url: mod.linkUrl }]
                : []);
        return links.some((link) => {
            if (link.type !== "author") return false;
            if (link.url.toLowerCase().includes(nicknameLower)) return true;
            const matchedNickname =
                MOD_AUTHOR[link.url] ||
                authorKeys.find((nick) => MOD_AUTHOR[nick] === link.url);
            return matchedNickname
                ? matchedNickname.toLowerCase().includes(nicknameLower)
                : false;
        });
    }

    const resultsByCategory = {};

    for (const category of categories) {
        const categoryData = modsData[category.id];
        const isGroupedCategory =
            categoryData?.groups && Array.isArray(categoryData.groups);

        if (isGroupedCategory) {
            categoryData.groups.forEach((group) => {
                const matchingMods = group.mods.filter(modMatchesAuthor);
                if (matchingMods.length > 0) {
                    if (!resultsByCategory[category.id]) {
                        resultsByCategory[category.id] = { category, mods: [] };
                    }
                    matchingMods.forEach((mod) => {
                        resultsByCategory[category.id].mods.push({
                            mod,
                            groupId: group.id,
                        });
                    });
                }
            });
        } else {
            const mods = categoryData || [];
            const matchingMods = mods.filter(modMatchesAuthor);
            if (matchingMods.length > 0) {
                resultsByCategory[category.id] = {
                    category,
                    mods: matchingMods.map((mod) => ({ mod })),
                };
            }
        }
    }

    const totalResults = Object.values(resultsByCategory).reduce(
        (sum, cat) => sum + cat.mods.length,
        0,
    );

    if (totalResults === 0) {
        elements.modsGrid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; color: var(--md-sys-color-on-surface-variant); padding: 40px;">
                <p>No mods found for author: <code>${nickname}</code></p>
            </div>
        `;
        elements.categoryTitle.textContent = "Author search results";
        elements.categoryDescription.textContent = "";
        return;
    }

    elements.categoryTitle.textContent = `${translations["author-search-results"]} ${nickname}`;
    elements.categoryDescription.textContent = `Found ${totalResults} mod${totalResults !== 1 ? "s" : ""} in ${Object.keys(resultsByCategory).length} categor${Object.keys(resultsByCategory).length !== 1 ? "ies" : "y"}`;

    Object.values(resultsByCategory).forEach(({ category, mods }) => {
        const categoryHeader = document.createElement("div");
        categoryHeader.className = "mod-group-header";
        categoryHeader.innerHTML = `
            <h3 class="mod-group-title">${translations[category.key]}</h3>
            <div class="mod-group-divider"></div>
        `;
        elements.modsGrid.appendChild(categoryHeader);

        const categoryContainer = document.createElement("div");
        categoryContainer.className = "mod-group-container";
        categoryContainer.setAttribute("data-category-id", category.id);

        mods.forEach(({ mod, groupId }) => {
            categoryContainer.appendChild(createLazyCard(mod, category.id, groupId));
        });

        elements.modsGrid.appendChild(categoryContainer);
    });
    syncStubHeight();

    if (typeof updateCartButtons === "function") {
        updateCartButtons();
    }
}

let _statIndex = null;
function getStatIndex() {
    if (_statIndex) return _statIndex;
    const idx = new Map();
    const add = (cat, gid, m) => {
        if (!m || m.type === 'guide' || m.type === 'pack') return;
        const push = (f, key) => {
            if (!f) return;
            const k = `${cat}|${f}`;
            if (!idx.has(k)) idx.set(k, []);
            idx.get(k).push({ key, name: m.name });
        };
        const baseKey = statKey(cat, gid, m.name);
        push(m.file, baseKey);
        (m.styles || []).forEach(s => {
            push(s.file, m.styles.length > 1 ? statKey(cat, gid, m.name, styleStatName(s)) : baseKey);
        });
    };
    for (const [cat, data] of Object.entries(modsData || {})) {
        if (data?.groups) data.groups.forEach(g => g.mods.forEach(m => add(cat, g.id, m)));
        else if (Array.isArray(data)) data.forEach(m => add(cat, null, m));
    }
    return (_statIndex = idx);
}

function statKeyForCartItem(item) {
    if (typeof statKey !== 'function' || !item) return null;
    const list = getStatIndex().get(`${item.categoryId || item.category}|${item.file}`);
    if (!list) return null;
    if (list.length === 1) return list[0].key;
    const hit = list.find(e => e.name === item.name) || list.find(e => item.name.startsWith(e.name + ' '));
    return (hit || list[0]).key;
}

function trackCartDownloads(items) {
    if (typeof trackDownloads !== 'function') return;
    try { trackDownloads((items || []).map(statKeyForCartItem).filter(Boolean)); } catch (_) { }
}

function createModCard(mod, categoryId, groupId = null) {
    const card = document.createElement('div');
    card.className = 'card fade-in';
    card.setAttribute('data-mod-name', mod.name);
    card.setAttribute('data-category-id', categoryId);
    if (groupId) card.setAttribute('data-group-id', groupId);

    const hasStyles = mod.styles && mod.styles.length > 1;
    let activeStyleIndex = 0;
    if (hasStyles) {
        const saved = getStyleIndex(mod.name);
        if (!Number.isInteger(saved) || saved < 0 || saved >= mod.styles.length) {
            activeStyleIndex = 0;
            saveStyleIndex(mod.name, 0);
        } else {
            activeStyleIndex = saved;
        }
        mod._styleIndex = activeStyleIndex;
    }
    const activeMod = hasStyles ? { ...mod, ...mod.styles[activeStyleIndex] } : mod;
    const activeModName = hasStyles ? mod.name + ' ' + mod.styles[activeStyleIndex].label.replace('Style ', '') : mod.name;
    const preview = activeMod.preview || '';
    const isVideo = preview.endsWith('.mp4');
    const mediaElement = isVideo ? 'video' : 'img';
    const mediaAttrs = isVideo
        ? (categoryId !== 'backgrounds'
            ? 'data-autoplay muted loop playsinline preload="metadata" crossorigin="anonymous"'
            : 'muted loop playsinline preload="metadata" crossorigin="anonymous"')
        : 'loading="lazy" decoding="async" crossorigin="anonymous"';

    const tagsHtml = generateTagsHtml(mod, categoryId);
    const linkButtonsHtml = generateLinkButtonsHtml(mod, categoryId);
    const downloadIcon = mod.type === 'guide' ? 'captive_portal' : 'download';
    const metaDate = mod.meta?.date
        ? new Date(mod.meta.date * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
        : null;
    const subtitleText = mod.type === 'guide' ? 'Open' : (metaDate || translations['download']);
    const hideAddToCart = shouldHideAddToCart(mod, categoryId);
    const statBadge = (mod.type !== 'guide' && mod.type !== 'pack' && (mod.file || mod.styles) && !mod.multiPlatform && typeof statBadgeHtml === 'function')
        ? statBadgeHtml(modStatKey(categoryId, groupId, mod, activeStyleIndex))
        : '';

    card.innerHTML = `
        <div class="card-media">
            ${preview
            ? `<${mediaElement} src="${resolvePreviewUrl(categoryId + '/' + preview)}" ${mediaAttrs} 
                     onerror="this.parentElement.innerHTML='<span style=\\'font-size: 48px; opacity: 0.5;\\'>🧩</span>'"></${mediaElement}>`
            : `<span style="font-size: 48px; opacity: 0.5;">🧩</span>`
        }
            ${tagsHtml}
            ${hasStyles ? '' : statBadge}
            ${hasStyles ? `
                <div class="style-circles">
                    ${statBadge}
                    ${mod.styles.map((s, i) => `
                        <span class="style-circle ${i === activeStyleIndex ? 'active' : ''}"
                              data-style-index="${i}"
                              style="background:${s.color}"
                              title="${s.label}"></span>
                    `).join('')}
                </div>
            ` : ''}
            ${!hideAddToCart ? `
                <button class="add-to-cart-btn" data-mod="${escapeHtml(JSON.stringify({ name: activeModName, file: activeMod.file, preview: activeMod.preview || '', tags: activeMod.tags || {} }))}" data-category="${categoryId}">
                    <span class="material-symbols-rounded">add</span>
                    <span class="add-to-cart-text">${translations['addToCart'] || 'Add to cart'}</span>
                </button>
            ` : ''}
        </div>
        <div class="card-content">
            <h3 class="card-title">${['heroes', 'hero-sounds', 'hero-items', 'herofx'].includes(categoryId) ? highlightHeroNames(activeMod.name || mod.name) : (activeMod.name || mod.name)}${mod.name.toLowerCase().includes('linux') ? " <i class='bi bi-tux' style='vertical-align: text-bottom;'></i>" : ''}</h3>
            <div class="card-subtitle-wrapper">
                <p class="card-subtitle">${subtitleText}</p>
                <div class="card-buttons-group">
                    ${linkButtonsHtml}
                    <button class="copy-link-btn" title="Copy link">
                        <span class="material-symbols-rounded">link</span>
                    </button>
                </div>
            </div>
        </div>
    `;

    const autoVideo = card.querySelector('video[data-autoplay]');
    if (autoVideo) getCardVideoObserver().observe(autoVideo);

    cardEventData.set(card, { mod, categoryId, groupId });
    if (categoryId === 'backgrounds' && mod.preview && mod.preview.endsWith('.mp4')) {
        const video = card.querySelector('video');
        if (video) {
            card.addEventListener('mouseenter', () => {
                video.play().catch(err => console.log('Play failed:', err));
            });
            card.addEventListener('mouseleave', () => {
                video.pause();
                video.currentTime = 0;
            });
        }
    }
    return card;
}

function loadPackToCart(pack) {
    const currentCartIsPack = savedAssemblies.some(assembly =>
        assembly.name !== 'Backup' && isAssemblyMatchingCurrentCart(assembly)
    );

    if (cart.length > 0 && !currentCartIsPack) {

        const backupAssembly = {
            id: Date.now().toString(),
            name: 'Backup',
            items: cart.map(item => ({ ...item })),
            date: new Date().toISOString()
        };

        savedAssemblies.unshift(backupAssembly);
        if (savedAssemblies.length > MAX_ASSEMBLIES) {
            savedAssemblies.pop();
        }
        saveAssemblies();
    }

    cart = [];

    pack.mods.forEach(modEntry => {
        const modName = typeof modEntry === 'string' ? modEntry : modEntry.name;
        const forcedStyle = typeof modEntry === 'string' ? null : (modEntry.style || null);
        let found = false;
        for (const categoryId in modsData) {
            if (found) break;

            const categoryData = modsData[categoryId];
            if (categoryData?.groups && Array.isArray(categoryData.groups)) {
                for (const group of categoryData.groups) {
                    const mod = group.mods.find(m => m.name === modName);
                    if (mod) {
                        const styleIndex = (() => {
                            if (!mod.styles || mod.styles.length <= 1) return 0;
                            if (forcedStyle) {
                                const idx = mod.styles.findIndex(s => s.label === forcedStyle);
                                if (idx !== -1) return idx;
                            }
                            const saved = getStyleIndex(mod.name);
                            return (Number.isInteger(saved) && saved >= 0 && saved < mod.styles.length) ? saved : 0;
                        })();
                        const activeStyle = mod.styles ? mod.styles[styleIndex] : null;
                        const activeFile = activeStyle ? activeStyle.file : mod.file;
                        const activeName = activeStyle
                            ? mod.name + ' ' + activeStyle.label.replace('Style ', '')
                            : mod.name;
                        const activePreview = activeStyle ? activeStyle.preview : (mod.preview || '');
                        cart.push({
                            id: `${categoryId}-${group.id}-${activeName}`,
                            name: activeName,
                            file: activeFile,
                            preview: activePreview,
                            categoryId: categoryId,
                            groupId: group.id
                        });
                        found = true;
                        break;
                    }
                }
            }
            else if (Array.isArray(categoryData)) {
                const mod = categoryData.find(m => m.name === modName);
                if (mod) {
                    const styleIndex = (() => {
                        if (!mod.styles || mod.styles.length <= 1) return 0;
                        if (forcedStyle) {
                            const idx = mod.styles.findIndex(s => s.label === forcedStyle);
                            if (idx !== -1) return idx;
                        }
                        const saved = getStyleIndex(mod.name);
                        return (Number.isInteger(saved) && saved >= 0 && saved < mod.styles.length) ? saved : 0;
                    })();
                    const activeStyle = mod.styles ? mod.styles[styleIndex] : null;
                    const activeFile = activeStyle ? activeStyle.file : mod.file;
                    const activeName = activeStyle
                        ? mod.name + ' ' + activeStyle.label.replace('Style ', '')
                        : mod.name;
                    const activePreview = activeStyle ? activeStyle.preview : (mod.preview || '');
                    cart.push({
                        id: `${categoryId}-${activeName}`,
                        name: activeName,
                        file: activeFile,
                        preview: activePreview,
                        categoryId: categoryId,
                        groupId: null
                    });
                    found = true;
                }
            }
        }
        if (!found) {
            console.warn(`Mod not found: ${modName}`);
        }
    });

    saveCart();
    updateCartBadge();
    renderCartItems();
    updateCartButtons();
    renderAssembliesList();

    const foundCount = cart.length;
    const totalCount = pack.mods.length;
    const message = foundCount === totalCount
        ? `Loaded: <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(pack.name)}</span>`
        : `Loaded: <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(pack.name)}</span> (${foundCount}/${totalCount} mods found)`;

    showToast(message);

    const cartButton = document.getElementById('cartButton');
    if (cartButton) cartButton.click();
}

const TAG_ICONS = {
    effects: 'auto_awesome', icons: 'image', sounds: 'volume_up',
    image: 'image', video: 'movie', stats: 'bar_chart', meta: 'trending_up',
    fun: 'celebration', css: 'code', 'source-code': 'terminal',
    base: 'person', totem: 'flag', cart: 'trolley', weapon: 'swords',
    spiderling: 'pest_control', tail: 'gesture', legs: 'steps', bear: 'pets',
    'off-hand': 'pan_tool', mount: 'cruelty_free', head: 'face', forge: 'hardware',
    arm: 'front_hand', arms: 'back_hand', armor: 'security', shoulders: 'accessibility_new',
    back: 'backpack', shield: 'shield', hair: 'face_3', neck: 'diamond',
    rocket: 'rocket_launch', demon: 'skull'
};

function generateTagsHtml(mod, categoryId) {
    const cfg = TAG_CONFIGS[categoryId];
    const canShowTags = !!cfg && mod.tags && (mod.type !== 'guide' || cfg.allowForGuides);

    if (!canShowTags) return '';

    const activeTags = [];
    const tagMap = cfg.map || {};

    const SLOT_TAGS = Array.isArray((window.slotTags || {})[categoryId]) ? window.slotTags[categoryId] : [];

    for (const key in tagMap) {
        if (Object.prototype.hasOwnProperty.call(mod.tags, key) && mod.tags[key]) {
            const isSlot = SLOT_TAGS.includes(key);
            const variant = isSlot ? 'mod-tag--slot' : `mod-tag--${key}`;
            const icon = TAG_ICONS[key] || 'sell';
            activeTags.push(`<span class="mod-tag ${variant}"><span class="material-symbols-rounded" translate="no" aria-hidden="true">${icon}</span>${tagMap[key]}</span>`);
        }
    }

    if (mod.tags.adult) activeTags.push(`<span class="mod-tag mod-tag--adult">18+</span>`);

    return activeTags.length > 0 ? `<div class="mod-tags">${activeTags.join('')}</div>` : '';
}

function generateLinkButtonsHtml(mod, categoryId) {
    const linkButtons = [];

    if (mod.links && mod.links.length > 0) {
        mod.links.forEach((link) => {
            const resolvedUrl =
                link.type === "author"
                    ? resolveNickname(link.url, MOD_AUTHOR)
                    : link.type === "sender"
                        ? resolveNickname(link.url, MOD_SENDER)
                        : link.type === "modded"
                            ? resolveNickname(link.url, MOD_AUTHOR)
                            : resolveMediaLinkUrl(link.url);

            const icon = LINK_ICONS[link.type] || "link";
            const isNotSafe = link.type === "not-safe";

            let displayText = translations[link.type];
            let hasCustomName = false;

            if (link.type === "sender" && link.name) {
                displayText = link.name;
                hasCustomName = true;
            } else if (link.type === "sender" && MOD_SENDER[link.url]) {
                displayText = link.url;
                hasCustomName = true;
            } else if (link.type === "author" && link.url) {
                displayText = link.url;
                hasCustomName = true;
            } else if ((link.type === "author" || link.type === "modded") && link.url) {
                displayText = link.url;
                hasCustomName = true;
            }

            linkButtons.push(`
                <span class="link-button ${isNotSafe ? "not-safe" : ""}" data-type="${link.type}" 
                      data-url="${escapeHtml(resolvedUrl)}" 
                      data-video="${resolvedUrl.endsWith(".mp4") || resolvedUrl.endsWith(".webm")}"
                      ${link.type === "author" || link.type === "modded" ? `data-author="${escapeHtml(link.url)}"` : ""}
                      ${hasCustomName ? 'data-custom-name="true"' : ""}>
                    <span class="material-symbols-rounded">${icon}</span>
                    ${hasCustomName ? escapeHtml(displayText) : displayText}
                </span>
            `);
        });
    } else if (mod.linkType && mod.linkUrl) {
        const resolvedUrl =
            mod.linkType === "author"
                ? resolveNickname(mod.linkUrl, MOD_AUTHOR)
                : mod.linkType === "sender"
                    ? resolveNickname(mod.linkUrl, MOD_SENDER)
                    : mod.linkType === "modded"
                        ? resolveNickname(mod.linkUrl, MOD_AUTHOR)
                        : resolveMediaLinkUrl(mod.linkUrl);
        const icon = LINK_ICONS[mod.linkType] || "link";
        const isNotSafe = mod.linkType === "not-safe";

        let displayText = translations[mod.linkType];
        let hasCustomName = false;

        if (mod.linkType === "sender" && mod.senderName) {
            displayText = mod.senderName;
            hasCustomName = true;
        } else if (mod.linkType === "sender" && MOD_SENDER[mod.linkUrl]) {
            displayText = mod.linkUrl;
            hasCustomName = true;
        } else if (mod.linkType === "author" && mod.linkUrl) {
            displayText = mod.linkUrl;
            hasCustomName = true;
        } else if ((mod.linkType === "author" || mod.linkType === "modded") && mod.linkUrl) {
            displayText = mod.linkUrl;
            hasCustomName = true;
        }

        linkButtons.push(`
            <span class="link-button ${isNotSafe ? "not-safe" : ""}" data-type="${mod.linkType}" 
                  data-url="${escapeHtml(resolvedUrl)}" 
                  data-video="${resolvedUrl.endsWith(".mp4") || resolvedUrl.endsWith(".webm")}"
                  ${mod.linkType === "author" || mod.linkType === "modded" ? `data-author="${escapeHtml(mod.linkUrl)}"` : ""}
                  ${hasCustomName ? 'data-custom-name="true"' : ""}>
                <span class="material-symbols-rounded">${icon}</span>
                ${hasCustomName ? escapeHtml(displayText) : displayText}
            </span>
        `);
    }

    const hideGuideButtonCategories = ["guides"];
    if (mod.guideId && !hideGuideButtonCategories.includes(categoryId)) {
        const isNotSafe = mod.guideType === "not-safe";
        const isInfo = mod.guideType === "info";
        const guideClass = isNotSafe ? "not-safe" : isInfo ? "info" : "";
        const guideIcon = isNotSafe
            ? "warning"
            : isInfo
                ? "text_snippet"
                : "description";
        const guideText = isNotSafe ? "not-safe" : isInfo ? "info" : "guide";

        linkButtons.push(`
        <span class="link-button guide-button ${guideClass}" data-guide-id="${mod.guideId}">
            <span class="material-symbols-rounded">${guideIcon}</span>
            ${translations[guideText]}
        </span>
    `);
    }

    return linkButtons.length > 0
        ? `<div class="link-buttons">${linkButtons.join("")}</div>`
        : "";
}

function shouldHideAddToCart(mod, categoryId) {
    if (addToCartRules.hiddenCategories.includes(categoryId)) {
        return true;
    }

    if (addToCartRules.allowedMods[categoryId]) {
        const allowedList = addToCartRules.allowedMods[categoryId].map(name => name.toLowerCase());
        if (!allowedList.includes(mod.name.toLowerCase())) {
            return true;
        }
    }

    if (mod.type === 'guide') {
        return true;
    }

    return false;
}

const cardEventData = new WeakMap();
let modsGridDelegated = false;

function applyCardStyleSelection(mod, categoryId, groupId, idx) {
    mod._styleIndex = idx;
    saveStyleIndex(mod.name, idx);

    const newName = mod.name + ' ' + mod.styles[idx].label.replace('Style ', '');
    const newId = groupId ? `${categoryId}-${groupId}-${newName}` : `${categoryId}-${newName}`;

    document.querySelectorAll(`.card[data-mod-name="${CSS.escape(mod.name)}"]`).forEach(otherCard => {
        const otherImg = otherCard.querySelector('.card-media img, .card-media video');
        if (otherImg) otherImg.src = resolvePreviewUrl(`${categoryId}/${mod.styles[idx].preview}`);

        const otherCartBtn = otherCard.querySelector('.add-to-cart-btn');
        if (otherCartBtn) {
            otherCartBtn.setAttribute('data-mod', JSON.stringify({
                name: newName,
                file: mod.styles[idx].file,
                preview: mod.styles[idx].preview
            }));
        }

        otherCard.querySelectorAll('.style-circle').forEach(c => {
            c.classList.toggle('active', +c.dataset.styleIndex === idx);
        });

        const otherBadge = otherCard.querySelector('.dl-count');
        if (otherBadge) otherBadge.dataset.stat = modStatKey(categoryId, groupId, mod, idx);
    });
    if (typeof refreshDownloadBadges === 'function') refreshDownloadBadges();

    for (let si = 0; si < mod.styles.length; si++) {
        const sName = mod.name + ' ' + mod.styles[si].label.replace('Style ', '');
        const sId = groupId ? `${categoryId}-${groupId}-${sName}` : `${categoryId}-${sName}`;
        const existingIdx = cart.findIndex(item => item.id === sId);
        if (existingIdx !== -1) {
            cart[existingIdx] = {
                ...cart[existingIdx],
                id: newId,
                name: newName,
                file: mod.styles[idx].file,
                preview: mod.styles[idx].preview
            };
            saveCart();
            updateCartBadge();
            renderCartItems();
            updateCartButtons();
            break;
        }
    }
}

function handleCardAction(mod, categoryId, groupId) {
    if (mod.type === 'pack') {
        loadPackToCart(mod);
        return;
    }
    if (mod.multiPlatform) {
        openOsPickerModal(mod);
        return;
    }
    if (isHashModalMod(mod)) {
        openOsPickerModal(mod);
        return;
    }
    if (mod.type === 'guide') {
        if (mod.guideId) {
            if (!mod.file || !mod.file.startsWith('http')) {
                openGuideForMod({ guideId: mod.guideId });
            } else {
                window.open(mod.file, '_blank');
            }
        } else {
            window.open(mod.file, '_blank');
        }
    } else {
        const activestyle = mod.styles ? mod.styles[mod._styleIndex || 0] : mod;
        if (typeof trackDownloads === 'function') trackDownloads([modStatKey(categoryId, groupId, mod, mod._styleIndex || 0)]);
        downloadMod({ ...mod, ...activestyle }, categoryId);
    }
}

function setupModsGridEventDelegation() {
    const grid = elements.modsGrid;
    if (!grid || modsGridDelegated) return;
    modsGridDelegated = true;

    grid.addEventListener('click', (e) => {
        const target = e.target;
        if (!target || target.nodeType !== 1) return;
        const card = target.closest('.card');
        if (!card || !grid.contains(card)) return;
        const data = cardEventData.get(card);
        if (!data) return;
        const { mod, categoryId, groupId } = data;

        const styleCircle = target.closest('.style-circle');
        if (styleCircle) {
            e.stopPropagation();
            applyCardStyleSelection(mod, categoryId, groupId, +styleCircle.dataset.styleIndex);
            return;
        }

        const linkButton = target.closest('.link-button');
        if (linkButton) {
            e.stopPropagation();
            const guideId = linkButton.getAttribute('data-guide-id');
            if (guideId) {
                openGuideForMod({ guideId });
                return;
            }
            const url = linkButton.getAttribute('data-url');
            if (!url) {
                goTo404();
                return;
            }
            const isVideo = linkButton.getAttribute('data-video') === 'true';
            if (isVideo) {
                window.openVideoModal(url);
            } else {
                openLinkWithAuthorNotice(url, linkButton.getAttribute('data-author'));
            }
            return;
        }

        if (target.closest('.copy-link-btn')) {
            e.stopPropagation();
            copyToClipboard(generateModLink(categoryId, mod.name, groupId), 'Mod link copied!');
            return;
        }

        const addToCartBtn = target.closest('.add-to-cart-btn');
        if (addToCartBtn) {
            e.stopPropagation();
            const modData = JSON.parse(addToCartBtn.getAttribute('data-mod'));
            const category = addToCartBtn.getAttribute('data-category');
            addToCart(modData, category);
            updateCartButtons();
            return;
        }

        handleCardAction(mod, categoryId, groupId);
    });
}

const HASH_MODAL_WHITELIST = [
    'h6rd/VPKTool',
    'h6rd/VPKMerge',
    'h6rd/Patcher',
    'h6rd/Compiler',
    'h6rd/VPCF-Editor',
    'TheFleece/dota2-mod-manager',
    'J0nathan550/BetterSource2Viewer'
];

function extractGithubRepo(url) {
    if (!url || typeof url !== 'string') return null;
    const match = url.match(/github\.com\/([^\/]+\/[^\/]+?)(?:\/|$)/i);
    return match ? match[1] : null;
}

function getModRepoKey(mod) {
    return extractGithubRepo(mod.fileWin)
        || extractGithubRepo(mod.fileLinux)
        || extractGithubRepo(mod.file)
        || extractGithubRepo(mod.linkUrl);
}

function isHashModalMod(mod) {
    const repo = getModRepoKey(mod);
    if (!repo) return false;
    return HASH_MODAL_WHITELIST.some(entry => entry.toLowerCase() === repo.toLowerCase());
}

function getToolVersionEntry(repoKey) {
    if (!repoKey || !window.toolVersions) return null;
    const entry = window.toolVersions[repoKey];
    if (!entry) return null;
    if (typeof entry === 'string') return { version: entry, hashes: {} };
    return entry;
}

function getAssetHash(entry, fileUrl) {
    if (!entry || !entry.hashes || !fileUrl) return null;
    const filename = decodeURIComponent(fileUrl.split('/').pop());
    return entry.hashes[filename] || null;
}

function shortenHash(hash) {
    return hash.length > 20 ? `${hash.slice(0, 10)}…${hash.slice(-8)}` : hash;
}

async function downloadMod(mod, categoryId) {
    await loadReleaseManifest();
    let url = await pickWorkingUrl(getFileUrls(categoryId, mod.file));
    if (url.includes('huggingface.co')) url += '?download=true';
    const link = document.createElement('a');
    link.href = url;
    link.download = mod.file;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    console.log(`Downloading: ${mod.name}`);
}

function openOsPickerModal(mod) {
    document.getElementById('osPickerTitle').textContent = applyHeroDisplayName(mod.name);
    document.getElementById('osPickerOverlay').classList.add('active');
    document.getElementById('osPickerModal').classList.add('active');
    openModal();

    const buttonsContainer = document.getElementById('osPickerButtons');
    const hashesContainer = document.getElementById('osPickerHashes');

    const options = mod.multiPlatform
        ? [
            { label: 'Windows', icon: 'bi-windows', url: mod.fileWin },
            { label: 'Linux', icon: 'bi-tux', url: mod.fileLinux }
        ]
        : [
            { label: (window.translations && window.translations['download']) || 'Download', icon: 'bi-download', url: mod.file }
        ];

    buttonsContainer.innerHTML = '';
    options.forEach(opt => {
        if (!opt.url) return;
        const btn = document.createElement('button');
        btn.className = 'os-picker-btn';
        btn.innerHTML = `<i class="bi ${opt.icon}"></i>${opt.label}`;
        btn.addEventListener('click', () => {
            window.open(opt.url, '_blank');
            closeOsPickerModal();
        });
        buttonsContainer.appendChild(btn);
    });

    hashesContainer.innerHTML = '';

    const showHashes = isHashModalMod(mod);
    hashesContainer.style.display = showHashes ? 'flex' : 'none';
    if (!showHashes) return;

    const repoKey = getModRepoKey(mod);
    const versionEntry = getToolVersionEntry(repoKey);

    options.forEach(opt => {
        if (!opt.url) return;

        const hash = getAssetHash(versionEntry, opt.url);

        const row = document.createElement('div');
        row.className = 'os-picker-hash-row';
        row.innerHTML = `
            <span class="os-picker-hash-label">${opt.label}${versionEntry?.version ? ` <span class="os-picker-hash-version">${versionEntry.version}</span>` : ''}</span>
            <span class="os-picker-hash-value" data-status="${hash ? 'ready' : 'error'}">${hash ? shortenHash(hash) : 'Hash unavailable'}</span>
        `;
        hashesContainer.appendChild(row);

        const valueEl = row.querySelector('.os-picker-hash-value');
        if (hash) {
            valueEl.title = 'SHA-256 — click to copy';
            valueEl.addEventListener('click', () => {
                copyToClipboard(hash, 'Hash copied!');
            });
        } else {
            valueEl.title = 'No checksum recorded yet for this file — it will appear after the next scheduled update check';
        }
    });
}

function closeOsPickerModal() {
    document.getElementById('osPickerOverlay').classList.remove('active');
    document.getElementById('osPickerModal').classList.remove('active');
    closeModal();
}

document.getElementById('osPickerOverlay').onclick = closeOsPickerModal;

function openGuideForMod(mod) {
    if (!mod.guideId || !guidesData[mod.guideId]) {
        console.error('Guide not found:', mod.guideId);
        return;
    }

    const guideData = guidesData[mod.guideId];
    window.openGuideModal(guideData);
}

function showHomePage() {
    state.currentCategory = null;
    state.sortMode = 'default';
    state.currentSortModeIndex = 0;

    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.searchClear.style.display = 'none';

    elements.categoryPage.classList.add('hidden');
    elements.homePage.classList.remove('hidden');
    elements.backButton.style.display = 'none';

    const sortToggle = document.getElementById('sortToggle');
    if (sortToggle) sortToggle.style.display = 'none';

    resetSort();
    if (!elements.categoriesGrid.querySelector('.card')) renderCategories();
    resetSeoMeta();

    const baseUrl = window.location.origin + window.location.pathname;
    window.history.pushState({}, '', baseUrl);

    const scrollTo = state.scrollPosition;
    state.scrollPosition = 0;

    const rail = document.getElementById('categoryNavRail');
    if (rail) rail.scrollTop = 0;

    window.scrollTo({ top: scrollTo, behavior: 'instant' });

    requestAnimationFrame(() => {
        window.scrollTo(0, scrollTo);
        document.documentElement.scrollTop = scrollTo;
        document.body.scrollTop = scrollTo;
    });
}

async function loadData() {
    const PRIMARY_TIMEOUT = 15000;
    const FALLBACK_TIMEOUT = 10000;
    const dataBases = DATA_SOURCES.map(base => buildSourceUrl(base, 'assets/data'));
    loadReleaseManifest();

    async function fetchDataBundle(base, timeoutMs) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const get = (name, optional) =>
            fetch(`${base}/${name}`, { signal: controller.signal })
                .then(r => {
                    if (!r.ok) throw new Error(`HTTP ${r.status}`);
                    return r.json();
                })
                .catch(err => { if (optional) return null; throw err; });
        try {
            const [mods, guides, constants, announcements, toolVersions] = await Promise.all([
                get('mods.json'), get('guides.json'), get('constants.json'),
                get('announcements.json', true), get('tool-versions.json', true)
            ]);
            return { mods, guides, constants, announcements, toolVersions };
        } finally {
            clearTimeout(timer);
        }
    }

    const grid = document.getElementById('categoriesGrid');
    if (!grid) return;

    grid.innerHTML = `
    <div class="data-loading-state">
        <m3e-loading-indicator variant="contained" aria-label="Loading mods"></m3e-loading-indicator>
        <div class="data-loading-label">Loading mods…</div>
    </div>`;

    const slowWarningTimer = setTimeout(() => {
        const label = document.querySelector('.data-loading-label');
        if (label) {
            label.textContent = 'Slow connection…';
            label.classList.add('data-loading-label--slow');
        }
    }, 6000);

    try {
        let data = null;
        let lastError = null;
        for (let i = 0; i < dataBases.length; i++) {
            const base = dataBases[i];
            try {
                data = await fetchDataBundle(base, i === 0 ? PRIMARY_TIMEOUT : FALLBACK_TIMEOUT);
                console.info(`[Data] Loaded from ${getSourceLabel(base)}`);
                break;
            } catch (err) {
                lastError = err;
                console.warn(`[Data] ${getSourceLabel(base)} failed (${err.message}), trying next source...`);
            }
        }
        clearTimeout(slowWarningTimer);
        if (!data) throw lastError || new Error('No data source available');
        window.D2PFXBoot?.step(70);

        window.recentlyAddedMods = data.mods.recentlyAddedMods;
        window.modsData = data.mods.modsData;
        window.guidesData = data.guides;

        Object.assign(window, data.constants);
        if (window.i18n) window.i18n.ready(data.constants);
        rewritePreviewPathsInData();

        window.ANNOUNCEMENTS_DATA = [];
        if (data.announcements) {
            try {
                const rawAnnouncements = Array.isArray(data.announcements) ? data.announcements : [];
                window.ANNOUNCEMENTS_DATA = await resolveAnnouncementTimes(rawAnnouncements);
            } catch (e) {
                console.error('Failed to process announcements.json:', e);
            }
        }

        window.toolVersions = data.toolVersions || {};

        init();
        M3Nav.enable();
        window.D2PFXBoot?.done();
    } catch (e) {
        window.D2PFXBoot?.done();
        clearTimeout(slowWarningTimer);
        console.error("Failed to load application data:", e);
        setupFAB();
        setupScrollToTop();
        setupSettingsModal();

        const isTimeout = e.name === 'AbortError';
        grid.innerHTML = `
            <div class="mirror-error">
                <div class="mirror-error-badge">
                    <span class="material-symbols-rounded">cloud_off</span>
                </div>
                <div class="mirror-error-title">${isTimeout ? 'Connection timed out' : 'Failed to load data'}</div>
                <div class="mirror-error-subtitle">
                    ${isTimeout ? 'Servers are taking too long.' : 'All data sources are unavailable.'} Try a VPN or another way to get your mods.
                </div>
                <section class="mirror-error-section">
                    <div class="mirror-error-heading">Site mirrors</div>
                    <div class="mirror-error-links">
                        <a href="https://d2pfx.netlify.app/" target="_blank" rel="noopener" class="mirror-error-link">
                            <span class="material-symbols-rounded">language</span>
                            <span class="mirror-error-link-label">d2pfx.netlify.app</span>
                            <span class="material-symbols-rounded">arrow_outward</span>
                        </a>
                        <a href="https://d2pfx.vercel.app/" target="_blank" rel="noopener" class="mirror-error-link">
                            <span class="material-symbols-rounded">language</span>
                            <span class="mirror-error-link-label">d2pfx.vercel.app</span>
                            <span class="material-symbols-rounded">arrow_outward</span>
                        </a>
                    </div>
                </section>
                <section class="mirror-error-section">
                    <div class="mirror-error-heading">Download with an app</div>
                    <div class="mirror-error-apps">
                        <a href="https://dota2modmanager.com/" target="_blank" rel="noopener" class="mirror-error-app">
                            <img src="assets/previews/hueta/mod-manager.ico" class="mirror-error-app-icon" alt="">
                            <span class="mirror-error-app-name">Mod Manager</span>
                            <span class="material-symbols-rounded">download</span>
                        </a>
                        <a href="https://egezenn.github.io/dota2-minify/" target="_blank" rel="noopener" class="mirror-error-app">
                            <img src="assets/previews/hueta/minify.ico" class="mirror-error-app-icon" alt="">
                            <span class="mirror-error-app-name">Minify</span>
                            <span class="material-symbols-rounded">download</span>
                        </a>
                    </div>
                </section>
            </div>`;
    }
}

// authors modal
function getPlatformInfo(url) {
    if (!url) return { icon: 'bi-question-circle', label: 'Unknown', color: 'var(--md-sys-color-outline)' };
    if (url.includes('t.me')) return { icon: 'bi-telegram', label: 'Telegram', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('vk.com')) return { icon: null, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" fill="var(--md-sys-color-shit-light)"><path d="M15.07 2H8.93C3.33 2 2 3.33 2 8.93v6.14C2 20.67 3.33 22 8.93 22h6.14C20.67 22 22 20.67 22 15.07V8.93C22 3.33 20.67 2 15.07 2zm3.08 13.3h-1.6c-.6 0-.79-.48-1.87-1.57-1-.93-1.4-1.05-1.64-1.05-.33 0-.43.1-.43.57v1.44c0 .4-.13.64-1.18.64-1.74 0-3.67-1.05-5.02-3.01C4.9 9.83 4.5 8.05 4.5 7.66c0-.24.1-.46.57-.46h1.6c.43 0 .59.19.75.64.83 2.38 2.2 4.47 2.77 4.47.21 0 .31-.1.31-.64V9.3c-.07-1.14-.67-1.24-.67-1.64 0-.2.16-.4.43-.4h2.52c.36 0 .48.19.48.62v3.33c0 .36.16.48.26.48.21 0 .38-.12.76-.5 1.17-1.3 2-3.3 2-3.3.1-.24.31-.46.74-.46h1.6c.48 0 .59.24.48.57-.2.93-2.14 3.67-2.14 3.67-.17.28-.24.4 0 .71.17.24.74.74 1.12 1.19.69.79 1.22 1.45 1.36 1.9.14.46-.1.69-.57.69z"/></svg>', label: 'VK', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('youtube.com') || url.includes('youtu.be')) return { icon: 'bi-youtube', label: 'YouTube', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('github.com')) return { icon: 'bi-github', label: 'GitHub', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('steamcommunity')) return { icon: 'bi-steam', label: 'Steam', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('discord.com') || url.includes('discord.gg')) return { icon: 'bi-discord', label: 'Discord', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('twitch.tv')) return { icon: 'bi-twitch', label: 'Twitch', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('tiktok.com')) return { icon: 'bi-tiktok', label: 'TikTok', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('patreon.com')) return { icon: 'bi-heart-fill', label: 'Patreon', color: 'var(--md-sys-color-shit-light)' };
    if (url.includes('sites.google.com')) return { icon: 'bi-globe', label: 'Website', color: 'var(--md-sys-color-shit-light)' };
    return { icon: 'bi-globe', label: 'Website', color: 'var(--md-sys-color-shit-light)' };
}

// author notice modal
let pendingAuthorNoticeUrl = null;

function isNoticeAuthor(name) {
    if (!name) return false;
    const list = Array.isArray(window.AUTHOR_NOTICE) ? window.AUTHOR_NOTICE : [];
    const needle = String(name).trim().toLowerCase();
    return list.some(n => String(n).trim().toLowerCase() === needle);
}

function openAuthorNoticeModal(name, url) {
    const overlay = document.getElementById('authorNoticeOverlay');
    const modal = document.getElementById('authorNoticeModal');
    const text = document.getElementById('authorNoticeText');
    if (!overlay || !modal || !text) {
        window.open(url, '_blank');
        return;
    }

    pendingAuthorNoticeUrl = url;
    text.innerHTML = `Please don't contact <strong class="author-notice-name">${escapeHtml(name)}</strong> about this project. ` +
        `They have no connection to it: they are credited as the author of the mods, ` +
        `but that doesn't mean they uploaded their mods here themselves.`;

    overlay.classList.add('active');
    modal.classList.add('active');
    if (typeof openModal === 'function') openModal();
}

function closeAuthorNoticeModal() {
    document.getElementById('authorNoticeOverlay')?.classList.remove('active');
    document.getElementById('authorNoticeModal')?.classList.remove('active');
    pendingAuthorNoticeUrl = null;

    if (!document.querySelector('.info-modal.active')) {
        if (typeof closeModal === 'function') closeModal();
        else document.body.classList.remove('modal-open');
    }
}

function openLinkWithAuthorNotice(url, authorName) {
    if (isNoticeAuthor(authorName)) {
        openAuthorNoticeModal(authorName, url);
        return;
    }
    window.open(url, '_blank');
}

document.getElementById('closeAuthorNoticeModal')?.addEventListener('click', closeAuthorNoticeModal);
document.getElementById('authorNoticeCancel')?.addEventListener('click', closeAuthorNoticeModal);
document.getElementById('authorNoticeOverlay')?.addEventListener('click', closeAuthorNoticeModal);
document.getElementById('authorNoticeContinue')?.addEventListener('click', () => {
    const url = pendingAuthorNoticeUrl;
    closeAuthorNoticeModal();
    if (url) window.open(url, '_blank');
});

window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('authorNoticeModal')?.classList.contains('active')) return;
    e.stopPropagation();
    closeAuthorNoticeModal();
}, true);

function openModAuthorsModal() {
    const overlay = document.getElementById('modAuthorsOverlay');
    const modal = document.getElementById('modAuthorsModal');
    const list = document.getElementById('modAuthorsList');

    if (!overlay || !modal || !list) return;

    list.innerHTML = '';

    const authors = window.MOD_AUTHOR || {};
    Object.entries(authors).forEach(([name, url]) => {
        const item = document.createElement('div');
        item.className = 'author-list-item';

        if (url) {
            const platform = getPlatformInfo(url);
            item.innerHTML = `
                ${platform.svg
                    ? `<span class="author-platform-icon">${platform.svg}</span>`
                    : `<i class="bi ${platform.icon} author-platform-icon" style="color:${platform.color}"></i>`
                }
                <span class="author-name">${name}</span>
                <span class="author-platform-label">${platform.label}</span>
                <span class="material-symbols-rounded author-arrow">open_in_new</span>`;
            item.style.cursor = 'pointer';
            item.addEventListener('click', () => openLinkWithAuthorNotice(url, name));
        } else {
            item.classList.add('author-list-item--no-link');
            item.innerHTML = `
                <i class="bi bi-person-fill author-platform-icon" style="color:var(--md-sys-color-outline)"></i>
                <span class="author-name">${name}</span>`;
            item.style.cursor = 'pointer';
            item.addEventListener('click', () => goTo404());
        }

        list.appendChild(item);
    });

    overlay.classList.add('active');
    modal.classList.add('active');
    openModal();
}

function closeModAuthorsModal() {
    const overlay = document.getElementById('modAuthorsOverlay');
    const modal = document.getElementById('modAuthorsModal');
    overlay?.classList.remove('active');
    modal?.classList.remove('active');
    if (typeof closeModal === 'function') closeModal();
    else document.body.classList.remove('modal-open');
}

document.getElementById('closeModAuthorsModal')?.addEventListener('click', closeModAuthorsModal);
document.getElementById('modAuthorsOverlay')?.addEventListener('click', closeModAuthorsModal);

// source modal
function openSourcesModal() {
    const overlay = document.getElementById('sourcesOverlay');
    const modal = document.getElementById('sourcesModal');
    const list = document.getElementById('sourcesList');

    if (!overlay || !modal || !list) return;

    list.innerHTML = '';

    const senders = window.MOD_SOURCES || {};
    Object.entries(senders).forEach(([name, url]) => {
        const item = document.createElement('div');
        item.className = 'author-list-item';

        if (url) {
            const platform = getPlatformInfo(url);
            item.innerHTML = `
                ${platform.svg
                    ? `<span class="author-platform-icon">${platform.svg}</span>`
                    : `<i class="bi ${platform.icon} author-platform-icon" style="color:${platform.color}"></i>`}
                <span class="author-name">${name}</span>
                <span class="author-platform-label">${platform.label}</span>
                <span class="material-symbols-rounded author-arrow">open_in_new</span>`;

            item.style.cursor = 'pointer';
            item.addEventListener('click', () => window.open(url, '_blank'));
        } else {
            item.classList.add('author-list-item--no-link');
            item.innerHTML = `
                <i class="bi bi-person-fill author-platform-icon" style="color:var(--md-sys-color-outline)"></i>
                <span class="author-name">${name}</span>`;
            item.style.cursor = 'pointer';
            item.addEventListener('click', () => goTo404());
        }

        list.appendChild(item);
    });

    overlay.classList.add('active');
    modal.classList.add('active');

    if (typeof openModal === 'function') {
        openModal();
    }
}

function closeSourcesModal() {
    const overlay = document.getElementById('sourcesOverlay');
    const modal = document.getElementById('sourcesModal');
    overlay?.classList.remove('active');
    modal?.classList.remove('active');
    if (typeof closeModal === 'function') closeModal();
    else document.body.classList.remove('modal-open');
}

document.getElementById('closeSourcesModal')?.addEventListener('click', closeSourcesModal);
document.getElementById('sourcesOverlay')?.addEventListener('click', closeSourcesModal);

window.openModAuthorsModal = openModAuthorsModal;
window.openSourcesModal = openSourcesModal;

document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('modAuthorsModal')?.classList.contains('active')) closeModAuthorsModal();
    if (document.getElementById('sourcesModal')?.classList.contains('active')) closeSourcesModal();
    if (document.getElementById('creatorModal')?.classList.contains('active')) closeCreatorModal();
    if (document.getElementById('donateModal')?.classList.contains('active')) closeDonateModal();
});

// donate modal
function openDonateModal() {
    const overlay = document.getElementById('donateOverlay');
    const modal = document.getElementById('donateModal');
    if (!overlay || !modal) return;

    closeFABMenu();

    overlay.classList.add('active');
    modal.classList.add('active');

    if (typeof openModal === 'function') openModal();
}

function closeDonateModal() {
    const overlay = document.getElementById('donateOverlay');
    const modal = document.getElementById('donateModal');
    overlay?.classList.remove('active');
    modal?.classList.remove('active');
    if (typeof closeModal === 'function') closeModal();
    else document.body.classList.remove('modal-open');
}

function setupDonateModal() {
    const overlay = document.getElementById('donateOverlay');
    const closeBtn = document.getElementById('closeDonateModal');
    const footerBtn = document.getElementById('footerDonateButton');
    const fabBtn = document.getElementById('donateFabButton');

    overlay?.addEventListener('click', closeDonateModal);
    closeBtn?.addEventListener('click', closeDonateModal);
    footerBtn?.addEventListener('click', openDonateModal);
    fabBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        openDonateModal();
    });

    const DONATE_UTM_SOURCE = 'h6rd.github.io';
    document.querySelectorAll('.donate-org-card').forEach((link) => {
        try {
            const url = new URL(link.href);
            if (!url.searchParams.has('utm_source')) {
                url.searchParams.set('utm_source', DONATE_UTM_SOURCE);
                link.href = url.toString();
            }
        } catch (err) { }
    });

    document.querySelectorAll('#donateCryptoList .donate-copy-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const item = btn.closest('.donate-crypto-item');
            const address = item?.querySelector('.donate-crypto-address')?.textContent.trim()
                || item?.dataset.address;
            if (!address) return;

            const icon = btn.querySelector('.material-symbols-rounded');
            const restoreIcon = () => {
                if (icon) icon.textContent = 'content_copy';
                btn.classList.remove('copied');
            };

            try {
                await navigator.clipboard.writeText(address);
            } catch (err) {
                const tempInput = document.createElement('textarea');
                tempInput.value = address;
                document.body.appendChild(tempInput);
                tempInput.select();
                document.execCommand('copy');
                document.body.removeChild(tempInput);
            }

            btn.classList.add('copied');
            if (icon) icon.textContent = 'check';
            setTimeout(restoreIcon, 1500);
        });
    });
}

window.openDonateModal = openDonateModal;
window.closeDonateModal = closeDonateModal;

setupDonateModal();

// Content creators ticker
function openCreatorModal(creator) {
    const overlay = document.getElementById('creatorOverlay');
    const modal = document.getElementById('creatorModal');
    const avatar = document.getElementById('creatorModalAvatar');
    const shapeEl = document.getElementById('creatorModalAvatarShape');
    const name = document.getElementById('creatorModalName');
    const linksList = document.getElementById('creatorModalLinks');

    if (!overlay || !modal || !avatar || !name || !linksList) return;

    avatar.src = creator.avatar || '';
    avatar.alt = creator.name || '';
    if (shapeEl) shapeEl.setAttribute('name', creator.shape || 'circle');
    name.textContent = creator.name || '';

    linksList.innerHTML = '';

    Object.values(creator.links || {}).forEach((url) => {
        if (!url) return;
        const platform = getPlatformInfo(url);
        const item = document.createElement('a');
        item.className = 'author-list-item';
        item.href = url;
        item.target = '_blank';
        item.rel = 'noopener';
        item.innerHTML = `
            ${platform.svg
                ? `<span class="author-platform-icon">${platform.svg}</span>`
                : `<i class="bi ${platform.icon} author-platform-icon" style="color:${platform.color}"></i>`}
            <span class="author-name">${platform.label}</span>
            <span class="material-symbols-rounded author-arrow">open_in_new</span>`;
        linksList.appendChild(item);
    });

    if (!linksList.children.length) {
        const empty = document.createElement('p');
        empty.className = 'info-modal-text';
        empty.textContent = 'No links yet';
        linksList.appendChild(empty);
    }

    overlay.classList.add('active');
    modal.classList.add('active');
    if (typeof openModal === 'function') openModal();
}

function closeCreatorModal() {
    document.getElementById('creatorOverlay')?.classList.remove('active');
    document.getElementById('creatorModal')?.classList.remove('active');
    if (typeof closeModal === 'function') closeModal();
    else document.body.classList.remove('modal-open');
}

document.getElementById('closeCreatorModal')?.addEventListener('click', closeCreatorModal);
document.getElementById('creatorOverlay')?.addEventListener('click', closeCreatorModal);

function setupCreatorsTicker() {
    const ticker = document.getElementById('creatorsTicker');
    const track = document.getElementById('creatorsTickerTrack');

    if (!ticker || !track) return;

    const creators = (window.CONTENT_CREATORS || []).filter(c => c && c.name);

    if (!creators.length) {
        ticker.style.display = 'none';
        return;
    }

    const buildChip = (creator) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'creator-chip';
        const restShape = 'circle';
        const hoverShape = creator.shape && creator.shape !== 'circle' ? creator.shape : 'sunny';
        chip.innerHTML = `
            <m3e-shape name="${restShape}" class="creator-chip-avatar">
                <img src="${creator.avatar || ''}" alt="" loading="lazy" draggable="false">
            </m3e-shape>
            <span class="creator-chip-name">${creator.name}</span>`;
        const shape = chip.querySelector('m3e-shape');
        const morph = (name) => shape.setAttribute('name', name);
        chip.addEventListener('mouseenter', () => morph(hoverShape));
        chip.addEventListener('mouseleave', () => morph(restShape));
        chip.addEventListener('focus', () => morph(hoverShape));
        chip.addEventListener('blur', () => morph(restShape));
        chip.addEventListener('click', () => openCreatorModal(creator));
        return chip;
    };

    const renderTrack = () => {
        track.innerHTML = '';
        creators.forEach(c => track.appendChild(buildChip(c)));

        const containerWidth = ticker.clientWidth || window.innerWidth;
        const oneSetWidth = track.scrollWidth || 1;
        const targetHalfWidth = containerWidth * 1.25;
        const repeats = Math.max(1, Math.ceil(targetHalfWidth / oneSetWidth));

        track.innerHTML = '';
        for (let i = 0; i < repeats * 2; i++) {
            creators.forEach(c => track.appendChild(buildChip(c)));
        }

        requestAnimationFrame(() => {
            const halfWidth = track.scrollWidth / 2;
            const pxPerSecond = 30;
            const duration = Math.max(halfWidth / pxPerSecond, 15);
            const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            track.style.removeProperty('animation');
            track.style.setProperty('--ticker-duration', `${duration}s`);
            track.style.animationPlayState = reduceMotion ? 'paused' : '';
        });
    };

    renderTrack();
    window.addEventListener('resize', debounce(renderTrack, 250));
}

window.openCreatorModal = openCreatorModal;
window.closeCreatorModal = closeCreatorModal;

loadData();

// settings
const SETTINGS_KEY = 'd2pfx_settings';

function loadSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
}

function saveSettings(patch) {
    const s = { ...loadSettings(), ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    if (('os' in patch || 'gameLang' in patch) && typeof applyCartLimit === 'function') applyCartLimit();
    return s;
}

function applySettings(s) {
    if (s.theme) {
        document.documentElement.setAttribute('data-theme', window.resolveTheme ? window.resolveTheme(s.theme) : s.theme);
        localStorage.setItem('theme', s.theme);
    }
    const activeTheme = s.theme || 'dark';
    const activeOS = s.os || 'default';
    const activeLang = s.gameLang === 'default' || !s.gameLang ? 'english' : s.gameLang;

    document.querySelectorAll('.st-opt[data-theme]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.theme === activeTheme);
    });
    document.querySelectorAll('.settings-os-btn, .st-opt[data-os]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.os === activeOS);
    });
    const sel = document.getElementById('gameLangSelect');
    if (sel) sel.value = activeLang;

    const COLOR_VARIANTS = ['tonal-spot', 'content', 'fidelity', 'vibrant', 'expressive', 'rainbow', 'neutral'];
    const COLOR_CONTRASTS = ['standard', 'medium', 'high'];
    const activeVariant = COLOR_VARIANTS.includes(s.variant) ? s.variant : 'tonal-spot';
    const activeContrast = COLOR_CONTRASTS.includes(s.contrast) ? s.contrast : 'standard';
    document.querySelectorAll('.st-opt[data-variant]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.variant === activeVariant);
    });
    document.querySelectorAll('.st-opt[data-contrast]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.contrast === activeContrast);
    });
    if (window.setM3eColorOptions) window.setM3eColorOptions(activeVariant, activeContrast);

    const pathInput = document.getElementById('dotaPathInput');
    if (pathInput) {
        pathInput.value = s.dotaPath || '';
        const pathSection = pathInput.closest('.settings-section');
        if (pathSection) {
            pathSection.style.display = (s.os === 'macos') ? 'none' : '';
        }
    }

    const animeToggle = document.getElementById('hideAnimeMods');
    if (animeToggle) animeToggle.checked = !!s.hideAnimeMods;

    const adultToggle = document.getElementById('hideAdultMods');
    if (adultToggle) adultToggle.checked = !!s.hideAdultMods;

    const recentBgToggle = document.getElementById('hideRecentBackgrounds');
    if (recentBgToggle) recentBgToggle.checked = !!s.hideRecentBackgrounds;

    const recentToggle = document.getElementById('showRecentlyAdded');
    if (recentToggle) recentToggle.checked = !s.hideRecentlyAdded;

    const compactToggle = document.getElementById('compactCategoryView');
    document.body.classList.toggle('compact-category-view', !!s.compactCategoryView);
    if (compactToggle) compactToggle.checked = !!s.compactCategoryView;

    const seasonalToggle = document.getElementById('seasonalThemes');
    if (seasonalToggle) seasonalToggle.checked = s.seasonalThemes !== false;

    if (window.applyWallpaper) window.applyWallpaper(s.wallpaper);

    const showAccountNick = s.showAccountNick !== false;   // default: on
    const hideAccountButton = !!s.hideAccountButton;       // default: off
    document.body.classList.toggle('hide-account-nick', !showAccountNick);
    document.body.classList.toggle('hide-account-button', hideAccountButton);

    const nickToggle = document.getElementById('showAccountNick');
    if (nickToggle) nickToggle.checked = showAccountNick;
    const hideBtnToggle = document.getElementById('hideAccountButton');
    if (hideBtnToggle) hideBtnToggle.checked = hideAccountButton;
}

/* ------------------------------------------------------------------ *
 * Settings snapshot (shared by TXT export/import and cloud sync)      *
 * ------------------------------------------------------------------ */
const SETTINGS_FORMAT_VERSION = 1;

/** Validates the shape/version of a settings object and upgrades older versions. */
function migrateSettingsObject(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Invalid settings data');
    const v = Number(obj.version);
    if (!Number.isInteger(v) || v < 1) throw new Error('Unknown format');
    if (v > SETTINGS_FORMAT_VERSION) throw new Error('Settings were saved by a newer version of the site');
    // v1 is the current format. Future versions: add `if (v === 1) { ...; obj.version = 2; }` steps here.
    return obj;
}

/** Loads the localization store without opening the tools UI. */
let localizationStorePromise = null;
function ensureLocalizationStore() {
    if (window.LocalizationStore) return Promise.resolve(window.LocalizationStore);
    if (localizationStorePromise) return localizationStorePromise;
    const loadScript = (src) => new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.onload = () => resolve();
        script.onerror = () => { script.remove(); reject(new Error('Failed to load ' + src)); };
        document.body.appendChild(script);
    });
    localizationStorePromise = loadScript('assets/tools/lib/vpk.js')
        .then(() => loadScript('assets/tools/localization/localization.js'))
        .then(() => window.LocalizationStore)
        .catch((err) => { localizationStorePromise = null; throw err; });
    return localizationStorePromise;
}

/** Builds the full settings object from localStorage (+ localization edits). */
async function buildSettingsObject() {
    const s = loadSettings();
    const readJson = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    };
    const cartData = readJson('modCart', []);
    const assemblies = readJson('savedAssemblies', []);
    const styleIndices = readJson('styleIndexMap', {});

    const obj = {
        version: SETTINGS_FORMAT_VERSION,
        theme: s.theme || 'dark',
        gifTheme: localStorage.getItem('gifIndex') !== null
            ? GIF_CONFIG.themes[parseInt(localStorage.getItem('gifIndex'))]
            : 'ursa',
        gifIndex: localStorage.getItem('gifIndex') || '0',
        variant: s.variant || 'tonal-spot',
        contrast: s.contrast || 'standard',
        gameLang: (s.gameLang === 'default' || !s.gameLang) ? 'english' : s.gameLang,
        os: s.os || 'default',
        dotaPath: s.dotaPath || '',
        hideAnimeMods: !!s.hideAnimeMods,
        hideAdultMods: !!s.hideAdultMods,
        hideRecentBackgrounds: !!s.hideRecentBackgrounds,
        hideRecentlyAdded: !!s.hideRecentlyAdded,
        seasonalThemes: s.seasonalThemes !== false,
        compactCategoryView: !!s.compactCategoryView,
        wallpaper: s.wallpaper || null,
        exported: new Date().toISOString(),
        styles: styleIndices,
        assemblies: assemblies,
        cart: cartData,
    };

    try {
        if (!window.LocalizationStore) await ensureLocalizationStore();
        if (window.LocalizationStore) {
            const localization = await window.LocalizationStore.exportAll();
            if (localization.length) obj.localization = localization;
        }
    } catch (err) {
        console.error('Failed to export localization edits:', err);
    }
    return obj;
}

async function applySettingsObject(rawObj, opts = {}) {
    const obj = migrateSettingsObject(rawObj);

    if (obj.cart) localStorage.setItem('modCart', JSON.stringify(obj.cart));
    if (obj.styles) {
        localStorage.setItem('styleIndexMap', JSON.stringify(obj.styles));
        Object.keys(styleIndexMap).forEach(k => delete styleIndexMap[k]);
        Object.assign(styleIndexMap, obj.styles);
    }
    if (obj.assemblies) localStorage.setItem('savedAssemblies', JSON.stringify(obj.assemblies));
    if (Array.isArray(obj.localization) && obj.localization.length && !window.LocalizationStore) {
        await ensureLocalizationStore();
    }
    if (Array.isArray(obj.localization) && window.LocalizationStore) {
        await window.LocalizationStore.importAll(obj.localization);
    }

    const patch = {};
    if (obj.theme) patch.theme = obj.theme;
    if (obj.gifIndex !== undefined) {
        localStorage.setItem('gifIndex', String(obj.gifIndex));
        const idx = parseInt(obj.gifIndex);
        try {
            if (GIF_CONFIG.gifs[idx]) localStorage.setItem('gifSrc', GIF_CONFIG.gifs[idx]);
        } catch (e) { }
        document.documentElement.classList.add('no-transition');
        document.documentElement.setAttribute('data-gif-theme', GIF_CONFIG.themes[idx] || 'ursa');
        const gifEl = document.getElementById('clickable-gif');
        if (gifEl) gifEl.src = GIF_CONFIG.gifs[idx] || GIF_CONFIG.gifs[0];
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                document.documentElement.classList.remove('no-transition');
            });
        });
    }
    patch.variant = obj.variant || 'tonal-spot';
    patch.contrast = obj.contrast || 'standard';
    if (obj.gameLang) patch.gameLang = obj.gameLang;
    if (!opts.cloud) {
        if (obj.os) patch.os = obj.os;
        if (obj.dotaPath !== undefined) patch.dotaPath = obj.dotaPath;
    }
    patch.hideAnimeMods = !!obj.hideAnimeMods;
    patch.hideAdultMods = !!obj.hideAdultMods;
    patch.hideRecentBackgrounds = !!obj.hideRecentBackgrounds;
    patch.hideRecentlyAdded = !!obj.hideRecentlyAdded;
    patch.seasonalThemes = obj.seasonalThemes !== false;
    const compactChanged = obj.compactCategoryView !== undefined &&
        !!obj.compactCategoryView !== !!loadSettings().compactCategoryView;
    if (obj.compactCategoryView !== undefined) patch.compactCategoryView = !!obj.compactCategoryView;
    if (obj.wallpaper) patch.wallpaper = obj.wallpaper;
    else if (opts.cloud && 'wallpaper' in obj) patch.wallpaper = null;
    saveSettings(patch);
    applySettings(loadSettings());
    setupRecentlyAdded();
    if (window.setSeasonalThemes) window.setSeasonalThemes(patch.seasonalThemes);
    if (compactChanged && typeof applyCompactView === 'function') applyCompactView();

    if (typeof loadCart === 'function') {
        loadCart();
        updateCartBadge();
        renderCartItems();
        updateCartButtons();
    }
    if (typeof loadAssemblies === 'function') {
        loadAssemblies();
        renderAssembliesList();
    }
    if (state.currentCategory && typeof renderMods === 'function') {
        try { renderMods(state.currentCategory); } catch (e) { }
    }
}

window.D2PFXSettings = {
    FORMAT_VERSION: SETTINGS_FORMAT_VERSION,
    build: buildSettingsObject,
    apply: applySettingsObject,
    migrate: migrateSettingsObject,
};

async function exportSettings() {
    const obj = await buildSettingsObject();

    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'd2pfx-settings.txt';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Settings exported as <span style="color: var(--md-sys-color-primary); font-weight: 600;">d2pfx-settings.txt</span>');
}

function importSettings(file) {
    const reader = new FileReader();
    reader.onload = async e => {
        try {
            const obj = JSON.parse(e.target.result);
            await applySettingsObject(obj);
            showToast('Settings imported from <span style="color: var(--md-sys-color-primary); font-weight: 600;">d2pfx-settings.txt</span>');
        } catch (err) {
            showToast('Import error: invalid <span style="color: var(--md-sys-color-primary); font-weight: 600;">d2pfx-settings.txt</span>');
            console.error(err);
        }
    };
    reader.readAsText(file);
}

function setupWelcomeModal() {
    const settings = loadSettings();
    const os = settings.os || 'default';

    if (os === 'default') {
        const overlay = document.getElementById('welcomeOverlay');
        const modal = document.getElementById('welcomeModal');
        const osBtns = document.querySelectorAll('#welcomeOsPicker .settings-os-btn');
        const langSelect = document.getElementById('welcomeLangSelect');
        const pathInput = document.getElementById('welcomePathInput');
        const pathExample = document.getElementById('welcomePathExample');
        const saveBtn = document.getElementById('welcomeSaveBtn');

        let selectedOs = 'windows';

        const pathExamples = {
            windows: "C:\\Program Files (x86)\\Steam\\steamapps\\common\\dota 2 beta",
            linux: "~/.steam/steam/steamapps/common/dota 2 beta",
            macos: "~/Library/Application Support/Steam/steamapps/common/dota 2 beta"
        };

        osBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                osBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectedOs = btn.dataset.os;

                if (pathExamples[selectedOs]) {
                    pathInput.placeholder = pathExamples[selectedOs];
                    pathExample.textContent = pathExamples[selectedOs];
                }

                vibrate(10);
            });
        });

        saveBtn.addEventListener('click', () => {
            const selectedLang = langSelect.value;
            const dotaPath = pathInput.value.trim();
            saveSettings({
                os: selectedOs,
                gameLang: selectedLang,
                dotaPath: dotaPath
            });

            applySettings(loadSettings());

            overlay.classList.remove('active');
            modal.classList.remove('active');
            closeModal();
            vibrate(10);
        });

        setTimeout(() => {
            overlay.classList.add('active');
            modal.classList.add('active');
            openModal();
        }, 300);
    }
}

function applyCompactView() {
    const html = document.documentElement;
    html.classList.add('no-transition');

    const isCompact = !!loadSettings().compactCategoryView;
    document.body.classList.toggle('compact-category-view', isCompact);

    if (typeof renderCategories === 'function') {
        renderCategories();
    }

    state.carouselPosition = 0;
    const t = getActiveTrack();
    if (t) t.style.transform = 'translateX(0)';
    applyCarouselState(1);
    updateCarouselButtons();

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            html.classList.remove('no-transition');
        });
    });
}

function setupSettingsModal() {
    const btn = document.getElementById('settingsButton');
    const overlay = document.getElementById('settingsOverlay');
    const modal = document.getElementById('settingsModal');
    const closeBtn = document.getElementById('closeSettingsModal');

    if (!modal || !overlay) return;

    applySettings(loadSettings());

    const stTabs = Array.from(modal.querySelectorAll('.st-tab'));
    const stPanels = Array.from(modal.querySelectorAll('.st-panel'));
    const stScroll = modal.querySelector('.st-scroll');
    const wpRange = document.getElementById('wpShapes');
    const wpVal = document.getElementById('wpShapesVal');

    function selectSettingsTab(id, { focus = false } = {}) {
        if (!stTabs.some(t => t.dataset.stTab === id)) id = stTabs[0]?.dataset.stTab;
        stTabs.forEach(t => {
            const on = t.dataset.stTab === id;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', String(on));
            t.tabIndex = on ? 0 : -1;
            if (on && focus) t.focus();
        });
        stPanels.forEach(p => p.classList.toggle('active', p.dataset.stPanel === id));
        if (stScroll) stScroll.scrollTop = 0;
        try { localStorage.setItem('settingsTab', id); } catch (e) { }
    }

    stTabs.forEach((tab, i) => {
        tab.addEventListener('click', () => {
            selectSettingsTab(tab.dataset.stTab);
            vibrate(10);
        });
        tab.addEventListener('keydown', (e) => {
            const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
            if (!keys.includes(e.key)) return;
            e.preventDefault();
            let next = i;
            if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % stTabs.length;
            else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + stTabs.length) % stTabs.length;
            else if (e.key === 'Home') next = 0;
            else next = stTabs.length - 1;
            selectSettingsTab(stTabs[next].dataset.stTab, { focus: true });
        });
    });

    function syncWpRange() {
        if (!wpRange) return;
        const min = parseFloat(wpRange.min) || 0;
        const max = parseFloat(wpRange.max) || 100;
        const pct = ((parseFloat(wpRange.value) - min) / (max - min)) * 100;
        wpRange.style.setProperty('--st-pct', `${Math.min(100, Math.max(0, pct))}%`);
    }

    wpRange?.addEventListener('input', syncWpRange);
    if (wpVal) {
        new MutationObserver(syncWpRange).observe(wpVal, { childList: true, characterData: true, subtree: true });
    }

    let savedTab = null;
    try { savedTab = localStorage.getItem('settingsTab'); } catch (e) { }
    if (savedTab) selectSettingsTab(savedTab);
    syncWpRange();

    function openSettings() {
        applySettings(loadSettings());
        overlay.classList.add('active');
        modal.classList.add('active');
        openModal();
        if (stScroll) stScroll.scrollTop = 0;
        requestAnimationFrame(syncWpRange);
        vibrate(10);
    }

    function closeSettings() {
        overlay.classList.remove('active');
        modal.classList.remove('active');
        closeModal();
    }

    btn?.addEventListener('click', openSettings);
    closeBtn?.addEventListener('click', closeSettings);
    overlay?.addEventListener('click', closeSettings);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('active')) {
            closeSettings();
        }
    });

    document.querySelectorAll('.st-opt[data-theme]').forEach(b => {
        b.addEventListener('click', () => {
            saveSettings({ theme: b.dataset.theme });
            applySettings(loadSettings());
            vibrate(10);
        });
    });

    document.querySelectorAll('.settings-os-btn, .st-opt[data-os]').forEach(b => {
        b.addEventListener('click', () => {
            saveSettings({ os: b.dataset.os });
            applySettings(loadSettings());
            vibrate(10);
        });
    });

    document.querySelectorAll('.st-opt[data-variant]').forEach(b => {
        b.addEventListener('click', () => {
            saveSettings({ variant: b.dataset.variant });
            applySettings(loadSettings());
            vibrate(10);
        });
    });

    document.querySelectorAll('.st-opt[data-contrast]').forEach(b => {
        b.addEventListener('click', () => {
            saveSettings({ contrast: b.dataset.contrast });
            applySettings(loadSettings());
            vibrate(10);
        });
    });

    document.getElementById('gameLangSelect')?.addEventListener('change', e => {
        saveSettings({ gameLang: e.target.value });
        vibrate(10);
    });

    const pathInput = document.getElementById('dotaPathInput');
    if (pathInput) {
        pathInput.addEventListener('input', () => {
            const val = pathInput.value.trim();
            saveSettings({ dotaPath: val });
        });
        pathInput.addEventListener('blur', () => {
            const val = pathInput.value.trim();
            if (!val) {
                pathInput.value = '';
                saveSettings({ dotaPath: '' });
            }
        });
    }

    document.getElementById('exportSettingsBtn')?.addEventListener('click', exportSettings);

    document.getElementById('importSettingsBtn')?.addEventListener('click', () => {
        document.getElementById('importSettingsFile').click();
    });

    document.getElementById('importSettingsFile')?.addEventListener('change', e => {
        const file = e.target.files[0];
        if (!file) return;
        const sniffer = new FileReader();
        sniffer.onload = ev => {
            const head = ev.target.result.trimStart();
            if (head.startsWith('{')) {
                importSettings(file);
            } else {
                importModsTxt(file);
            }
            e.target.value = '';
        };
        sniffer.readAsText(file);
    });

    document.getElementById('hideAnimeMods')?.addEventListener('change', function () {
        saveSettings({ hideAnimeMods: this.checked });
        if (state.currentCategory) renderMods(state.currentCategory);
        vibrate(10);
    });

    document.getElementById('showRecentlyAdded')?.addEventListener('change', function () {
        saveSettings({ hideRecentlyAdded: !this.checked });
        setupRecentlyAdded();
        vibrate(10);
    });

    document.getElementById('hideRecentBackgrounds')?.addEventListener('change', function () {
        saveSettings({ hideRecentBackgrounds: this.checked });
        setupRecentlyAdded();
        vibrate(10);
    });

    document.getElementById('hideAdultMods')?.addEventListener('change', function () {
        saveSettings({ hideAdultMods: this.checked });
        if (state.currentCategory) renderMods(state.currentCategory);
        vibrate(10);
    });

    document.getElementById('seasonalThemes')?.addEventListener('change', function () {
        saveSettings({ seasonalThemes: this.checked });
        if (window.setSeasonalThemes) window.setSeasonalThemes(this.checked);
        vibrate(10);
    });

    document.getElementById('compactCategoryView')?.addEventListener('change', function () {
        saveSettings({ compactCategoryView: this.checked });
        applyCompactView();
        vibrate(10);
    });

    document.getElementById('showAccountNick')?.addEventListener('change', function () {
        saveSettings({ showAccountNick: this.checked });
        applySettings(loadSettings());
        vibrate(10);
    });

    document.getElementById('hideAccountButton')?.addEventListener('change', function () {
        saveSettings({ hideAccountButton: this.checked });
        applySettings(loadSettings());
        vibrate(10);
    });
}

/* GitHub stars */
(function setupGithubStarButton() {
    const REPO = 'h6rd/Dota2PornFxWeb';
    const CACHE_KEY = 'ghStarCount';
    const CACHE_TIME_KEY = 'ghStarCountTime';
    const CACHE_TTL = 60 * 60 * 1000;

    const init = () => {
        const countEl = document.getElementById('ghStarCountNum');
        const chip = countEl?.closest('.gh-star-count');
        if (!countEl) return;

        const formatCount = (n) => {
            if (!Number.isFinite(n) || n < 0) return null;
            if (n >= 1000) {
                const k = n / 1000;
                return (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)) + 'k';
            }
            return String(n);
        };

        const paint = (n) => {
            const text = formatCount(n);
            if (!text) return false;
            countEl.textContent = text;
            chip?.classList.remove('is-empty');
            return true;
        };

        let cached = null;
        try {
            const raw = localStorage.getItem(CACHE_KEY);
            if (raw !== null) {
                const n = parseInt(raw, 10);
                if (Number.isFinite(n)) {
                    cached = n;
                    requestAnimationFrame(() => paint(n));
                }
            }
        } catch (_) { }

        const cacheTime = parseInt(localStorage.getItem(CACHE_TIME_KEY) || '0', 10);
        if (cached !== null && Date.now() - cacheTime < CACHE_TTL) return;

        const getJson = (url, ms) => {
            const c = new AbortController();
            const timer = setTimeout(() => c.abort(), ms);
            return fetch(url, {
                signal: c.signal,
                headers: { 'Accept': 'application/vnd.github+json' },
                cache: 'no-store'
            })
                .then(r => {
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    return r.json();
                })
                .finally(() => clearTimeout(timer));
        };

        const apiPath = `https://api.github.com/repos/${REPO}`;
        const sources = [
            { name: 'direct', url: apiPath, ms: 5000 },
            { name: 'allorigins', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(apiPath)}`, ms: 8000 },
            { name: 'corsproxy', url: `https://corsproxy.io/?${encodeURIComponent(apiPath)}`, ms: 8000 },
        ];

        const attempt = (i) => {
            if (i >= sources.length) {
                console.warn('[gh-stars] all sources failed; leaving chip hidden.');
                return;
            }
            const s = sources[i];
            getJson(s.url, s.ms)
                .then(d => {
                    const n = d && d.stargazers_count;
                    if (typeof n !== 'number' || n < 0) throw new Error('bad payload');
                    paint(n);
                    try {
                        localStorage.setItem(CACHE_KEY, String(n));
                        localStorage.setItem(CACHE_TIME_KEY, String(Date.now()));
                    } catch (_) { }
                    console.info(`[gh-stars] loaded from ${s.name}: ${n}`);
                })
                .catch(err => {
                    console.warn(`[gh-stars] ${s.name} failed:`, err.message);
                    attempt(i + 1);
                });
        };
        attempt(0);
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
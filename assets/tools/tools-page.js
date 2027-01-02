(function () {
  'use strict';

  const BASE = 'assets/tools/';
  const CDN_FFLATE = 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js';
  const CDN_OPENTYPE = 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.min.js';
  const DEFAULT_TOOL = 'wallpaper';

  const TOOLS = {
    wallpaper: {
      title: 'Wallpaper Creator',
      panel: 'wallpaperModal',
      tab: 'tab-wallpaper',
      css: [BASE + 'wallpaper/wallpaper.css'],
      libs: [BASE + 'wallpaper/mediabunny.min.js', BASE + 'lib/vpk.js'],
      js: BASE + 'wallpaper/wallpaper.js',
      open: 'openWallpaperModal',
      pause: 'pauseWallpaperTool'
    },
    cursors: {
      title: 'Cursor Creator',
      panel: 'cursorModal',
      tab: 'tab-cursors',
      css: [BASE + 'cursors/cursors.css'],
      libs: [CDN_FFLATE],
      js: BASE + 'cursors/cursors.js',
      open: 'openCursorModal'
    },
    localization: {
      title: 'Localization Editor',
      panel: 'localeModal',
      tab: 'tab-localization',
      css: [BASE + 'localization/localization.css'],
      libs: [BASE + 'lib/vpk.js'],
      js: BASE + 'localization/localization.js',
      open: 'openLocalizationModal'
    },
    fonts: {
      title: 'Font Changer',
      panel: 'fontModal',
      tab: 'tab-fonts',
      css: [BASE + 'fonts/fonts.css'],
      libs: [CDN_FFLATE, CDN_OPENTYPE],
      js: BASE + 'fonts/fonts.js',
      open: 'openFontModal'
    },
    banners: {
      title: 'Banner Editor',
      panel: 'bannersModal',
      tab: 'tab-banners',
      css: [BASE + 'banners/banners.css'],
      libs: [BASE + 'lib/vpk.js', BASE + 'lib/vtex.js', BASE + 'lib/vmat.js', BASE + 'logos/logomaps.js'],
      js: BASE + 'banners/banners.js',
      open: 'openBannerModal',
      pause: 'pauseBannerTool'
    },
    logos: {
      title: 'Logo Editor',
      panel: 'logosModal',
      tab: 'tab-logos',
      css: [BASE + 'banners/banners.css', BASE + 'logos/logos.css'],
      libs: [BASE + 'lib/vpk.js', BASE + 'lib/vtex.js', BASE + 'lib/vmat.js', BASE + 'logos/logomaps.js'],
      js: BASE + 'logos/logos.js',
      open: 'openLogoModal'
    }
  };

  const TOOL_IDS = Object.keys(TOOLS);
  const scriptCache = new Map();
  const cssCache = new Map();
  const toolCache = new Map();
  const openedTools = new Set();
  const openingTools = new Map();
  const tabList = document.querySelector('.tools-tabs');
  const loader = document.getElementById('toolLoader');
  const toastRegion = document.getElementById('toolToastRegion');

  let current = null;
  let loadToken = 0;

  function loadScript(src) {
    if (scriptCache.has(src)) return scriptCache.get(src);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptCache.delete(src);
        script.remove();
        reject(new Error('Could not load ' + src));
      };
      document.body.appendChild(script);
    });
    scriptCache.set(src, promise);
    return promise;
  }

  function loadCss(href) {
    if (cssCache.has(href)) return cssCache.get(href);
    const promise = new Promise((resolve, reject) => {
      const existing = document.querySelector('link[data-tools-css="' + href + '"]');
      if (existing) { resolve(); return; }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.toolsCss = href;
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        cssCache.delete(href);
        reject(new Error('Could not load ' + href));
      };
      document.head.appendChild(link);
    });
    cssCache.set(href, promise);
    return promise;
  }

  async function ensureTool(id) {
    if (toolCache.has(id)) return toolCache.get(id);
    const config = TOOLS[id];
    const promise = (async () => {
      if (config.css.length) await Promise.all(config.css.map(loadCss));
      for (const lib of config.libs) await loadScript(lib);
      await loadScript(config.js);
      if (typeof window[config.open] !== 'function') {
        throw new Error('The tool did not finish loading.');
      }
      if (window.MD3Select && typeof window.MD3Select.enhanceAll === 'function') {
        window.MD3Select.enhanceAll();
      }
    })().catch((error) => {
      toolCache.delete(id);
      throw error;
    });
    toolCache.set(id, promise);
    return promise;
  }

  function showToast(message) {
    if (!toastRegion) return;
    const toast = document.createElement('div');
    toast.className = 'tools-toast';
    toast.textContent = window.t ? window.t(String(message), String(message)) : String(message);
    toastRegion.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }

  function setLoading(text) {
    if (!loader) return;
    loader.hidden = false;
    loader.classList.remove('is-error');
    loader.innerHTML = '';
    const indicator = document.createElement('m3e-loading-indicator');
    indicator.setAttribute('variant', 'contained');
    indicator.setAttribute('aria-label', 'Loading tool');
    const label = document.createElement('span');
    label.textContent = window.t ? window.t(text, text) : text;
    loader.append(indicator, label);
  }

  function setError(id, error) {
    if (!loader) return;
    loader.hidden = false;
    loader.classList.add('is-error');
    loader.innerHTML = '';
    const title = document.createElement('strong');
    title.textContent = (window.t ? window.t('Could not load ', 'Could not load ') : 'Could not load ') + (window.t ? window.t('tool-' + id + '-title', TOOLS[id].title) : TOOLS[id].title);
    const detail = document.createElement('span');
    detail.textContent = window.t ? window.t(String((error && error.message) || error || 'Please check your connection and try again.'), String((error && error.message) || error || 'Please check your connection and try again.')) : String((error && error.message) || error || 'Please check your connection and try again.');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'tools-retry-btn';
    retry.textContent = window.t ? window.t('Try again', 'Try again') : 'Try again';
    retry.addEventListener('click', () => {
      toolCache.delete(id);
      loadAndOpen(id, ++loadToken);
    });
    loader.append(title, detail, retry);
  }

  function hideLoader() {
    if (!loader) return;
    loader.hidden = true;
    loader.classList.remove('is-error');
  }

  function openTool(id) {
    if (openingTools.has(id)) return openingTools.get(id);
    const promise = Promise.resolve()
      .then(() => window[TOOLS[id].open]())
      .then(() => { openedTools.add(id); })
      .finally(() => { openingTools.delete(id); });
    openingTools.set(id, promise);
    return promise;
  }

  async function loadAndOpen(id, token) {
    const currentToken = token == null ? ++loadToken : token;
    setLoading('Preparing ' + TOOLS[id].title + '…');
    try {
      await ensureTool(id);
      if (currentToken !== loadToken) return;
      await openTool(id);
      if (currentToken !== loadToken) return;
      hideLoader();
    } catch (error) {
      console.error(error);
      if (currentToken === loadToken) setError(id, error);
    }
  }

  function panel(id) {
    return document.getElementById(TOOLS[id].panel);
  }

  function tab(id) {
    return document.getElementById(TOOLS[id].tab);
  }

  function selectTool(id, options) {
    const opts = options || {};
    if (!TOOLS[id]) id = DEFAULT_TOOL;
    selectTabVisuals(id);
    if (id === current) {
      if (opts.updateHash !== false && location.hash !== '#' + id) {
        history.replaceState(null, '', '#' + id);
      }
      if (opts.focus) tab(id)?.focus();
      return;
    }
    if (opts.updateHash !== false) {
      const hash = '#' + id;
      if (opts.replace || !current) history.replaceState(null, '', hash);
      else if (location.hash !== hash) history.pushState(null, '', hash);
    }

    const previous = current;
    if (previous) {
      const previousPanel = panel(previous);
      const previousConfig = TOOLS[previous];
      if (previousPanel) {
        previousPanel.hidden = true;
        previousPanel.classList.remove('is-active');
        previousPanel.setAttribute('aria-hidden', 'true');
      }
      if (previousConfig.pause && typeof window[previousConfig.pause] === 'function') {
        try { window[previousConfig.pause](); } catch (error) { console.warn(error); }
      }
    } else {
      TOOL_IDS.forEach((otherId) => {
        if (otherId === id) return;
        const otherPanel = panel(otherId);
        if (!otherPanel) return;
        otherPanel.hidden = true;
        otherPanel.classList.remove('is-active');
        otherPanel.setAttribute('aria-hidden', 'true');
      });
    }

    current = id;
    const nextPanel = panel(id);
    if (nextPanel) {
      nextPanel.hidden = false;
      nextPanel.classList.add('is-active');
      nextPanel.setAttribute('aria-hidden', 'false');
    }

    const nextTab = tab(id);
    if (nextTab) {
      nextTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (opts.focus) nextTab.focus();
    }

    document.title = TOOLS[id].title + ' — Dota2PornFx';

    const token = ++loadToken;
    if (openedTools.has(id)) {
      hideLoader();
      openTool(id).catch((error) => {
        console.error(error);
        showToast((window.t ? window.t('Could not reopen ', 'Could not reopen ') : 'Could not reopen ') + TOOLS[id].title + '.');
      });
    } else {
      loadAndOpen(id, token);
    }
  }

  function selectTabVisuals(id) {
    TOOL_IDS.forEach((toolId) => {
      const button = tab(toolId);
      if (!button) return;
      const selected = toolId === id;
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
      button.tabIndex = selected ? 0 : -1;
    });
  }

  function idFromHash() {
    let raw = location.hash.replace(/^#/, '');
    try { raw = decodeURIComponent(raw); } catch (_) { }
    const id = raw.trim().toLowerCase();
    return TOOLS[id] ? id : DEFAULT_TOOL;
  }

  if (tabList) {
    tabList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tool]');
      if (!button) return;
      selectTool(button.dataset.tool);
    });

    tabList.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const active = tabList.querySelector('[role="tab"][aria-selected="true"]') || tabList.querySelector('[role="tab"]');
      if (!active) return;
      const tabs = Array.from(tabList.querySelectorAll('[role="tab"]'));
      const index = tabs.indexOf(active);
      let next = index;
      if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      event.preventDefault();
      const target = tabs[next];
      if (target) {
        selectTool(target.dataset.tool, { focus: true });
      }
    });
  }


  function syncRange(input) {
    if (!input || input.type !== 'range') return;
    const min = parseFloat(input.min) || 0;
    const max = input.max === '' ? 100 : parseFloat(input.max);
    const value = parseFloat(input.value);
    const span = max - min;
    const pct = span > 0 && isFinite(value) ? Math.min(100, Math.max(0, ((value - min) / span) * 100)) : 0;
    input.style.setProperty('--tl-pct', pct + '%');
  }

  function syncAllRanges(root) {
    (root || document).querySelectorAll('input[type="range"]').forEach(syncRange);
  }

  (function initRanges() {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (desc && desc.configurable && desc.set) {
      Object.defineProperty(HTMLInputElement.prototype, 'value', {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function (v) {
          desc.set.call(this, v);
          if (this.type === 'range') syncRange(this);
        }
      });
    }
    document.addEventListener('input', (event) => syncRange(event.target), true);
    document.addEventListener('change', (event) => syncRange(event.target), true);
    new MutationObserver((records) => {
      records.forEach((record) => {
        if (record.type === 'attributes') syncRange(record.target);
        else record.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          if (node.matches && node.matches('input[type="range"]')) syncRange(node);
          else if (node.querySelectorAll) syncAllRanges(node);
        });
      });
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['min', 'max', 'value']
    });
    syncAllRanges();
  })();

  (function initTextareaFit() {
    if (window.CSS && CSS.supports && CSS.supports('field-sizing', 'content')) return;
    function fit(ta) {
      if (!ta || !ta.classList || !ta.classList.contains('lc-ta') || !ta.offsetParent) return;
      ta.style.setProperty('height', 'auto', 'important');
      const border = ta.offsetHeight - ta.clientHeight;
      ta.style.setProperty('height', ta.scrollHeight + border + 'px', 'important');
    }
    function fitAll() {
      document.querySelectorAll('textarea.lc-ta').forEach(fit);
    }
    document.addEventListener('input', (event) => fit(event.target), true);
    let queued = false;
    function queue() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; fitAll(); });
    }
    const list = document.getElementById('localeModal');
    if (list) {
      new MutationObserver(queue).observe(list, { subtree: true, childList: true });
    }
    window.addEventListener('resize', queue);
    window.addEventListener('hashchange', queue);
    window.addEventListener('popstate', queue);
    document.addEventListener('click', () => setTimeout(queue, 0), true);
  })();

  window.addEventListener('popstate', () => selectTool(idFromHash(), { updateHash: false }));
  window.addEventListener('hashchange', () => selectTool(idFromHash(), { updateHash: false }));
  document.addEventListener('i18n:change', () => {
    const activeTab = tab(current || DEFAULT_TOOL);
    const activePanel = panel(current || DEFAULT_TOOL);
    if (activeTab) activeTab.setAttribute('aria-label', window.t(`tool-${current}-title`, activeTab.getAttribute('aria-label')));
    if (activePanel) {
      const title = activePanel.querySelector('.upload-form-title, .info-modal-title');
      if (title && title.dataset.translate) title.textContent = window.t(title.dataset.translate, title.textContent);
    }
  });

  window.showToast = showToast;
  window.ToolsPage = {
    open: (id, options) => selectTool(id, options),
    refresh: () => {
      const id = current || idFromHash();
      toolCache.delete(id);
      openedTools.delete(id);
      loadAndOpen(id);
    }
  };

  selectTool(idFromHash(), { replace: true, updateHash: true });
})();

let cart = [];
const MAX_CART_ITEMS = 150;

function getCartLimitInfo() {
    const settings = (() => {
        try { return JSON.parse(localStorage.getItem('d2pfx_settings') || '{}'); } catch { return {}; }
    })();
    
    if ((settings.os || 'default') !== 'macos') {
        return { limit: MAX_CART_ITEMS, countable: () => true };
    }
    
    const lang = (settings.gameLang === 'default' || !settings.gameLang) ? 'english' : settings.gameLang;
    
    return {
        limit: lang === 'english' ? 96 : 95,
        countable: item => item.categoryId !== 'fonts' && item.categoryId !== 'cursors'
    };
}

let savedAssemblies = [];
const MAX_ASSEMBLIES = 10;

const cartUI = {
    dirty: true,
    renderedSig: null,
    visibleVideos: new Set(),
    scrollTimer: 0,
    asmDirty: true,
    renderToken: 0,
    raf: 0,
    asmRaf: 0,
    btnRaf: 0,
    io: null,
    lastFocus: null,
    els: null
};

const CART_FIRST_CHUNK = 24;
const CART_CHUNK = 24;

function getCartEls() {
    if (cartUI.els) return cartUI.els;
    const modal = document.getElementById('cartModal');
    if (!modal) return null;
    cartUI.els = {
        modal,
        overlay: document.getElementById('cartOverlay'),
        items: document.getElementById('cartItems'),
        empty: document.getElementById('cartEmpty'),
        actions: document.getElementById('cartActions'),
        count: document.getElementById('cartCount'),
        asmList: document.getElementById('assembliesList'),
        logPanel: document.getElementById('packLogPanel')
    };
    return cartUI.els;
}

function cartSignature() {
    return cart.map(i => i.id).join('\n');
}

function ensureCartRendered() {
    if (cartUI.dirty || cartUI.renderedSig !== cartSignature()) renderCartItemsNow();
}

function isCartOpen() {
    const els = getCartEls();
    return !!els && els.modal.classList.contains('active');
}

function openModal() {
    document.body.classList.add('modal-open');
}

function closeModal() {
    document.body.classList.remove('modal-open');
}

function applyCartLimit() {
    const { limit, countable } = getCartLimitInfo();
    let kept = 0;
    let removed = 0;
    const trimmed = cart.filter(item => {
        if (!countable(item)) return true;
        if (kept < limit) { kept++; return true; }
        removed++;
        return false;
    });

    if (removed > 0) {
        cart = trimmed;
        saveCart();
        updateCartButtons();
        renderCartItems();
        renderAssembliesList();
        showToast(`Cart trimmed to ${limit} mods: ${removed} removed`);
    }
    updateCartBadge();
    return removed;
}

function findBaseModForItem(item) {
    const categoryData = modsData[item.categoryId];
    const match = m =>
        m.name === item.name ||
        (m.styles && m.styles.length > 1 &&
            m.styles.some(s => m.name + ' ' + s.label.replace('Style ', '') === item.name));

    if (categoryData?.groups && Array.isArray(categoryData.groups)) {
        const group = categoryData.groups.find(g => g.id === item.groupId);
        return group ? (group.mods.find(match) || null) : null;
    }
    return Array.isArray(categoryData) ? (categoryData.find(match) || null) : null;
}

function cartNameHtml(item) {
    const safe = escapeHtml(item.name);
    const isHeroCategory = ['heroes', 'hero-sounds', 'hero-items', 'herofx'].includes(item.categoryId);
    return isHeroCategory && typeof highlightHeroNames === 'function' ? highlightHeroNames(safe) : safe;
}

function cartPreviewSrc(categoryId, preview) {
    if (!preview) return '';
    if (/^https?:\/\//i.test(preview)) return preview;
    const path = `${categoryId}/${preview}`;
    if (typeof resolvePreviewUrl === 'function') return resolvePreviewUrl(path);
    const base = (typeof PREVIEWS_BASE !== 'undefined')
        ? PREVIEWS_BASE
        : ((location.hostname.endsWith('github.io') || new URLSearchParams(location.search).get('previews') === 'cdn')
            ? 'https://cdn.jsdelivr.net/gh/h6rd/Dota2PornFxWeb@mirror/assets/previews'
            : 'assets/previews');
    return `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

function cartPreviewHtml(item) {
    const { preview } = resolveItemFiles(item);
    if (!preview) {
        return `<div class="cart-item-image cart-item-image--empty" aria-hidden="true"><span class="material-symbols-rounded">image</span></div>`;
    }
    const src = cartPreviewSrc(item.categoryId, preview);
    if (preview.endsWith('.mp4')) {
        return `<video class="cart-item-image" data-src="${escapeHtml(src)}" muted loop playsinline preload="none" width="64" height="64" aria-hidden="true"></video>`;
    }
    return `<img class="cart-item-image" src="${escapeHtml(src)}" alt="" width="64" height="64" loading="lazy" decoding="async">`;
}

function buildCartItemEl(item, categoryNameById) {
    const el = document.createElement('div');
    el.className = 'cart-item';
    el.setAttribute('role', 'listitem');
    el.dataset.id = item.id;

    const categoryName = categoryNameById.get(item.categoryId) || item.categoryId;
    const mod = findBaseModForItem(item);
    const hasStyles = !!(mod && mod.styles && mod.styles.length > 1);
    const activeStyleIndex = hasStyles
        ? Math.max(0, mod.styles.findIndex(s => mod.name + ' ' + s.label.replace('Style ', '') === item.name))
        : 0;

    const styleSwitcherHtml = hasStyles ? `
        <div class="cart-style-circles" role="group" aria-label="Style">
            ${mod.styles.map((s, i) => `<span class="style-circle${i === activeStyleIndex ? ' active' : ''}" role="button" tabindex="0" data-style-index="${i}" style="background:${escapeHtml(s.color)}" title="${escapeHtml(s.label)}" aria-label="${escapeHtml(s.label)}"></span>`).join('')}
        </div>` : '';

    el.innerHTML = `
        ${cartPreviewHtml(item)}
        <div class="cart-item-info">
            <h3 class="cart-item-name">${cartNameHtml(item)}</h3>
            <div class="cart-item-meta">
                <span class="cart-item-category">${escapeHtml(categoryName)}</span>
                ${styleSwitcherHtml}
            </div>
        </div>
        <button class="cart-item-remove" type="button" data-id="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">
            <span class="material-symbols-rounded">close</span>
        </button>`;
    return el;
}

function syncCartMeta() {
    const els = getCartEls();
    if (!els) return;
    const n = cart.length;

    els.empty.hidden = n !== 0;
    els.items.hidden = n === 0;
    els.actions.classList.toggle('hidden', n === 0);

    const saveBtn = document.getElementById('saveAssemblyBtn');
    if (saveBtn) {
        const dup = findDuplicateAssembly();
        saveBtn.setAttribute('aria-disabled', dup ? 'true' : 'false');
        saveBtn.title = dup ? `Already saved as "${dup.name}"` : '';
    }

    if (els.count) {
        const { limit, countable } = getCartLimitInfo();
        const counted = cart.filter(countable).length;
        els.count.textContent = n ? `${counted} / ${limit}` : '';
        els.count.classList.toggle('is-full', n > 0 && counted >= limit);
        els.count.hidden = n === 0;
    }
}

function getCartVideoObserver() {
    const els = getCartEls();
    if (cartUI.io || !els || !('IntersectionObserver' in window)) return cartUI.io;
    cartUI.io = new IntersectionObserver(entries => {
        for (const entry of entries) {
            const video = entry.target;
            if (entry.isIntersecting) {
                cartUI.visibleVideos.add(video);
                if (!video.getAttribute('src') && video.dataset.src) video.src = video.dataset.src;
                if (!els.items.classList.contains('is-scrolling')) playCartVideo(video);
            } else {
                cartUI.visibleVideos.delete(video);
                video.pause();
            }
        }
    }, { root: els.items, rootMargin: '120px 0px' });
    return cartUI.io;
}

function playCartVideo(video) {
    const p = video.play();
    if (p && p.catch) p.catch(() => { });
}

function observeCartVideos() {
    const els = getCartEls();
    if (!els) return;
    const io = getCartVideoObserver();
    if (io) io.disconnect();
    cartUI.visibleVideos.clear();
    els.items.querySelectorAll('video.cart-item-image').forEach(v => {
        if (io) io.observe(v);
        else {
            if (!v.getAttribute('src')) v.src = v.dataset.src;
            v.play().catch(() => { });
        }
    });
}

function pauseCartVideos() {
    const els = getCartEls();
    if (cartUI.io) cartUI.io.disconnect();
    cartUI.visibleVideos.clear();
    if (els) els.items.querySelectorAll('video').forEach(v => v.pause());
}

function renderCartItemsNow() {
    const els = getCartEls();
    if (!els) return;

    cartUI.dirty = false;
    cartUI.renderedSig = cartSignature();
    const token = ++cartUI.renderToken;
    syncCartMeta();

    if (cart.length === 0) {
        els.items.replaceChildren();
        return;
    }

    const categoryNameById = new Map(
        (typeof categories !== 'undefined' ? categories : [])
            .map(c => [c.id, translations[c.key] || c.id])
    );

    const first = document.createDocumentFragment();
    const firstEnd = Math.min(CART_FIRST_CHUNK, cart.length);
    for (let i = 0; i < firstEnd; i++) first.appendChild(buildCartItemEl(cart[i], categoryNameById));
    els.items.replaceChildren(first);

    if (cart.length <= firstEnd) return;

    let i = firstEnd;
    const step = () => {
        if (token !== cartUI.renderToken) return;
        const frag = document.createDocumentFragment();
        const end = Math.min(i + CART_CHUNK, cart.length);
        for (; i < end; i++) frag.appendChild(buildCartItemEl(cart[i], categoryNameById));
        els.items.appendChild(frag);
        if (isCartOpen()) observeCartVideos();
        if (i < cart.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

function renderCartItems() {
    cartUI.dirty = true;
    if (!isCartOpen() || cartUI.raf) return;
    cartUI.raf = requestAnimationFrame(() => {
        cartUI.raf = 0;
        if (cartUI.dirty) {
            renderCartItemsNow();
            observeCartVideos();
        }
    });
}

function handleCartStyleSwitch(circle) {
    const row = circle.closest('.cart-item');
    if (!row) return;
    const cartIdx = cart.findIndex(i => i.id === row.dataset.id);
    if (cartIdx === -1) return;

    const item = cart[cartIdx];
    const mod = findBaseModForItem(item);
    const idx = +circle.dataset.styleIndex;
    if (!mod || !mod.styles || !mod.styles[idx]) return;

    const style = mod.styles[idx];
    const newName = mod.name + ' ' + style.label.replace('Style ', '');
    const newId = item.groupId
        ? `${item.categoryId}-${item.groupId}-${newName}`
        : `${item.categoryId}-${newName}`;

    const inSync = !cartUI.dirty && cartUI.renderedSig === cartSignature();
    saveStyleIndex(mod.name, idx);
    cart[cartIdx] = { ...item, id: newId, name: newName, file: style.file, preview: style.preview };
    if (inSync) cartUI.renderedSig = cartSignature();
    saveCart();

    const updated = cart[cartIdx];
    row.dataset.id = newId;
    row.querySelector('.cart-item-remove').dataset.id = newId;
    row.querySelector('.cart-item-name').innerHTML = cartNameHtml(updated);

    const oldMedia = row.querySelector('.cart-item-image');
    const tpl = document.createElement('template');
    tpl.innerHTML = cartPreviewHtml(updated).trim();
    const newMedia = tpl.content.firstElementChild;
    if (oldMedia && newMedia) {
        if (cartUI.io && oldMedia.tagName === 'VIDEO') cartUI.io.unobserve(oldMedia);
        oldMedia.replaceWith(newMedia);
        if (newMedia.tagName === 'VIDEO') {
            const io = getCartVideoObserver();
            if (io) io.observe(newMedia);
        }
    }

    row.querySelectorAll('.style-circle').forEach(c => {
        c.classList.toggle('active', +c.dataset.styleIndex === idx);
    });

    document.querySelectorAll(`.card[data-mod-name="${CSS.escape(mod.name)}"]`).forEach(card => {
        const media = card.querySelector('.card-media img, .card-media video');
        if (media) media.src = cartPreviewSrc(item.categoryId, style.preview);

        const btn = card.querySelector('.add-to-cart-btn');
        if (btn) {
            btn.setAttribute('data-mod', JSON.stringify({
                name: newName,
                file: style.file,
                preview: style.preview
            }));
        }
        card.querySelectorAll('.style-circle').forEach(c => {
            c.classList.toggle('active', +c.dataset.styleIndex === idx);
        });
        const badge = card.querySelector('.dl-count');
        if (badge) badge.dataset.stat = modStatKey(item.categoryId, item.groupId, mod, idx);
    });
    if (typeof refreshDownloadBadges === 'function') refreshDownloadBadges();

    updateCartButtons();
    renderAssembliesList();
}

function animateRemoveCartItem(el, done) {
    el.style.pointerEvents = 'none';
    if (!el.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.remove();
        done();
        return;
    }
    const cs = getComputedStyle(el);
    const gap = parseFloat(getComputedStyle(el.parentElement).rowGap) || 0;
    const anim = el.animate([
        {
            opacity: 1, transform: 'translateX(0)',
            height: el.offsetHeight + 'px',
            paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginBottom: '0px'
        },
        {
            opacity: 0, transform: 'translateX(16px)',
            height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: `-${gap}px`
        }
    ], { duration: 220, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    el.style.overflow = 'hidden';
    anim.onfinish = () => { el.remove(); done(); };
    anim.oncancel = () => { el.remove(); done(); };
}

function removeFromCart(itemId) {
    const item = cart.find(i => i.id === itemId);
    const itemName = item ? item.name : '';

    const els = getCartEls();
    const row = isCartOpen() && els
        ? els.items.querySelector(`.cart-item[data-id="${CSS.escape(itemId)}"]`)
        : null;
    const inSync = !!row && !cartUI.dirty && cartUI.renderedSig === cartSignature();

    cart = cart.filter(i => i.id !== itemId);
    if (inSync) cartUI.renderedSig = cartSignature();
    saveCart();
    updateCartBadge();
    updateCartButtons();
    renderAssembliesList();

    if (row) {
        animateRemoveCartItem(row, () => { if (cart.length === 0) renderCartItemsNow(); });
    } else {
        renderCartItems();
    }

    if (itemName) {
        showToast(`Removed <span style="color: var(--md-sys-color-primary)">${escapeHtml(itemName)}</span>`);
    } else {
        showToast('Removed from cart');
    }

    if ('vibrate' in navigator) navigator.vibrate(10);
}

function updateCartButtonsNow() {
    const cartIds = new Set(cart.map(item => item.id));
    const addLabel = (typeof translations !== 'undefined' && translations['addToCart']) || 'Add to cart';

    document.querySelectorAll('.add-to-cart-btn').forEach(btn => {
        const raw = btn.getAttribute('data-mod');
        if (btn._modRaw !== raw) {
            btn._modRaw = raw;
            try { btn._modData = JSON.parse(raw); } catch { btn._modData = null; }
        }
        const modData = btn._modData;
        if (!modData) return;

        const category = btn.getAttribute('data-category');
        const groupId = btn.closest('.card')?.getAttribute('data-group-id');
        const id = groupId ? `${category}-${groupId}-${modData.name}` : `${category}-${modData.name}`;
        const inCart = cartIds.has(id);

        const stateKey = `${inCart}|${addLabel}`;
        if (btn._cartState === stateKey) return;
        btn._cartState = stateKey;

        const icon = btn.querySelector('.material-symbols-rounded');
        const text = btn.querySelector('.add-to-cart-text');
        if (!icon || !text) return;

        btn.classList.remove('just-added');
        if (inCart) {
            btn.classList.add('in-cart');
            icon.textContent = 'check_circle';
            text.textContent = 'Added';
            btn.style.opacity = '1';
            btn.style.transform = 'scale(1)';
            btn.onmouseenter = () => { icon.textContent = 'delete'; text.textContent = 'Remove'; };
            btn.onmouseleave = () => { icon.textContent = 'check_circle'; text.textContent = 'Added'; };
        } else {
            btn.classList.remove('in-cart');
            icon.textContent = 'add';
            text.textContent = addLabel;
            btn.style.opacity = '';
            btn.style.transform = '';
            btn.onmouseenter = null;
            btn.onmouseleave = null;
        }
    });
}

function updateCartButtons() {
    if (cartUI.btnRaf) return;
    cartUI.btnRaf = requestAnimationFrame(() => {
        cartUI.btnRaf = 0;
        updateCartButtonsNow();
    });
}

function clearCart() {
    cart = [];
    saveCart();
    updateCartBadge();
    renderCartItems();
    renderAssembliesList();
    updateCartButtons();
    showToast('Cart cleared');
}

function updateCartBadge() {
    if (cartUI.renderedSig !== cartSignature()) renderCartItems();

    const badge = document.getElementById('cartBadge');
    const mobileBadge = document.getElementById('mobileCartBadge');
    const count = cart.length;

    if (badge) {
        const text = String(count);
        if (badge.textContent !== text) badge.textContent = text;
        badge.style.display = count > 0 ? 'flex' : 'none';
    }

    if (mobileBadge) {
        const text = String(count);
        if (mobileBadge.textContent !== text) mobileBadge.textContent = text;
        mobileBadge.classList.toggle('show', count > 0);
    }

    syncCartMeta();
}

function showToast(message) {
    document.querySelectorAll('.toast').forEach(t => t.remove());

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function renderAssembliesNow() {
    const container = document.getElementById('assembliesList');
    if (!container) return;
    cartUI.asmDirty = false;

    const panel = document.getElementById('assembliesPanel');
    if (panel) panel.classList.toggle('is-empty', savedAssemblies.length === 0);

    const countEl = document.getElementById('assembliesCount');
    if (countEl) countEl.textContent = savedAssemblies.length ? `${savedAssemblies.length} / ${MAX_ASSEMBLIES}` : '';

    if (savedAssemblies.length === 0) {
        container.innerHTML = `
            <div class="assemblies-empty">
                <span class="material-symbols-rounded">inventory_2</span>
                <p>No saved packs</p>
                <p class="assemblies-empty-hint">Fill the cart and press Save Pack</p>
            </div>`;
        return;
    }

    const frag = document.createDocumentFragment();
    savedAssemblies.forEach(assembly => {
        const item = document.createElement('div');
        item.className = 'assembly-item';
        item.dataset.id = assembly.id;
        item.setAttribute('role', 'button');
        item.tabIndex = 0;
        if (isAssemblyMatchingCurrentCart(assembly)) item.classList.add('selected');

        const count = assembly.items.length;
        const dateStr = new Date(assembly.date).toLocaleDateString();
        const safeName = escapeHtml(assembly.name);

        item.innerHTML = `
            <div class="assembly-info">
                <h4 class="assembly-name">${safeName}</h4>
                <p class="assembly-meta">${count} mod${count !== 1 ? 's' : ''} • ${dateStr}</p>
            </div>
            <button class="assembly-share-btn" type="button" data-action="share" aria-label="Share ${safeName}">
                <span class="material-symbols-rounded">share</span>
            </button>
            <button class="assembly-edit-btn" type="button" data-action="edit" aria-label="Rename ${safeName}">
                <span class="material-symbols-rounded">edit</span>
            </button>
            <button class="assembly-delete-btn" type="button" data-action="delete" aria-label="Delete ${safeName}">
                <span class="material-symbols-rounded">delete</span>
            </button>`;
        frag.appendChild(item);
    });
    container.replaceChildren(frag);
}

function renderAssembliesList() {
    cartUI.asmDirty = true;
    syncCartMeta();
    if (!isCartOpen() || cartUI.asmRaf) return;
    cartUI.asmRaf = requestAnimationFrame(() => {
        cartUI.asmRaf = 0;
        if (cartUI.asmDirty) renderAssembliesNow();
    });
}

function setupCartModal() {
    const els = getCartEls();
    if (!els) return;
    const { modal, overlay, items, asmList, logPanel } = els;

    const cartButton = document.getElementById('cartButton');
    const closeBtn = document.getElementById('closeCartModal');
    const clearCartBtn = document.getElementById('clearCartBtn');
    const packBtn = document.getElementById('packBtn');
    const saveAssemblyBtn = document.getElementById('saveAssemblyBtn');

    const openCart = () => {
        if (isCartOpen()) return;
        cartUI.lastFocus = document.activeElement;

        const packing = !!window._packingInProgress;
        modal.classList.toggle('expanded', packing);
        if (logPanel) logPanel.classList.toggle('active', packing);

        ensureCartRendered();
        if (cartUI.asmDirty) renderAssembliesNow();

        modal.classList.add('active');
        overlay.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        openModal();
        observeCartVideos();
        closeBtn.focus({ preventScroll: true });
    };

    const closeCart = () => {
        if (!isCartOpen()) return;
        if (!window._packingInProgress) {
            FaviconStatus.clear();
        }
        modal.classList.remove('active', 'expanded');
        overlay.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
        closeModal();
        pauseCartVideos();

        if (window._snakeGamePause) window._snakeGamePause();
        if (logPanel && !window._packingInProgress) logPanel.classList.remove('active');

        const target = cartUI.lastFocus;
        cartUI.lastFocus = null;
        if (target && target.focus && document.contains(target)) target.focus({ preventScroll: true });
    };

    cartButton.addEventListener('click', openCart);
    closeBtn.addEventListener('click', closeCart);
    overlay.addEventListener('click', closeCart);
    if (saveAssemblyBtn) saveAssemblyBtn.addEventListener('click', showSaveAssemblyDialog);
    clearCartBtn.addEventListener('click', clearCart);
    packBtn.addEventListener('click', packAndDownload);

    items.addEventListener('click', (e) => {
        const removeBtn = e.target.closest('.cart-item-remove');
        if (removeBtn) {
            removeFromCart(removeBtn.dataset.id);
            return;
        }
        const circle = e.target.closest('.style-circle');
        if (circle) {
            e.stopPropagation();
            handleCartStyleSwitch(circle);
        }
    });
    items.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.style-circle')) {
            e.preventDefault();
            e.target.click();
        }
    });
    items.addEventListener('error', (e) => {
        const media = e.target;
        if (!media.matches || !media.matches('.cart-item-image') || media.classList.contains('cart-item-image--empty')) return;
        const tpl = document.createElement('template');
        tpl.innerHTML = '<div class="cart-item-image cart-item-image--empty" aria-hidden="true"><span class="material-symbols-rounded">image</span></div>';
        if (cartUI.io && media.tagName === 'VIDEO') cartUI.io.unobserve(media);
        media.replaceWith(tpl.content.firstElementChild);
    }, true);

    items.addEventListener('scroll', () => {
        if (!items.classList.contains('is-scrolling')) {
            items.classList.add('is-scrolling');
            cartUI.visibleVideos.forEach(v => v.pause());
        }
        clearTimeout(cartUI.scrollTimer);
        cartUI.scrollTimer = setTimeout(() => {
            items.classList.remove('is-scrolling');
            cartUI.visibleVideos.forEach(playCartVideo);
        }, 150);
    }, { passive: true });

    asmList.addEventListener('click', (e) => {
        const row = e.target.closest('.assembly-item');
        if (!row) return;
        const id = row.dataset.id;
        const action = e.target.closest('[data-action]')?.dataset.action;
        if (action === 'share') shareAssembly(id);
        else if (action === 'edit') showEditAssemblyDialog(id);
        else if (action === 'delete') deleteAssembly(id, e);
        else loadAssembly(id);
    });
    asmList.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('assembly-item')) {
            e.preventDefault();
            loadAssembly(e.target.dataset.id);
        }
    });

    document.addEventListener('keydown', (e) => {
        if (!isCartOpen()) return;
        if (e.key === 'Escape') {
            if (document.querySelector('.assembly-dialog-overlay.active, .replace-modal-overlay.active')) return;
            closeCart();
            return;
        }
        if (e.key === 'Tab') {
            if (document.querySelector('.assembly-dialog-overlay.active, .replace-modal-overlay.active')) return;
            const focusable = [...modal.querySelectorAll('button:not([disabled]), [tabindex="0"], input, a[href]')]
                .filter(n => n.offsetParent !== null);
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });

    syncCartMeta();
}

function loadAssemblies() {
    const saved = localStorage.getItem('savedAssemblies');
    if (saved) {
        try {
            savedAssemblies = JSON.parse(saved);
        } catch (e) {
            savedAssemblies = [];
        }
    }
}

function saveAssemblies() {
    localStorage.setItem('savedAssemblies', JSON.stringify(savedAssemblies));
}

function saveCurrentAssembly(name) {
    if (!name || !name.trim()) {
        showToast('Enter a name');
        return;
    }

    if (cart.length === 0) {
        showToast('Cart is empty');
        return;
    }

    if (savedAssemblies.length >= MAX_ASSEMBLIES) {
        showToast(`Maximum ${MAX_ASSEMBLIES} packs allowed`);
        return;
    }

    if (notifyDuplicateAssembly()) return;

    const assembly = {
        id: Date.now().toString(),
        name: name.trim(),
        items: cart.map(item => ({ ...item })),
        date: new Date().toISOString()
    };

    savedAssemblies.push(assembly);
    saveAssemblies();
    renderAssembliesList();
    showToast(`Pack <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(name.trim())}</span> saved`);
    vibrate(20);
}

function loadAssembly(assemblyId) {
    const assembly = savedAssemblies.find(a => a.id === assemblyId);
    if (!assembly) return;

    cart = assembly.items.map(item => ({ ...item }));

    cart.forEach(item => {
        const categoryData = modsData[item.categoryId];
        const mods = categoryData?.groups
            ? categoryData.groups.flatMap(g => g.mods)
            : (Array.isArray(categoryData) ? categoryData : []);
        const mod = mods.find(m => m.styles && m.styles.some(s =>
            m.name + ' ' + s.label.replace('Style ', '') === item.name
        ));
        if (mod) {
            const idx = mod.styles.findIndex(s =>
                mod.name + ' ' + s.label.replace('Style ', '') === item.name
            );
            if (idx !== -1) {
                saveStyleIndex(mod.name, idx);

                document.querySelectorAll(`.card[data-mod-name="${CSS.escape(mod.name)}"]`).forEach(card => {
                    const btn = card.querySelector('.add-to-cart-btn');
                    if (btn) {
                        btn.setAttribute('data-mod', JSON.stringify({
                            name: item.name
                        }));
                    }
                    card.querySelectorAll('.style-circle').forEach(c => {
                        c.classList.toggle('active', +c.dataset.styleIndex === idx);
                    });
                    const badge = card.querySelector('.dl-count');
                    if (badge) badge.dataset.stat = modStatKey(item.categoryId, item.groupId, mod, idx);
                    const img = card.querySelector('.card-media img, .card-media video');
                    if (img) img.src = cartPreviewSrc(item.categoryId, mod.styles[idx].preview);
                });
                if (typeof refreshDownloadBadges === 'function') refreshDownloadBadges();
            }
        }
    });

    saveCart();
    applyCartLimit();
    updateCartBadge();
    renderCartItems();
    updateCartButtons();
    renderAssembliesList();
    showToast(`Loaded <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(assembly.name)}</span> pack`);
    vibrate(10);
}

function deleteAssembly(assemblyId, event) {
    if (event) {
        event.stopPropagation();
    }

    const assembly = savedAssemblies.find(a => a.id === assemblyId);
    if (!assembly) return;

    savedAssemblies = savedAssemblies.filter(a => a.id !== assemblyId);
    saveAssemblies();
    renderAssembliesList();
    showToast(`Deleted <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(assembly.name)}</span> pack`);
    vibrate(10);
}

function isAssemblyMatchingCurrentCart(assembly) {
    if (cart.length === 0 || cart.length !== assembly.items.length) return false;

    const cartIds = cart.map(item => item.id).sort();
    const assemblyIds = assembly.items.map(item => item.id).sort();

    return JSON.stringify(cartIds) === JSON.stringify(assemblyIds);
}

function findDuplicateAssembly() {
    return cart.length ? savedAssemblies.find(isAssemblyMatchingCurrentCart) || null : null;
}

function notifyDuplicateAssembly() {
    const dup = findDuplicateAssembly();
    if (!dup) return false;
    showToast(`These mods are already saved in <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(dup.name)}</span>`);
    return true;
}

function showEditAssemblyDialog(assemblyId) {
    const assembly = savedAssemblies.find(a => a.id === assemblyId);
    if (!assembly) return;

    const dialog = document.createElement('div');
    dialog.className = 'assembly-dialog-overlay';
    dialog.innerHTML = `
        <div class="assembly-dialog">
            <h3>Edit pack name</h3>
            <input type="text" class="assembly-name-input" placeholder="Enter pack name..." maxlength="30" value="${escapeHtml(assembly.name)}">
            <div class="assembly-dialog-actions">
                <button class="assembly-cancel-btn">Cancel</button>
                <button class="assembly-save-btn">Save</button>
            </div>
        </div>
    `;

    document.body.appendChild(dialog);

    const input = dialog.querySelector('.assembly-name-input');
    const saveBtn = dialog.querySelector('.assembly-save-btn');
    const cancelBtn = dialog.querySelector('.assembly-cancel-btn');

    const closeDialog = () => {
        dialog.classList.remove('active');
        setTimeout(() => dialog.remove(), 200);
    };

    saveBtn.addEventListener('click', () => {
        const newName = input.value.trim();
        if (newName && newName !== assembly.name) {
            assembly.name = newName;
            saveAssemblies();
            renderAssembliesList();
            showToast(`Pack renamed to <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(newName)}</span>`);
        }
        closeDialog();
    });

    cancelBtn.addEventListener('click', closeDialog);
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) closeDialog();
    });

    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            saveBtn.click();
        }
    });

    requestAnimationFrame(() => {
        dialog.classList.add('active');
        input.focus();
        input.select();
    });
}

function showSaveAssemblyDialog() {
    if (cart.length === 0) {
        showToast('Cart is empty');
        return;
    }

    if (notifyDuplicateAssembly()) return;

    const dialog = document.createElement('div');
    dialog.className = 'assembly-dialog-overlay';
    dialog.innerHTML = `
        <div class="assembly-dialog">
            <h3>Save Pack</h3>
            <input type="text" class="assembly-name-input" placeholder="Enter pack name..." maxlength="50">
            <div class="assembly-dialog-actions">
                <button class="assembly-cancel-btn">Cancel</button>
                <button class="assembly-save-btn">Save</button>
            </div>
        </div>
    `;

    document.body.appendChild(dialog);

    const input = dialog.querySelector('.assembly-name-input');
    const saveBtn = dialog.querySelector('.assembly-save-btn');
    const cancelBtn = dialog.querySelector('.assembly-cancel-btn');

    const closeDialog = () => {
        dialog.classList.remove('active');
        setTimeout(() => dialog.remove(), 200);
    };

    saveBtn.addEventListener('click', () => {
        saveCurrentAssembly(input.value);
        closeDialog();
    });

    cancelBtn.addEventListener('click', closeDialog);
    dialog.addEventListener('click', (e) => {
        if (e.target === dialog) closeDialog();
    });

    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            saveCurrentAssembly(input.value);
            closeDialog();
        }
    });

    requestAnimationFrame(() => {
        dialog.classList.add('active');
        input.focus();
    });
}

function escapeHtml(unsafe) {
    if (unsafe === null || unsafe === undefined) return '';
    return unsafe
        .toString()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function loadCart() {
    const saved = localStorage.getItem('modCart');
    if (saved) {
        try {
            cart = JSON.parse(saved);
            const before = cart.length;
            cart = cart.filter(item => {
                const { file } = resolveItemFiles(item);
                return file !== null;
            });
            if (cart.length < before) {
                saveCart();
                const removed = before - cart.length;
                console.info(`[Cart] Removed ${removed} unavailable mod(s) from cart`);
            }
            updateCartBadge();
            applyCartLimit();
        } catch (e) {
            cart = [];
        }
    }
}

function saveCart() {
    localStorage.setItem('modCart', JSON.stringify(cart));
}

function resolveItemFiles(item) {
    const categoryData = modsData[item.categoryId];
    let mod = null;

    function findMod(mods) {
        return mods.find(m =>
            m.name === item.name ||
            (m.styles && m.styles.some(s =>
                m.name + ' ' + s.label.replace('Style ', '') === item.name
            ))
        );
    }

    if (categoryData?.groups && Array.isArray(categoryData.groups)) {
        const group = categoryData.groups.find(g => g.id === item.groupId);
        if (group) mod = findMod(group.mods);
    } else if (Array.isArray(categoryData)) {
        mod = findMod(categoryData);
    }

    if (!mod) return { file: null, preview: null };

    if (mod.styles) {
        const idx = mod.styles.findIndex(s =>
            mod.name + ' ' + s.label.replace('Style ', '') === item.name
        );
        if (idx !== -1) return { file: mod.styles[idx].file, preview: mod.styles[idx].preview || null };
    }

    return { file: mod.file, preview: mod.preview || null };
}

function addToCart(mod, categoryId) {
    const FORBIDDEN_CATEGORIES = ['guides', 'tools'];
    const SINGLE_ITEM_CATEGORIES = ['terrains', 'shaders', 'ti-bp-effects', 'emblems', 'versus-screens', 'trees', 'roshan', 'ancient', 'tormentor', 'ranged-attack', 'mega-kill', 'pedestal', 'high-five', 'backgrounds', 'river', 'ranks', 'wards', 'couriers', 'announcers', 'music', 'cursors', 'pings', 'fonts', 'huds'];

    if (FORBIDDEN_CATEGORIES.includes(categoryId)) {
        showToast('Cannot add mods from this category.');
        return;
    }

    // if (mod.tags?.anime) {
    //     showToast('Anime mods are temporarily unavailable, install them as separate vpk files');
    //     return;
    // }

    const button = event?.target?.closest('.add-to-cart-btn');
    const card = button?.closest('.card');
    const groupId = card?.getAttribute('data-group-id');

    const cartItem = {
        id: groupId ? `${categoryId}-${groupId}-${mod.name}` : `${categoryId}-${mod.name}`,
        name: mod.name,
        categoryId: categoryId,
        groupId: groupId || null
    };

    const exists = cart.find(item => item.id === cartItem.id);
    if (exists) {
        removeFromCart(cartItem.id);
        updateCartButtons();
        return;
    }

    const MULTI_ITEM_GROUPS = ['runes'];

    const MULTI_SELECT_GROUPS = {
        parts: ['misc']
    };
    const isMultiSelectGroup = MULTI_ITEM_GROUPS.includes(groupId) ||
        (MULTI_SELECT_GROUPS[categoryId] || []).includes(groupId);
    const SLOT_TAGS_GROUP_CHECK = ['base', 'totem', 'weapon', 'spiderling', 'tail', 'forge', 'legs', 'bear', 'off-hand', 'cart', 'mount', 'head', 'arm', 'arms', 'armor', 'shoulders', 'back', "shield", 'hair', 'neck', 'rocket', 'demon'];

    if (groupId && !isMultiSelectGroup) {
        if (categoryId === 'hero-items') {
            const heroItemsCategoryData = modsData['hero-items'];
            const heroItemsData = heroItemsCategoryData?.groups
                ? heroItemsCategoryData.groups.flatMap(g => g.mods)
                : (Array.isArray(heroItemsCategoryData) ? heroItemsCategoryData : []);
            const newModData = heroItemsData.find(m => mod.name === m.name || mod.name.startsWith(m.name + ' '));
            const hasSlotTag = newModData?.tags && SLOT_TAGS_GROUP_CHECK.some(t => newModData.tags[t]);
            if (!hasSlotTag) {
                const existingInGroup = cart.find(item =>
                    item.categoryId === categoryId && item.groupId === groupId
                );
                if (existingInGroup) {
                    showReplaceModal(existingInGroup, cartItem);
                    return;
                }
            }
        } else {
            const existingInGroup = cart.find(item =>
                item.categoryId === categoryId && item.groupId === groupId
            );
            if (existingInGroup) {
                showReplaceModal(existingInGroup, cartItem);
                return;
            }
        }
    }

    if (SINGLE_ITEM_CATEGORIES.includes(categoryId)) {
        const existing = cart.find(item => item.categoryId === categoryId);
        if (existing) {
            showReplaceModal(existing, cartItem);
            return;
        }
    }

    if (categoryId === 'heroes') {
        const foundHeroes = HEROES_LIST.filter(hero =>
            mod.name.toLowerCase().includes(hero.toLowerCase())
        );

        if (foundHeroes.length > 0) {
            const newHeroName = foundHeroes.reduce((longest, current) =>
                current.length > longest.length ? current : longest
            );

            const existingHeroMod = cart.find(item => {
                if (item.categoryId !== 'heroes') return false;

                const existingHeroes = HEROES_LIST.filter(hero =>
                    item.name.toLowerCase().includes(hero.toLowerCase())
                );

                if (existingHeroes.length === 0) return false;

                const existingHeroName = existingHeroes.reduce((longest, current) =>
                    current.length > longest.length ? current : longest
                );

                return existingHeroName.toLowerCase() === newHeroName.toLowerCase();
            });

            if (existingHeroMod) {
                showReplaceModal(existingHeroMod, cartItem);
                return;
            }
        }
    }

    if (categoryId === 'hero-items') {
        const heroItemsCategoryData = modsData['hero-items'];
        const heroItemsData = heroItemsCategoryData?.groups
            ? heroItemsCategoryData.groups.flatMap(g => g.mods)
            : (Array.isArray(heroItemsCategoryData) ? heroItemsCategoryData : []);
        const newModData = heroItemsData.find(m => mod.name === m.name || mod.name.startsWith(m.name + ' '));
        const SLOT_TAGS = ['base', 'totem', 'weapon', 'spiderling', 'tail', 'forge', 'legs', 'bear', 'off-hand', 'cart', 'mount', 'head', 'arm', 'arms', 'armor', 'shoulders', 'back', 'shield', 'hair', 'neck', 'rocket', 'demon'];

        if (newModData && newModData.tags) {
            const newSlots = SLOT_TAGS.filter(tag => newModData.tags[tag]);

            const foundNewHeroes = HEROES_LIST.filter(hero => mod.name.toLowerCase().includes(hero.toLowerCase()));
            const newHero = foundNewHeroes.length > 0
                ? foundNewHeroes.reduce((longest, current) => current.length > longest.length ? current : longest).toLowerCase()
                : mod.name.split(' ')[0].toLowerCase();

            const existingHeroItem = cart.find(item => {
                if (item.categoryId !== 'hero-items') return false;

                const foundExistingHeroes = HEROES_LIST.filter(hero => item.name.toLowerCase().includes(hero.toLowerCase()));
                const existingHero = foundExistingHeroes.length > 0
                    ? foundExistingHeroes.reduce((longest, current) => current.length > longest.length ? current : longest).toLowerCase()
                    : item.name.split(' ')[0].toLowerCase();

                if (existingHero !== newHero) return false;

                const existingModData = heroItemsData.find(m => item.name === m.name || item.name.startsWith(m.name + ' '));
                if (!existingModData || !existingModData.tags) return false;

                return SLOT_TAGS.some(tag => newModData.tags[tag] && existingModData.tags[tag]);
            });

            if (existingHeroItem) {
                showReplaceModal(existingHeroItem, cartItem);
                return;
            }
        }
    }

    const { limit, countable } = getCartLimitInfo();
    if (countable(cartItem) && cart.filter(countable).length >= limit) {
        showToast(`Cart is full (max ${limit} mods)`);
        return;
    }

    cart.push(cartItem);
    saveCart();
    updateCartBadge();
    showToast(`Added <span style="color: var(--md-sys-color-shit)">${escapeHtml(typeof applyHeroDisplayName === 'function' ? applyHeroDisplayName(mod.name) : mod.name)}</span>`);

    const allButtons = document.querySelectorAll('.add-to-cart-btn');
    allButtons.forEach(btn => {
        const btnModData = JSON.parse(btn.getAttribute('data-mod'));
        const btnCategory = btn.getAttribute('data-category');
        const btnCard = btn.closest('.card');
        const btnGroupId = btnCard?.getAttribute('data-group-id');
        const btnId = btnGroupId ? `${btnCategory}-${btnGroupId}-${btnModData.name}` : `${btnCategory}-${btnModData.name}`;

        if (btnId === cartItem.id) {
            btn.classList.add('just-added');
            setTimeout(() => btn.classList.remove('just-added'), 600);
        }
    });

    updateCartButtons();
    renderAssembliesList();

    if ('vibrate' in navigator) navigator.vibrate([10, 50, 10]);
}

function isZipFile(fileName) {
    return fileName.toLowerCase().endsWith('.zip');
}

function getUniqueFileName(fileName, existingNames) {
    if (!existingNames.has(fileName.toLowerCase())) {
        existingNames.add(fileName.toLowerCase());
        return fileName;
    }

    const nameParts = fileName.split('.');
    const extension = nameParts.length > 1 ? '.' + nameParts.pop() : '';
    const baseName = nameParts.join('.');

    let counter = 1;
    let newFileName;

    do {
        newFileName = `${baseName}_${counter}${extension}`;
        counter++;
    } while (existingNames.has(newFileName.toLowerCase()));

    existingNames.add(newFileName.toLowerCase());
    return newFileName;
}

// vpk renaming
function createPakNameAllocator(existingFileNames, isMacos = false) {
    let priorityCounter = 2;
    let normalCounter = 10;

    function allocatePriority(originalName) {
        while (priorityCounter <= 9) {
            const prefix = isMacos ? 'pak' : '!pak';
            const candidate = `${prefix}${String(priorityCounter).padStart(2, '0')}_dir.vpk`;
            priorityCounter++;
            if (!existingFileNames.has(candidate.toLowerCase())) {
                existingFileNames.add(candidate.toLowerCase());
                return candidate;
            }
        }
        return getUniqueFileName(originalName, existingFileNames);
    }

    function allocateNormal() {
        while (normalCounter <= 99) {
            const candidate = `pak${normalCounter}_dir.vpk`;
            normalCounter++;
            if (!existingFileNames.has(candidate.toLowerCase())) {
                existingFileNames.add(candidate.toLowerCase());
                return candidate;
            }
        }
        return getUniqueFileName('pak99_dir.vpk', existingFileNames);
    }

    return { allocatePriority, allocateNormal };
}

function generateWindowsBat(langFolder, customDotaPath) {
    const hasCustomPath = customDotaPath && customDotaPath.length > 0;
    const lines = [
        '@echo off',
        'setlocal enabledelayedexpansion',
        'set "ROOT_DIR=%~dp0"',
        'cd /d "%ROOT_DIR%mods"',
        '',
        'echo Running VPKMerge...',
        'start /wait VPKMerge.exe',
        '',
        'set "DOTA_PATH="',
        '',
        ...(hasCustomPath ? [
            'REM Try user-specified path first',
            'if exist "' + customDotaPath + '\\" (',
            '    set "DOTA_PATH=' + customDotaPath + '"',
            '    echo [OK] Using user path',
            ') else (',
            '    echo [WARN] User path not found, falling back to auto detect...',
            ')',
            '',
        ] : []),
        'if not defined DOTA_PATH (',
        '    for /f "tokens=2*" %%a in (\'reg query "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 570" /v "InstallLocation" 2^>nul\') do (',
        '        set "DOTA_PATH=%%b\\game"',
        '    )',
        ')',
        'if not defined DOTA_PATH (',
        '    for /f "tokens=2*" %%a in (\'reg query "HKLM\\SOFTWARE\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 570" /v "InstallLocation" 2^>nul\') do (',
        '        set "DOTA_PATH=%%b\\game"',
        '    )',
        ')',
        '',
        'if not defined DOTA_PATH (',
        '    for /f "tokens=2*" %%a in (\'reg query "HKCU\\SOFTWARE\\Valve\\Steam" /v "SteamPath" 2^>nul\') do (',
        '        set "STEAM_REG=%%b"',
        '        set "STEAM_REG=!STEAM_REG:/=\\!"',
        '        if exist "!STEAM_REG!\\steamapps\\common\\dota 2 beta\\game" (',
        '            set "DOTA_PATH=!STEAM_REG!\\steamapps\\common\\dota 2 beta\\game"',
        '        )',
        '    )',
        ')',
        '',
        'if not defined DOTA_PATH (',
        '    for %%d in (C D E F G H I J K L M N O P Q R S T U V W X Y Z) do (',
        '        if not defined DOTA_PATH (',
        '            for %%p in (',
        '                "%%d:\\Program Files (x86)\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\Program Files\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\Games\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\SteamLibrary\\steamapps\\common\\dota 2 beta\\game"',
        '            ) do (',
        '                if exist %%p (',
        '                    set "DOTA_PATH=%%~p"',
        '                )',
        '            )',
        '        )',
        '    )',
        ')',
        '',
        'if not defined DOTA_PATH (',
        '    echo [ERROR] Dota 2 not found. Please move files manually.',
        '    pause',
        '    exit /b 1',
        ')',
        '',
        'echo [OK] Found Dota 2 at: !DOTA_PATH!',
        '',
        'set "LANG_DIR=!DOTA_PATH!\\' + langFolder + '"',
        'if not exist "!LANG_DIR!" (',
        '    mkdir "!LANG_DIR!"',
        '    echo [OK] Created folder: !LANG_DIR!',
        ')',
        '',
        'echo [INFO] Removing old pak10*.vpk from !LANG_DIR!...',
        'for %%f in ("!LANG_DIR!\\pak10*.vpk") do (',
        '    del /f /q "%%f"',
        '    echo [OK] Deleted old %%~nxf',
        ')',
        '',
        'set "VPK_MOVED=0"',
        'for %%f in (pak10*.vpk) do (',
        '    move /y "%%f" "!LANG_DIR!\\"',
        '    echo [OK] Moved %%f to !LANG_DIR!',
        '    set "VPK_MOVED=1"',
        ')',
        'if "!VPK_MOVED!"=="0" (',
        '    echo [WARN] No pak10*.vpk files found in mods folder',
        ')',
        '',
        'if exist "!LANG_DIR!\\maps" (',
        '    echo [INFO] Removing existing maps folder...',
        '    rmdir /s /q "!LANG_DIR!\\maps"',
        ')',
        'if exist "maps" (',
        '    xcopy /e /i /y "maps" "!LANG_DIR!\\maps"',
        '    rmdir /s /q "maps"',
        '    echo [OK] Moved maps to !LANG_DIR!',
        ')',
        '',
        'cd /d "%ROOT_DIR%"',
        'for /d %%f in (*) do (',
        '    echo "%%f" | findstr /i /c:"cursor" /c:"font" >nul 2>&1',
        '    if not errorlevel 1 (',
        '        if exist "%%f\\install.bat" (',
        '            echo [INFO] Running install in "%%f"...',
        '            pushd "%ROOT_DIR%%%f"',
        '            echo. | call install.bat',
        '            popd',
        '        )',
        '    )',
        ')',
        '',
        'echo.',
        'echo [DONE] Installation complete!',
        'pause',
    ];
    return lines.join('\r\n');
}

function generateLinuxSh(langFolder, customDotaPath) {
    const hasCustomPath = customDotaPath && customDotaPath.length > 0;
    const nl = '\n';
    const s = [
        '#!/bin/bash',
        'set -uo pipefail',
        'SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"',
        'MODS_DIR="$SCRIPT_DIR/mods"',
        'cd "$MODS_DIR"',
        '',
        'echo "Making VPKMerge executable..."',
        'chmod +x VPKMerge',
        '',
        'echo "Running VPKMerge..."',
        './VPKMerge || { echo "[ERROR] VPKMerge failed. Aborting."; exit 1; }',
        '',
        'DOTA_PATH=""',
        '',
        ...(hasCustomPath ? [
            'CUSTOM_PATH="' + customDotaPath.replace(/"/g, '\\"') + '"',
            'if [ -d "$CUSTOM_PATH" ]; then',
            '    DOTA_PATH="$CUSTOM_PATH"',
            '    echo "[OK] Using user path: $CUSTOM_PATH"',
            'else',
            '    echo "[WARN] User path not found, falling back to auto detect..."',
            'fi',
            '',
        ] : []),
        'find_in_vdf() {',
        '    local vdf="$1"',
        '    [ -f "$vdf" ] || return',
        '    while IFS= read -r line; do',
        '        val=$(echo "$line" | grep -i \'"path"\' | sed \'s/.*"[Pp]ath"[[:space:]]*"\\(.*\\)"/\\1/\' | sed \'s|\\\\\\\\|/|g\')',
        '        [ -z "$val" ] && continue',
        '        local candidate="$val/steamapps/common/dota 2 beta/game"',
        '        if [ -d "$candidate" ]; then',
        '            echo "$candidate"',
        '            return',
        '        fi',
        '    done < "$vdf"',
        '}',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    for vdf in \\',
        '        "$HOME/.steam/steam/steamapps/libraryfolders.vdf" \\',
        '        "$HOME/.local/share/Steam/steamapps/libraryfolders.vdf" \\',
        '        "$HOME/.steam/root/steamapps/libraryfolders.vdf"',
        '    do',
        '        result=$(find_in_vdf "$vdf")',
        '        if [ -n "$result" ]; then',
        '            DOTA_PATH="$result"',
        '            break',
        '        fi',
        '    done',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    for root in \\',
        '        "$HOME/.steam/steam" \\',
        '        "$HOME/.local/share/Steam" \\',
        '        "$HOME/.steam/root" \\',
        '        "/usr/local/steam" \\',
        '        "/opt/steam" \\',
        '        "$HOME/Steam" \\',
        '        "$HOME/Games/Steam"',
        '    do',
        '        candidate="$root/steamapps/common/dota 2 beta/game"',
        '        if [ -d "$candidate" ]; then',
        '            DOTA_PATH="$candidate"',
        '            break',
        '        fi',
        '    done',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    for root in \\',
        '        "$HOME/.var/app/com.valvesoftware.Steam/.steam/steam" \\',
        '        "$HOME/.var/app/com.valvesoftware.Steam/.local/share/Steam"',
        '    do',
        '        candidate="$root/steamapps/common/dota 2 beta/game"',
        '        if [ -d "$candidate" ]; then',
        '            DOTA_PATH="$candidate"',
        '            break',
        '        fi',
        '    done',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    result=$(find "$HOME" /mnt /media -maxdepth 5 -type d -name "dota 2 beta" 2>/dev/null | head -1)',
        '    if [ -n "$result" ]; then',
        '        DOTA_PATH="$result/game"',
        '    fi',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    echo "[ERROR] Dota 2 not found. Please move files manually."',
        '    exit 1',
        'fi',
        '',
        'echo "[OK] Found Dota 2 at: $DOTA_PATH"',
        '',
        'LANG_DIR="$DOTA_PATH/' + langFolder + '"',
        'if [ ! -d "$LANG_DIR" ]; then',
        '    mkdir -p "$LANG_DIR"',
        '    echo "[OK] Created folder: $LANG_DIR"',
        'fi',
        '',
        'echo "[INFO] Removing old pak10*.vpk from $LANG_DIR..."',
        'for f in "$LANG_DIR"/pak10*.vpk; do',
        '    [ -f "$f" ] || continue',
        '    rm -f "$f"',
        '    echo "[OK] Deleted old $(basename $f)"',
        'done',
        '',
        'VPK_MOVED=0',
        'for f in pak10*.vpk; do',
        '    [ -f "$f" ] || continue',
        '    mv -f "$f" "$LANG_DIR/"',
        '    echo "[OK] Moved $f to $LANG_DIR"',
        '    VPK_MOVED=1',
        'done',
        'if [ "$VPK_MOVED" -eq 0 ]; then',
        '    echo "[WARN] No pak10*.vpk files found in mods folder"',
        'fi',
        '',
        'if [ -d "maps" ]; then',
        '    rm -rf "$LANG_DIR/maps"',
        '    cp -r "maps" "$LANG_DIR/"',
        '    rm -rf "maps"',
        '    echo "[OK] Moved maps to $LANG_DIR"',
        'fi',
        '',
        'cd "$SCRIPT_DIR"',
        'for dir in */; do',
        '    [ -d "$dir" ] || continue',
        '    dirlow=$(echo "$dir" | tr \'[:upper:]\' \'[:lower:]\')',
        '    case "$dirlow" in',
        '        *cursor*)',
        '            CURSOR_DST="$DOTA_PATH/dota/resource/cursor"',
        '            mkdir -p "$CURSOR_DST"',
        '            cp -r "${dir%/}/." "$CURSOR_DST/"',
        '            echo "[OK] Installed cursor from $dir to $CURSOR_DST"',
        '            ;;',
        '        *font*)',
        '            FONTS_DST="$DOTA_PATH/dota/panorama/fonts"',
        '            if [ -d "${dir%/}/assets/custom" ]; then',
        '                mkdir -p "$FONTS_DST"',
        '                rm -f "$FONTS_DST"/*',
        '                cp -r "${dir%/}/assets/custom/." "$FONTS_DST/"',
        '                echo "[OK] Installed font from ${dir}assets/custom/ to $FONTS_DST"',
        '            else',
        '                echo "[WARN] assets/custom/ not found in $dir, skipping font install"',
        '            fi',
        '            ;;',
        '    esac',
        'done',
        '',
        'echo ""',
        'echo "[DONE] Installation complete!"',
    ];
    return s.join(nl);
}

function generateWindowsUninstallBat(langFolder, customDotaPath) {
    const hasCustomPath = customDotaPath && customDotaPath.length > 0;
    const lines = [
        '@echo off',
        'setlocal enabledelayedexpansion',
        '',
        'set "DOTA_PATH="',
        '',
        ...(hasCustomPath ? [
            'REM Try user-specified path first',
            'if exist "' + customDotaPath + '\\" (',
            '    set "DOTA_PATH=' + customDotaPath + '"',
            '    echo [OK] Using user path',
            ') else (',
            '    echo [WARN] User path not found, falling back to auto detect...',
            ')',
            '',
        ] : []),
        'if not defined DOTA_PATH (',
        '    for /f "tokens=2*" %%a in (\'reg query "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 570" /v "InstallLocation" 2^>nul\') do (',
        '        set "DOTA_PATH=%%b\\game"',
        '    )',
        ')',
        'if not defined DOTA_PATH (',
        '    for /f "tokens=2*" %%a in (\'reg query "HKLM\\SOFTWARE\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 570" /v "InstallLocation" 2^>nul\') do (',
        '        set "DOTA_PATH=%%b\\game"',
        '    )',
        ')',
        '',
        'if not defined DOTA_PATH (',
        '    for /f "tokens=2*" %%a in (\'reg query "HKCU\\SOFTWARE\\Valve\\Steam" /v "SteamPath" 2^>nul\') do (',
        '        set "STEAM_REG=%%b"',
        '        set "STEAM_REG=!STEAM_REG:/=\\!"',
        '        if exist "!STEAM_REG!\\steamapps\\common\\dota 2 beta\\game" (',
        '            set "DOTA_PATH=!STEAM_REG!\\steamapps\\common\\dota 2 beta\\game"',
        '        )',
        '    )',
        ')',
        '',
        'if not defined DOTA_PATH (',
        '    for %%d in (C D E F G H I J K L M N O P Q R S T U V W X Y Z) do (',
        '        if not defined DOTA_PATH (',
        '            for %%p in (',
        '                "%%d:\\Program Files (x86)\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\Program Files\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\Games\\Steam\\steamapps\\common\\dota 2 beta\\game"',
        '                "%%d:\\SteamLibrary\\steamapps\\common\\dota 2 beta\\game"',
        '            ) do (',
        '                if exist %%p (',
        '                    set "DOTA_PATH=%%~p"',
        '                )',
        '            )',
        '        )',
        '    )',
        ')',
        '',
        'if not defined DOTA_PATH (',
        '    echo [ERROR] Dota 2 not found. Please remove files manually.',
        '    pause',
        '    exit /b 1',
        ')',
        '',
        'echo [OK] Found Dota 2 at: !DOTA_PATH!',
        '',
        'set "LANG_DIR=!DOTA_PATH!\\' + langFolder + '"',
        '',
        'echo [INFO] Removing pak10*.vpk from !LANG_DIR!...',
        'set "DELETED=0"',
        'for %%f in ("!LANG_DIR!\\pak10*.vpk") do (',
        '    del /f /q "%%f"',
        '    echo [OK] Deleted %%~nxf',
        '    set "DELETED=1"',
        ')',
        'if "!DELETED!"=="0" (',
        '    echo [WARN] No pak10*.vpk files found in !LANG_DIR!',
        ')',
        '',
        'if exist "!LANG_DIR!\\maps" (',
        '    rmdir /s /q "!LANG_DIR!\\maps"',
        '    echo [OK] Deleted maps folder',
        ')',
        '',
        'echo.',
        'echo [DONE] Mods removed successfully!',
        'pause',
    ];
    return lines.join('\r\n');
}

function generateLinuxUninstallSh(langFolder, customDotaPath) {
    const hasCustomPath = customDotaPath && customDotaPath.length > 0;
    const nl = '\n';
    const s = [
        '#!/bin/bash',
        'set -uo pipefail',
        '',
        'DOTA_PATH=""',
        '',
        ...(hasCustomPath ? [
            'CUSTOM_PATH="' + customDotaPath.replace(/"/g, '\\"') + '"',
            'if [ -d "$CUSTOM_PATH" ]; then',
            '    DOTA_PATH="$CUSTOM_PATH"',
            '    echo "[OK] Using user path: $CUSTOM_PATH"',
            'else',
            '    echo "[WARN] User path not found, falling back to auto detect..."',
            'fi',
            '',
        ] : []),
        'find_in_vdf() {',
        '    local vdf="$1"',
        '    [ -f "$vdf" ] || return',
        '    while IFS= read -r line; do',
        '        val=$(echo "$line" | grep -i \'"path"\' | sed \'s/.*"[Pp]ath"[[:space:]]*"\\(.*\\)"/\\1/\' | sed \'s|\\\\\\\\|/|g\')',
        '        [ -z "$val" ] && continue',
        '        local candidate="$val/steamapps/common/dota 2 beta/game"',
        '        if [ -d "$candidate" ]; then',
        '            echo "$candidate"',
        '            return',
        '        fi',
        '    done < "$vdf"',
        '}',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    for vdf in \\',
        '        "$HOME/.steam/steam/steamapps/libraryfolders.vdf" \\',
        '        "$HOME/.local/share/Steam/steamapps/libraryfolders.vdf" \\',
        '        "$HOME/.steam/root/steamapps/libraryfolders.vdf"',
        '    do',
        '        result=$(find_in_vdf "$vdf")',
        '        if [ -n "$result" ]; then',
        '            DOTA_PATH="$result"',
        '            break',
        '        fi',
        '    done',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    for root in \\',
        '        "$HOME/.steam/steam" \\',
        '        "$HOME/.local/share/Steam" \\',
        '        "$HOME/.steam/root" \\',
        '        "/usr/local/steam" \\',
        '        "/opt/steam" \\',
        '        "$HOME/Steam" \\',
        '        "$HOME/Games/Steam"',
        '    do',
        '        candidate="$root/steamapps/common/dota 2 beta/game"',
        '        if [ -d "$candidate" ]; then',
        '            DOTA_PATH="$candidate"',
        '            break',
        '        fi',
        '    done',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    for root in \\',
        '        "$HOME/.var/app/com.valvesoftware.Steam/.steam/steam" \\',
        '        "$HOME/.var/app/com.valvesoftware.Steam/.local/share/Steam"',
        '    do',
        '        candidate="$root/steamapps/common/dota 2 beta/game"',
        '        if [ -d "$candidate" ]; then',
        '            DOTA_PATH="$candidate"',
        '            break',
        '        fi',
        '    done',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    result=$(find "$HOME" /mnt /media -maxdepth 5 -type d -name "dota 2 beta" 2>/dev/null | head -1)',
        '    if [ -n "$result" ]; then',
        '        DOTA_PATH="$result/game"',
        '    fi',
        'fi',
        '',
        'if [ -z "$DOTA_PATH" ]; then',
        '    echo "[ERROR] Dota 2 not found. Please remove files manually."',
        '    exit 1',
        'fi',
        '',
        'echo "[OK] Found Dota 2 at: $DOTA_PATH"',
        '',
        'LANG_DIR="$DOTA_PATH/' + langFolder + '"',
        '',
        'echo "[INFO] Removing pak10*.vpk from $LANG_DIR..."',
        'DELETED=0',
        'for f in "$LANG_DIR"/pak10*.vpk; do',
        '    [ -f "$f" ] || continue',
        '    rm -f "$f"',
        '    echo "[OK] Deleted $(basename "$f")"',
        '    DELETED=1',
        'done',
        'if [ "$DELETED" -eq 0 ]; then',
        '    echo "[WARN] No pak10*.vpk files found in $LANG_DIR"',
        'fi',
        '',
        'if [ -d "$LANG_DIR/maps" ]; then',
        '    rm -rf "$LANG_DIR/maps"',
        '    echo "[OK] Deleted maps folder"',
        'fi',
        '',
        'echo ""',
        'echo "[DONE] Mods removed successfully!"',
    ];
    return s.join(nl);
}

function diagnoseFetchError(error, filePath) {
    const msg = (error?.message || '').toLowerCase();
    const name = (error?.name || '').toLowerCase();

    if (window.location.protocol === 'file:') {
        return {
            message: 'Page opened as a local file (file://)',
            suggestion: 'Open the site via a normal https:// link, not as a local file'
        };
    }

    if (msg.includes('http 404') || msg.includes('http 403')) {
        return {
            message: 'Mod not found (deleted or moved). Download will continue without this mod',
            suggestion: 'Remove this mod from the cart'
        };
    }

    if (msg === 'mod no longer exists') {
        return {
            message: 'Mod no longer exists (removed or renamed). Download will continue without this mod',
            suggestion: 'Remove this mod from the cart'
        };
    }

    if (name === 'typeerror' && (msg.includes('failed to fetch') || msg.includes('networkerror'))) {
        return {
            message: 'Browser blocked the file download',
            suggestion: 'Disable AdBlock / uBlock / browser extensions, or try Incognito mode (Ctrl+Shift+N)'
        };
    }

    if (msg.includes('timeout') || msg.includes('aborted') || name === 'aborterror') {
        return {
            message: 'File download timed out',
            suggestion: 'Check your internet connection and try again'
        };
    }

    if (msg.includes('jszip') || (filePath === 'pack' && msg.includes('script'))) {
        return {
            message: 'Failed to load JSZip library',
            suggestion: 'Reload the page (F5) and try again. If that doesn\'t help - disable browser extensions'
        };
    }

    if (msg.includes('network') || msg.includes('net::')) {
        return {
            message: 'No internet connection',
            suggestion: 'Check your internet connection and try again'
        };
    }

    if (msg.includes('array buffer allocation failed') ||
        msg.includes('out of memory') ||
        msg.includes('allocation failed')) {
        return {
            message: 'Not enough memory to create the archive',
            suggestion: 'Try reducing the number of mods in the cart'
        };
    }

    return {
        message: error?.message || 'Unknown error',
        suggestion: 'Try reloading the page, disabling VPN, or switching to a different browser'
    };
}

const FETCH_CONNECT_TIMEOUT = 20000;
const FETCH_STALL_TIMEOUT = 30000;

async function fetchOnce(url, onProgress) {
    const controller = new AbortController();
    let timer = setTimeout(() => controller.abort(), FETCH_CONNECT_TIMEOUT);
    const bump = () => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(), FETCH_STALL_TIMEOUT);
    };
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const type = (response.headers.get('Content-Type') || '').toLowerCase();
        if (type.includes('text/html')) throw new Error('HTTP 404 (got HTML instead of a file)');

        const total = parseInt(response.headers.get('Content-Length') || '0', 10) || 0;
        bump();
        if (!response.body) return await response.blob();

        if (!onProgress) {
            if (typeof TransformStream === 'function') {
                const watchdog = new TransformStream({
                    transform(chunk, ctl) { bump(); ctl.enqueue(chunk); }
                });
                return await new Response(response.body.pipeThrough(watchdog)).blob();
            }
            clearTimeout(timer);
            return await response.blob();
        }

        const reader = response.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            loaded += value.length;
            bump();
            if (onProgress) onProgress(loaded, total);
        }
        return new Blob(chunks);
    } catch (err) {
        if (err.name === 'AbortError') throw new Error('Timeout');
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchWithRetry(urls, retries = 3, onProgress = null, onFallback = null) {
    const list = Array.isArray(urls) ? urls : [urls];
    const attempts = list.length > 1 ? Math.min(retries, 2) : retries;
    let lastError;

    for (let s = 0; s < list.length; s++) {
        const url = list[s];
        for (let i = 0; i < attempts; i++) {
            try {
                const blob = await fetchOnce(url, onProgress);
                return { ok: true, url, blob: async () => blob };
            } catch (error) {
                lastError = error;
                if (/HTTP 4\d\d/.test(error.message)) break;
                if (i < attempts - 1) {
                    await new Promise(r => setTimeout(r, 1000 * Math.pow(2, i)));
                }
            }
        }
        if (s < list.length - 1 && onFallback) onFallback(url, list[s + 1], lastError);
    }
    throw lastError;
}

const VPKMERGE_GITHUB_URLS = {
    win: 'https://raw.githubusercontent.com/h6rd/VPKMerge2/main/binaries/VPKMerge.exe',
    linux: 'https://raw.githubusercontent.com/h6rd/VPKMerge2/main/binaries/VPKMerge'
};

const VPKMERGE_GITHUB_TIMEOUT = 10000;

async function fetchBinaryWithProgress(url, { timeoutMs = VPKMERGE_GITHUB_TIMEOUT, onProgress = null } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        if (!onProgress || !response.body) {
            return await response.blob();
        }

        const contentLength = response.headers.get('Content-Length');
        const total = contentLength ? parseInt(contentLength, 10) : 0;
        let loaded = 0;

        const reader = response.body.getReader();
        const chunks = [];
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            loaded += value.length;
            onProgress(loaded, total);
        }
        return new Blob(chunks);
    } catch (err) {
        if (err.name === 'AbortError') throw new Error('Timeout');
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

async function getVPKMergeBlob(platform, addLog, onProgress = null) {
    const targetFileName = platform === 'win' ? 'VPKMerge.exe' : 'VPKMerge';
    try {
        addLog('Downloading VPKMerge from GitHub...', 'download');
        return await fetchBinaryWithProgress(VPKMERGE_GITHUB_URLS[platform], { onProgress });
    } catch (err) {
        addLog(`GitHub download failed (${err.message}), using local file...`, 'warning');
        await loadReleaseManifest();
        const localResponse = await fetchWithRetry(getFileUrls('VPKMerge', targetFileName), 3, onProgress);
        return await localResponse.blob();
    }
}

async function asyncPool(concurrency, iterable, iteratorFn) {
    const ret = [];
    const executing = new Set();
    for (const item of iterable) {
        const p = Promise.resolve().then(() => iteratorFn(item, iterable));
        ret.push(p);
        executing.add(p);
        const clean = () => executing.delete(p);
        p.then(clean).catch(clean);
        if (executing.size >= concurrency) {
            await Promise.race(executing);
        }
    }
    return Promise.all(ret);
}

let zipLibPromise = null;
function ensureZipLoaded() {
    if (typeof zip !== 'undefined') return Promise.resolve(zip);
    if (!zipLibPromise) {
        zipLibPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'assets/zip.min.js';
            script.onload = () => {
                if (typeof zip !== 'undefined') resolve(zip);
                else { zipLibPromise = null; reject(new Error('zip.js library not loaded')); }
            };
            script.onerror = () => { zipLibPromise = null; reject(new Error('Failed to load zip.js library')); };
            document.head.appendChild(script);
        });
    }
    return zipLibPromise;
}

async function packAndDownload() {
    if (cart.length === 0) return;
    const packBtn = document.getElementById('packBtn');
    const originalContent = packBtn.innerHTML;

    packBtn.disabled = true;
    window._packingInProgress = true;
    FaviconStatus.setWorking();
    packBtn.innerHTML = `
        <div class="spinner small"></div>
        Packing...
    `;

    const cartModal = document.getElementById('cartModal');
    const logPanel = document.getElementById('packLogPanel');
    const logContainer = document.getElementById('packLog');
    const statusText = document.getElementById('packStatus');
    const logHeader = logPanel.querySelector('.pack-log-header');

    cartModal.classList.add('expanded');
    logPanel.classList.add('active');
    logContainer.innerHTML = '';
    logHeader.innerHTML = `
        <m3e-loading-indicator variant="contained" aria-label="Packing progress"></m3e-loading-indicator>
        <h3>Packing Progress</h3>
    `;

    if (window._snakeGameReset) window._snakeGameReset();

    function addLog(message, type = 'info') {
        const entry = document.createElement('div');
        entry.className = `pack-log-entry ${type}`;

        const icons = {
            success: 'check_circle',
            error: 'error',
            warning: 'warning',
            info: 'info',
            extract: 'unarchive',
            archive: 'folder_zip',
            loading: 'cached',
            start: 'rocket_launch',
            download: 'download'
        };

        const highlightedMessage = message
            .replace(/Added (.*?)(?=$)/g, 'Added <span style="color: var(--md-sys-color-primary); font-weight: 600;">$1</span>');
        entry.innerHTML = `
    <span class="material-symbols-rounded">${icons[type]}</span>
    <span style="word-break: break-word;">${highlightedMessage}</span>
    `;

        logContainer.appendChild(entry);
        logContainer.scrollTop = logContainer.scrollHeight;
        return entry;
    }

    function createDownloadProgressEntry(label) {
        const entry = document.createElement('div');
        entry.className = 'pack-log-entry download';
        entry.innerHTML = `
            <span class="material-symbols-rounded">download</span>
            <span style="word-break: break-word;">${escapeHtml(label)}</span>
            <span class="download-size" style="margin-left: auto; opacity: 0.6; font-size: 0.8em; white-space: nowrap; padding-left: 8px;">connecting...</span>
        `;
        logContainer.appendChild(entry);
        logContainer.scrollTop = logContainer.scrollHeight;

        function formatMB(bytes) {
            return (bytes / (1024 * 1024)).toFixed(1);
        }

        function onProgress(loaded, total) {
            const sizeEl = entry.querySelector('.download-size');
            if (!sizeEl) return;
            if (total > 0) {
                sizeEl.textContent = `${formatMB(loaded)}/${formatMB(total)} MB`;
            } else {
                sizeEl.textContent = `${formatMB(loaded)} MB`;
            }
        }

        return { entry, onProgress };
    }

    let packSuccess = false;

    let packProgressTarget = 0;
    let packProgressCurrent = 0;
    let packProgressRaf = null;

    function setPackProgress(value) {
        packProgressTarget = value;
        if (packProgressRaf) return;
        function step() {
            packProgressCurrent += (packProgressTarget - packProgressCurrent) * 0.08;
            const bar = document.getElementById('packProgressBar');
            if (bar) bar.value = packProgressCurrent;
            if (Math.abs(packProgressTarget - packProgressCurrent) > 0.1) {
                packProgressRaf = requestAnimationFrame(step);
            } else {
                if (bar) bar.value = packProgressTarget;
                packProgressRaf = null;
            }
        }
        packProgressRaf = requestAnimationFrame(step);
    }

    const RENAME_CATEGORIES = ['trees', 'river', 'shaders', 'herofx', 'ranged-attack', 'hero-items', 'hero-icons', 'optimization', 'parts', 'creep-deny'];

    try {
        addLog('Starting pack creation...', 'start');

        const manifestOk = await loadReleaseManifest();
        if (!manifestOk) addLog('Releases manifest unavailable, using fallback sources', 'warning');

        await ensureZipLoaded();

        addLog(`Creating archive for ${cart.length} mods...`, 'archive');
        statusText.textContent = 'Creating archive...';
        const packProgressBar = document.getElementById('packProgressBar');
        packProgressCurrent = 0; packProgressTarget = 0; setPackProgress(0);

        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const timestamp = `${pad(now.getHours())}.${pad(now.getMinutes())}-${pad(now.getDate())}.${pad(now.getMonth() + 1)}`;
        const archiveName = `d2pfxPack-${timestamp}`;

        const blobWriter = new zip.BlobWriter('application/zip');
        const zipWriter = new zip.ZipWriter(blobWriter, { level: 0 });
        let zipWriterClosed = false;

        const existingFileNames = new Set();
        const modFileNames = {};
        const fileErrors = [];
        let processedCount = 0;

        const settings = (() => {
            try { return JSON.parse(localStorage.getItem('d2pfx_settings') || '{}'); } catch { return {}; }
        })();
        const selectedOS = settings.os || 'default';
        const isMacos = selectedOS === 'macos';

        const pakAllocator = createPakNameAllocator(existingFileNames, isMacos);

        const usedZipPaths = new Set();
        const addToRoot = async (path, blob) => {
            let finalPath = path;
            if (usedZipPaths.has(finalPath.toLowerCase())) {
                const slash = finalPath.lastIndexOf('/');
                const dot = finalPath.lastIndexOf('.');
                const hasExt = dot > slash + 1;
                const base = hasExt ? finalPath.slice(0, dot) : finalPath;
                const ext = hasExt ? finalPath.slice(dot) : '';
                let n = 1;
                while (usedZipPaths.has(`${base}_${n}${ext}`.toLowerCase())) n++;
                finalPath = `${base}_${n}${ext}`;
                console.warn(`Duplicate archive path "${path}" saved as "${finalPath}"`);
            }
            usedZipPaths.add(finalPath.toLowerCase());
            await zipWriter.add(finalPath, new zip.BlobReader(blob));
        };

        let zipQueuePromise = Promise.resolve();
        const enqueueZip = (fn) => {
            zipQueuePromise = zipQueuePromise.then(fn);
            return zipQueuePromise;
        };

        await asyncPool(8, cart, async (item) => {
            const { file: liveFile } = resolveItemFiles(item);
            const filePath = liveFile ? getFileUrls(item.categoryId, liveFile, true) : null;
            try {
                if (!liveFile) throw new Error('Mod no longer exists');

                const isExternalUrl = liveFile && liveFile.startsWith('http');
                let progressEntry = null;

                function formatMB(bytes) {
                    return (bytes / (1024 * 1024)).toFixed(0);
                }

                const MIN_SIZE_FOR_PROGRESS = 100 * 1024 * 1024;

                function onProgress(loaded, total) {
                    if (!progressEntry) return;
                    if (total > 0 && total < MIN_SIZE_FOR_PROGRESS) return;
                    const sizeEl = progressEntry.querySelector('.download-size');
                    if (!sizeEl) return;
                    if (total > 0) {
                        sizeEl.textContent = `${formatMB(loaded)}/${formatMB(total)} MB`;
                    } else {
                        sizeEl.textContent = `${formatMB(loaded)} MB`;
                    }
                }

                if (isExternalUrl) {
                    progressEntry = document.createElement('div');
                    progressEntry.className = 'pack-log-entry download';
                    progressEntry.innerHTML = `
                <span class="material-symbols-rounded">download</span>
                <span style="word-break: break-word;">${escapeHtml(item.name)}</span>
                <span class="download-size" style="margin-left: auto; opacity: 0.6; font-size: 0.8em; white-space: nowrap; padding-left: 8px;">connecting...</span>
            `;
                    logContainer.appendChild(progressEntry);
                    logContainer.scrollTop = logContainer.scrollHeight;
                }

                const response = await fetchWithRetry(filePath, 3, isExternalUrl ? onProgress : null, (failedUrl, nextUrl) => {
                    addLog(`${item.name}: ${getSourceLabel(failedUrl)} failed, trying ${getSourceLabel(nextUrl)}...`, 'warning');
                });
                const blob = await response.blob();

                if (progressEntry) progressEntry.remove();

                await enqueueZip(async () => {
                    try {
                        if (isZipFile(liveFile)) {
                            const zipReader = new zip.ZipReader(new zip.BlobReader(blob));
                            const entries = await zipReader.getEntries();

                            const mapsIndexOf = p => p.split('/').findIndex(s => s.toLowerCase() === 'maps');
                            const isMapsTerrain = item.categoryId === 'terrains' && entries.some(e => {
                                if (e.directory) return false;
                                const p = e.filename.replace(/\\/g, '/');
                                return mapsIndexOf(p) !== -1 && !p.toLowerCase().includes('!guide');
                            });

                            for (const entry of entries) {
                                if (entry.directory) continue;

                                const relativePath = entry.filename.replace(/\\/g, '/');

                                if (isMapsTerrain) {
                                    const parts = relativePath.split('/');
                                    const mi = mapsIndexOf(relativePath);
                                    if (mi === -1 || relativePath.toLowerCase().includes('!guide')) continue;

                                    const mapsBlob = await entry.getData(new zip.BlobWriter());
                                    const mapsPath = ['maps', ...parts.slice(mi + 1)].join('/');
                                    await addToRoot(`${archiveName}/mods/${mapsPath}`, mapsBlob);

                                    if (!modFileNames[item.name]) modFileNames[item.name] = [];
                                    modFileNames[item.name].push(mapsPath);
                                    continue;
                                }

                                const entryBlob = await entry.getData(new zip.BlobWriter());

                                if (item.categoryId === 'cursors' || item.categoryId === 'fonts') {
                                    await addToRoot(`${archiveName}/${relativePath}`, entryBlob);
                                } else {
                                    let fileName = relativePath.split('/').pop();
                                    if (fileName) {
                                        const isPriority = RENAME_CATEGORIES.includes(item.categoryId);
                                        let uniqueName;
                                        if (fileName.toLowerCase().endsWith('_dir.vpk')) {
                                            if (isPriority) {
                                                const prefix = isMacos ? '' : '!';
                                                uniqueName = pakAllocator.allocatePriority(prefix + fileName);
                                            } else {
                                                uniqueName = pakAllocator.allocateNormal();
                                            }
                                        } else {
                                            if (isPriority) {
                                                const prefix = isMacos ? '' : '!';
                                                fileName = prefix + fileName;
                                            }
                                            uniqueName = getUniqueFileName(fileName, existingFileNames);
                                        }
                                        await addToRoot(`${archiveName}/mods/${uniqueName}`, entryBlob);
                                        if (!modFileNames[item.name]) modFileNames[item.name] = [];
                                        modFileNames[item.name].push(uniqueName);
                                    }
                                }
                            }
                            await zipReader.close();
                        } else {
                            let fileName = liveFile;
                            const isPriority = RENAME_CATEGORIES.includes(item.categoryId);
                            let uniqueName;
                            if (fileName.toLowerCase().endsWith('_dir.vpk')) {
                                if (isPriority) {
                                    const prefix = isMacos ? '' : '!';
                                    uniqueName = pakAllocator.allocatePriority(prefix + fileName);
                                } else {
                                    uniqueName = pakAllocator.allocateNormal();
                                }
                            } else {
                                if (isPriority) {
                                    const prefix = isMacos ? '' : '!';
                                    fileName = prefix + fileName;
                                }
                                uniqueName = getUniqueFileName(fileName, existingFileNames);
                            }
                            await addToRoot(`${archiveName}/mods/${uniqueName}`, blob);
                            if (!modFileNames[item.name]) modFileNames[item.name] = [];
                            modFileNames[item.name].push(uniqueName);
                        }

                        addLog(`Added ${item.name}`, 'success');
                        processedCount++;
                        statusText.textContent = `Processing ${processedCount}/${cart.length} mods...`;
                        const progressBar = document.getElementById('packProgressBar');
                        setPackProgress((processedCount / cart.length) * 100);
                    } catch (zipErr) {
                        console.error(`Failed to add ${item.name} to archive:`, zipErr);
                        addLog(`❌ ${item.name}: failed to write to archive`, 'error');
                        fileErrors.push(item.name);
                    }
                });
            } catch (error) {
                console.error(`Error processing ${item.name}:`, error);
                const reason = diagnoseFetchError(error, filePath);
                enqueueZip(() => {
                    addLog(`❌ ${item.name}: ${reason.message}`, 'error');
                    addLog(reason.suggestion, 'warning');
                    fileErrors.push(item.name);
                });
            }
        });

        await zipQueuePromise;

        if (fileErrors.length > 0) {
            const compressed = await compressAssembly({
                name: 'Recovery Pack',
                items: cart
            });
            const mirrorUrl = `https://d2pfx.netlify.app/?pack=${compressed}`;
            addLog(`Errors found, follow this <a href="${mirrorUrl}" target="_blank" style="color: var(--md-sys-color-primary); text-decoration: underline; cursor: pointer; font-weight: 600;">LINK</a> and try again.`, 'error');
        }

        let modsListText = `╔══════════════════════════════════════════╗
              MODS IN THIS PACK
╚══════════════════════════════════════════╝\n\n`;

        const modsByCategory = {};
        cart.forEach(item => {
            const category = categories.find(cat => cat.id === item.categoryId);
            const categoryName = category ? translations[category.key] : item.categoryId;

            if (!modsByCategory[categoryName]) {
                modsByCategory[categoryName] = [];
            }
            modsByCategory[categoryName].push(item.name);
        });

        for (const [categoryName, mods] of Object.entries(modsByCategory)) {
            modsListText += `${categoryName}:\n`;
            mods.forEach(modName => {
                const fileNames = modFileNames[modName];
                const displayName = Array.isArray(fileNames) ? fileNames.join(', ') : (fileNames || '');
                modsListText += `  • ${modName} ➜ ${displayName}\n`;
            });
            modsListText += '\n';
        }

        modsListText += `╔══════════════════════════════════════════╗\n`;
        modsListText += `              TOTAL MODS: ${cart.length}\n`;
        modsListText += `      GENERATED: ${new Date().toLocaleString()}\n`;
        modsListText += `╚══════════════════════════════════════════╝\n`;
        modsListText += `      Thanks for downloading, have fun!`;

        await addToRoot(`${archiveName}/Mods.txt`, new Blob([modsListText], { type: 'text/plain' }));
        addLog('Mods list created', 'success');

        const guideText = `╔══════════════════════════════════════════╗
       Dota2PornFX Installation Guide
╚══════════════════════════════════════════╝

RU WINDOWS
═══════════
1. Откройте папку mods
2. Запустите VPKMerge.exe и дождитесь окончания
3. Откройте Steam, пкм по Dota2, посомотреть локальные файлы, перейдите в папку game
4. Переместите все файлы pak10_ (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk и тд) в папку с языком игры:
   • Для русского: dota 2 beta\\game\\dota_russian
   • Для английского: используйте последнюю вресию Minify (https://h6rd.github.io/Dota2PornFxWiki/ru/install.html)
- Если вы выбрали ландшафт, у вас будет папка maps, которую также надо переместить в папку языка игры вместе с файлами pak10.
- Если вы добавили курсор, у вас будет папка "Название Cursor" в ней вы должны запустить Install.bat (если bat не работает, переместите содержимое папки cursor в Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor)
- Если вы добавили шрифт, у вас будет папка "Название Font" в ней вы должны запустить Install.bat (если bat не работает, прочитайте guide.txt внутри папки)

5. Добавьте в параметры запуска игры:
   • Для русского: -language russian

При использовании VPKMerge могут возникнуть проблемы с отображением некоторых модов или героев
Если вы столкнулись с такой проблемой, пожалуйста, напишите в Discord: https://discord.gg/PBvG8D9MxT
Укажите, какие моды отображаются некорректно, и прикрепите полный список установленных модов из файла Mods.txt

Если у вас происходит краш игры с ошибкой: Failed to read 16 bytes или pak10.vpk corrupt
Не используйте VPKMerge, выполните ручную установку:
1. Переименуйте каждый повторяющийся .vpk файл в формат pakXX_dir.vpk (Используйте номера от 02 до 99 (pak02_dir.vpk, pak03_dir.vpk, pak10_dir.vpk и т.д.))
2. Файлы, в названии которых есть "!", должны иметь более высокий приоритет (Дайте им меньший номер (например pak02_dir.vpk))
3. Переместите все .vpk файлы в папку языка игры (dota_russia)
Учитывайте лимит: Максимальное число в названии 99, файлы после этого лимита не работают и могут вызывать краш
Если модов больше лимита: Удалите лишние или объедините их отдельно через VPKMerge и добавьте как один файл

Удаление
1. Удаление модов
   • Удалите все файлы pak10_ (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk и тд) из папки языка игры, которую вы использовали
   • Если использовали ландшафт, удалите папку maps из папки языка игры, которую вы использовали
2. Удаление шрифта
   • Запустите Uninstall.bat из папки шрифта, или вручную удалите папку Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\panorama\\fonts и проверьте целостность файлов игры
3. Удаление курсора
   • Скачайте стандартный курсор с сайта и установите его, или вручную удалите папку Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor и проверьте целостность файлов игры


EN WINDOWS
═══════════
1. Open the mods folder
2. Run VPKMerge.exe and wait until it finishes
3. Open Steam, right-click on Dota 2, select “Browse Local Files,” and navigate to the “game” folder
4. Create folder dota_russian in game folder
5. Put all pak10_ (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk etc) files in the folder dota_russian
6. Use fix by Egezenn (https://www.youtube.com/watch?v=Q_CGKRFoDn8)
- If you chosen terrain, you will have a folder "maps" it should also be moved to the language folder together with pak10_dir.vpk
- If you added a cursor, you will have the folder "Name Cursor" in it, you must run Install.bat (if bat does not work, move the contents of the cursor folder to Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor)
- If you added a font, you will have the folder "Name Font" in it, you must run Install.bat (if bat does not work, read guide.txt inside the folder)
6. Add to launch options: -language russian

When using VPKMerge, some mods or heroes may not display correctly
If you encounter this issue, please contact me on Discord: https://discord.gg/PBvG8D9MxT
Specify which mods are displaying incorrectly and attach the full list of installed mods from the Mods.txt file

If your game crashes with the error: Failed to read 16 bytes or pak10.vpk corrupt
Do not use VPKMerge, use manual installation:
1. Rename each duplicate .vpk file to the format pakXX_dir.vpk (use numbers from 02 to 99: pak02_dir.vpk, pak03_dir.vpk, pak10_dir.vpk, etc.)
2. Files that contain "!" in their name must have higher priority (assign them a lower number, e.g. pak02_dir.vpk)
3. Move all .vpk files to the game language folder (dota_123 or another)
Keep in mind the limit: maximum number in name is 99, files exceeding this limit will not work and may cause to crash
If you have more mods than the limit: remove the extra ones or merge them separately using VPKMerge and add them as a single file

Uninstall
1. Removing mods
   • Delete all pak10_ files (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk etc) from the game language folder you used
   • If you used a terrain, delete the maps folder from the game language folder you used
2. Removing the font
   • Run Uninstall.bat from the font folder, or manually delete the folder Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\panorama\\fonts and verify the integrity of game files
3. Removing the cursor
   • Download the default cursor from the website and install it, or manually delete the folder Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor and verify the integrity of game files


RU LINUX
═════════
1. Откройте папку mods в терминале
2. Сделайте VPKMerge исполняемым: chmod +x VPKMerge
3. Запустите VPKMerge: ./VPKMerge
4. Откройте Steam, пкм по Dota2, посмотреть локальные файлы, перейдите в папку game
5. Переместите все файлы pak10_(pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk и тд) в папку с языком игры:
   • Для русского: game/dota_russian
   • Для английского: используйте последнюю вресию Minify (https://h6rd.github.io/Dota2PornFxWiki/ru/install.html)
- Если вы выбрали ландшафт, у вас будет папка maps, которую также надо переместить в папку языка игры вместе с pak10_dir.vpk
- Если вы добавили курсор, у вас будет папка "Название Cursor", переместите содержимое папки cursor в Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor
- Если вы добавили шрифт, у вас будет папка "Название Font", прочитайте guide.txt внутри папки

6. Добавьте в параметры запуска игры:
   • Для русского: -language russian

При использовании VPKMerge могут возникнуть проблемы с отображением некоторых модов или героев
Если вы столкнулись с такой проблемой, пожалуйста, напишите в Discord: https://discord.gg/PBvG8D9MxT
Укажите, какие моды отображаются некорректно, и прикрепите полный список установленных модов из файла Mods.txt

Если у вас происходит краш игры с ошибкой: Failed to read 16 bytes или pak10.vpk corrupt
Не используйте VPKMerge, выполните ручную установку:
1. Переименуйте каждый повторяющийся .vpk файл в формат pakXX_dir.vpk (Используйте номера от 02 до 99 (pak02_dir.vpk, pak03_dir.vpk, pak10_dir.vpk и т.д.))
2. Файлы, в названии которых есть "!", должны иметь более высокий приоритет (Дайте им меньший номер (например pak02_dir.vpk))
3. Переместите все .vpk файлы в папку языка игры (dota_russian)
Учитывайте лимит: Максимальное число в названии 99, файлы после этого лимита не работают и могут вызывать краш
Если модов больше лимита: Удалите лишние или объедините их отдельно через VPKMerge и добавьте как один файл

Удаление
1. Удаление модов
   • Удалите все файлы pak10_ (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk и тд) из папки языка игры, которую вы использовали
   • Если использовали ландшафт, удалите папку maps из папки языка игры, которую вы использовали
2. Удаление шрифта
   • Запустите Uninstall.sh из папки шрифта, или вручную удалите папку Steam/steamapps/common/dota 2 beta/game/dota/panorama/fonts и проверьте целостность файлов игры
3. Удаление курсора
   • Скачайте стандартный курсор с сайта и установите его, или вручную удалите папку Steam/steamapps/common/dota 2 beta/game/dota/resource/cursor и проверьте целостность файлов игры


EN LINUX
═════════
1. Open the mods folder in terminal
2. Make VPKMerge executable: chmod +x VPKMerge
3. Run VPKMerge: ./VPKMerge
4. Open Steam, right-click on Dota 2, select “Browse Local Files,” and navigate to the “game” folder
5. Create folder dota_russian in game folder
6. Move all pak10_ (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk etc) files to dota_russian folder
7. Use fix by Egezenn (https://www.youtube.com/watch?v=Q_CGKRFoDn8)
- If you chosen terrain, you will have a folder "maps" it should also be moved to the language folder together with pak10_dir.vpk
- If you added a cursor, you will have a folder "Name Cursor", move the contents of the cursor folder to Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor
- If you added a font, you will have a folder "Name Font", read the guide.txt file inside the folder
7. Add to Dota 2 launch options: -language russian

When using VPKMerge, some mods or heroes may not display correctly
If you encounter this issue, please contact me on Discord: https://discord.gg/PBvG8D9MxT
Specify which mods are displaying incorrectly and attach the full list of installed mods from the Mods.txt file

If your game crashes with the error: Failed to read 16 bytes or pak10.vpk corrupt
Do not use VPKMerge, use manual installation:
1. Rename each duplicate .vpk file to the format pakXX_dir.vpk (use numbers from 02 to 99: pak02_dir.vpk, pak03_dir.vpk, pak10_dir.vpk, etc.)
2. Files that contain "!" in their name must have higher priority (assign them a lower number, e.g. pak02_dir.vpk)
3. Move all .vpk files to the game language folder (dota_123 or another)
Keep in mind the limit: maximum number in name is 99, files exceeding this limit will not work and may cause to crash
If you have more mods than the limit: remove the extra ones or merge them separately using VPKMerge and add them as a single file

Uninstall
1. Removing mods
   • Delete all pak10_ files (pak10_dir.vpk, pak10_000.vpk, pak10_001.vpk, pak10_002.vpk, pak10_003.vpk etc) from the game language folder you used
   • If you used a terrain, delete the maps folder from the game language folder you used
2. Removing the font
   • Run Uninstall.sh from the font folder, or manually delete the folder Steam/steamapps/common/dota 2 beta/game/dota/panorama/fonts and verify the integrity of game files
3. Removing the cursor
   • Download the default cursor from the website and install it, or manually delete the folder Steam/steamapps/common/dota 2 beta/game/dota/resource/cursor and verify the integrity of game files


RU MACOS
═════════
1. Откройте Steam, пкм по Dota2, посомотреть локальные файлы, перейдите в папку game
2. Переместите все файлы из папки mods в папку с языком игры:
   • Для русского: dota_russian
   • Для английского: используйте последнюю вресию Minify (https://h6rd.github.io/Dota2PornFxWiki/ru/install.html)
- Если вы выбрали ландшафт, у вас будет папка maps, которую также надо переместить в папку языка игры вместе с другими vpk файлами
- Если вы добавили курсор, у вас будет папка "Название Cursor", переместите содержимое папки cursor в Steam\\steamapps\\common\\dota 2 beta\\game\\dota\\resource\\cursor
- Если вы добавили шрифт, у вас будет папка "Название Font", прочитайте guide.txt внутри папки

3. Добавьте в параметры запуска игры:
   • Для русского: -language russian

Если вы столкнулись с такой проблемой, пожалуйста, напишите в Discord: https://discord.gg/PBvG8D9MxT
Укажите, какие моды отображаются некорректно, и прикрепите полный список установленных модов из файла Mods.txt

Удаление
1. Удаление модов
   • Удалите все файлы vpk из папки языка, которую вы использовали (в папке dota_russian не удаляйте файлы, названия которых начинаются на pak01)
   • Если использовали ландшафт, удалите папку maps из папки языка игры, которую вы использовали
2. Удаление шрифта
   • Удалите папку Steam/steamapps/common/dota 2 beta/game/dota/panorama/fonts и проверьте целостность файлов игры
3. Удаление курсора
   • Скачайте стандартный курсор с сайта и установите его, или вручную удалите папку Steam/steamapps/common/dota 2 beta/game/dota/resource/cursor и проверьте целостность файлов игры


EN MACOS
═════════
1. Open Steam, right-click on Dota 2, select “Browse Local Files,” and navigate to the “game” folder
2. Create folder dota_russian in game folder
3. Move all files from the mods folder to dota_russian folder
4. Use fix by Egezenn (https://www.youtube.com/watch?v=Q_CGKRFoDn8)
- If you selected a terrain, you will have a maps folder; move it to the same game language folder along with the other vpk files.
- If you added a cursor, you will have a folder named "Cursor Name"; move the contents of the cursor folder to: Steam/steamapps/common/dota 2 beta/game/dota/resource/cursor
- If you added a font, you will have a folder named "Font Name"; please read the guide.txt file inside that folder.

5. Add to your game launch options: -language russian

If you encounter any issues, please message us on Discord: https://discord.gg/PBvG8D9MxT
Please specify which mods are displaying incorrectly and attach Mods.txt file.

Uninstallation
1. Uninstalling mods:
   • Delete all vpk files from the dota_russian folder.
   • If you used a terrain, delete the maps folder.
2. Uninstalling fonts:
   • Delete the folder Steam/steamapps/common/dota 2 beta/game/dota/panorama/fonts and verify the integrity of the game files in Steam.
3. Uninstalling cursors:
   • Download the default cursor from the website and install it, or manually delete the folder Steam/steamapps/common/dota 2 beta/game/dota/resource/cursor and verify the integrity of the game files in Steam.
`;

        await addToRoot(`${archiveName}/Guide.txt`, new Blob([guideText], { type: 'text/plain' }));
        addLog('Guide added', 'success');

        const selectedLang = (settings.gameLang === 'default' || !settings.gameLang) ? 'english' : settings.gameLang;
        const customDotaPath = (settings.dotaPath || '').trim();
        const langFolderMap = {
            russian: 'dota_russian', english: 'dota_123', minify: 'dota_minify',
            koreana: 'dota_koreana', schinese: 'dota_schinese', tchinese: 'dota_tchinese',
            brazilian: 'dota_brazilian', latam: 'dota_latam', spanish: 'dota_spanish',
            french: 'dota_french', italian: 'dota_italian', german: 'dota_german',
            greek: 'dota_greek', thai: 'dota_thai', japanese: 'dota_japanese',
            portuguese: 'dota_portuguese', polish: 'dota_polish', danish: 'dota_danish',
            dutch: 'dota_dutch', finnish: 'dota_finnish', norwegian: 'dota_norwegian',
            swedish: 'dota_swedish', czech: 'dota_czech', hungarian: 'dota_hungarian',
            romanian: 'dota_romanian', bulgarian: 'dota_bulgarian', turkish: 'dota_turkish',
            vietnamese: 'dota_vietnamese'
        };
        const langFolder = langFolderMap[selectedLang] || 'dota_123';

    if (selectedOS !== 'macos') {    
        if (selectedOS === 'default') {
            const winProgress = createDownloadProgressEntry('VPKMerge');
            const linuxProgress = createDownloadProgressEntry('VPKMerge');

            const [exeResult, linuxResult] = await Promise.allSettled([
                getVPKMergeBlob('win', addLog, winProgress.onProgress),
                getVPKMergeBlob('linux', addLog, linuxProgress.onProgress)
            ]);

            winProgress.entry.remove();
            linuxProgress.entry.remove();

            if (exeResult.status === 'fulfilled') {
                await addToRoot(`${archiveName}/mods/VPKMerge.exe`, exeResult.value);
            } else {
                addLog(`VPKMerge.exe not loaded: ${exeResult.reason.message}`, 'warning');
            }

            if (linuxResult.status === 'fulfilled') {
                await addToRoot(`${archiveName}/mods/VPKMerge`, linuxResult.value);
            } else {
                addLog(`VPKMerge (Linux) not loaded: ${linuxResult.reason.message}`, 'warning');
            }

            if (exeResult.status === 'fulfilled' || linuxResult.status === 'fulfilled') {
                addLog('Added VPKMerge', 'success');
            } else {
                addLog('⚠️ Installation will continue without VPKMerge - download it separately', 'warning');
            }
        } else if (selectedOS === 'windows') {
            const progress = createDownloadProgressEntry('VPKMerge');
            try {
                const exeBlob = await getVPKMergeBlob('win', addLog, progress.onProgress);
                progress.entry.remove();
                await addToRoot(`${archiveName}/mods/VPKMerge.exe`, exeBlob);
                addLog('Added VPKMerge', 'success');
            } catch (err) {
                progress.entry.remove();
                addLog(`VPKMerge is not loaded: ${err.message}`, 'warning');
                addLog('⚠️ Installation will continue without VPKMerge - download it separately', 'warning');
            }
        } else {
            const progress = createDownloadProgressEntry('VPKMerge');
            try {
                const linuxBlob = await getVPKMergeBlob('linux', addLog, progress.onProgress);
                progress.entry.remove();
                await addToRoot(`${archiveName}/mods/VPKMerge`, linuxBlob);
                addLog('Added VPKMerge', 'success');
            } catch (err) {
                progress.entry.remove();
                addLog(`VPKMerge not loaded: ${err.message}`, 'warning');
                addLog('⚠️ Installation will continue without VPKMerge - download it separately', 'warning');
            }
        }
    }    

        const GENERATE_INSTALL_UNINSTALL_SCRIPTS = false;

        if (GENERATE_INSTALL_UNINSTALL_SCRIPTS) {
            if (selectedOS === 'windows') {
                addLog('Generating install script...', 'info');
                await addToRoot(`${archiveName}/Auto-Install.bat`, new Blob([generateWindowsBat(langFolder, customDotaPath)], { type: 'text/plain' }));
                addLog('Auto-Install.bat added', 'success');
                await addToRoot(`${archiveName}/Uninstall.bat`, new Blob([generateWindowsUninstallBat(langFolder, customDotaPath)], { type: 'text/plain' }));
                addLog('Uninstall.bat added', 'success');
            } else if (selectedOS === 'linux') {
                addLog('Generating install script...', 'info');
                await addToRoot(`${archiveName}/Auto-Install.sh`, new Blob([generateLinuxSh(langFolder, customDotaPath)], { type: 'text/plain' }));
                addLog('Auto-Install.sh added', 'success');
                await addToRoot(`${archiveName}/Uninstall.sh`, new Blob([generateLinuxUninstallSh(langFolder, customDotaPath)], { type: 'text/plain' }));
                addLog('Uninstall.sh added', 'success');
            }
        }

        addLog('Finalizing archive...', 'archive');
        statusText.textContent = 'Finalizing...';

        if (!zipWriterClosed) {
            zipWriterClosed = true;
            await zipWriter.close();
        }

        const zipBlob = await blobWriter.getData();

        addLog('Archive created, starting download...', 'success');
        statusText.textContent = 'Download starting...';

        const url = URL.createObjectURL(zipBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = archiveName + '.zip';
        link.click();
        URL.revokeObjectURL(url);

        try {
            const okItems = cart
                .filter(i => !fileErrors.includes(i.name))
                .map(i => ({ ...i, file: resolveItemFiles(i).file || i.file }));
            if (typeof trackCartDownloads === 'function') trackCartDownloads(okItems);
        } catch (_) { }

        showToast('Thanks for downloading, have fun!');
        addLog('Pack downloaded successfully!', 'download');

        logHeader.innerHTML = `
            <span class="material-symbols-rounded success">check_circle</span>
            <h3>Completed!</h3>
        `;

        setPackProgress(100);
        packSuccess = true;

        const failed = fileErrors.length;
        const total = cart.length;

        if (failed === 0) {
            FaviconStatus.setReady();
        } else if (failed >= total * 0.5) {
            FaviconStatus.setError();
        } else {
            FaviconStatus.setWarning();
        }

    } catch (error) {
        console.error('Pack error:', error);
        if (!zipWriterClosed) {
            zipWriterClosed = true;
            try { await zipWriter.close(); } catch (_) {}
        }
        const reason = diagnoseFetchError(error, 'pack');
        addLog(`❌ ${reason.message}`, 'error');
        addLog(`💡 ${reason.suggestion}`, 'warning');

        try {
            const compressed = await compressAssembly({
                name: 'Recovery Pack',
                items: cart
            });
            const mirrorUrl = `https://d2pfx.netlify.app/?pack=${compressed}`;
            addLog(`If errors persist, follow this <a href="${mirrorUrl}" target="_blank" style="color: var(--md-sys-color-primary); text-decoration: underline; cursor: pointer; font-weight: 600;">link</a> and try again.`, 'error');
        } catch (e) {
        }

        statusText.textContent = 'Failed!';

        logHeader.innerHTML = `
            <span class="material-symbols-rounded error">error</span>
            <h3>Failed!</h3>
        `;

        packSuccess = false;
        FaviconStatus.setError();
    } finally {
        window._packingInProgress = false;
        packBtn.disabled = false;
        packBtn.innerHTML = originalContent;

        const cartModalEl = document.getElementById('cartModal');
        if (!cartModalEl.classList.contains('active')) {
            ensureCartRendered();
            if (cartUI.asmDirty) renderAssembliesNow();
            cartModalEl.classList.add('active');
            cartModalEl.setAttribute('aria-hidden', 'false');
            document.getElementById('cartOverlay').classList.add('active');
            cartModalEl.classList.add('expanded');
            logPanel.classList.add('active');
            openModal();
        }
    }
}

function showReplaceModal(existingItem, newItem) {
    document.querySelector('.replace-modal-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.className = 'replace-modal-overlay';

    function getPreviewHtml(item, label) {
        const { preview } = resolveItemFiles(item);
        if (!preview) return `<div class="replace-preview-slot replace-preview-slot--empty"><span class="material-symbols-rounded">hide_image</span><span class="replace-preview-name">${escapeHtml(item.name)}</span></div>`;
        const src = cartPreviewSrc(item.categoryId, preview);
        const isVideo = preview.endsWith('.mp4');
        const media = isVideo
            ? `<video src="${src}" class="replace-preview-img" autoplay muted loop playsinline onerror="this.style.display='none'"></video>`
            : `<img src="${src}" alt="${escapeHtml(item.name)}" class="replace-preview-img" onerror="this.style.display='none'">`;
        return `<div class="replace-preview-slot"><span class="replace-preview-label">${escapeHtml(label)}</span>${media}<span class="replace-preview-name">${escapeHtml(item.name)}</span></div>`;
    }

    overlay.innerHTML = `
        <div class="replace-modal">
            <div class="replace-modal-header">
                <h2>Replace Mod?</h2>
            </div>
            <div class="replace-modal-previews">
                ${getPreviewHtml(existingItem, 'Current')}
                <div class="replace-preview-arrow"><span class="material-symbols-rounded">arrow_forward</span></div>
                ${getPreviewHtml(newItem, 'New')}
            </div>
            <div class="replace-modal-actions">
                <button id="replaceCancel" class="cart-clear-btn">
                    <span class="material-symbols-rounded">close</span> Cancel
                </button>
                <button id="replaceConfirm" class="cart-pack-btn">
                    <span class="material-symbols-rounded">sync</span> Replace
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    openModal();

    const closeModalFunc = () => {
        overlay.classList.remove('active');
        setTimeout(() => overlay.remove(), 200);
        closeModal();
    };

    document.getElementById('replaceCancel').addEventListener('click', closeModalFunc);
    document.getElementById('replaceConfirm').addEventListener('click', () => {
        removeFromCart(existingItem.id);
        cart.push(newItem);
        saveCart();
        updateCartBadge();
        renderCartItems();
        updateCartButtons();
        showToast('Replaced successfully');
        closeModalFunc();
    });

    requestAnimationFrame(() => overlay.classList.add('active'));
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        loadCart();
        loadAssemblies();
        setupCartModal();
        initSnakeGame();
        updateCartButtons();
        renderAssembliesList();
        loadSharedAssembly();
    });
} else {
    loadCart();
    loadAssemblies();
    setupCartModal();
    initSnakeGame();
    updateCartButtons();
    renderAssembliesList();
    loadSharedAssembly();
}

/* snake */
function initSnakeGame() {
    const GRID = 13;

    const USE_CUSTOM_ASSETS = true;
    const _prevBase = (typeof PREVIEWS_BASE !== 'undefined')
        ? PREVIEWS_BASE
        : ((location.hostname.endsWith('github.io') || new URLSearchParams(location.search).get('previews') === 'cdn')
            ? 'https://cdn.jsdelivr.net/gh/h6rd/Dota2PornFxWeb@mirror/assets/previews'
            : 'assets/previews');
    const HEAD_ICON_SRC = _prevBase + '/hueta/am.png';
    const FOOD_ICON_SRC = _prevBase + '/hueta/radiance.gif';

    const boardEl = document.getElementById('snakeBoard');
    const overlayEl = document.getElementById('snakeOverlay');
    const overlayTitle = document.getElementById('snakeOverlayTitle');
    const playBtn = document.getElementById('snakePlayBtn');
    const restartBtn = document.getElementById('snakeRestartBtn');
    const scoreEl = document.getElementById('snakeScore');
    const bestEl = document.getElementById('snakeBest');
    const tabLogs = document.getElementById('tabLogs');
    const tabGame = document.getElementById('tabGame');
    const logView = document.getElementById('packLogView');
    const gameView = document.getElementById('packGameView');
    const dpadBtns = document.querySelectorAll('.snake-dpad-btn');
    const cartModal = document.getElementById('cartModal');

    if (!boardEl || !tabLogs || !tabGame || !gameView || !logView) return;

    boardEl.style.gridTemplateColumns = `repeat(${GRID}, minmax(0, 1fr))`;
    boardEl.style.gridTemplateRows = `repeat(${GRID}, minmax(0, 1fr))`;

    const bgFragment = document.createDocumentFragment();
    for (let i = 0; i < GRID * GRID; i++) {
        const cell = document.createElement('div');
        cell.className = 'snake-cell';
        cell.style.gridColumn = (i % GRID) + 1;
        cell.style.gridRow = Math.floor(i / GRID) + 1;
        bgFragment.appendChild(cell);
    }
    boardEl.appendChild(bgFragment);

    const HEAD_SVG = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        <circle class="snake-eye" cx="8" cy="9" r="1.7"></circle>
        <circle class="snake-eye" cx="16" cy="9" r="1.7"></circle>
        <path class="snake-tongue" d="M12 15 L9.5 19.5 M12 15 L14.5 19.5" stroke-width="1.6" stroke-linecap="round" fill="none"></path>
    </svg>`;

    const FOOD_SVG = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
        <path class="snake-food-body" d="M12 8.6c-2.9-2.7-7.2-1-7.2 3.3C4.8 16.4 8.2 20.3 12 20.3s7.2-3.9 7.2-8.4c0-4.3-4.3-6-7.2-3.3z"></path>
        <path class="snake-food-stem" d="M11.5 8.3c-.3-1.6.4-3.3 1.9-4.2.2 1.8-.6 3.4-1.9 4.2z"></path>
        <path class="snake-food-leaf" d="M13.3 4.5c1.1-.7 2.5-.5 3.3.4-.9.8-2.3 1-3.3-.4z"></path>
    </svg>`;

    const HEAD_CONTENT = USE_CUSTOM_ASSETS
        ? `<img src="${HEAD_ICON_SRC}" alt="" draggable="false">`
        : HEAD_SVG;

    const FOOD_CONTENT = USE_CUSTOM_ASSETS
        ? `<img src="${FOOD_ICON_SRC}" alt="" draggable="false">`
        : FOOD_SVG;

    let snake, direction, nextDirection, food, score, best, running, gameOver, loopTimeout, speed;

    best = parseInt(localStorage.getItem('d2pfx_snake_best') || '0', 10) || 0;
    bestEl.textContent = best;

    function randCell() {
        return {
            x: Math.floor(Math.random() * GRID),
            y: Math.floor(Math.random() * GRID)
        };
    }

    function placeFood() {
        let cell;
        do {
            cell = randCell();
        } while (snake.some(s => s.x === cell.x && s.y === cell.y));
        food = cell;
    }

    function resetState() {
        const mid = Math.floor(GRID / 2);
        snake = [{ x: mid, y: mid }, { x: mid - 1, y: mid }, { x: mid - 2, y: mid }];
        direction = { x: 1, y: 0 };
        nextDirection = { x: 1, y: 0 };
        score = 0;
        speed = 150;
        running = false;
        gameOver = false;
        scoreEl.textContent = '0';
        playBtn.innerHTML = `<span class="material-symbols-rounded">play_arrow</span> Play`;
        overlayTitle.innerHTML = 'Waiting for the pack? Play a round.';
        placeFood();
        render();
    }

    function headRotation() {
        if (direction.x === 1) return 90;
        if (direction.x === -1) return -90;
        if (direction.y === 1) return 180;
        return 0;
    }

    function render() {
        boardEl.querySelectorAll('.snake-piece').forEach(el => el.remove());

        snake.forEach((seg, i) => {
            const el = document.createElement('div');
            el.style.gridColumn = seg.x + 1;
            el.style.gridRow = seg.y + 1;
            if (i === 0) {
                el.className = 'snake-piece snake-head';
                // el.style.transform = `rotate(${headRotation()}deg)`; 
                el.innerHTML = HEAD_CONTENT;
            } else {
                el.className = 'snake-piece snake-segment';
            }
            boardEl.appendChild(el);
        });

        const foodEl = document.createElement('div');
        foodEl.className = 'snake-piece snake-food';
        foodEl.style.gridColumn = food.x + 1;
        foodEl.style.gridRow = food.y + 1;
        foodEl.innerHTML = FOOD_CONTENT;
        boardEl.appendChild(foodEl);
    }

    function tick() {
        if (!running) return;
        direction = nextDirection;
        const head = snake[0];
        const newHead = { x: head.x + direction.x, y: head.y + direction.y };

        const hitsWall = newHead.x < 0 || newHead.x >= GRID || newHead.y < 0 || newHead.y >= GRID;
        const hitsSelf = snake.some(s => s.x === newHead.x && s.y === newHead.y);

        if (hitsWall || hitsSelf) {
            endGame();
            return;
        }

        snake.unshift(newHead);

        if (newHead.x === food.x && newHead.y === food.y) {
            score += 10;
            scoreEl.textContent = score;
            if (score > best) {
                best = score;
                bestEl.textContent = best;
                localStorage.setItem('d2pfx_snake_best', String(best));
            }
            speed = Math.max(75, speed - 2);
            placeFood();
        } else {
            snake.pop();
        }

        render();
        loopTimeout = setTimeout(tick, speed);
    }

    function startGame() {
        resetState();
        running = true;
        overlayEl.classList.add('hidden');
        clearTimeout(loopTimeout);
        loopTimeout = setTimeout(tick, speed);
    }

    function endGame() {
        running = false;
        gameOver = true;
        clearTimeout(loopTimeout);
        overlayTitle.innerHTML = `Game over<span class="snake-overlay-score">${score}</span>`;
        playBtn.innerHTML = `<span class="material-symbols-rounded">replay</span> Play again`;
        overlayEl.classList.remove('hidden');
    }

    function pauseGame() {
        running = false;
        clearTimeout(loopTimeout);
    }

    function resumeGame() {
        if (gameOver || !snake || !gameView.classList.contains('active')) return;
        if (overlayEl.classList.contains('hidden') === false) return;
        running = true;
        loopTimeout = setTimeout(tick, speed);
    }

    function setDirection(dx, dy) {
        if (!running) return;
        if (direction.x === -dx && direction.y === -dy) return;
        nextDirection = { x: dx, y: dy };
    }

    playBtn.addEventListener('click', startGame);
    restartBtn.addEventListener('click', startGame);

    dpadBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const dir = btn.dataset.dir;
            if (dir === 'up') setDirection(0, -1);
            if (dir === 'down') setDirection(0, 1);
            if (dir === 'left') setDirection(-1, 0);
            if (dir === 'right') setDirection(1, 0);
        });
    });

    document.addEventListener('keydown', (e) => {
        if (!gameView.classList.contains('active')) return;
        if (!cartModal || !cartModal.classList.contains('active')) return;

        if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter') {
            if (!overlayEl.classList.contains('hidden')) {
                startGame();
                e.preventDefault();
            }
            return;
        }

        switch (e.key) {
            case 'ArrowUp': setDirection(0, -1); e.preventDefault(); break;
            case 'ArrowDown': setDirection(0, 1); e.preventDefault(); break;
            case 'ArrowLeft': setDirection(-1, 0); e.preventDefault(); break;
            case 'ArrowRight': setDirection(1, 0); e.preventDefault(); break;
        }

        switch (e.code) {
            case 'KeyW': setDirection(0, -1); e.preventDefault(); break;
            case 'KeyS': setDirection(0, 1); e.preventDefault(); break;
            case 'KeyA': setDirection(-1, 0); e.preventDefault(); break;
            case 'KeyD': setDirection(1, 0); e.preventDefault(); break;
        }
    });

    let touchStartX = 0, touchStartY = 0;
    boardEl.addEventListener('touchstart', (e) => {
        const t = e.touches[0];
        touchStartX = t.clientX;
        touchStartY = t.clientY;
    }, { passive: true });

    boardEl.addEventListener('touchend', (e) => {
        const t = e.changedTouches[0];
        const dx = t.clientX - touchStartX;
        const dy = t.clientY - touchStartY;
        if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
        if (Math.abs(dx) > Math.abs(dy)) {
            setDirection(dx > 0 ? 1 : -1, 0);
        } else {
            setDirection(0, dy > 0 ? 1 : -1);
        }
    }, { passive: true });

    function switchTab(view) {
        const isGame = view === 'game';
        tabGame.classList.toggle('active', isGame);
        tabLogs.classList.toggle('active', !isGame);
        gameView.classList.toggle('active', isGame);
        logView.classList.toggle('active', !isGame);

        if (isGame) {
            resumeGame();
        } else {
            pauseGame();
            const logContainer = document.getElementById('packLog');
            if (logContainer) {
                logContainer.scrollTop = logContainer.scrollHeight;
            }
        }
    }

    tabLogs.addEventListener('click', () => switchTab('logs'));
    tabGame.addEventListener('click', () => switchTab('game'));

    window._snakeGamePause = pauseGame;
    window._snakeGameReset = () => {
        pauseGame();
        overlayEl.classList.remove('hidden');
        resetState();
    };

    resetState();
}

async function compressAssembly(assembly) {
    const json = JSON.stringify({
        name: assembly.name,
        items: assembly.items.map(item => ({
            n: item.name,
            c: item.categoryId,
            g: item.groupId
        }))
    });

    const stream = new CompressionStream('deflate-raw');
    const writer = stream.writable.getWriter();
    writer.write(new TextEncoder().encode(json));
    writer.close();

    const compressed = await new Response(stream.readable).arrayBuffer();
    const bytes = new Uint8Array(compressed);

    let binary = '';
    bytes.forEach(b => binary += String.fromCharCode(b));

    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function decompressAssembly(compressed) {
    try {
        const standard = compressed.replace(/-/g, '+').replace(/_/g, '/');
        const padded = standard + '=='.slice(0, (4 - standard.length % 4) % 4);
        const binary = atob(padded);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));

        const stream = new DecompressionStream('deflate-raw');
        const writer = stream.writable.getWriter();
        writer.write(bytes);
        writer.close();

        const decompressed = await new Response(stream.readable).arrayBuffer();
        const json = new TextDecoder().decode(decompressed);
        const data = JSON.parse(json);

        const items = data.items.map(item => {
            const categoryId = item.c;
            const groupId = item.g || null;
            return {
                id: groupId ? `${categoryId}-${groupId}-${item.n}` : `${categoryId}-${item.n}`,
                name: item.n,
                categoryId,
                groupId
            };
        });

        return { name: data.name, items };
    } catch (e) {
        try {
            const data = JSON.parse(decodeURIComponent(atob(compressed)));
            const items = data.items.map(item => {
                const categoryId = item.c;
                const groupId = item.g || null;
                return {
                    id: groupId ? `${categoryId}-${groupId}-${item.n}` : `${categoryId}-${item.n}`,
                    name: item.n,
                    categoryId,
                    groupId
                };
            });
            return { name: data.name, items };
        } catch (e2) {
            console.error('Failed to decompress pack:', e2);
            return null;
        }
    }
}

function generateShortCode() {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
}

async function shareAssembly(assemblyId) {
    const assembly = savedAssemblies.find(a => a.id === assemblyId);
    if (!assembly) return;

    const compressed = await compressAssembly(assembly);
    const baseUrl = window.location.origin + window.location.pathname;
    const longUrl = `${baseUrl}?pack=${compressed}`;

    try {
        const shortCode = generateShortCode();

        const response = await fetch('https://share.d2pfx.workers.dev/api/shorten', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                code: shortCode,
                url: longUrl
            })
        });

        if (!response.ok) throw new Error('Failed to shorten URL');

        const data = await response.json();
        const shortUrl = data.shortUrl;

        copyToClipboard(
            shortUrl,
            `Share link copied for <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(assembly.name)}</span>`
        );
    } catch (e) {
        console.error('Error creating short link:', e);
        copyToClipboard(
            longUrl,
            `Share link copied for <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(assembly.name)}</span>`
        );
    }
}

async function loadSharedAssembly() {
    const params = new URLSearchParams(window.location.search);
    const packData = params.get('pack');

    if (!packData) return;

    const assembly = await decompressAssembly(packData);
    if (!assembly) {
        showToast('Invalid pack link');
        return;
    }

    if (cart.length > 0 && savedAssemblies.length < MAX_ASSEMBLIES) {
        const recovery = {
            id: Date.now().toString(),
            name: 'Recovery Pack',
            items: cart.map(item => ({ ...item })),
            date: new Date().toISOString()
        };
        savedAssemblies.push(recovery);
        saveAssemblies();
        showToast('Previous cart saved as <span style="color: var(--md-sys-color-shit); font-weight: bold;">Recovery Pack</span>');
    }

    cart = [...assembly.items];
    saveCart();
    updateCartBadge();
    renderCartItems();
    updateCartButtons();
    renderAssembliesList();

    showToast(`Loaded pack <span style="color: var(--md-sys-color-shit); font-weight: bold;">${escapeHtml(assembly.name)}</span>`);

    window.history.replaceState({}, '', window.location.pathname);

    const cartButton = document.getElementById('cartButton');
    if (cartButton) cartButton.click();
}

function importModsTxt(file) {
    const reader = new FileReader();
    reader.onload = function (e) {
        const text = e.target.result;
        const lines = text.split('\n');

        // reverse mapping
        const translationReverse = {};
        categories.forEach(cat => {
            const translated = translations[cat.key];
            if (translated) translationReverse[translated.toLowerCase()] = cat.id;
        });

        const allMods = [];
        Object.entries(modsData).forEach(([categoryId, data]) => {
            if (Array.isArray(data)) {
                data.forEach(mod => {
                    if (mod.styles) {
                        mod.styles.forEach(s => {
                            allMods.push({ name: mod.name + ' ' + s.label.replace('Style ', ''), categoryId, groupId: null, preview: s.preview, file: s.file });
                        });
                    } else {
                        allMods.push({ name: mod.name, categoryId, groupId: null, preview: mod.preview, file: mod.file });
                    }
                });
            } else if (data?.groups) {
                data.groups.forEach(group => {
                    group.mods.forEach(mod => {
                        if (mod.styles) {
                            mod.styles.forEach(s => {
                                allMods.push({ name: mod.name + ' ' + s.label.replace('Style ', ''), categoryId, groupId: group.id, preview: s.preview, file: s.file });
                            });
                        } else {
                            allMods.push({ name: mod.name, categoryId, groupId: group.id, preview: mod.preview, file: mod.file });
                        }
                    });
                });
            }
        });

        let currentCategoryId = null;
        let imported = 0;
        const notFound = [];

        cart = [];

        lines.forEach(line => {
            const catMatch = line.match(/^([A-Za-z][^:•╔╚═\n]+):\s*$/);
            if (catMatch) {
                const catName = catMatch[1].trim().toLowerCase();
                currentCategoryId = translationReverse[catName] || null;
                return;
            }

            const modMatch = line.match(/^\s*•\s*(.+?)\s*➜/);
            if (modMatch && currentCategoryId) {
                const modName = modMatch[1].trim();
                const found = allMods.find(m =>
                    m.name === modName && m.categoryId === currentCategoryId
                );
                if (found) {
                    const id = found.groupId
                        ? `${found.categoryId}-${found.groupId}-${found.name}`
                        : `${found.categoryId}-${found.name}`;

                    if (!cart.find(c => c.id === id)) {
                        cart.push({
                            id,
                            name: found.name,
                            file: found.file || '',
                            categoryId: found.categoryId,
                            groupId: found.groupId,
                            preview: found.preview || ''
                        });
                        imported++;
                    }
                } else {
                    notFound.push(`${modName} (${currentCategoryId})`);
                }
            }
        });

        saveCart();
        updateCartBadge();
        renderCartItems();
        updateCartButtons();

        let msg = `Imported <b>${imported}</b> mods from <span style="color: var(--md-sys-color-primary); font-weight: 600;">Mods.txt</span>`;
        if (notFound.length > 0) {
            console.warn('Mods not found:', notFound);
            msg += `, <b>${notFound.length}</b> not found`;
        }
        showToast(msg);
        vibrate(20);
    };
    reader.readAsText(file);
}

/* favicon status */
const FaviconStatus = (() => {
    const SIZE = 32;
    const DOT_R = 7;

    let originalHref = null;
    let linkEl = null;
    let icons = {};
    let prepared = false;

    function ensureLink() {
        if (linkEl) return;
        linkEl = document.querySelector("link[rel*='icon']");
        if (!linkEl) {
            linkEl = document.createElement('link');
            linkEl.rel = 'icon';
            document.head.appendChild(linkEl);
        }
        if (!originalHref) originalHref = linkEl.href || 'assets/favicon.ico';
    }

    function loadImage(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    function drawDot(ctx, color) {
        const x = SIZE - DOT_R - 2;
        const y = SIZE - DOT_R - 2;

        ctx.beginPath();
        ctx.arc(x, y, DOT_R + 1.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(x, y, DOT_R, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }

    async function prepare() {
        if (prepared) return;
        ensureLink();

        const img = await loadImage(originalHref);
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext('2d');

        const paintBase = () => {
            ctx.clearRect(0, 0, SIZE, SIZE);
            if (img) {
                ctx.drawImage(img, 0, 0, SIZE, SIZE);
            } else {
                ctx.fillStyle = '#1a1a1a';
                ctx.fillRect(0, 0, SIZE, SIZE);
            }
        };

        const outline = getComputedStyle(document.documentElement)
            .getPropertyValue('--md-sys-color-outline')
            .trim() || '#9aa0a6';

        const accent = getComputedStyle(document.documentElement)
            .getPropertyValue('--md-sys-color-primary')
            .trim() || '#7b00ff';

        const error = getComputedStyle(document.documentElement)
            .getPropertyValue('--md-sys-color-error')
            .trim() || '#e21313';

        const colors = {
            working: outline,
            ready: accent,
            warning: '#db9c15',
            error: error
        };

        for (const [key, color] of Object.entries(colors)) {
            paintBase();
            drawDot(ctx, color);
            icons[key] = canvas.toDataURL('image/png');
        }

        prepared = true;
    }

    async function set(status) {
        await prepare();
        if (icons[status]) linkEl.href = icons[status];
    }

    function clear() {
        ensureLink();
        if (originalHref) linkEl.href = originalHref;
    }

    return {
        setWorking: () => set('working'),
        setReady: () => set('ready'),
        setWarning: () => set('warning'),
        setError: () => set('error'),
        clear
    };
})();
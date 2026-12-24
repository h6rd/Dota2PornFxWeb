/* Shared interface translations. Catalog data remains in constants.json. */
(function () {
    'use strict';

    const KEY = 'd2pfx_settings';
    const languages = [
        { code: 'en', label: 'English', short: 'EN' },
        { code: 'ru', label: 'Русский', short: 'RU' },
        { code: 'zh', label: '简体中文', short: '中文' }
    ];
    const extra = {
        en: {
            back: 'Back', 'search-placeholder': 'Search mods...', 'search-hint-file': 'search by file name', 'search-hint-author': 'search by author',
            'all-categories': 'All categories', menu: 'Menu', notes: 'Notes', settings: 'Settings', cart: 'Cart', language: 'Language', close: 'Close',
            'home-title': 'Dota 2 Mods', 'home-description': 'Browse and download community made mods for Dota 2', 'latest-updates': 'Latest updates',
            'categories-title': 'Categories', 'sort-default': 'Default', 'sort-name': 'Name', 'sort-newest': 'Newest', 'no-results': 'No results found',
            'no-mods-available': 'No mods available in this category yet.', 'about-title': 'About this project',
            'about-welcome': 'Welcome!', 'about-text': 'A community catalogue of Dota 2 mods. Browse by category or search for something specific.',
            'how-to-use': 'How to use', 'how-step-1': 'Choose a category or search the catalogue', 'how-step-2': 'Browse the available mods',
            'how-step-3': 'Select a mod to download it or add it to your cart', 'how-step-4': 'Follow the installation guide for help',
            'support-donate': 'Support & Donate', 'made-by': 'Made by', 'not-affiliated': 'Not affiliated with Valve or Dota 2',
            'footer-tagline': 'A community-made Dota 2 mod catalogue with hero cosmetics, visual effects, HUDs, sounds, tools and more.',
            'footer-help': 'Help', 'footer-stuff': 'Stuff', 'footer-links': 'Links', 'footer-install': 'How to install', 'footer-wiki': 'Wiki & Guides',
            'footer-support': 'Support', 'footer-stats': 'Stats', 'footer-minify': 'Minify', 'footer-manager': 'Mod Manager', 'footer-source': 'Source Code',
            'footer-discord': 'Discord Server', 'footer-authors': 'Mod authors', 'footer-sources': 'Sources', 'footer-star-title': 'Enjoying the mods?', 'footer-star-button': 'Star on GitHub',
            'tool-wallpaper-title': 'Wallpaper Creator', 'tool-banners-title': 'Banner Editor', 'tool-logos-title': 'Logo Editor',
            'special-thanks': 'Special thanks to content creators', 'dota-language': 'Game language', appearance: 'Appearance', interface: 'Interface',
            system: 'System', account: 'Account', theme: 'Theme', 'theme-auto': 'Auto', 'theme-dark': 'Dark', 'theme-light': 'Light',
            'compact-view': 'Compact view', 'seasonal-themes': 'Seasonal themes', 'content-filter': 'Content filter', 'hide-anime': 'Hide anime mods',
            'hide-adult': 'Hide adult (18+) mods', export: 'Export', import: 'Import', save: 'Save', cancel: 'Cancel', 'choose-os': 'Choose your OS',
            'game-language': 'Game language', 'dota2-path': 'Dota 2 folder', optional: '(Optional)', 'auto-detect': 'Auto detect', 'lets-go': "Let's go",
            'cart-title': 'Cart', 'cart-empty-title': 'Your cart is empty', 'cart-empty-hint': 'Add mods using the plus button on a mod card.',
            'addToCart': 'Add to cart', download: 'Download', source: 'Source', author: 'Author', sender: 'Submitted by', guide: 'Guide', preview: 'Preview',
            bug: 'Report an issue', 'how-to-install': 'How to install?', 'sort-popular': 'Popular', 'language-saved': 'Language preference saved'
        },
        ru: {
            back: 'Назад', 'search-placeholder': 'Поиск модов...', 'search-hint-file': 'поиск по имени файла', 'search-hint-author': 'поиск по автору',
            'all-categories': 'Все категории', menu: 'Меню', notes: 'Заметки', settings: 'Настройки', cart: 'Корзина', language: 'Язык', close: 'Закрыть',
            'home-title': 'Моды для Dota 2', 'home-description': 'Находите и скачивайте моды для Dota 2 от сообщества', 'latest-updates': 'Последние обновления',
            'categories-title': 'Категории', 'sort-default': 'По умолчанию', 'sort-name': 'По названию', 'sort-newest': 'Сначала новые', 'no-results': 'Ничего не найдено',
            'no-mods-available': 'В этой категории пока нет модов.', 'about-title': 'О проекте', 'about-welcome': 'Добро пожаловать!',
            'about-text': 'Каталог модов для Dota 2, созданных сообществом. Выбирайте категорию или найдите нужное через поиск.',
            'how-to-use': 'Как пользоваться', 'how-step-1': 'Выберите категорию или воспользуйтесь поиском', 'how-step-2': 'Просмотрите доступные моды',
            'how-step-3': 'Откройте мод для скачивания или добавьте его в корзину', 'how-step-4': 'Следуйте инструкции по установке',
            'support-donate': 'Поддержать проект', 'made-by': 'Автор сайта:', 'not-affiliated': 'Не связан с Valve или Dota 2',
            'footer-tagline': 'Каталог модов Dota 2 от сообщества: модели героев, визуальные эффекты, HUD, звуки, инструменты и многое другое.',
            'footer-help': 'Помощь', 'footer-stuff': 'Полезное', 'footer-links': 'Ссылки', 'footer-install': 'Как установить', 'footer-wiki': 'Вики и гайды',
            'footer-support': 'Поддержка', 'footer-stats': 'Статистика', 'footer-minify': 'Minify', 'footer-manager': 'Менеджер модов', 'footer-source': 'Исходный код',
            'footer-discord': 'Сервер Discord', 'footer-authors': 'Авторы модов', 'footer-sources': 'Источники', 'footer-star-title': 'Нравятся моды?', 'footer-star-button': 'Поставить звезду на GitHub',
            'tool-wallpaper-title': 'Создание обоев', 'tool-banners-title': 'Редактор баннеров', 'tool-logos-title': 'Редактор логотипов',
            'special-thanks': 'Спасибо авторам контента', 'dota-language': 'Язык игры', appearance: 'Внешний вид', interface: 'Интерфейс',
            system: 'Система', account: 'Аккаунт', theme: 'Тема', 'theme-auto': 'Авто', 'theme-dark': 'Тёмная', 'theme-light': 'Светлая',
            'compact-view': 'Компактный вид', 'seasonal-themes': 'Сезонные темы', 'content-filter': 'Фильтр контента', 'hide-anime': 'Скрыть аниме-моды',
            'hide-adult': 'Скрыть моды 18+', export: 'Экспорт', import: 'Импорт', save: 'Сохранить', cancel: 'Отмена', 'choose-os': 'Выберите ОС',
            'game-language': 'Язык игры', 'dota2-path': 'Папка Dota 2', optional: '(необязательно)', 'auto-detect': 'Определить автоматически', 'lets-go': 'Начать',
            'cart-title': 'Корзина', 'cart-empty-title': 'Корзина пуста', 'cart-empty-hint': 'Добавьте моды кнопкой «+» на карточке мода.',
            addToCart: 'В корзину', download: 'Скачать', source: 'Источник', author: 'Автор', sender: 'Добавил', guide: 'Инструкция', preview: 'Предпросмотр',
            bug: 'Сообщить об ошибке', 'how-to-install': 'Как установить?', 'sort-popular': 'Популярные', 'language-saved': 'Язык сохранён'
        },
        zh: {
            back: '返回', 'search-placeholder': '搜索模组…', 'search-hint-file': '按文件名搜索', 'search-hint-author': '按作者搜索',
            'all-categories': '全部分类', menu: '菜单', notes: '说明', settings: '设置', cart: '购物车', language: '界面语言', close: '关闭',
            'home-title': 'Dota 2 模组', 'home-description': '浏览并下载社区制作的 Dota 2 模组', 'latest-updates': '最近更新',
            'categories-title': '分类', 'sort-default': '默认排序', 'sort-name': '名称', 'sort-newest': '最新', 'no-results': '未找到结果',
            'no-mods-available': '此分类暂时没有模组。', 'about-title': '关于本项目', 'about-welcome': '欢迎！',
            'about-text': '这里收录社区制作的 Dota 2 模组。可按分类浏览，也可搜索所需内容。', 'how-to-use': '使用方法',
            'how-step-1': '选择分类或搜索目录', 'how-step-2': '浏览可用模组', 'how-step-3': '打开模组下载，或将其加入购物车', 'how-step-4': '按照安装指南操作',
            'support-donate': '支持项目', 'made-by': '作者：', 'not-affiliated': '与 Valve 或 Dota 2 无关联', 'special-thanks': '感谢内容创作者',
            'footer-tagline': '社区制作的 Dota 2 模组目录，收录英雄外观、视觉效果、HUD、音效、工具等内容。',
            'footer-help': '帮助', 'footer-stuff': '其他项目', 'footer-links': '链接', 'footer-install': '安装指南', 'footer-wiki': '维基与指南',
            'footer-support': '支持', 'footer-stats': '统计', 'footer-minify': 'Minify', 'footer-manager': '模组管理器', 'footer-source': '源代码',
            'footer-discord': 'Discord 服务器', 'footer-authors': '模组作者', 'footer-sources': '来源', 'footer-star-title': '喜欢这些模组吗？', 'footer-star-button': '在 GitHub 上点星',
            'tool-wallpaper-title': '壁纸创建器', 'tool-banners-title': '横幅编辑器', 'tool-logos-title': '标志编辑器',
            'dota-language': '游戏语言', appearance: '外观', interface: '界面', system: '系统', account: '账户', theme: '主题', 'theme-auto': '自动',
            'theme-dark': '深色', 'theme-light': '浅色', 'compact-view': '紧凑视图', 'seasonal-themes': '季节主题', 'content-filter': '内容筛选',
            'hide-anime': '隐藏动漫模组', 'hide-adult': '隐藏成人（18+）模组', export: '导出', import: '导入', save: '保存', cancel: '取消',
            'choose-os': '选择操作系统', 'game-language': '游戏语言', 'dota2-path': 'Dota 2 文件夹', optional: '（可选）', 'auto-detect': '自动检测', 'lets-go': '开始使用',
            'cart-title': '购物车', 'cart-empty-title': '购物车为空', 'cart-empty-hint': '点击模组卡片上的加号即可添加。', addToCart: '加入购物车',
            download: '下载', source: '来源', author: '作者', sender: '提交者', guide: '指南', preview: '预览', bug: '反馈问题', 'how-to-install': '如何安装？',
            'sort-popular': '热门', 'language-saved': '语言偏好已保存'
        }
    };

    let current = 'en';
    let catalog = { en: {}, ru: {}, zh: {} };
    let dataReady = false;
    const waitingForData = [];
    const dict = code => Object.assign({}, catalog[code] || {}, extra[code] || {});
    function t(key, fallback) { const d = dict(current); return d[key] ?? dict('en')[key] ?? fallback ?? key; }
    function savedLanguage() {
        try { return JSON.parse(localStorage.getItem(KEY) || '{}').language; } catch (_) { return null; }
    }
    function storeLanguage(code) {
        try { const settings = JSON.parse(localStorage.getItem(KEY) || '{}'); settings.language = code; localStorage.setItem(KEY, JSON.stringify(settings)); } catch (_) {}
    }
    function apply(root = document) {
        root.querySelectorAll('[data-translate]').forEach(el => { if (!el.dataset.i18nFallback) el.dataset.i18nFallback = el.textContent; el.textContent = t(el.dataset.translate, el.dataset.i18nFallback); });
        root.querySelectorAll('[data-translate-placeholder]').forEach(el => { if (!el.dataset.i18nPlaceholderFallback) el.dataset.i18nPlaceholderFallback = el.placeholder; el.placeholder = t(el.dataset.translatePlaceholder, el.dataset.i18nPlaceholderFallback); });
        root.querySelectorAll('[data-translate-title]').forEach(el => { if (!el.dataset.i18nTitleFallback) el.dataset.i18nTitleFallback = el.title; el.title = t(el.dataset.translateTitle, el.dataset.i18nTitleFallback); });
        root.querySelectorAll('[data-translate-aria-label]').forEach(el => { if (!el.dataset.i18nAriaFallback) el.dataset.i18nAriaFallback = el.getAttribute('aria-label') || ''; el.setAttribute('aria-label', t(el.dataset.translateAriaLabel, el.dataset.i18nAriaFallback)); });
        root.querySelectorAll('[data-translate-html]').forEach(el => { if (!el.dataset.i18nHtmlFallback) el.dataset.i18nHtmlFallback = el.innerHTML; el.innerHTML = t(el.dataset.translateHtml, el.dataset.i18nHtmlFallback); });
    }
    function setLanguage(code, persist = true) {
        current = ['en', 'ru', 'zh'].includes(code) ? code : 'en';
        window.translations = dict(current);
        document.documentElement.lang = current === 'zh' ? 'zh-Hans' : current;
        if (persist) storeLanguage(current);
        apply();
        document.querySelectorAll('[data-lang]').forEach(el => {
            const active = el.dataset.lang === current;
            el.classList.toggle('active', active);
            if (active) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
        });
        const selected = languages.find(item => item.code === current);
        document.querySelectorAll('[data-lang-short]').forEach(el => { el.textContent = selected.short; });
        document.querySelectorAll('[data-lang-current]').forEach(el => { el.textContent = selected.label; });
        document.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang: current } }));
        return current;
    }
    function translateDynamic(root = document) {
        const strings = dict(current);
        root.querySelectorAll('[data-i18n-key]').forEach(el => { el.textContent = t(el.dataset.i18nKey, el.dataset.i18nFallback || el.textContent); });
        root.querySelectorAll('[data-i18n-placeholder-key]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholderKey, el.dataset.i18nPlaceholderFallback || el.placeholder); });
        root.querySelectorAll('[data-i18n-attr-key]').forEach(el => { el.setAttribute(el.dataset.i18nAttr || 'aria-label', t(el.dataset.i18nAttrKey, el.dataset.i18nAttrFallback || '')); });
        return strings;
    }
    async function ready(constants) {
        if (constants && constants.translations) {
            const source = constants.translations;
            if (source.en || source.ru || source.zh) catalog = source;
            else catalog.en = source;
        }
        dataReady = true;
        const requested = savedLanguage() || current || 'en';
        setLanguage(requested, false);
        waitingForData.splice(0).forEach(resolve => resolve(current));
        return current;
    }
    function onClick(event) {
        const choice = event.target.closest('[data-lang]');
        if (choice) {
            event.preventDefault();
            setLanguage(choice.dataset.lang);
            document.querySelectorAll('.language-menu.open').forEach(menu => menu.classList.remove('open'));
            if (choice.closest('.language-settings-options')) document.querySelectorAll('.language-settings-options [data-lang]').forEach(button => button.classList.toggle('active', button.dataset.lang === current));
            return;
        }
        const toggle = event.target.closest('[data-language-toggle]');
        if (toggle) {
            event.preventDefault(); const menu = document.querySelector(toggle.dataset.languageToggle);
            if (!menu) return;
            const open = !menu.classList.contains('open');
            document.querySelectorAll('.language-menu.open').forEach(item => item.classList.remove('open'));
            menu.classList.toggle('open', open); toggle.setAttribute('aria-expanded', String(open)); return;
        }
        if (!event.target.closest('.language-menu')) document.querySelectorAll('.language-menu.open').forEach(menu => menu.classList.remove('open'));
    }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelectorAll('.language-menu.open').forEach(menu => menu.classList.remove('open')); });
    document.addEventListener('i18n:change', () => {
        document.querySelectorAll('.language-settings-options [data-lang]').forEach(button => {
            const active = button.dataset.lang === current;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    });
    window.i18n = { ready, setLang: setLanguage, getLang: () => current, t, applyStatic: apply, translateDynamic, languages: () => languages.slice() };
    window.t = t;
    window.addEventListener('DOMContentLoaded', () => {
        const requested = savedLanguage() || 'en';
        current = requested;
        document.documentElement.lang = current === 'zh' ? 'zh-Hans' : current;
        if (dataReady) setLanguage(current, false);
        else document.querySelectorAll('.language-settings-options [data-lang]').forEach(button => button.classList.toggle('active', button.dataset.lang === current));
    });
})();

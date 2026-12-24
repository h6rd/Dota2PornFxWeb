(function () {
    var boot = document.getElementById('appBoot');
    var status = document.getElementById('appBootStatus');
    var started = performance.now();
    var finished = false;
    var texts = {
        en: ['Loading mods', 'Almost ready', 'Loading'],
        ru: ['Загружаем моды', 'Почти готово', 'Загрузка'],
        zh: ['正在加载模组', '即将完成', '加载中']
    };
    var lang = 'en';
    try {
        lang = JSON.parse(localStorage.getItem('d2pfx_settings') || '{}').language;
    } catch (e) { }
    var t = texts[lang] || texts.en;
    status.textContent = t[0];
    boot.setAttribute('aria-label', t[2]);
    document.documentElement.classList.add('app-booting');
    function whenCalm(callback) {
        var begin = performance.now();
        var last = begin;
        var calm = 0;
        requestAnimationFrame(function check(now) {
            calm = now - last < 34 ? calm + 1 : 0;
            last = now;
            if (calm >= 8 || now - begin > 3000) callback();
            else requestAnimationFrame(check);
        });
    }
    function step() {
        status.textContent = t[1];
    }
    function done() {
        if (finished) return;
        finished = true;
        step();
        setTimeout(function () {
            whenCalm(function () {
                boot.classList.add('is-done');
                setTimeout(function () {
                    boot.remove();
                    document.documentElement.classList.remove('app-booting');
                }, 750);
            });
        }, Math.max(0, 700 - (performance.now() - started)));
    }
    window.D2PFXBoot = { step: step, done: done };
    setTimeout(done, 10000);
})();
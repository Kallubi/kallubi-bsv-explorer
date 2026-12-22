/* Kallubi BSV Explorer v2 · Unified App Shell & Router */
(function () {
  'use strict';

  var I = window.KallubiI18N;
  var THEME_KEY = 'kallubi_v2_theme';
  var curView = 'home';
  var PANEL_IDS = ['wallet', 'aihub', 'paybutton', 'watch', 'batch', 'insc', 'qr', 'rich', 'kallubi', 'roadmap'];

  function $(id) { return document.getElementById(id); }

  function applyTheme(theme) {
    var t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    var isLight = t === 'light';
    var icon = isLight ? '☾' : '☀';
    if ($('themeIcon')) $('themeIcon').textContent = icon;
    if ($('mobThemeIcon')) $('mobThemeIcon').textContent = icon;
    if ($('mobThemeLbl')) $('mobThemeLbl').textContent = I.t(isLight ? 'themeDark' : 'themeLight');
  }

  function initTheme() {
    var sp = new URLSearchParams(window.location.search);
    var q = sp.get('theme');
    if (q === 'light' || q === 'dark') { applyTheme(q); return; }
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') { applyTheme(saved); return; }
    } catch (e) {}
    applyTheme('dark');
  }

  function syncLangButtons() {
    var lbl = I.getLang().toUpperCase();
    if ($('langToggle')) $('langToggle').textContent = lbl;
    if ($('mobLangVal')) $('mobLangVal').textContent = lbl;
    var isLight = document.documentElement.getAttribute('data-theme') === 'light';
    if ($('mobThemeLbl')) $('mobThemeLbl').textContent = I.t(isLight ? 'themeDark' : 'themeLight');
  }

  function showOnlyView(sectionId, navKey) {
    var all = ['home', 'markets', 'block', 'tx', 'address', 'network', 'live', 'tools', 'panel'];
    all.forEach(function (v) {
      var el = $('view-' + v);
      if (el) el.classList.toggle('hidden', v !== sectionId);
    });
    if (sectionId !== 'live' && window.KallubiLive) window.KallubiLive.close();

    document.querySelectorAll('[data-view]').forEach(function (el) {
      if (el.classList.contains('nav-btn') || el.classList.contains('mob-btn')) {
        el.classList.toggle('active', el.getAttribute('data-view') === navKey);
      }
    });
  }

  function navigate(view, param, skipHash) {
    if (view === 'scan') {
      navigate('home', null, skipHash);
      if ($('searchInput')) $('searchInput').focus();
      return;
    }

    var isPanel = PANEL_IDS.indexOf(view) !== -1;
    var valid = ['home', 'markets', 'block', 'tx', 'address', 'network', 'live', 'tools'];
    if (!isPanel && valid.indexOf(view) === -1) view = 'home';

    curView = view;
    if ($('searchBanner')) $('searchBanner').classList.add('hidden');
    closeDrawer();

    if (isPanel) {
      showOnlyView('panel', view === 'wallet' ? 'wallet' : 'tools');
    } else {
      var navActive = (view === 'block' || view === 'tx' || view === 'address') ? 'home' : view;
      showOnlyView(view, navActive);
    }

    if (!skipHash) {
      var nextHash = '#' + view + (param ? '/' + encodeURIComponent(param) : '');
      if (window.location.hash !== nextHash) {
        try { window.history.pushState(null, '', nextHash); } catch (e) { window.location.hash = nextHash; }
      }
    }

    if (isPanel && window.KallubiPanels) window.KallubiPanels.open(view);
    else if (view === 'markets' && window.KallubiMarkets) window.KallubiMarkets.open();
    else if (view === 'block' && param && window.KallubiBlock) window.KallubiBlock.open(param);
    else if (view === 'tx' && param && window.KallubiTx) window.KallubiTx.open(param);
    else if (view === 'address' && param && window.KallubiAddress) window.KallubiAddress.open(param);
    else if (view === 'network' && window.KallubiNetwork) window.KallubiNetwork.open();
    else if (view === 'live' && window.KallubiLive) window.KallubiLive.open();
    else if (view === 'tools' && window.KallubiTools) window.KallubiTools.open();

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function applyRouteFromUrl() {
    // 1. Check server-injected pretty URL deeplink (/tx/:id, /address/:id, /block/:id)
    var dl = document.querySelector('meta[name="kallubi-deeplink"]');
    if (dl && dl.content && !window.location.hash) {
      var idx = dl.content.indexOf(':');
      if (idx > 0) {
        navigate(dl.content.slice(0, idx), dl.content.slice(idx + 1), true);
        return;
      }
    }
    var pm = window.location.pathname.match(/^\/(tx|address|block)\/([^/]+)\/?$/);
    if (pm && !window.location.hash) {
      navigate(pm[1], decodeURIComponent(pm[2]), true);
      return;
    }

    // 2. Hash route (#wallet, #paybutton, #markets, #block/123, etc.)
    var hash = (window.location.hash || '').replace(/^#\/?/, '');
    if (hash) {
      var parts = hash.split('/');
      var v = parts[0];
      var p = parts[1] ? decodeURIComponent(parts[1]) : null;
      navigate(v, p, true);
      return;
    }

    // 3. Query params (?view=... or ?panel=... or ?tool=...)
    var sp = new URLSearchParams(window.location.search);
    if (sp.get('tx')) { navigate('tx', sp.get('tx').trim(), true); return; }
    if (sp.get('address') || sp.get('addr')) { navigate('address', (sp.get('address') || sp.get('addr')).trim(), true); return; }
    if (sp.get('block')) { navigate('block', sp.get('block').trim(), true); return; }
    var vq = sp.get('view') || sp.get('panel') || sp.get('tool') || 'home';
    var pq = sp.get('id') || sp.get('q') || null;
    navigate(vq, pq, true);
  }

  function showSearchBanner(msg) {
    $('searchBannerText').textContent = msg;
    $('searchBanner').classList.remove('hidden');
  }

  async function handleSearch(raw) {
    var q = (raw || '').trim();
    if (!q) { showSearchBanner(I.t('searchEmpty')); return; }
    if ($('searchInput')) $('searchInput').value = q;

    if (/^[0-9]{1,8}$/.test(q)) {
      navigate('block', q);
    } else if (/^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(q)) {
      navigate('address', q);
    } else if (/^[0-9a-fA-F]{64}$/.test(q)) {
      if (/^00000000/.test(q)) {
        navigate('block', q);
      } else {
        navigate('tx', q);
      }
    } else {
      showSearchBanner(I.t('searchUnknown', { q: q.slice(0, 48) }));
    }
  }

  function focusSearch() {
    if (curView !== 'home') navigate('home');
    if ($('searchInput')) {
      $('searchInput').focus();
      $('searchInput').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function closeDrawer() {
    if ($('moreDrawer')) $('moreDrawer').classList.add('hidden');
    if ($('moreBtn')) $('moreBtn').blur();
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function switchLang() {
    var next = I.getLang() === 'de' ? 'en' : 'de';
    I.setLang(next);
    document.documentElement.lang = next;
    I.applyI18N(document);
    syncLangButtons();
    if (window.KallubiHome && window.KallubiHome.onLangChange) window.KallubiHome.onLangChange();
    if (window.KallubiMarkets && window.KallubiMarkets.onLangChange) window.KallubiMarkets.onLangChange();
    if (window.KallubiNetwork && window.KallubiNetwork.onLangChange) window.KallubiNetwork.onLangChange();
    if (window.KallubiLive && window.KallubiLive.onLangChange) window.KallubiLive.onLangChange();
    if (window.KallubiTools && window.KallubiTools.onLangChange) window.KallubiTools.onLangChange();
    if (window.KallubiPanels && window.KallubiPanels.onLangChange) window.KallubiPanels.onLangChange();
  }

  function bindEvents() {
    document.querySelectorAll('[data-view]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        if (el.tagName === 'A') e.preventDefault();
        navigate(el.getAttribute('data-view'));
      });
    });

    if ($('topSearchTrigger')) $('topSearchTrigger').addEventListener('click', focusSearch);

    document.querySelectorAll('#heroExamples .ex-pill').forEach(function (pill) {
      pill.addEventListener('click', function () {
        var q = pill.getAttribute('data-query');
        if (q) handleSearch(q);
      });
    });

    $('themeToggle').addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
    });
    if ($('mobThemeBtn')) $('mobThemeBtn').addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
      closeDrawer();
    });

    $('langToggle').addEventListener('click', switchLang);
    if ($('mobLangBtn')) $('mobLangBtn').addEventListener('click', function () {
      switchLang();
      closeDrawer();
    });

    if ($('searchForm')) $('searchForm').addEventListener('submit', function (e) {
      e.preventDefault();
      handleSearch($('searchInput') ? $('searchInput').value : '');
    });

    if ($('searchBannerClose')) $('searchBannerClose').addEventListener('click', function () {
      $('searchBanner').classList.add('hidden');
    });

    if ($('moreBtn')) $('moreBtn').addEventListener('click', function () {
      $('moreDrawer').classList.toggle('hidden');
    });
    if ($('moreDrawer')) $('moreDrawer').addEventListener('click', function (e) {
      if (e.target === $('moreDrawer')) closeDrawer();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
        e.preventDefault();
        focusSearch();
      } else if (e.key === 'Escape') {
        closeDrawer();
      }
    });

    window.addEventListener('hashchange', applyRouteFromUrl);
    window.addEventListener('popstate', applyRouteFromUrl);
  }

  window.KallubiApp = {
    navigate: navigate,
    setView: navigate,
    search: handleSearch
  };

  I.applyI18N(document);
  document.documentElement.lang = I.getLang();
  initTheme();
  syncLangButtons();
  bindEvents();

  if (window.KallubiHome) window.KallubiHome.init();
  applyRouteFromUrl();
})();

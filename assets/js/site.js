/* ============================================================
   云母刀刀社 · 交互脚本（无依赖）
   导航 / 搜索 / 目录 / 图片预览 / 选手检索 / 内容维护辅助
   ============================================================ */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var body = doc.body;
  root.classList.add('js');

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var meta = body.dataset || {};
  var REPO = meta.repo || 'https://github.com/MicaDota2/homepage';
  var BRANCH = meta.branch || 'main';
  var WIKI_FOLDER = meta.wikiFolder || 'wiki';
  var POST_FOLDER = meta.postFolder || '_posts';

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function on(el, ev, fn, opts) { if (el) el.addEventListener(ev, fn, opts || false); }

  var kbdHint = $('.search-trigger__kbd');
  if (kbdHint && !/Mac|iPhone|iPad|iPod/i.test(navigator.platform || '')) kbdHint.textContent = 'Ctrl K';

  /* ---------- 1. Body scroll lock ---------- */
  function syncBodyLock() {
    var anyOpen = $$('.search-modal:not([hidden]), .confirm-modal:not([hidden]), .lightbox:not([hidden]), .mobile-nav:not([hidden]), .admin-modal:not([hidden])').length > 0;
    body.classList.toggle('modal-open', anyOpen);
  }

  /* ---------- 2. Mobile navigation ---------- */
  var mobileNav = $('#mobile-nav');
  var menuToggle = $('[data-menu-toggle]');
  var lastMenuFocus = null;

  function openMenu() {
    if (!mobileNav) return;
    lastMenuFocus = doc.activeElement;
    mobileNav.hidden = false;
    body.classList.add('nav-open');
    if (menuToggle) menuToggle.setAttribute('aria-expanded', 'true');
    syncBodyLock();
    var first = $('a, button', mobileNav);
    if (first) first.focus({ preventScroll: true });
  }
  function closeMenu(restoreFocus) {
    if (!mobileNav || mobileNav.hidden) return;
    mobileNav.hidden = true;
    body.classList.remove('nav-open');
    if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
    syncBodyLock();
    if (restoreFocus && lastMenuFocus) lastMenuFocus.focus({ preventScroll: true });
  }
  on(menuToggle, 'click', function () { mobileNav && mobileNav.hidden ? openMenu() : closeMenu(true); });
  $$('[data-menu-close]').forEach(function (el) { on(el, 'click', function () { closeMenu(true); }); });
  if (mobileNav) {
    $$('a', mobileNav).forEach(function (a) { on(a, 'click', function () { closeMenu(false); }); });
  }

  /* ---------- 3. Scroll reveal ---------- */
  var revealEls = $$('[data-reveal]');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  } else {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
    setTimeout(function () {
      revealEls.forEach(function (el) { if (!el.classList.contains('is-visible') && el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-visible'); });
    }, 900);
  }

  /* ---------- 4. Search modal ---------- */
  var searchIndex = Array.isArray(window.MICA_SEARCH) ? window.MICA_SEARCH : [];
  var searchModal = $('#search-modal');
  var searchInput = $('#search-input');
  var searchResults = $('#search-results');
  var searchEmpty = $('#search-empty');
  var searchCount = $('#search-count');
  var searchHint = $('#search-hint');
  var searchActive = 0;
  var searchMatches = [];
  var lastSearchFocus = null;

  function tokenize(q) {
    return q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  }
  function scoreEntry(entry, tokens) {
    if (!tokens.length) return 1;
    var title = (entry.title || '').toLowerCase();
    var subtitle = (entry.subtitle || '').toLowerCase();
    var keywords = (entry.keywords || '').toLowerCase();
    var summary = (entry.summary || '').toLowerCase();
    var type = (entry.type || '').toLowerCase();
    var hay = [title, subtitle, keywords, summary, type].join(' ');
    var score = 0;
    for (var i = 0; i < tokens.length; i++) {
      if (hay.indexOf(tokens[i]) === -1) return 0;
      if (title.indexOf(tokens[i]) !== -1) score += 120;
      if (subtitle.indexOf(tokens[i]) !== -1) score += 55;
      if (keywords.indexOf(tokens[i]) !== -1) score += 30;
      if (summary.indexOf(tokens[i]) !== -1) score += 12;
      if (type.indexOf(tokens[i]) !== -1) score += 25;
    }
    return score;
  }
  function appendHighlighted(parent, text, tokens) {
    text = text || '';
    parent.textContent = '';
    if (!tokens.length) { parent.textContent = text; return; }
    var lower = text.toLowerCase();
    var ranges = [];
    tokens.forEach(function (t) {
      var from = 0;
      while (from <= lower.length) {
        var idx = lower.indexOf(t, from);
        if (idx === -1) break;
        ranges.push([idx, idx + t.length]);
        from = idx + t.length;
      }
    });
    if (!ranges.length) { parent.textContent = text; return; }
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [];
    ranges.forEach(function (r) {
      var last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) { last[1] = Math.max(last[1], r[1]); }
      else merged.push([r[0], r[1]]);
    });
    var cursor = 0;
    merged.forEach(function (r) {
      if (r[0] > cursor) parent.appendChild(doc.createTextNode(text.slice(cursor, r[0])));
      var mark = doc.createElement('mark');
      mark.textContent = text.slice(r[0], r[1]);
      parent.appendChild(mark);
      cursor = r[1];
    });
    if (cursor < text.length) parent.appendChild(doc.createTextNode(text.slice(cursor)));
  }
  function updateSearchActive(next) {
    if (!searchMatches.length) return;
    searchActive = (next + searchMatches.length) % searchMatches.length;
    $$('.search-result', searchResults).forEach(function (el, i) {
      var active = i === searchActive;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', active ? 'true' : 'false');
      if (active && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    });
  }
  function renderSearch() {
    if (!searchResults) return;
    var tokens = tokenize(searchInput ? searchInput.value : '');
    var scored = searchIndex.map(function (entry) {
      return { entry: entry, score: scoreEntry(entry, tokens) };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    searchMatches = scored.slice(0, 18).map(function (x) { return x.entry; });
    searchResults.innerHTML = '';
    if (searchInput) searchInput.setAttribute('aria-expanded', 'true');
    if (!searchMatches.length) {
      if (searchEmpty) searchEmpty.hidden = false;
      if (searchHint) searchHint.hidden = true;
      if (searchCount) searchCount.textContent = '共 0 条结果';
      return;
    }
    if (searchEmpty) searchEmpty.hidden = true;
    if (searchHint) searchHint.hidden = tokens.length > 0;
    searchMatches.forEach(function (entry, i) {
      var a = doc.createElement('a');
      a.className = 'search-result';
      a.href = entry.url;
      a.setAttribute('role', 'option');
      a.setAttribute('aria-selected', 'false');
      a.dataset.index = i;

      var type = doc.createElement('span');
      type.className = 'search-result__type';
      type.dataset.type = entry.type || '页面';
      type.textContent = entry.type || '页面';

      var bodyWrap = doc.createElement('span');
      bodyWrap.className = 'search-result__body';
      var title = doc.createElement('span');
      title.className = 'search-result__title';
      appendHighlighted(title, entry.title, tokens);
      bodyWrap.appendChild(title);
      if (entry.summary) {
        var summary = doc.createElement('span');
        summary.className = 'search-result__summary';
        appendHighlighted(summary, entry.summary, tokens);
        bodyWrap.appendChild(summary);
      }

      var arrow = doc.createElement('span');
      arrow.className = 'search-result__arrow';
      arrow.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-arrow-right"></use></svg>';

      a.appendChild(type);
      a.appendChild(bodyWrap);
      a.appendChild(arrow);
      on(a, 'mouseenter', function () { searchActive = i; updateSearchActive(i); });
      searchResults.appendChild(a);
    });
    if (searchCount) searchCount.textContent = tokens.length ? '共 ' + scored.length + ' 条结果' : '共 ' + searchIndex.length + ' 条内容';
    searchActive = 0;
    updateSearchActive(0);
  }
  function openSearch() {
    if (!searchModal) return;
    closeMenu(false);
    lastSearchFocus = doc.activeElement;
    searchModal.hidden = false;
    body.classList.add('modal-open');
    syncBodyLock();
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus({ preventScroll: true });
    }
    renderSearch();
    doc.addEventListener('keydown', onSearchKeydown);
  }
  function closeSearch() {
    if (!searchModal || searchModal.hidden) return;
    searchModal.hidden = true;
    syncBodyLock();
    doc.removeEventListener('keydown', onSearchKeydown);
    if (lastSearchFocus) lastSearchFocus.focus({ preventScroll: true });
  }
  function onSearchKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); updateSearchActive(searchActive + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); updateSearchActive(searchActive - 1); }
    else if (e.key === 'Enter') {
      var active = $('.search-result.is-active', searchResults);
      if (active) { e.preventDefault(); active.click(); }
    }
  }
  $$('[data-search-open]').forEach(function (btn) { on(btn, 'click', openSearch); });
  $$('[data-search-close]').forEach(function (el) { on(el, 'click', closeSearch); });
  on(searchInput, 'input', renderSearch);

  doc.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (searchModal && searchModal.hidden) openSearch(); else closeSearch();
    } else if (e.key === '/' && !typing && searchModal && searchModal.hidden) {
      e.preventDefault();
      openSearch();
    } else if (e.key === 'Escape') {
      if (mobileNav && !mobileNav.hidden) closeMenu(true);
      closeLightbox();
      closeConfirm();
    }
  });

  /* ---------- 5. Confirm modal for GitHub delete links ---------- */
  var confirmModal = $('#confirm-modal');
  var confirmMessage = $('#confirm-message');
  var confirmTitle = $('#confirm-title');
  var confirmProceed = $('#confirm-proceed');
  var lastConfirmFocus = null;
  function openConfirm(link) {
    if (!confirmModal) return false;
    lastConfirmFocus = link;
    if (confirmMessage) confirmMessage.textContent = link.dataset.confirm || '此操作会打开 GitHub 页面，确认提交后内容将被移除。';
    if (confirmTitle) confirmTitle.textContent = link.dataset.confirmTitle || '确认删除这个页面？';
    if (confirmProceed) confirmProceed.href = link.href;
    confirmModal.hidden = false;
    body.classList.add('modal-open');
    syncBodyLock();
    var cancel = $('[data-confirm-cancel]', confirmModal);
    if (cancel) cancel.focus({ preventScroll: true });
    return true;
  }
  function closeConfirm() {
    if (!confirmModal || confirmModal.hidden) return;
    confirmModal.hidden = true;
    syncBodyLock();
    if (lastConfirmFocus) lastConfirmFocus.focus({ preventScroll: true });
  }
  $$('a[data-confirm]').forEach(function (link) {
    on(link, 'click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      openConfirm(link);
    });
  });
  $$('[data-confirm-cancel]').forEach(function (el) { on(el, 'click', closeConfirm); });
  on(confirmProceed, 'click', function () {
    setTimeout(function () { closeConfirm(); }, 60);
  });

  /* ---------- 6. Lightbox for article images ---------- */
  var lightbox = $('#lightbox');
  var lightboxImg = $('#lightbox-img');
  var lightboxCaption = $('#lightbox-caption');
  function openLightbox(img) {
    if (!lightbox || !lightboxImg) return;
    lightboxImg.src = img.currentSrc || img.src;
    lightboxImg.alt = img.alt || '';
    if (lightboxCaption) {
      var cap = img.alt && img.alt !== 'img' && img.alt !== '图片' ? img.alt : '';
      lightboxCaption.textContent = cap;
      lightboxCaption.hidden = !cap;
    }
    lightbox.hidden = false;
    body.classList.add('modal-open');
    syncBodyLock();
    var closeBtn = $('[data-lightbox-close]', lightbox);
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }
  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    if (lightboxImg) lightboxImg.src = '';
    syncBodyLock();
  }
  $$('[data-lightbox-close]').forEach(function (el) { on(el, 'click', closeLightbox); });
  on(lightbox, 'click', function (e) { if (e.target === lightbox || e.target.classList.contains('lightbox__figure')) closeLightbox(); });

  /* ---------- 7. Article enhancements: tables, images, TOC, scroll spy ---------- */
  var article = $('[data-article]');
  var tocLinks = [];
  var tocHeadings = [];
  if (article) {
    $$('table', article).forEach(function (table) {
      if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
      var wrap = doc.createElement('div');
      wrap.className = 'table-wrap';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });
    $$('img', article).forEach(function (img, i) {
      if (i > 0) img.setAttribute('loading', 'lazy');
      img.setAttribute('decoding', 'async');
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', '点击放大查看图片' + (img.alt && img.alt !== 'img' ? '：' + img.alt : ''));
      on(img, 'click', function () { openLightbox(img); });
      on(img, 'keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightbox(img); } });
    });
    $$('a[href^="http"]', article).forEach(function (a) {
      try {
        if (new URL(a.href, location.href).hostname !== location.hostname) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
      } catch (err) {}
    });

    var tocNav = $('[data-toc]');
    var layout = $('.article-layout');
    var details = $('.toc-card');
    var headings = $$('h2, h3, h4', article).filter(function (h) { return h.textContent.trim().length > 0; });
    if (!tocNav || headings.length < 2) {
      if (layout) layout.classList.add('article-layout--no-toc');
    } else {
      var used = {};
      headings.forEach(function (h, i) {
        var id = h.id;
        if (!id) {
          id = 'section-' + (i + 1);
          h.id = id;
        }
        while (used[id]) { id = id + '-' + i; h.id = id; }
        used[id] = true;
        var a = doc.createElement('a');
        a.href = '#' + id;
        a.textContent = h.textContent.trim();
        a.className = h.tagName === 'H2' ? 'toc-lvl-0' : (h.tagName === 'H3' ? 'toc-lvl-1' : 'toc-lvl-2');
        tocNav.appendChild(a);
        tocLinks.push(a);
        tocHeadings.push(h);
      });
      if (details && window.innerWidth <= 1040) details.removeAttribute('open');
      on(window, 'resize', function () {
        if (!details) return;
        if (window.innerWidth > 1040) details.setAttribute('open', '');
      });
    }
  }

  /* ---------- 8. Roster live filter ---------- */
  var rosterSearch = $('[data-roster-search]');
  if (rosterSearch) {
    var playerCards = $$('[data-player]');
    var joinCard = $('[data-roster-join]');
    var presidentWrap = $('.roster__president');
    var rosterEmpty = $('[data-roster-empty]');
    var rosterCount = $('[data-roster-count]');
    var rosterSuffix = $('[data-roster-count-suffix]');
    var rosterTotal = playerCards.length;
    var rosterClearIcon = $('.roster-search__clear');
    function filterRoster() {
      var query = rosterSearch.value.trim().toLowerCase();
      var tokens = query.split(/\s+/).filter(Boolean);
      var shown = 0;
      playerCards.forEach(function (card) {
        var hay = ((card.dataset.name || '') + ' ' + (card.dataset.rank || '')).toLowerCase();
        var ok = tokens.every(function (t) { return hay.indexOf(t) !== -1; });
        card.hidden = !ok;
        if (ok) shown++;
      });
      if (presidentWrap) {
        var presidentCard = $('[data-president]', presidentWrap);
        presidentWrap.hidden = !!(presidentCard && presidentCard.hidden);
      }
      if (joinCard) joinCard.hidden = query.length > 0;
      if (rosterEmpty) rosterEmpty.hidden = !(query.length > 0 && shown === 0);
      if (rosterCount) rosterCount.textContent = String(shown);
      if (rosterSuffix) rosterSuffix.textContent = query.length > 0 ? ' / ' + rosterTotal + ' 位现役选手' : ' 位现役选手';
      if (rosterClearIcon) rosterClearIcon.hidden = query.length === 0;
    }
    on(rosterSearch, 'input', filterRoster);
    $$('[data-roster-clear]').forEach(function (btn) {
      on(btn, 'click', function () {
        rosterSearch.value = '';
        filterRoster();
        rosterSearch.focus({ preventScroll: true });
      });
    });
    var rosterReset = $('[data-roster-reset]');
    on(rosterReset, 'click', function () {
      rosterSearch.value = '';
      filterRoster();
      rosterSearch.focus({ preventScroll: true });
    });
    filterRoster();
  }

  /* ---------- 9. Copy buttons ---------- */
  function fallbackCopy(text) {
    var ta = doc.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    doc.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = doc.execCommand('copy'); } catch (err) {}
    doc.body.removeChild(ta);
    return ok;
  }
  $$('[data-copy-target]').forEach(function (btn) {
    on(btn, 'click', function () {
      var target = $(btn.dataset.copyTarget);
      if (!target) return;
      var text = target.innerText || target.textContent || '';
      var label = $('span', btn);
      var original = label ? label.textContent : '复制模板';
      function done(ok) {
        if (!ok) return;
        btn.classList.add('is-copied');
        if (label) label.textContent = '已复制';
        setTimeout(function () {
          btn.classList.remove('is-copied');
          if (label) label.textContent = original;
        }, 1800);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
      } else {
        done(fallbackCopy(text));
      }
    });
  });

  /* ---------- 10. New wiki page / new post smart GitHub links ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function wikiTemplate(title) {
    return ['---', 'title: ' + title, 'description: 用一句话概括这个页面', 'is_wiki_page: true', '---', '', '# ' + title, '', '在这里写下正文。支持 Markdown 表格、图片与 HTML。', '', '图片示例：![说明](/img/your-image.png)', ''].join('\n');
  }
  function postTemplate(date, title) {
    return ['---', 'published: true', 'featured: true', 'title: ' + title, 'subtitle: 一句话副标题', 'description: 用于列表卡片与搜索的一句话摘要', 'category: 战术心得', 'category_en: NOTES', 'accent: gold', 'author: 你的名字', 'date: ' + date + ' 12:00:00 +0800', 'order: 99', 'reading_time: 10', 'toc: true', '---', '', '# ' + title, '', '正文从这里开始……', ''].join('\n');
  }
  $$('[data-new-wiki]:not(#not-found-create)').forEach(function (link) {
    on(link, 'click', function () {
      var title = '新页面标题';
      var filename = WIKI_FOLDER + '/新页面.md';
      link.href = REPO + '/new/' + BRANCH + '?filename=' + encodeURIComponent(filename) + '&value=' + encodeURIComponent(wikiTemplate(title));
    });
  });
  $$('[data-new-post]').forEach(function (link) {
    on(link, 'click', function () {
      var date = todayISO();
      var title = '新文章标题';
      var filename = POST_FOLDER + '/' + date + '-新文章标题.md';
      link.href = REPO + '/new/' + BRANCH + '?filename=' + encodeURIComponent(filename) + '&value=' + encodeURIComponent(postTemplate(date, title));
    });
  });

  /* ---------- 11. 404 page: create the missing page on GitHub ---------- */
  var notFoundCreate = $('#not-found-create');
  var notFoundPath = $('#not-found-path');
  if (notFoundCreate && notFoundPath) {
    var rawPath = location.pathname || '/';
    var decoded = rawPath;
    try { decoded = decodeURIComponent(rawPath); } catch (err) {}
    notFoundPath.textContent = decoded;
    var segments = decoded.split('/').filter(Boolean);
    var slug = segments.length ? segments[segments.length - 1] : 'new-page';
    if (/\.html?$/i.test(slug)) slug = slug.replace(/\.html?$/i, '');
    if (!/\.md$/i.test(slug)) slug = slug + '.md';
    notFoundCreate.href = REPO + '/new/' + BRANCH + '?filename=' + encodeURIComponent(WIKI_FOLDER + '/' + slug) + '&value=' + encodeURIComponent(wikiTemplate(slug.replace(/\.md$/i, '')));
  }

  /* ---------- 12. Header state, progress bar, back-to-top, home scroll spy ---------- */
  var header = $('[data-header]');
  var toTop = $('[data-to-top]');
  var progressBar = $('[data-reading-bar]');
  var homeNavLinks = $$('.site-nav .nav-link[data-nav]');
  var isHome = body.classList.contains('page-home');
  var homeSections = isHome ? [
    { id: 'honors', nav: 'honors' },
    { id: 'roster', nav: 'roster' },
    { id: 'guides', nav: 'guides' },
    { id: 'wiki', nav: 'wiki' }
  ].map(function (s) { return { nav: s.nav, el: doc.getElementById(s.id) }; }).filter(function (s) { return !!s.el; }) : [];

  var ticking = false;
  function updateScrollState() {
    var y = window.scrollY || window.pageYOffset || 0;
    if (header) header.classList.toggle('is-scrolled', y > 8);
    if (toTop) toTop.classList.toggle('is-visible', y > 560);

    if (progressBar) {
      var docH = doc.documentElement.scrollHeight - window.innerHeight;
      var pct = docH > 0 ? Math.min(1, Math.max(0, y / docH)) : 0;
      progressBar.style.width = (pct * 100).toFixed(2) + '%';
    }

    if (isHome && homeNavLinks.length) {
      var activeNav = 'home';
      var threshold = 190;
      homeSections.forEach(function (s) {
        if (s.el.getBoundingClientRect().top <= threshold) activeNav = s.nav;
      });
      if (y < 120) activeNav = 'home';
      homeNavLinks.forEach(function (link) {
        link.classList.toggle('is-active', link.dataset.nav === activeNav);
      });
    }

    if (tocHeadings.length) {
      var currentIdx = 0;
      for (var i = 0; i < tocHeadings.length; i++) {
        if (tocHeadings[i].getBoundingClientRect().top <= 150) currentIdx = i;
      }
      tocLinks.forEach(function (a, idx) { a.classList.toggle('is-active', idx === currentIdx); });
    }
    ticking = false;
  }
  function onScroll() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(updateScrollState);
    }
  }
  on(window, 'scroll', onScroll, { passive: true });
  on(window, 'resize', onScroll);
  on(toTop, 'click', function () { window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' }); });
  updateScrollState();
})();

/* ============================================================
   云母刀刀社 · 选手名册管理（/roster-admin/）
   纯前端 + GitHub Actions：增删改查选手、现役/转会切换、Steam 头像自动获取
   ============================================================ */
(function () {
  'use strict';

  var gridEl = document.getElementById('active-grid');
  if (!gridEl) return;

  var body = document.body;
  var REPO_URL = body.dataset.repo || 'https://github.com/MicaDota2/homepage';
  var BRANCH = body.dataset.branch || 'main';
  var REPO_PATH = REPO_URL.replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '');
  var API = 'https://api.github.com';
  var RAW_BASE = 'https://raw.githubusercontent.com/' + REPO_PATH + '/' + BRANCH;
  var TOKEN_KEY = 'mica_roster_pat';
  var KNOWN_RANK_KEYS = {
    '先锋': 'herald', '卫士': 'guardian', '中军': 'crusader', '统帅': 'archon',
    '传奇': 'legend', '一代传奇': 'legendary', '万古流芳': 'ancient', '超凡入圣': 'divine',
    '冠绝一世': 'immortal', '未定级': 'unranked'
  };
  var STATUS_LABELS = { 'new': '新增', 'changed': '已修改', 'moved': '已移动' };

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function on(el, ev, fn, opts) { if (el) el.addEventListener(ev, fn, opts || false); }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function isLocalMode() {
    return location.hostname === 'localhost' || location.hostname === '127.0.0.1' || /[?&]local=1/.test(location.search);
  }
  function computeRankKey(rank) {
    var r = String(rank || '').trim();
    if (KNOWN_RANK_KEYS[r]) return KNOWN_RANK_KEYS[r];
    var h = 7;
    for (var i = 0; i < r.length; i++) {
      var code = r.codePointAt(i);
      if (code > 0xFFFF) i++;
      h = (Math.imul(h, 31) + code) >>> 0;
    }
    return 'tier-' + (h % 8);
  }
  function svgIcon(id) {
    return '<svg class="icon" aria-hidden="true"><use href="#i-' + id + '"></use></svg>';
  }
  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  /* ---------- DOM refs ---------- */
  var activeGrid = $('#active-grid');
  var alumniGrid = $('#alumni-grid');
  var activeEmpty = $('#active-empty');
  var alumniEmpty = $('#alumni-empty');
  var statActive = $('#stat-active');
  var statAlumni = $('#stat-alumni');
  var statDirty = $('#stat-dirty');
  var countActive = $('#count-active');
  var countAlumni = $('#count-alumni');
  var btnAdd = $('#btn-add');
  var btnSave = $('#btn-save');
  var btnSaveLabel = $('#btn-save-label');
  var btnReset = $('#btn-reset');
  var btnReload = $('#btn-reload');
  var noticeEl = $('#admin-notice');

  var authStatus = $('#auth-status');
  var authStatusText = $('#auth-status-text');
  var authHeading = $('#auth-heading');
  var authDesc = $('#auth-desc');
  var authToggle = $('#auth-toggle');
  var authToggleLabel = $('#auth-toggle-label');
  var authPanel = $('#auth-panel');
  var tokenForm = $('#token-form');
  var tokenInput = $('#token-input');
  var tokenConnect = $('#token-connect');
  var tokenDisconnect = $('#token-disconnect');
  var tokenMessage = $('#token-message');

  var playerModal = $('#player-modal');
  var playerModalTitle = $('#player-modal-title');
  var playerForm = $('#player-form');
  var playerSubmit = $('#player-submit');
  var fieldName = $('#field-name');
  var fieldRank = $('#field-rank');
  var fieldGroup = $('#field-group');
  var fieldRole = $('#field-role');
  var fieldPresident = $('#field-president');
  var fieldSteam = $('#field-steam');
  var fieldAvatarUrl = $('#field-avatar-url');
  var fieldRefreshWrap = $('#field-refresh-wrap');
  var fieldRefresh = $('#field-refresh');
  var avatarPreviewImg = $('#avatar-preview-img');
  var avatarPreviewPlaceholder = $('#avatar-preview-placeholder');
  var avatarPreviewNote = $('#avatar-preview-note');
  var formError = $('#form-error');

  var deleteModal = $('#delete-modal');
  var deleteAvatar = $('#delete-avatar');
  var deleteName = $('#delete-name');
  var deleteMeta = $('#delete-meta');
  var deleteConfirm = $('#delete-confirm');

  /* ---------- State ---------- */
  var state = {
    roster: { active: [], alumni: [] },
    baseline: { active: [], alumni: [] },
    token: '',
    login: '',
    loaded: false,
    saving: false,
    imageVersion: Date.now(),
    editing: null,
    deletingId: null,
    deletingSection: null,
    newSeq: 1
  };

  /* ---------- Data helpers ---------- */
  function normalizePlayer(p, section, index) {
    var name = String(p && p.name || '').trim();
    var rank = String(p && p.rank || '').trim() || '未定级';
    var avatar = String(p && p.avatar || '').trim();
    return {
      _id: (p && p._id) || ('p:' + section + ':' + index + ':' + name + ':' + avatar),
      _section: section,
      name: name,
      rank: rank,
      rank_key: (p && p.rank_key) || computeRankKey(rank),
      avatar: avatar,
      role: String(p && p.role || '').trim(),
      president: !!(p && p.president),
      steam_url: String(p && p.steam_url || '').trim(),
      steam_id: String(p && p.steam_id || '').trim(),
      avatar_remote: String(p && p.avatar_remote || '').trim(),
      refresh_avatar: !!(p && p.refresh_avatar)
    };
  }
  function buildStateFromRaw(raw) {
    var out = { active: [], alumni: [] };
    ['active', 'alumni'].forEach(function (section) {
      var list = raw && Array.isArray(raw[section]) ? raw[section] : [];
      out[section] = list.map(function (p, i) { return normalizePlayer(p, section, i); });
    });
    return out;
  }
  function findPlayer(id) {
    var sections = ['active', 'alumni'];
    for (var s = 0; s < sections.length; s++) {
      var list = state.roster[sections[s]];
      for (var i = 0; i < list.length; i++) {
        if (list[i]._id === id) return { player: list[i], section: sections[s], index: i };
      }
    }
    return null;
  }
  function findBaseline(id) {
    var sections = ['active', 'alumni'];
    for (var s = 0; s < sections.length; s++) {
      var list = state.baseline[sections[s]];
      for (var i = 0; i < list.length; i++) {
        if (list[i]._id === id) return { player: list[i], section: sections[s] };
      }
    }
    return null;
  }
  function samePlayer(a, b) {
    var fields = ['name', 'rank', 'rank_key', 'avatar', 'role', 'steam_url', 'steam_id', 'avatar_remote'];
    for (var i = 0; i < fields.length; i++) {
      if (String(a[fields[i]] || '') !== String(b[fields[i]] || '')) return false;
    }
    if (!!a.president !== !!b.president) return false;
    if (!!a.refresh_avatar !== !!b.refresh_avatar) return false;
    return true;
  }
  function computeDiff() {
    var d = { added: 0, edited: 0, moved: 0, removed: 0, total: 0 };
    var seen = {};
    ['active', 'alumni'].forEach(function (section) {
      state.roster[section].forEach(function (p) {
        seen[p._id] = true;
        var base = findBaseline(p._id);
        if (!base) d.added++;
        else if (base.section !== section) d.moved++;
        else if (!samePlayer(base.player, p)) d.edited++;
      });
    });
    state.baseline.active.concat(state.baseline.alumni).forEach(function (b) {
      if (!seen[b._id]) d.removed++;
    });
    d.total = d.added + d.edited + d.moved + d.removed;
    return d;
  }
  function playerStatus(p, section) {
    var base = findBaseline(p._id);
    if (!base) return 'new';
    if (base.section !== section) return 'moved';
    if (!samePlayer(base.player, p)) return 'changed';
    return '';
  }
  function adminAvatarSrc(p) {
    if (!p || !p.avatar) return '';
    if (isLocalMode()) return p.avatar;
    if (p.avatar.indexOf('/') === 0) return RAW_BASE + p.avatar + '?v=' + state.imageVersion;
    return p.avatar;
  }
  function setAvatarImage(imgEl, placeholderEl, src, fallbackSrc) {
    if (!imgEl) return;
    imgEl.dataset.stage = "";
    if (!src) {
      imgEl.hidden = true;
      imgEl.removeAttribute("src");
      if (placeholderEl) placeholderEl.hidden = false;
      return;
    }
    imgEl.hidden = false;
    if (placeholderEl) placeholderEl.hidden = true;
    imgEl.onerror = function () {
      if (imgEl.dataset.stage !== "fallback" && fallbackSrc && fallbackSrc !== src) {
        imgEl.dataset.stage = "fallback";
        imgEl.src = fallbackSrc;
        return;
      }
      imgEl.hidden = true;
      if (placeholderEl) placeholderEl.hidden = false;
    };
    imgEl.src = src;
  }

  /* ---------- Notifications ---------- */
  function showNotice(type, text, links) {
    if (!noticeEl) return;
    var iconMap = { info: 'info', success: 'check', error: 'info' };
    noticeEl.className = 'admin-notice admin-notice--' + type;
    noticeEl.hidden = false;
    noticeEl.innerHTML = svgIcon(iconMap[type] || 'info') + '<div></div>';
    var box = noticeEl.firstElementChild.nextElementSibling || noticeEl.lastElementChild;
    box.appendChild(make('span', '', text));
    if (links && links.length) {
      links.forEach(function (link) {
        box.appendChild(document.createTextNode(' '));
        var a = make('a', '', link.label);
        a.href = link.href;
        if (link.external !== false && /^https?:/i.test(link.href)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        box.appendChild(a);
      });
    }
  }
  function hideNotice() {
    if (!noticeEl) return;
    noticeEl.hidden = true;
    noticeEl.textContent = '';
  }

  /* ---------- Render ---------- */
  function render() {
    var diff = computeDiff();
    statActive.textContent = String(state.roster.active.length);
    statAlumni.textContent = String(state.roster.alumni.length);
    countActive.textContent = String(state.roster.active.length);
    countAlumni.textContent = String(state.roster.alumni.length);
    statDirty.textContent = String(diff.total);
    btnSave.disabled = state.saving || diff.total === 0;
    btnReset.disabled = state.saving || diff.total === 0;
    btnReload.disabled = state.saving;
    btnAdd.disabled = state.saving;
    btnSaveLabel.textContent = state.saving ? '正在保存…' : '保存更改';
    renderSection('active', activeGrid, activeEmpty);
    renderSection('alumni', alumniGrid, alumniEmpty);
  }

  function renderSection(section, grid, emptyEl) {
    grid.textContent = '';
    var list = state.roster[section];
    if (emptyEl) emptyEl.hidden = list.length > 0;
    list.forEach(function (p) {
      var status = playerStatus(p, section);
      var card = make('article', 'admin-player' + (status ? ' is-' + status : '') + (p.president && section === 'active' ? ' is-president' : ''));
      card.dataset.id = p._id;

      var avatarWrap = make('div', 'admin-player__avatar');
      var img = make('img');
      img.alt = p.name + ' 的头像';
      img.loading = 'lazy';
      var placeholder = make('span', 'admin-player__placeholder');
      placeholder.innerHTML = svgIcon('users');
      avatarWrap.appendChild(img);
      avatarWrap.appendChild(placeholder);
      setAvatarImage(img, placeholder, adminAvatarSrc(p), p.avatar);
      card.appendChild(avatarWrap);

      var bodyEl = make('div', 'admin-player__body');
      var top = make('div', 'admin-player__top');
      top.appendChild(make('h3', '', p.name));
      if (section === 'active' && p.president) {
        var presBadge = make('span', 'admin-player__president');
        presBadge.innerHTML = svgIcon('crown');
        presBadge.appendChild(document.createTextNode('会长'));
        top.appendChild(presBadge);
      } else if (section === 'active' && p.role) {
        top.appendChild(make('span', 'admin-player__role', p.role));
      }
      bodyEl.appendChild(top);

      var meta = make('div', 'admin-player__meta');
      var rank = make('span', 'rank rank--' + (p.rank_key || 'unranked'));
      rank.appendChild(make('i', 'rank__dot'));
      rank.appendChild(document.createTextNode(p.rank));
      meta.appendChild(rank);
      if (p.refresh_avatar && (p.steam_url || p.avatar_remote)) {
        var pending = make('span', 'admin-player__steam');
        pending.innerHTML = svgIcon('clock');
        pending.appendChild(document.createTextNode('保存后获取新头像'));
        meta.appendChild(pending);
      } else if (p.steam_url) {
        var steam = make('span', 'admin-player__steam');
        steam.innerHTML = svgIcon('arrow-up-right');
        steam.appendChild(document.createTextNode('Steam 已关联'));
        steam.title = p.steam_url;
        meta.appendChild(steam);
      }
      bodyEl.appendChild(meta);
      card.appendChild(bodyEl);

      if (status) {
        var pills = make('div', 'admin-player__pills');
        pills.appendChild(make('span', 'pill pill--' + status, STATUS_LABELS[status]));
        card.appendChild(pills);
      }

      var actions = make('div', 'admin-player__actions');
      var editBtn = make('button');
      editBtn.type = 'button';
      editBtn.innerHTML = svgIcon('edit');
      editBtn.appendChild(document.createTextNode('编辑'));
      on(editBtn, 'click', function () { openPlayerModal('edit', section, p._id); });
      actions.appendChild(editBtn);

      var moveBtn = make('button');
      moveBtn.type = 'button';
      moveBtn.innerHTML = svgIcon('arrow-right');
      moveBtn.appendChild(document.createTextNode(section === 'active' ? '转为转会' : '转为现役'));
      on(moveBtn, 'click', function () { movePlayer(p._id); });
      actions.appendChild(moveBtn);

      var delBtn = make('button', 'is-danger');
      delBtn.type = 'button';
      delBtn.innerHTML = svgIcon('trash');
      delBtn.appendChild(document.createTextNode('删除'));
      on(delBtn, 'click', function () { openDeleteModal(p._id); });
      actions.appendChild(delBtn);
      card.appendChild(actions);

      grid.appendChild(card);
    });
  }

  /* ---------- Player modal ---------- */
  function updateModalBodyLock() {
    var open = (playerModal && !playerModal.hidden) || (deleteModal && !deleteModal.hidden);
    if (open) body.classList.add('modal-open');
    else body.classList.remove('modal-open');
  }
  function hideFormError() { formError.hidden = true; formError.textContent = ''; }
  function showFormError(msg) { formError.textContent = msg; formError.hidden = false; }
  function normalizeSteamForSave(value) {
    var s = String(value || '').trim();
    if (!s) return '';
    if (/^\d{17}$/.test(s)) return 'https://steamcommunity.com/profiles/' + s + '/';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    return s;
  }
  function isValidSteamInput(value) {
    var s = String(value || '').trim();
    if (!s) return true;
    if (/^\d{17}$/.test(s)) return true;
    var normalized = /^https?:\/\//i.test(s) ? s : 'https://' + s;
    var u;
    try { u = new URL(normalized); } catch (e) { return false; }
    var host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'steamcommunity.com') return false;
    var parts = u.pathname.split('/').filter(Boolean);
    if (parts[0] === 'id' && parts[1]) return true;
    if (parts[0] === 'profiles' && /^\d{17}$/.test(parts[1] || '')) return true;
    return false;
  }
  function updatePreviewNote() {
    var steam = fieldSteam.value.trim();
    var remote = fieldAvatarUrl.value.trim();
    var existing = state.editing && state.editing.originalAvatar;
    var editingExisting = !!(state.editing && state.editing.id);
    var refreshing = !editingExisting || fieldRefresh.checked || (steam && steam !== (state.editing ? state.editing.originalSteam : '')) || !!remote;
    var note = '';
    if (remote) note = '保存时将从图片直链下载并替换头像';
    else if (steam && refreshing) note = '保存时自动从 Steam 获取头像并更新到站点';
    else if (existing) note = '将保留当前头像；修改 Steam 链接或填写图片直链可更换';
    else note = '请填写 Steam 主页链接（或头像图片直链）以获取头像';
    avatarPreviewNote.textContent = note;
  }
  function setModalPreview(src, fallbackSrc) {
    avatarPreviewImg.dataset.stage = "";
    if (!src) {
      avatarPreviewImg.hidden = true;
      avatarPreviewImg.removeAttribute("src");
      avatarPreviewPlaceholder.hidden = false;
      return;
    }
    avatarPreviewImg.hidden = false;
    avatarPreviewPlaceholder.hidden = true;
    avatarPreviewImg.onerror = function () {
      if (avatarPreviewImg.dataset.stage !== "fallback" && fallbackSrc && fallbackSrc !== src) {
        avatarPreviewImg.dataset.stage = "fallback";
        avatarPreviewImg.src = fallbackSrc;
        return;
      }
      avatarPreviewImg.hidden = true;
      avatarPreviewPlaceholder.hidden = false;
    };
    avatarPreviewImg.src = src;
  }
  function openPlayerModal(mode, section, id) {
    hideFormError();
    var existing = id ? findPlayer(id) : null;
    var p = existing ? existing.player : null;
    var currentSection = existing ? existing.section : (section || 'active');
    state.editing = {
      id: p ? p._id : null,
      originalSection: currentSection,
      originalSteam: p ? p.steam_url : '',
      originalAvatar: p ? p.avatar : ''
    };
    playerModalTitle.textContent = mode === 'edit' ? '编辑选手' : '新增选手';
    playerSubmit.textContent = mode === 'edit' ? '保存修改' : '添加到名册';
    fieldName.value = p ? p.name : '';
    fieldRank.value = p ? p.rank : '';
    fieldGroup.value = currentSection;
    fieldRole.value = p ? p.role : '';
    fieldPresident.checked = !!(p && p.president && currentSection === 'active');
    syncPresidentField();
    fieldSteam.value = p ? p.steam_url : '';
    fieldAvatarUrl.value = p && p.avatar_remote ? p.avatar_remote : '';
    fieldRefresh.checked = false;
    fieldRefreshWrap.hidden = !(p && p.avatar);
    var previewSrc = p ? adminAvatarSrc(p) : '';
    setModalPreview(previewSrc, p ? p.avatar : "");
    updatePreviewNote();
    playerModal.hidden = false;
    updateModalBodyLock();
    setTimeout(function () { fieldName.focus({ preventScroll: true }); }, 60);
  }
  function closePlayerModal() {
    playerModal.hidden = true;
    state.editing = null;
    updateModalBodyLock();
  }
  function syncPresidentField() {
    var isAlumni = fieldGroup.value === 'alumni';
    if (isAlumni) fieldPresident.checked = false;
    fieldPresident.disabled = isAlumni;
  }
  function onAvatarInputChange() {
    if (state.editing && state.editing.id) {
      var steam = fieldSteam.value.trim();
      var remote = fieldAvatarUrl.value.trim();
      if ((steam && steam !== state.editing.originalSteam) || remote) fieldRefresh.checked = true;
    }
    updatePreviewNote();
  }
  function handlePlayerSubmit(e) {
    e.preventDefault();
    hideFormError();
    var name = fieldName.value.trim();
    var rank = fieldRank.value.trim();
    var group = fieldGroup.value === 'alumni' ? 'alumni' : 'active';
    var role = group === 'active' ? fieldRole.value.trim() : '';
    var wantPresident = group === 'active' && fieldPresident.checked;
    if (wantPresident && !role) role = '会长';
    if (!wantPresident && role === '会长') role = '';
    var steamRaw = fieldSteam.value.trim();
    var remote = fieldAvatarUrl.value.trim();

    if (!name) { showFormError('请填写选手名字。'); fieldName.focus(); return; }
    if (name.length > 30) { showFormError('选手名字请控制在 30 个字符以内。'); fieldName.focus(); return; }
    if (!rank) { showFormError('请填写段位（可以是任意自定义段位）。'); fieldRank.focus(); return; }
    if (rank.length > 20) { showFormError('段位请控制在 20 个字符以内。'); fieldRank.focus(); return; }
    if (role.length > 12) { showFormError('身份标签请控制在 12 个字符以内。'); fieldRole.focus(); return; }
    if (steamRaw && !isValidSteamInput(steamRaw)) {
      showFormError('Steam 主页链接格式不正确：请使用 https://steamcommunity.com/id/自定义链接/ 或 /profiles/7656119... 格式，也可以直接填 17 位 SteamID64。');
      fieldSteam.focus();
      return;
    }
    if (remote && !/^https?:\/\//i.test(remote)) {
      showFormError('头像图片直链需要以 http:// 或 https:// 开头。');
      fieldAvatarUrl.focus();
      return;
    }

    var existing = state.editing && state.editing.id ? findPlayer(state.editing.id) : null;
    var existingPlayer = existing ? existing.player : null;
    var hasExistingAvatar = !!(existingPlayer && existingPlayer.avatar);
    var steam = normalizeSteamForSave(steamRaw);
    var editingExisting = !!existingPlayer;
    var refresh = !editingExisting || fieldRefresh.checked || (steam && steam !== (state.editing ? state.editing.originalSteam : '')) || !!remote;
    if (refresh && !steam && !remote) {
      if (!hasExistingAvatar) { showFormError('请填写 Steam 主页链接（或头像图片直链）以获取选手头像。'); fieldSteam.focus(); return; }
      refresh = false;
    }
    if (!editingExisting && !steam && !remote) {
      showFormError('新增选手需要填写 Steam 主页链接（或头像图片直链）以获取头像。');
      fieldSteam.focus();
      return;
    }

    var updated = existingPlayer ? clone(existingPlayer) : {
      _id: 'new:' + Date.now() + ':' + (state.newSeq++),
      _section: group, name: '', rank: '', rank_key: '', avatar: '', role: '', president: false,
      steam_url: '', steam_id: '', avatar_remote: '', refresh_avatar: false
    };
    updated.name = name;
    updated.rank = rank;
    updated.rank_key = computeRankKey(rank);
    updated.role = role;
    updated.steam_url = steam;
    updated.avatar_remote = refresh ? remote : '';
    updated.refresh_avatar = refresh;
    if (refresh && remote) updated.steam_id = '';
    if (refresh && !remote && steam && editingExisting && steam !== state.editing.originalSteam) {
      updated.steam_id = '';
    }
    updated._section = group;
    updated.president = wantPresident;

    if (wantPresident) {
      ['active', 'alumni'].forEach(function (sec) {
        state.roster[sec].forEach(function (other) {
          if (other._id === updated._id) return;
          if (other.president) {
            other.president = false;
            if (other.role === '会长') other.role = '';
          }
        });
      });
    }

    if (existing) {
      var oldSection = existing.section;
      state.roster[oldSection].splice(existing.index, 1);
      if (oldSection === group) state.roster[group].splice(existing.index, 0, updated);
      else state.roster[group].push(updated);
    } else {
      state.roster[group].push(updated);
    }
    closePlayerModal();
    render();
    showNotice('info', '已' + (editingExisting ? '更新' : '添加') + '「' + name + '」到草稿。点击「保存更改」后才会写入仓库并生效。', null);
  }
  function movePlayer(id) {
    var found = findPlayer(id);
    if (!found) return;
    var from = found.section;
    var to = from === 'active' ? 'alumni' : 'active';
    var player = found.player;
    state.roster[from].splice(found.index, 1);
    player._section = to;
    if (to === 'alumni') {
      player.role = '';
      player.president = false;
    }
    state.roster[to].push(player);
    render();
    showNotice('info', '已将「' + player.name + '」' + (to === 'alumni' ? '调整为转会选手' : '转回现役选手') + '（尚未保存）。点击「保存更改」生效。', null);
  }

  /* ---------- Delete modal ---------- */
  function openDeleteModal(id) {
    var found = findPlayer(id);
    if (!found) return;
    state.deletingId = id;
    state.deletingSection = found.section;
    var p = found.player;
    deleteName.textContent = p.name;
    deleteMeta.textContent = p.rank + ' · ' + (found.section === 'active' ? '现役选手' : '转会选手') + (p.role ? ' · ' + p.role : '');
    var src = adminAvatarSrc(p);
    deleteAvatar.dataset.stage = '';
    if (src) {
      deleteAvatar.hidden = false;
      deleteAvatar.onerror = function () { deleteAvatar.hidden = true; };
      deleteAvatar.src = src;
    } else {
      deleteAvatar.hidden = true;
      deleteAvatar.removeAttribute('src');
    }
    deleteModal.hidden = false;
    updateModalBodyLock();
  }
  function closeDeleteModal() {
    deleteModal.hidden = true;
    state.deletingId = null;
    state.deletingSection = null;
    updateModalBodyLock();
  }
  function confirmDelete() {
    if (!state.deletingId) return;
    var found = findPlayer(state.deletingId);
    if (found) {
      var name = found.player.name;
      state.roster[found.section].splice(found.index, 1);
      closeDeleteModal();
      render();
      showNotice('info', '已从草稿中删除「' + name + '」。点击「保存更改」后才会从仓库移除。', null);
    } else {
      closeDeleteModal();
    }
  }

  /* ---------- GitHub auth ---------- */
  function setTokenMessage(type, text) {
    if (!tokenMessage) return;
    if (!text) { tokenMessage.hidden = true; tokenMessage.textContent = ''; tokenMessage.className = 'admin-form-msg'; return; }
    tokenMessage.hidden = false;
    tokenMessage.className = 'admin-form-msg is-' + type;
    tokenMessage.textContent = text;
  }
  function updateAuthUI() {
    if (state.token) {
      authStatus.classList.add('is-connected');
      authStatus.classList.remove('is-error');
      authStatusText.textContent = state.login ? '已连接 @' + state.login : '已连接 GitHub';
      authHeading.textContent = '已连接 GitHub，可以保存更改';
      authDesc.textContent = '保存时会通过 GitHub API 触发 roster.yml 工作流，自动获取 Steam 头像并提交名册。令牌仅保存在本次浏览器会话中。';
      authToggleLabel.textContent = '令牌与权限';
      tokenConnect.textContent = '更新令牌';
      tokenDisconnect.hidden = false;
    } else {
      authStatus.classList.remove('is-connected');
      authStatus.classList.remove('is-error');
      authStatusText.textContent = '未连接';
      authHeading.textContent = '连接 GitHub 以保存更改';
      authDesc.textContent = '未连接时仍可浏览和编辑预览；保存更改需要通过 GitHub 访问令牌触发名册更新工作流。';
      authToggleLabel.textContent = '填写访问令牌';
      tokenConnect.textContent = '连接 GitHub';
      tokenDisconnect.hidden = true;
    }
  }
  function openAuthPanel() {
    authPanel.hidden = false;
    authToggle.setAttribute('aria-expanded', 'true');
  }
  async function verifyToken(token) {
    var headers = { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' };
    var userRes;
    try {
      userRes = await fetch(API + '/user', { headers: headers, cache: 'no-store' });
    } catch (err) {
      throw new Error('无法连接 GitHub API（' + err.message + '），请检查网络后重试。');
    }
    if (userRes.status === 401) throw new Error('访问令牌无效或已过期，请重新生成并粘贴。');
    if (!userRes.ok) {
      var msg = '';
      try { var j = await userRes.json(); msg = j.message || ''; } catch (e) {}
      throw new Error('GitHub 拒绝了该令牌（HTTP ' + userRes.status + '）' + (msg ? '：' + msg : '') + '。');
    }
    var user = await userRes.json();
    var repoRes;
    try {
      repoRes = await fetch(API + '/repos/' + REPO_PATH, { headers: headers, cache: 'no-store' });
    } catch (err) {
      throw new Error('无法读取仓库信息（' + err.message + '）。');
    }
    if (repoRes.status === 404) throw new Error('找不到仓库 ' + REPO_PATH + '，或该令牌没有授权访问此仓库。');
    if (!repoRes.ok) throw new Error('读取仓库 ' + REPO_PATH + ' 失败（HTTP ' + repoRes.status + '），请确认令牌权限。');
    return { login: user.login || '' };
  }
  async function connectToken(token) {
    tokenConnect.disabled = true;
    var originalLabel = tokenConnect.textContent;
    tokenConnect.textContent = '连接中…';
    try {
      var info = await verifyToken(token);
      state.token = token;
      state.login = info.login;
      try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) {}
      tokenInput.value = '';
      setTokenMessage('success', '已成功连接为 @' + (info.login || 'GitHub 用户') + '。现在可以保存选手名册更改。');
      updateAuthUI();
    } catch (err) {
      state.token = '';
      state.login = '';
      try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
      setTokenMessage('error', err.message);
      authStatus.classList.add('is-error');
      authStatusText.textContent = '连接失败';
      updateAuthUI();
      authStatus.classList.add('is-error');
      authStatusText.textContent = '连接失败';
    } finally {
      tokenConnect.disabled = false;
      tokenConnect.textContent = state.token ? '更新令牌' : originalLabel;
    }
  }
  function disconnectToken() {
    state.token = '';
    state.login = '';
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
    updateAuthUI();
    setTokenMessage('info', '已断开连接，未保存的草稿仍保留在页面中。');
  }

  /* ---------- Save flow ---------- */
  function ghFetch(path, options) {
    var opts = Object.assign({ cache: 'no-store' }, options || {});
    opts.headers = Object.assign({
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Authorization': 'Bearer ' + state.token
    }, opts.headers || {});
    return fetch(API + path, opts);
  }
  async function githubError(res, prefix) {
    var msg = '';
    try { var j = await res.json(); msg = j.message || ''; } catch (e) {}
    var hint = '';
    if (res.status === 401) hint = '访问令牌无效或已过期，请重新连接';
    else if (res.status === 403) hint = '权限不足或触发 GitHub API 限流；请确认令牌拥有 Actions 读写权限（经典令牌需 repo + workflow）';
    else if (res.status === 404) hint = '仓库、分支或工作流不存在，或令牌无权访问';
    return new Error(prefix + '（HTTP ' + res.status + '）' + (hint ? '：' + hint : '') + (msg ? ' · ' + msg : ''));
  }
  function payloadPlayer(p) {
    var out = { name: p.name, rank: p.rank, rank_key: p.rank_key || computeRankKey(p.rank), avatar: p.avatar || '' };
    if (p.role && p.role.trim() && p._section !== 'alumni') out.role = p.role.trim();
    if (p.steam_url) out.steam_url = p.steam_url;
    if (p.steam_id) out.steam_id = p.steam_id;
    if (p.avatar_remote) out.avatar_remote = p.avatar_remote;
    if (p.president && p._section !== 'alumni') out.president = true;
    if (p.refresh_avatar) out.refresh_avatar = true;
    return out;
  }
  function summaryFromDiff(d) {
    var parts = [];
    if (d.added) parts.push('新增 ' + d.added + ' 人');
    if (d.edited) parts.push('编辑 ' + d.edited + ' 人');
    if (d.moved) parts.push('转会/回归 ' + d.moved + ' 人');
    if (d.removed) parts.push('删除 ' + d.removed + ' 人');
    return parts.length ? parts.join('、') : '更新选手名册';
  }
  async function waitForWorkflowRun(dispatchStart) {
    await sleep(1500);
    var deadline = Date.now() + 240000;
    var latest = null;
    while (Date.now() < deadline) {
      var res = await ghFetch('/repos/' + REPO_PATH + '/actions/workflows/roster.yml/runs?event=workflow_dispatch&per_page=10');
      if (!res.ok) {
        var err = new Error('无法读取 Actions 运行状态（HTTP ' + res.status + '）');
        err.status = res.status;
        throw err;
      }
      var data = await res.json();
      var runs = data.workflow_runs || [];
      var candidates = runs.filter(function (r) { return new Date(r.created_at).getTime() >= dispatchStart - 10000; });
      candidates.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
      latest = candidates[0] || null;
      if (latest) {
        if (latest.status === 'completed') return latest;
        showNotice('info', 'GitHub Actions ' + (latest.status === 'queued' ? '排队中' : '正在运行') + '：正在解析 Steam 主页并下载头像，请稍候…', [{ label: '查看运行详情', href: latest.html_url }]);
      }
      await sleep(3000);
    }
    var timeoutErr = new Error('等待 GitHub Actions 超时，更新可能仍在运行。请稍后刷新页面或到 Actions 页面查看结果。');
    timeoutErr.runUrl = latest ? latest.html_url : '';
    throw timeoutErr;
  }
  async function syncRosterFromRaw() {
    var rawUrl = RAW_BASE + '/_data/roster.yml?t=' + Date.now();
    for (var attempt = 0; attempt < 6; attempt++) {
      try {
        var res = await fetch(rawUrl + '&a=' + attempt, { cache: 'no-store' });
        if (res.ok) {
          var txt = await res.text();
          var data = window.jsyaml.load(txt);
          if (data && Array.isArray(data.active) && Array.isArray(data.alumni)) {
            var loaded = buildStateFromRaw(data);
            state.baseline = loaded;
            state.roster = clone(loaded);
            state.imageVersion = Date.now();
            render();
            return true;
          }
        }
      } catch (e) {}
      await sleep(1200);
    }
    // 同步失败时：至少把当前草稿标记为已保存
    ['active', 'alumni'].forEach(function (section) {
      state.roster[section].forEach(function (p) { p.refresh_avatar = false; p.avatar_remote = ''; });
    });
    state.baseline = clone(state.roster);
    render();
    return false;
  }
  async function saveChanges() {
    if (state.saving) return;
    var diff = computeDiff();
    if (diff.total === 0) return;
    if (!state.token) {
      showNotice('error', '尚未连接 GitHub。请先填写访问令牌（只需一次，关闭浏览器会话后失效），再点击保存。', null);
      openAuthPanel();
      setTimeout(function () { tokenInput.focus({ preventScroll: false }); }, 100);
      return;
    }
    if (!window.jsyaml) {
      showNotice('error', '前端 YAML 解析组件未加载，请刷新页面后重试。', null);
      return;
    }
    state.saving = true;
    render();
    hideNotice();
    var runUrl = '';
    try {
      showNotice('info', '正在读取仓库中的最新名册版本…', null);
      var cres = await ghFetch('/repos/' + REPO_PATH + '/contents/_data/roster.yml?ref=' + encodeURIComponent(BRANCH));
      if (!cres.ok) throw await githubError(cres, '读取 _data/roster.yml 失败');
      var cdata = await cres.json();
      if (!cdata || !cdata.sha) throw new Error('无法获取 _data/roster.yml 的版本信息。');

      var activePayload = state.roster.active.map(payloadPlayer);
      var alumniPayload = state.roster.alumni.map(payloadPlayer);
      var summary = summaryFromDiff(diff);
      var payload = { roster: { active: activePayload, alumni: alumniPayload }, base_sha: cdata.sha, summary: summary };
      var dispatchStart = Date.now();
      showNotice('info', '正在触发 GitHub Actions，准备获取头像并写回仓库…', null);
      var dres = await ghFetch('/repos/' + REPO_PATH + '/actions/workflows/roster.yml/dispatches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: BRANCH, inputs: { payload: JSON.stringify(payload), summary: summary } })
      });
      if (dres.status !== 204) throw await githubError(dres, '触发名册更新工作流失败');
      showNotice('info', '已提交更新，GitHub Actions 正在获取 Steam 头像并写回仓库，请稍候…', null);

      var run;
      try {
        run = await waitForWorkflowRun(dispatchStart);
      } catch (pollErr) {
        if (pollErr.status === 403 || pollErr.status === 404) {
          runUrl = 'https://github.com/' + REPO_PATH + '/actions/workflows/roster.yml';
          showNotice('info', '更新工作流已触发，GitHub Actions 正在后台获取头像并提交。当前令牌无法读取运行状态，请稍后刷新本页查看结果。', [{ label: '打开 Actions 页面', href: runUrl }]);
          return;
        }
        throw pollErr;
      }
      runUrl = run.html_url || '';
      if (run.conclusion !== 'success') {
        var runErr = new Error('GitHub Actions 运行未成功（' + (run.conclusion || run.status) + '）。常见原因是 Steam 链接无效 / 资料不公开、头像下载失败，或仓库 Actions 被禁用。');
        runErr.runUrl = runUrl;
        throw runErr;
      }
      var synced = await syncRosterFromRaw();
      showNotice('success', '已保存并提交到仓库（' + summary + '）。GitHub Pages 正在重新构建，通常 1–3 分钟后前台名册生效。' + (synced ? '' : '最新数据稍后会自动生效，请稍后刷新本页。'), [
        { label: '查看本次运行', href: runUrl },
        { label: '查看前台名册', href: '/#roster' }
      ]);
    } catch (err) {
      showNotice('error', '保存失败：' + (err && err.message ? err.message : String(err)), err && err.runUrl ? [{ label: '查看 Actions 日志', href: err.runUrl }] : null);
      if (err && err.runUrl) runUrl = err.runUrl;
    } finally {
      state.saving = false;
      render();
    }
  }

  /* ---------- Initial load ---------- */
  async function fetchLatestRoster() {
    var cacheBust = '?t=' + Date.now();
    var attempts = isLocalMode()
      ? ['/assets/data/roster.json' + cacheBust, RAW_BASE + '/_data/roster.yml' + cacheBust]
      : [RAW_BASE + '/_data/roster.yml' + cacheBust, '/assets/data/roster.json' + cacheBust];
    var lastErr = null;
    for (var i = 0; i < attempts.length; i++) {
      try {
        var res = await fetch(attempts[i], { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var text = await res.text();
        var data = /\.ya?ml(\?|$)/i.test(attempts[i].replace(/&a=\d+$/, '')) ? window.jsyaml.load(text) : JSON.parse(text);
        if (!data || !Array.isArray(data.active) || !Array.isArray(data.alumni)) throw new Error('数据结构不符合预期');
        return data;
      } catch (err) { lastErr = err; }
    }
    throw lastErr || new Error('加载名册失败');
  }
  async function loadAndRender(showLoadedNotice) {
    try {
      var raw = await fetchLatestRoster();
      var loaded = buildStateFromRaw(raw);
      state.baseline = loaded;
      state.roster = clone(loaded);
      state.imageVersion = Date.now();
      state.loaded = true;
      render();
      if (showLoadedNotice) showNotice('info', '已加载最新名册：现役 ' + state.roster.active.length + ' 人，转会 ' + state.roster.alumni.length + ' 人。未连接 GitHub 时可以先编辑预览，连接后再保存。', null);
    } catch (err) {
      showNotice('error', '加载选手名册失败：' + (err && err.message ? err.message : String(err)) + '。请刷新页面重试。', null);
    }
  }

  /* ---------- Event bindings ---------- */
  on(btnAdd, 'click', function () { openPlayerModal('add', 'active', null); });
  on(btnReset, 'click', function () {
    if (computeDiff().total === 0) return;
    if (!window.confirm('放弃所有未保存的更改，恢复到当前名册？')) return;
    state.roster = clone(state.baseline);
    render();
    showNotice('info', '已放弃未保存的更改，恢复到当前名册。', null);
  });
  on(btnReload, 'click', async function () {
    if (computeDiff().total > 0 && !window.confirm('重新加载会丢弃未保存的更改，确定继续？')) return;
    hideNotice();
    await loadAndRender(true);
  });
  on(btnSave, 'click', saveChanges);

  on(playerForm, 'submit', handlePlayerSubmit);
  $$('[data-player-modal-close]').forEach(function (el) { on(el, 'click', closePlayerModal); });
  on(fieldSteam, 'input', onAvatarInputChange);
  on(fieldAvatarUrl, 'input', onAvatarInputChange);
  on(fieldRefresh, 'change', updatePreviewNote);
  on(fieldGroup, 'change', function () {
    if (fieldGroup.value === 'alumni') {
      fieldPresident.checked = false;
      fieldRole.value = '';
    }
    syncPresidentField();
  });
  on(fieldPresident, 'change', function () {
    if (fieldPresident.checked) {
      fieldGroup.value = 'active';
      syncPresidentField();
      if (!fieldRole.value.trim()) fieldRole.value = '会长';
    } else if (fieldRole.value.trim() === '会长') {
      fieldRole.value = '';
    }
  });

  $$('[data-delete-modal-close]').forEach(function (el) { on(el, 'click', closeDeleteModal); });
  on(deleteConfirm, 'click', confirmDelete);

  on(authToggle, 'click', function () {
    var willOpen = authPanel.hidden;
    authPanel.hidden = !willOpen;
    authToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) setTimeout(function () { tokenInput.focus({ preventScroll: true }); }, 80);
  });
  on(tokenForm, 'submit', function (e) {
    e.preventDefault();
    setTokenMessage('', '');
    var token = tokenInput.value.trim();
    if (!token) { setTokenMessage('error', '请先粘贴 GitHub 访问令牌。'); tokenInput.focus(); return; }
    connectToken(token);
  });
  on(tokenDisconnect, 'click', disconnectToken);

  on(document, 'keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (deleteModal && !deleteModal.hidden) { closeDeleteModal(); return; }
    if (playerModal && !playerModal.hidden) { closePlayerModal(); }
  });

  /* ---------- Init ---------- */
  (async function init() {
    updateAuthUI();
    var savedToken = '';
    try { savedToken = sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) {}
    await loadAndRender(false);
    if (savedToken) {
      authStatusText.textContent = '验证令牌中…';
      try {
        var info = await verifyToken(savedToken);
        state.token = savedToken;
        state.login = info.login;
        updateAuthUI();
      } catch (err) {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
        state.token = '';
        state.login = '';
        updateAuthUI();
        authStatus.classList.add('is-error');
        authStatusText.textContent = '令牌已失效';
        openAuthPanel();
        setTokenMessage('error', '上次的访问令牌已失效：' + err.message + ' 请重新生成并填写。');
      }
    }
    if (!isLocalMode()) {
      // 生产环境：静默检查仓库 Actions 工作流是否可访问（无令牌时跳过）
    }
  })();
})();

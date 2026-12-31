/* TrimCut Official Website · Interactive Workbench, Micro-Demos & GitHub Releases Client */
(function () {
  'use strict';

  var REPO = 'crazyzhang277/trimcut-studio';
  var RELEASES_API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=5';
  var CACHE_KEY = 'trimcut_gh_releases_v1';
  var CACHE_TTL_MS = 10 * 60 * 1000;
  var THEME_KEY = 'trimcut_site_theme';

  var FALLBACK_RELEASES = [
    {
      tag_name: 'v1.0.3',
      name: 'TrimCut v1.0.3',
      published_at: '2026-12-25T07:13:53Z',
      html_url: 'https://github.com/' + REPO + '/releases/tag/v1.0.3',
      body:
        '- **交互层级精修**：空态隐藏重复导入按钮，进入工作台聚焦「全部导出」；切换全局规则自动保护已手动微调的视频\n' +
        '- **暖白配色与暗房优化**：审片画框采用柔和冷雾灰底辨识结尾闪白帧，取消斜纹遮罩改用轻度去饱和与切刀角标，深色模式转为中性暗房\n' +
        '- **三档物理弹簧动效**：拆分快按、轻回弹与稳重回弹曲线，补齐开关按压形变、剪刀与时间码联动回弹及队列滑轨指示\n' +
        '- **拖拽与审片修复**：支持子文件夹递归扫描（跳过「已处理」），补全快捷键 `↑/↓`、`Space`、`Q/E`、`←/→`',
      assets: [
        {
          name: 'TrimCut-Setup-1.0.3.exe',
          size: 130109221,
          browser_download_url:
            'https://github.com/' + REPO + '/releases/download/v1.0.3/TrimCut-Setup-1.0.3.exe'
        },
        {
          name: 'TrimCut-1.0.3-Portable.exe',
          size: 118276166,
          browser_download_url:
            'https://github.com/' + REPO + '/releases/download/v1.0.3/TrimCut-1.0.3-Portable.exe'
        }
      ]
    },
    {
      tag_name: 'v1.0.2',
      name: 'TrimCut v1.0.2',
      published_at: '2026-12-25T06:23:26Z',
      html_url: 'https://github.com/' + REPO + '/releases/tag/v1.0.2',
      body: '',
      assets: []
    },
    {
      tag_name: 'v1.0.1',
      name: 'TrimCut v1.0.1',
      published_at: '2026-12-25T05:29:24Z',
      html_url: 'https://github.com/' + REPO + '/releases/tag/v1.0.1',
      body: '',
      assets: []
    }
  ];

  /* ==================== Utilities ==================== */
  function formatMB(bytes) {
    if (!bytes || !isFinite(bytes)) return '';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function formatDate(iso) {
    return iso ? String(iso).slice(0, 10) : '';
  }

  function formatTimecode(frame, fps) {
    var secTotal = Math.max(0, frame) / fps;
    var mins = Math.floor(secTotal / 60);
    var secs = secTotal - mins * 60;
    var mm = mins < 10 ? '0' + mins : '' + mins;
    var ss = secs.toFixed(3);
    if (secs < 10) ss = '0' + ss;
    return mm + ':' + ss;
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function triggerPulse(el) {
    if (!el) return;
    el.classList.remove('is-pulse');
    void el.offsetWidth;
    el.classList.add('is-pulse');
  }

  /* Safe markdown renderer (**bold**, `code`) — DOM nodes only, zero innerHTML */
  function appendInlineMarkdown(parent, text) {
    var tokenRe = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    var lastIndex = 0;
    var match;
    while ((match = tokenRe.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      var tok = match[0];
      if (tok.slice(0, 2) === '**') {
        var strong = document.createElement('strong');
        strong.textContent = tok.slice(2, -2);
        parent.appendChild(strong);
      } else {
        var code = document.createElement('code');
        code.textContent = tok.slice(1, -1);
        parent.appendChild(code);
      }
      lastIndex = tokenRe.lastIndex;
    }
    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function renderReleaseBody(container, markdownText) {
    clearEl(container);
    var raw = (markdownText || '').trim();
    if (!raw) {
      var empty = document.createElement('p');
      empty.textContent = '请前往 GitHub Releases 查看完整说明。';
      container.appendChild(empty);
      return;
    }
    var lines = raw.split(/\r?\n/);
    var ul = null;
    lines.forEach(function (line) {
      var t = line.trim();
      if (!t || t.indexOf('#') === 0) {
        ul = null;
        return;
      }
      if (t.indexOf('- ') === 0 || t.indexOf('* ') === 0) {
        if (!ul) {
          ul = document.createElement('ul');
          ul.className = 'notes-list';
          container.appendChild(ul);
        }
        var li = document.createElement('li');
        appendInlineMarkdown(li, t.slice(2));
        ul.appendChild(li);
        return;
      }
      ul = null;
      var p = document.createElement('p');
      appendInlineMarkdown(p, t);
      container.appendChild(p);
    });
  }

  function renderReleaseHistory(container, releases) {
    clearEl(container);
    var ul = document.createElement('ul');
    ul.className = 'history-list';
    releases.forEach(function (rel) {
      var li = document.createElement('li');
      li.className = 'history-item';

      var left = document.createElement('div');
      left.className = 'history-left';

      var tag = document.createElement('span');
      tag.className = 'history-tag mono';
      tag.textContent = rel.tag_name;

      var date = document.createElement('span');
      date.className = 'history-date mono';
      date.textContent = formatDate(rel.published_at);

      left.appendChild(tag);
      left.appendChild(date);

      var link = document.createElement('a');
      link.className = 'history-link';
      link.href = rel.html_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Releases →';

      li.appendChild(left);
      li.appendChild(link);
      ul.appendChild(li);
    });
    container.appendChild(ul);
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ==================== 0. Scroll Progress Scrubber ==================== */
  function initScrollProgress() {
    var bar = document.getElementById('nav-progress');
    if (!bar) return;
    var ticking = false;

    function update() {
      ticking = false;
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      var pct = Math.max(0, Math.min(1, window.scrollY / max));
      bar.style.transform = 'scaleX(' + pct.toFixed(4) + ')';
    }

    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  /* ==================== 1. Theme Manager ==================== */
  var themeListeners = [];

  function applyTheme(theme, notify) {
    var root = document.documentElement;
    var toggle = document.getElementById('theme-toggle');
    var meta = document.querySelector('meta[name="theme-color"]');

    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
      if (toggle) toggle.setAttribute('aria-label', '切换暖白浅色模式');
      if (meta) meta.setAttribute('content', '#111317');
    } else {
      root.removeAttribute('data-theme');
      if (toggle) toggle.setAttribute('aria-label', '切换深色暗房模式');
      if (meta) meta.setAttribute('content', '#f7f6f3');
    }

    if (notify) {
      themeListeners.forEach(function (fn) { fn(theme); });
    }
  }

  function initTheme() {
    var saved = 'light';
    try { saved = localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch (e) {}
    applyTheme(saved, false);

    var btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.addEventListener('click', function () {
        var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
        applyTheme(next, true);
      });
    }
  }

  /* ==================== 2. GitHub Releases API Client ==================== */
  function matchAssets(release) {
    var assets = Array.isArray(release.assets) ? release.assets : [];
    var exes = assets.filter(function (a) {
      var n = (a.name || '').toLowerCase();
      return n.endsWith('.exe') && !n.endsWith('.blockmap') && n !== 'latest.yml';
    });
    var setup = exes.find(function (a) { return /setup.*\.exe$/i.test(a.name || ''); }) || null;
    var portable = exes.find(function (a) { return /portable.*\.exe$/i.test(a.name || ''); }) || null;
    return { setup: setup, portable: portable };
  }

  function hydrateReleases(releases, isLive) {
    var published = releases.filter(function (r) { return !r.draft && !r.prerelease; });
    var latest = published[0] || releases[0];
    if (!latest) return;

    var tag = latest.tag_name || 'v1.0.3';
    var date = formatDate(latest.published_at);
    var matched = matchAssets(latest);

    setText('hero-version-tag', tag);
    setText('win-version-tag', tag);
    setText('dl-ver', tag);
    setText('notes-latest-tag', tag);

    var setupUrl = matched.setup ? matched.setup.browser_download_url : latest.html_url;
    var setupSize = matched.setup ? formatMB(matched.setup.size) : '';
    var setupName = matched.setup ? matched.setup.name : 'Releases';

    ['hero-setup-btn', 'dl-setup-btn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.href = setupUrl;
    });
    if (setupSize) {
      setText('hero-setup-size', setupSize);
      setText('dl-setup-size', setupSize);
    }
    setText('dl-setup-name', setupName);
    setText('dl-meta', (setupSize ? setupSize + ' · ' : '') + (date || 'Latest'));

    var portUrl = matched.portable ? matched.portable.browser_download_url : latest.html_url;
    var portSize = matched.portable ? formatMB(matched.portable.size) : '';
    ['hero-portable-btn', 'dl-portable-btn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.href = portUrl;
    });
    if (portSize) {
      setText('hero-portable-size', portSize);
      setText('dl-portable-size', portSize);
    }

    var syncEl = document.getElementById('release-sync-status');
    if (syncEl) {
      clearEl(syncEl);
      var dot = document.createElement('span');
      dot.className = 'dot-keep';
      dot.setAttribute('aria-hidden', 'true');
      syncEl.appendChild(dot);
      syncEl.appendChild(document.createTextNode(isLive ? '已实时同步 GitHub Releases · ' + tag : '直连 GitHub Releases · ' + tag));
    }

    var notesEl = document.getElementById('release-notes');
    var histEl = document.getElementById('release-history');
    if (notesEl) renderReleaseBody(notesEl, latest.body);
    if (histEl) renderReleaseHistory(histEl, published.length ? published : releases);
  }

  function initGitHubReleases() {
    var tabs = document.querySelectorAll('.notes-tab');
    var latestPane = document.getElementById('release-notes');
    var histPane = document.getElementById('release-history');
    var setupFileLabel = document.getElementById('dl-setup-name');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var target = tab.getAttribute('data-notes-tab');
        tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (latestPane) latestPane.hidden = target !== 'latest';
        if (histPane) histPane.hidden = target !== 'history';
        if (setupFileLabel) setupFileLabel.hidden = target !== 'latest';
      });
    });

    hydrateReleases(FALLBACK_RELEASES, false);

    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (raw) {
        var cached = JSON.parse(raw);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS && Array.isArray(cached.data) && cached.data.length) {
          hydrateReleases(cached.data, true);
          return;
        }
      }
    } catch (e) {}

    fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!Array.isArray(data) || !data.length) return;
        hydrateReleases(data, true);
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data })); } catch (e) {}
      })
      .catch(function () {});
  }

  /* ==================== 3. Interactive Hero Workbench ==================== */
  var FRAME_IMG = {
    coverDrama: './assets/frames/cover-drama.jpg',
    coastThumb: './assets/frames/coast-thumb.jpg',
    coastHead: './assets/frames/coast-head.jpg',
    cityNight: './assets/frames/city-night.jpg',
    bridgeCry: './assets/frames/seq-f04.jpg',
    cleanDialog: './assets/frames/clean-dialog.jpg',
    officeCoffee: './assets/frames/seq-f01.jpg',
    officeNight: './assets/frames/seq-f03.jpg'
  };

  var PRESETS = {
    coast: {
      title: '01-海岸日落.mp4',
      spec: '540×960 · 30 fps · 5.60s · 共 168 帧',
      fps: 30,
      totalFrames: 168,
      defaultStart: 1,
      defaultEnd: 120,
      defaultTrimHead: true,
      defaultTrimTail: true,
      art: { headCut: FRAME_IMG.coverDrama, headKeep: FRAME_IMG.coastHead, tailKeep: FRAME_IMG.coastThumb, tailCut: 'flash' }
    },
    city: {
      title: '02-城市夜景.mp4',
      spec: '540×960 · 30 fps · 6.37s · 共 191 帧',
      fps: 30,
      totalFrames: 191,
      defaultStart: 36,
      defaultEnd: 143,
      defaultTrimHead: true,
      defaultTrimTail: true,
      art: { headCut: FRAME_IMG.coverDrama, headKeep: FRAME_IMG.cityNight, tailKeep: FRAME_IMG.bridgeCry, tailCut: 'flash' }
    },
    clean: {
      title: '04-纯正片片段.mp4',
      spec: '540×960 · 30 fps · 3.50s · 共 105 帧',
      fps: 30,
      totalFrames: 105,
      defaultStart: 0,
      defaultEnd: 104,
      defaultTrimHead: false,
      defaultTrimTail: false,
      art: { headCut: FRAME_IMG.cleanDialog, headKeep: FRAME_IMG.cleanDialog, tailKeep: FRAME_IMG.officeCoffee, tailCut: FRAME_IMG.officeCoffee }
    }
  };

  function initWorkbench() {
    var track = document.getElementById('sim-track');
    if (!track) return;

    var presetKey = 'coast';
    var state = { start: 1, end: 120, trimHead: true, trimTail: true };

    var segHead = document.getElementById('sim-seg-head');
    var segTail = document.getElementById('sim-seg-tail');
    var handleHead = document.getElementById('sim-handle-head');
    var handleTail = document.getElementById('sim-handle-tail');
    var headToggle = document.getElementById('sim-head-toggle');
    var tailToggle = document.getElementById('sim-tail-toggle');
    var resetBtn = document.getElementById('sim-reset-btn');
    var headScissor = document.getElementById('sim-head-scissor');
    var tailScissor = document.getElementById('sim-tail-scissor');
    var headTc = document.getElementById('sim-head-tc');
    var tailTc = document.getElementById('sim-tail-tc');
    var frameHeadCut = document.getElementById('sim-frame-head-cut');
    var frameTailCut = document.getElementById('sim-frame-tail-cut');

    function getPreset() { return PRESETS[presetKey]; }

    function setArt(id, src, animate) {
      var el = document.getElementById(id);
      if (!el) return;
      if (src === 'flash') {
        el.className = 'mock-scene art-flash-white';
        el.style.backgroundImage = '';
      } else {
        el.className = 'mock-scene';
        el.style.backgroundImage = 'url("' + src + '")';
      }
      if (animate) {
        void el.offsetWidth;
        el.classList.add('is-swap');
      }
    }

    function updateUI(pulse) {
      var p = getPreset();
      var maxF = p.totalFrames - 1;
      var effStart = state.trimHead ? state.start : 0;
      var effEnd = state.trimTail ? state.end : maxF;

      var kept = Math.max(1, effEnd - effStart + 1);
      var cutH = effStart;
      var cutT = Math.max(0, maxF - effEnd);
      var cutAll = cutH + cutT;

      var hPct = (cutH / p.totalFrames) * 100;
      var tPct = (cutT / p.totalFrames) * 100;
      if (segHead) segHead.style.width = hPct + '%';
      if (segTail) segTail.style.width = tPct + '%';

      if (handleHead) {
        handleHead.style.left = hPct + '%';
        handleHead.classList.toggle('is-hidden', !state.trimHead);
        handleHead.setAttribute('aria-valuemax', String(Math.max(0, effEnd - 1)));
        handleHead.setAttribute('aria-valuenow', String(effStart));
      }
      if (handleTail) {
        handleTail.style.left = ((effEnd + 1) / p.totalFrames) * 100 + '%';
        handleTail.classList.toggle('is-hidden', !state.trimTail);
        handleTail.setAttribute('aria-valuemin', String(Math.min(maxF, effStart + 1)));
        handleTail.setAttribute('aria-valuemax', String(maxF));
        handleTail.setAttribute('aria-valuenow', String(effEnd));
      }

      setText('sim-clip-title', p.title);
      setText('sim-clip-spec', p.spec);
      setText('sim-start-readout', '起 第 ' + effStart + ' 帧 (' + formatTimecode(effStart, p.fps) + ')');
      setText('sim-end-readout', '止 第 ' + effEnd + ' 帧 (' + formatTimecode(effEnd, p.fps) + ')');
      setText(
        'sim-summary-readout',
        cutAll === 0
          ? '无需裁剪 · 原样无损复制'
          : '保留 ' + (kept / p.fps).toFixed(2) + 's，切除 ' + (cutAll / p.fps).toFixed(2) + 's (' + cutAll + ' 帧)'
      );

      var headTag = document.getElementById('sim-head-tag');
      if (headTag) {
        headTag.textContent = state.trimHead && effStart > 0 ? (effStart === 1 ? '单帧封面' : '切除 ' + effStart + ' 帧') : '保留开头';
        headTag.className = 'wm-badge ' + (state.trimHead && effStart > 0 ? 'wm-badge-cut' : 'wm-badge-keep');
      }
      setText('sim-head-keep-label', '第 ' + effStart + ' 帧');
      setText('sim-head-tc', formatTimecode(effStart, p.fps));
      setText('sim-head-cut-label', state.trimHead && effStart > 0 ? (effStart === 1 ? '第 0 帧' : '第 0–' + (effStart - 1) + ' 帧') : '无切除');
      setText('sim-head-cut-chip', state.trimHead && effStart > 0 ? '切除帧' : '未裁切');
      if (frameHeadCut) frameHeadCut.classList.toggle('is-disabled', !(state.trimHead && effStart > 0));
      if (headScissor) headScissor.classList.toggle('is-muted', !(state.trimHead && effStart > 0));

      var tailTag = document.getElementById('sim-tail-tag');
      if (tailTag) {
        tailTag.textContent = state.trimTail && cutT > 0 ? '闪白+定格 · ' + (cutT / p.fps).toFixed(2) + 's' : '保留结尾';
        tailTag.className = 'wm-badge ' + (state.trimTail && cutT > 0 ? 'wm-badge-cut' : 'wm-badge-keep');
      }
      setText('sim-tail-keep-label', '第 ' + effEnd + ' 帧');
      setText('sim-tail-tc', formatTimecode(effEnd, p.fps));
      setText('sim-tail-cut-label', state.trimTail && cutT > 0 ? '第 ' + (effEnd + 1) + ' 帧起' : '无切除');
      setText('sim-tail-cut-chip', state.trimTail && cutT > 0 ? '切除帧' : '未裁切');
      if (frameTailCut) frameTailCut.classList.toggle('is-disabled', !(state.trimTail && cutT > 0));
      if (tailScissor) tailScissor.classList.toggle('is-muted', !(state.trimTail && cutT > 0));

      if (headToggle) headToggle.checked = state.trimHead;
      if (tailToggle) tailToggle.checked = state.trimTail;

      var dirty =
        state.start !== p.defaultStart ||
        state.end !== p.defaultEnd ||
        state.trimHead !== p.defaultTrimHead ||
        state.trimTail !== p.defaultTrimTail;
      if (resetBtn) resetBtn.hidden = !dirty;

      if (pulse === 'head') { triggerPulse(headScissor); triggerPulse(headTc); }
      if (pulse === 'tail') { triggerPulse(tailScissor); triggerPulse(tailTc); }
    }

    function loadPreset(key, animate) {
      presetKey = key;
      var p = PRESETS[key];
      state = { start: p.defaultStart, end: p.defaultEnd, trimHead: p.defaultTrimHead, trimTail: p.defaultTrimTail };
      if (animate && track) {
        track.classList.add('is-transitioning');
        window.setTimeout(function () { track.classList.remove('is-transitioning'); }, 420);
      }
      setArt('sim-art-head-cut', p.art.headCut, animate);
      setArt('sim-art-head-keep', p.art.headKeep, animate);
      setArt('sim-art-tail-keep', p.art.tailKeep, animate);
      setArt('sim-art-tail-cut', p.art.tailCut, animate);
      updateUI(null);
    }

    function selectQueuePreset(key, animate) {
      qItems.forEach(function (q) {
        var active = q.getAttribute('data-preset') === key;
        q.classList.toggle('is-active', active);
        q.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      loadPreset(key, animate);
    }

    function nudge(target, delta) {
      var p = getPreset();
      var maxF = p.totalFrames - 1;
      if (target === 'head') {
        if (!state.trimHead) state.trimHead = true;
        var limMax = (state.trimTail ? state.end : maxF) - 1;
        state.start = Math.max(0, Math.min(limMax, state.start + delta));
        updateUI('head');
      } else {
        if (!state.trimTail) state.trimTail = true;
        var limMin = (state.trimHead ? state.start : 0) + 1;
        state.end = Math.max(limMin, Math.min(maxF, state.end + delta));
        updateUI('tail');
      }
    }

    var autoTourActive = !prefersReducedMotion();
    var wbVisible = true;
    var presetOrder = ['coast', 'city', 'clean'];

    function stopAutoTour() {
      autoTourActive = false;
    }

    var winEl = track.closest('.app-window');
    if (winEl) {
      winEl.addEventListener('pointerdown', stopAutoTour, { passive: true });
      winEl.addEventListener('keydown', stopAutoTour);
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (entries) {
          wbVisible = entries[0] && entries[0].isIntersecting;
        }, { threshold: 0.25 }).observe(winEl);
      }
    }

    if (autoTourActive) {
      window.setInterval(function () {
        if (!autoTourActive || !wbVisible || document.hidden) return;
        var nextIdx = (presetOrder.indexOf(presetKey) + 1) % presetOrder.length;
        selectQueuePreset(presetOrder[nextIdx], true);
      }, 4800);
    }

    var qItems = document.querySelectorAll('.q-item');
    qItems.forEach(function (item) {
      item.addEventListener('click', function () {
        stopAutoTour();
        var key = item.getAttribute('data-preset');
        if (!PRESETS[key]) return;
        selectQueuePreset(key, true);
      });
    });

    document.querySelectorAll('.nudge-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        nudge(btn.getAttribute('data-target'), Number(btn.getAttribute('data-delta')));
      });
    });

    if (headToggle) {
      headToggle.addEventListener('change', function () {
        state.trimHead = headToggle.checked;
        if (state.trimHead && state.start === 0) state.start = Math.min(1, state.end - 1);
        updateUI('head');
      });
    }
    if (tailToggle) {
      tailToggle.addEventListener('change', function () {
        state.trimTail = tailToggle.checked;
        var maxF = getPreset().totalFrames - 1;
        if (state.trimTail && state.end === maxF) state.end = Math.max(state.start + 1, maxF - 1);
        updateUI('tail');
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', function () { loadPreset(presetKey); });
    }

    function bindBlade(handle, which) {
      if (!handle) return;
      handle.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        stopAutoTour();
        track.classList.remove('is-transitioning');
        track.classList.add('is-scrubbing');
        handle.classList.add('is-dragging');
        handle.setPointerCapture(e.pointerId);
        function onMove(ev) {
          var rect = track.getBoundingClientRect();
          var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
          var p = getPreset();
          var maxF = p.totalFrames - 1;
          var frame = Math.round(ratio * p.totalFrames);
          if (which === 'head') {
            state.start = Math.max(0, Math.min((state.trimTail ? state.end : maxF) - 1, frame));
          } else {
            state.end = Math.max((state.trimHead ? state.start : 0) + 1, Math.min(maxF, frame - 1));
          }
          updateUI(null);
        }
        function onUp(ev) {
          track.classList.remove('is-scrubbing');
          handle.classList.remove('is-dragging');
          handle.releasePointerCapture(ev.pointerId);
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
        }
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });

      handle.addEventListener('keydown', function (e) {
        var step = e.shiftKey ? 5 : 1;
        if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(which, -step); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); nudge(which, step); }
      });
    }

    bindBlade(handleHead, 'head');
    bindBlade(handleTail, 'tail');
    loadPreset('coast');

    // Synced live NLE timecode ticker inside the retained segment
    var liveTcVal = document.getElementById('sim-live-tc-val');
    if (liveTcVal && !prefersReducedMotion()) {
      var loopMs = 3400;
      var t0 = performance.now();
      window.setInterval(function () {
        if (!wbVisible || document.hidden || track.classList.contains('is-scrubbing')) return;
        var p = getPreset();
        var maxF = p.totalFrames - 1;
        var effStart = state.trimHead ? state.start : 0;
        var effEnd = state.trimTail ? state.end : maxF;
        var progress = ((performance.now() - t0) % loopMs) / loopMs;
        var curFrame = Math.round(effStart + progress * Math.max(0, effEnd - effStart));
        liveTcVal.textContent = formatTimecode(curFrame, p.fps);
      }, 66);
    }
  }

  /* ==================== 4. Contact-Sheet Micro-Demo (Card 01) ==================== */
  var STRIP_MODES = {
    single: {
      caption: '第 0 帧跳变强度 46.6 → 从第 1 帧开始导出',
      cutCount: 1,
      imgs: [FRAME_IMG.coverDrama, FRAME_IMG.officeCoffee, FRAME_IMG.officeNight, FRAME_IMG.bridgeCry, FRAME_IMG.coastThumb, FRAME_IMG.coastHead]
    },
    multi: {
      caption: '连续静态封面 0.1s–3.5s → 精准卡在跳变点切入正片',
      cutCount: 3,
      imgs: [FRAME_IMG.coverDrama, FRAME_IMG.coverDrama, FRAME_IMG.coverDrama, FRAME_IMG.cityNight, FRAME_IMG.bridgeCry, FRAME_IMG.officeNight]
    },
    clean: {
      caption: '未检出静态封面 → 整条无损原样复制，不重编码',
      cutCount: 0,
      imgs: [FRAME_IMG.cleanDialog, FRAME_IMG.officeCoffee, FRAME_IMG.officeNight, FRAME_IMG.bridgeCry, FRAME_IMG.coastThumb, FRAME_IMG.cityNight]
    }
  };

  function initContactSheet() {
    var sheet = document.getElementById('contact-sheet');
    var pills = document.querySelectorAll('.mode-pill');
    var blade = document.getElementById('cs-blade');
    if (!sheet || !pills.length) return;

    function setMode(mode) {
      var info = STRIP_MODES[mode] || STRIP_MODES.single;
      sheet.setAttribute('data-mode', mode);
      pills.forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-strip') === mode); });

      var cells = sheet.querySelectorAll('.cs-cell');
      cells.forEach(function (cell, idx) {
        cell.classList.toggle('is-dim', idx < info.cutCount);
        var img = cell.querySelector('.cs-img');
        if (img) img.style.backgroundImage = 'url("' + info.imgs[idx] + '")';
      });

      if (blade) {
        if (info.cutCount === 0) {
          blade.classList.add('is-none');
        } else {
          blade.classList.remove('is-none');
          blade.style.setProperty('--blade-step', String(info.cutCount));
        }
      }
      setText('cs-caption', info.caption);
    }

    var stripOrder = ['single', 'multi', 'clean'];
    var stripIdx = 0;
    var stripAuto = !prefersReducedMotion();
    var stripVisible = false;

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        stripVisible = entries[0] && entries[0].isIntersecting;
      }, { threshold: 0.3 }).observe(sheet);
    }

    if (stripAuto) {
      window.setInterval(function () {
        if (!stripAuto || !stripVisible || document.hidden) return;
        stripIdx = (stripIdx + 1) % stripOrder.length;
        setMode(stripOrder[stripIdx]);
      }, 4200);
    }

    pills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        stripAuto = false;
        setMode(pill.getAttribute('data-strip'));
      });
    });
    setMode('single');
  }

  /* ==================== 5. Keyboard Shortcut Micro-Demo (Card 04) ==================== */
  function initKeymap() {
    var btns = document.querySelectorAll('.kb-btn');
    var tip = document.getElementById('kb-tip');
    if (!btns.length || !tip) return;
    function activate(b) {
      btns.forEach(function (x) { x.classList.toggle('is-active', x === b); });
      tip.textContent = b.getAttribute('data-kb-desc') || '';
    }
    var kbIdx = 0;
    var kbAuto = !prefersReducedMotion();
    var kbVisible = false;
    var board = btns[0].closest('.kb-board');
    if (board && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        kbVisible = entries[0] && entries[0].isIntersecting;
      }, { threshold: 0.35 }).observe(board);
    }
    if (kbAuto) {
      window.setInterval(function () {
        if (!kbAuto || !kbVisible || document.hidden) return;
        kbIdx = (kbIdx + 1) % btns.length;
        activate(btns[kbIdx]);
      }, 3000);
    }

    btns.forEach(function (b) {
      b.addEventListener('click', function () { kbAuto = false; activate(b); });
      b.addEventListener('mouseenter', function () { kbAuto = false; activate(b); });
      b.addEventListener('focus', function () { kbAuto = false; activate(b); });
    });
  }

  /* ==================== 6. Real Interface Gallery & Lightbox ==================== */
  var VIEWS = {
    light: {
      src: './screenshots/02-workbench-light.png',
      alt: 'TrimCut 暖白浅色工作台实机截图',
      caption: '默认暖白浅色工作台：冷雾灰画框底衬托闪白帧边界，被切除帧悬停恢复 100% 原色。'
    },
    dark: {
      src: './screenshots/03-workbench-dark.png',
      alt: 'TrimCut 中性暗房工作台实机截图',
      caption: '中性暗房深色主题：无蓝紫偏色炭灰底，适合长时间暗光批量审片。'
    },
    empty: {
      src: './screenshots/01-empty-light.png',
      alt: 'TrimCut 极简空态拖拽导入截图',
      caption: '空态界面：拖入单个视频或含多级子目录的文件夹即可并发扫描。'
    }
  };

  function initScreens() {
    var tabs = document.querySelectorAll('.seg-tab');
    var img = document.getElementById('gallery-main-img');
    var caption = document.getElementById('gallery-caption');
    var zoomBtn = document.getElementById('screenshot-zoom-btn');
    var current = 'light';

    function setView(key) {
      var info = VIEWS[key] || VIEWS.light;
      current = key;
      tabs.forEach(function (t) {
        var active = t.getAttribute('data-view') === key;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (img && img.getAttribute('src') !== info.src) {
        img.classList.add('is-swapping');
        window.setTimeout(function () {
          img.src = info.src;
          img.alt = info.alt;
          img.classList.remove('is-swapping');
        }, 120);
      } else if (img) {
        img.alt = info.alt;
      }
      if (caption) caption.textContent = info.caption;
    }

    tabs.forEach(function (t) {
      t.addEventListener('click', function () { setView(t.getAttribute('data-view')); });
    });

    themeListeners.push(function (theme) {
      if (current === 'light' || current === 'dark') {
        setView(theme === 'dark' ? 'dark' : 'light');
      }
    });

    if (document.documentElement.getAttribute('data-theme') === 'dark') {
      setView('dark');
    }

    // Lightbox
    var lightbox = document.getElementById('lightbox');
    var lbImg = document.getElementById('lightbox-img');
    var lbCap = document.getElementById('lightbox-caption');
    var lbClose = document.getElementById('lightbox-close');
    var lbBack = document.getElementById('lightbox-backdrop');
    var lastFocus = null;

    function openLb() {
      var info = VIEWS[current] || VIEWS.light;
      if (!lightbox || !lbImg) return;
      lastFocus = document.activeElement;
      lbImg.src = info.src;
      lbImg.alt = info.alt;
      if (lbCap) lbCap.textContent = info.caption;
      lightbox.hidden = false;
      document.body.classList.add('modal-open');
      if (lbClose) lbClose.focus();
    }

    function closeLb() {
      if (!lightbox || lightbox.hidden) return;
      lightbox.hidden = true;
      document.body.classList.remove('modal-open');
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    if (zoomBtn) zoomBtn.addEventListener('click', openLb);
    if (lbClose) lbClose.addEventListener('click', closeLb);
    if (lbBack) lbBack.addEventListener('click', closeLb);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLb();
    });
  }

  /* ==================== 7. Scroll Reveal ==================== */
  function initReveal() {
    var els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    if (
      !('IntersectionObserver' in window) ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      els.forEach(function (e) { e.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -24px 0px' }
    );
    els.forEach(function (e) { io.observe(e); });
  }

  /* ==================== Boot ==================== */
  document.addEventListener('DOMContentLoaded', function () {
    initScrollProgress();
    initTheme();
    initGitHubReleases();
    initWorkbench();
    initContactSheet();
    initKeymap();
    initScreens();
    initReveal();
  });
})();

/* TrimCut Studio Official Website · Interactive Modules & GitHub Releases Client */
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
        '## TrimCut 去头尾工作台 v1.0.3\n\n' +
        '- **交互层级精修**：空态隐藏顶部重复导入按钮，进入工作台后顶部导入退居次级，全屏聚焦「全部导出」单一主操作；全局识别规则与单条裁切开关视觉分离，切换全局规则时自动保护已手动微调的视频\n' +
        '- **明亮暖白配色与暗房优化**：默认保持清爽暖白浅色主题，审片画框采用柔和冷雾灰底配微阴影以清晰辨识结尾闪白帧；取消遮挡画面的斜纹遮罩，改用轻度去饱和与切刀角标；复选框与开关解耦为柔和中性灰，消除橙绿视觉疲劳；深色模式转为中性暗房并同步窗口底色\n' +
        '- **三档物理弹簧微动效**：基于 `linear()` 拆分快按、轻回弹与稳重回弹三档曲线；补齐开关按压形变、微调帧剪刀与时间码联动回弹、左侧队列滑轨指示条，以及放大预览与拖拽蒙层的双向进退动画\n' +
        '- **拖拽导入与审片效率修复**：修复拖拽蒙层抢占指针导致的抖动问题，支持子文件夹递归扫描（自动跳过「已处理」目录）、多路径读取兜底提示、微调防连点竞态保护及审片快捷键（`↑/↓`、`Space`、`Q/E`、`←/→`）',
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

  /* ==================== Helpers ==================== */
  function formatMB(bytes) {
    if (!bytes || !isFinite(bytes)) return '';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function formatDate(iso) {
    if (!iso) return '';
    return String(iso).slice(0, 10);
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

  function triggerPulse(el) {
    if (!el) return;
    el.classList.remove('is-pulse');
    void el.offsetWidth;
    el.classList.add('is-pulse');
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  /* Safe inline markdown renderer (**bold**, `code`) using DOM nodes only */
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
      empty.textContent = '暂无详细更新日志，请前往 GitHub Releases 查看完整说明。';
      container.appendChild(empty);
      return;
    }

    var lines = raw.split(/\r?\n/);
    var listEl = null;

    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        listEl = null;
        return;
      }
      if (trimmed.indexOf('## ') === 0 || trimmed.indexOf('# ') === 0) {
        listEl = null;
        var h = document.createElement('h4');
        h.className = 'notes-heading';
        h.textContent = trimmed.replace(/^#+\s+/, '');
        container.appendChild(h);
        return;
      }
      if (trimmed.indexOf('- ') === 0 || trimmed.indexOf('* ') === 0) {
        if (!listEl) {
          listEl = document.createElement('ul');
          listEl.className = 'notes-list';
          container.appendChild(listEl);
        }
        var li = document.createElement('li');
        appendInlineMarkdown(li, trimmed.slice(2));
        listEl.appendChild(li);
        return;
      }
      listEl = null;
      var p = document.createElement('p');
      appendInlineMarkdown(p, trimmed);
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

      var main = document.createElement('div');
      main.className = 'history-main';

      var tag = document.createElement('span');
      tag.className = 'history-tag';
      tag.textContent = rel.tag_name;

      var title = document.createElement('strong');
      title.textContent = rel.name || rel.tag_name;

      var date = document.createElement('span');
      date.className = 'history-date';
      date.textContent = formatDate(rel.published_at);

      main.appendChild(tag);
      main.appendChild(title);
      main.appendChild(date);

      var link = document.createElement('a');
      link.className = 'history-link';
      link.href = rel.html_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = '查看下载 ↗';

      li.appendChild(main);
      li.appendChild(link);
      ul.appendChild(li);
    });

    container.appendChild(ul);
  }

  /* ==================== 1. Theme Manager ==================== */
  var onThemeChangeCallbacks = [];

  function applyTheme(theme, notify) {
    var root = document.documentElement;
    var label = document.getElementById('theme-label');
    var toggle = document.getElementById('theme-toggle');
    var metaTheme = document.querySelector('meta[name="theme-color"]');

    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
      if (label) label.textContent = '深色';
      if (toggle) toggle.setAttribute('aria-label', '切换暖白浅色主题');
      if (metaTheme) metaTheme.setAttribute('content', '#121418');
    } else {
      root.removeAttribute('data-theme');
      if (label) label.textContent = '浅色';
      if (toggle) toggle.setAttribute('aria-label', '切换深色暗房主题');
      if (metaTheme) metaTheme.setAttribute('content', '#f5f4f1');
    }

    if (notify) {
      onThemeChangeCallbacks.forEach(function (fn) { fn(theme); });
    }
  }

  function initTheme() {
    var saved = 'light';
    try {
      saved = localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch (e) {}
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
    var filtered = assets.filter(function (a) {
      var n = (a.name || '').toLowerCase();
      return n.endsWith('.exe') && !n.endsWith('.blockmap') && n !== 'latest.yml';
    });
    var setup = filtered.find(function (a) { return /setup.*\.exe$/i.test(a.name || ''); }) || null;
    var portable = filtered.find(function (a) { return /portable.*\.exe$/i.test(a.name || ''); }) || null;
    return { setup: setup, portable: portable };
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function hydrateReleases(releases, isLive) {
    var published = releases.filter(function (r) { return !r.draft && !r.prerelease; });
    var latest = published[0] || releases[0];
    if (!latest) return;

    var tag = latest.tag_name || 'v1.0.3';
    var date = formatDate(latest.published_at);
    var matched = matchAssets(latest);

    setText('nav-version-text', tag);
    setText('hero-version-tag', tag);
    setText('dl-setup-tag', tag);
    setText('dl-portable-tag', tag);
    setText('notes-latest-tag', tag);

    var setupBtn = document.getElementById('dl-setup-btn');
    var heroSetupBtn = document.getElementById('hero-setup-btn');
    var setupUrl = matched.setup ? matched.setup.browser_download_url : latest.html_url;
    var setupName = matched.setup ? matched.setup.name : '前往 Releases 选择安装版';
    var setupSize = matched.setup ? formatMB(matched.setup.size) : '';

    if (setupBtn) setupBtn.href = setupUrl;
    if (heroSetupBtn) heroSetupBtn.href = setupUrl;
    setText('dl-setup-name', setupName);
    setText('dl-setup-meta', 'Windows 10/11 (x64)' + (setupSize ? ' · ' + setupSize : '') + (date ? ' · 发布于 ' + date : ''));
    setText('hero-setup-sub', setupName + (setupSize ? ' · ' + setupSize : ''));

    var portableBtn = document.getElementById('dl-portable-btn');
    var heroPortableBtn = document.getElementById('hero-portable-btn');
    var portUrl = matched.portable ? matched.portable.browser_download_url : latest.html_url;
    var portName = matched.portable ? matched.portable.name : '前往 Releases 选择便携版';
    var portSize = matched.portable ? formatMB(matched.portable.size) : '';

    if (portableBtn) portableBtn.href = portUrl;
    if (heroPortableBtn) heroPortableBtn.href = portUrl;
    setText('dl-portable-name', portName);
    setText('dl-portable-meta', 'Windows 10/11 (x64)' + (portSize ? ' · ' + portSize : '') + (date ? ' · 发布于 ' + date : ''));
    setText('hero-portable-sub', portName + (portSize ? ' · ' + portSize : ''));

    var syncStatus = document.getElementById('release-sync-status');
    if (syncStatus) {
      clearEl(syncStatus);
      var dot = document.createElement('span');
      dot.className = 'keep-dot';
      dot.setAttribute('aria-hidden', 'true');
      syncStatus.appendChild(dot);
      syncStatus.appendChild(
        document.createTextNode(
          isLive
            ? '已实时同步 GitHub Releases 最新稳定版 · ' + tag
            : '显示官方稳定版直链信息 · ' + tag
        )
      );
    }

    var notesEl = document.getElementById('release-notes');
    var historyEl = document.getElementById('release-history');
    if (notesEl) renderReleaseBody(notesEl, latest.body);
    if (historyEl) renderReleaseHistory(historyEl, published.length ? published : releases);
  }

  function initNotesTabs() {
    var tabs = document.querySelectorAll('.notes-tab');
    var latestPane = document.getElementById('release-notes');
    var historyPane = document.getElementById('release-history');

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var target = tab.getAttribute('data-notes-tab');
        tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (latestPane) latestPane.hidden = target !== 'latest';
        if (historyPane) historyPane.hidden = target !== 'history';
      });
    });
  }

  function initGitHubReleases() {
    initNotesTabs();
    // Always hydrate immediately with verified fallback so first paint is complete
    hydrateReleases(FALLBACK_RELEASES, false);

    try {
      var cachedRaw = sessionStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        var cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS && Array.isArray(cached.data) && cached.data.length) {
          hydrateReleases(cached.data, true);
          return;
        }
      }
    } catch (e) {}

    fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!Array.isArray(data) || !data.length) return;
        hydrateReleases(data, true);
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data }));
        } catch (e) {}
      })
      .catch(function () {
        // Fallback already rendered cleanly
      });
  }

  /* ==================== 3. Interactive Filmstrip Simulator ==================== */
  var PRESETS = {
    coast: {
      title: '01-海岸日落.mp4',
      spec: '540×960 · 30 fps · 5.60s · 441 KB · 共 168 帧',
      fps: 30,
      totalFrames: 168,
      defaultStart: 1,
      defaultEnd: 120,
      defaultTrimHead: true,
      defaultTrimTail: true,
      headTag: '单帧封面',
      headDesc: '识别到第 1 帧单帧封面（跳变强度 46.6）',
      tailTag: '闪白+定格 · 1.57s',
      tailDesc: '识别到结尾闪白+定格（白峰亮度 255，共切除 47 帧 / 1.57s）',
      art: { headCut: 'art-cover-dark', headKeep: 'art-coast', tailKeep: 'art-coast-tail', tailCut: 'art-flash-white' }
    },
    city: {
      title: '02-城市夜景.mp4',
      spec: '540×960 · 30 fps · 6.37s · 484 KB · 共 191 帧',
      fps: 30,
      totalFrames: 191,
      defaultStart: 36,
      defaultEnd: 143,
      defaultTrimHead: true,
      defaultTrimTail: true,
      headTag: '多帧封面 · 36 帧',
      headDesc: '识别到静态多帧封面（共 36 帧 / 1.20s，切点跳变 41.2）',
      tailTag: '闪白+定格 · 1.57s',
      tailDesc: '识别到结尾闪白+定格（白峰亮度 255，共切除 47 帧 / 1.57s）',
      art: { headCut: 'art-cover-forest', headKeep: 'art-city', tailKeep: 'art-city-tail', tailCut: 'art-flash-white' }
    },
    clean: {
      title: '04-纯正片片段.mp4',
      spec: '540×960 · 30 fps · 3.50s · 312 KB · 共 105 帧',
      fps: 30,
      totalFrames: 105,
      defaultStart: 0,
      defaultEnd: 104,
      defaultTrimHead: false,
      defaultTrimTail: false,
      headTag: '无封面',
      headDesc: '未检测到开头静态封面，导出时保留原第 0 帧',
      tailTag: '无闪白定格',
      tailDesc: '未检测到结尾闪白或定格，导出时自动无损复制',
      art: { headCut: 'art-mountain-head', headKeep: 'art-mountain-head', tailKeep: 'art-mountain-tail', tailCut: 'art-mountain-tail' }
    }
  };

  function initSimulator() {
    var presetKey = 'coast';
    var state = { start: 1, end: 120, trimHead: true, trimTail: true };

    var track = document.getElementById('sim-track');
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

    if (!track) return;

    function getPreset() { return PRESETS[presetKey]; }

    function setArt(id, className) {
      var el = document.getElementById(id);
      if (el) el.className = 'mock-scene ' + className;
    }

    function updateUI(pulseTarget) {
      var p = getPreset();
      var maxFrame = p.totalFrames - 1;
      var effStart = state.trimHead ? state.start : 0;
      var effEnd = state.trimTail ? state.end : maxFrame;

      var keptFrames = Math.max(1, effEnd - effStart + 1);
      var cutHeadFrames = effStart;
      var cutTailFrames = Math.max(0, maxFrame - effEnd);
      var cutTotalFrames = cutHeadFrames + cutTailFrames;

      var headPct = (cutHeadFrames / p.totalFrames) * 100;
      var tailPct = (cutTailFrames / p.totalFrames) * 100;
      if (segHead) segHead.style.width = headPct + '%';
      if (segTail) segTail.style.width = tailPct + '%';

      if (handleHead) {
        handleHead.style.left = headPct + '%';
        handleHead.classList.toggle('is-hidden', !state.trimHead);
        handleHead.setAttribute('aria-valuemin', '0');
        handleHead.setAttribute('aria-valuemax', String(Math.max(0, effEnd - 1)));
        handleHead.setAttribute('aria-valuenow', String(effStart));
        handleHead.setAttribute('aria-valuetext', '第 ' + effStart + ' 帧');
      }
      if (handleTail) {
        var tailPosPct = ((effEnd + 1) / p.totalFrames) * 100;
        handleTail.style.left = tailPosPct + '%';
        handleTail.classList.toggle('is-hidden', !state.trimTail);
        handleTail.setAttribute('aria-valuemin', String(Math.min(maxFrame, effStart + 1)));
        handleTail.setAttribute('aria-valuemax', String(maxFrame));
        handleTail.setAttribute('aria-valuenow', String(effEnd));
        handleTail.setAttribute('aria-valuetext', '第 ' + effEnd + ' 帧');
      }

      setText('sim-clip-title', p.title);
      setText('sim-clip-spec', p.spec);
      setText('sim-start-readout', '起：第 ' + effStart + ' 帧 (' + formatTimecode(effStart, p.fps) + ')');
      setText('sim-end-readout', '止：第 ' + effEnd + ' 帧 (' + formatTimecode(effEnd, p.fps) + ')');

      if (cutTotalFrames === 0) {
        setText('sim-summary-readout', '无需裁剪 · 原样无损复制（' + (p.totalFrames / p.fps).toFixed(2) + 's）');
      } else {
        setText(
          'sim-summary-readout',
          '保留 ' + (keptFrames / p.fps).toFixed(2) + 's，共切除 ' + (cutTotalFrames / p.fps).toFixed(2) + 's (' + cutTotalFrames + ' 帧)'
        );
      }

      // Head card
      var headTagEl = document.getElementById('sim-head-tag');
      if (headTagEl) {
        headTagEl.textContent = state.trimHead && effStart > 0 ? (effStart === 1 ? '单帧封面' : '切除 ' + effStart + ' 帧') : '保留开头';
        headTagEl.className = 'tag-pill ' + (state.trimHead && effStart > 0 ? 'tag-accent' : 'tag-keep');
      }
      setText('sim-head-desc', p.headDesc);
      setText('sim-head-keep-label', '第 ' + effStart + ' 帧');
      setText('sim-head-tc', formatTimecode(effStart, p.fps));

      var headCutChip = document.getElementById('sim-head-cut-chip');
      if (state.trimHead && effStart > 0) {
        setText('sim-head-cut-label', effStart === 1 ? '第 0 帧' : '第 0–' + (effStart - 1) + ' 帧');
        if (headCutChip) {
          headCutChip.textContent = '将被切除';
          headCutChip.className = 'frame-chip chip-accent';
        }
        if (frameHeadCut) frameHeadCut.classList.remove('is-disabled');
        if (headScissor) headScissor.classList.remove('is-muted');
      } else {
        setText('sim-head-cut-label', '无切除');
        if (headCutChip) {
          headCutChip.textContent = '未裁切';
          headCutChip.className = 'frame-chip chip-neutral';
        }
        if (frameHeadCut) frameHeadCut.classList.add('is-disabled');
        if (headScissor) headScissor.classList.add('is-muted');
      }

      // Tail card
      var tailTagEl = document.getElementById('sim-tail-tag');
      if (tailTagEl) {
        tailTagEl.textContent =
          state.trimTail && cutTailFrames > 0
            ? '闪白+定格 · ' + (cutTailFrames / p.fps).toFixed(2) + 's'
            : '保留结尾';
        tailTagEl.className = 'tag-pill ' + (state.trimTail && cutTailFrames > 0 ? 'tag-accent' : 'tag-keep');
      }
      setText('sim-tail-desc', p.tailDesc);
      setText('sim-tail-keep-label', '第 ' + effEnd + ' 帧');
      setText('sim-tail-tc', formatTimecode(effEnd, p.fps));

      var tailCutChip = document.getElementById('sim-tail-cut-chip');
      if (state.trimTail && cutTailFrames > 0) {
        setText('sim-tail-cut-label', '第 ' + (effEnd + 1) + ' 帧起');
        if (tailCutChip) {
          tailCutChip.textContent = '将被切除';
          tailCutChip.className = 'frame-chip chip-accent';
        }
        if (frameTailCut) frameTailCut.classList.remove('is-disabled');
        if (tailScissor) tailScissor.classList.remove('is-muted');
      } else {
        setText('sim-tail-cut-label', '无切除');
        if (tailCutChip) {
          tailCutChip.textContent = '未裁切';
          tailCutChip.className = 'frame-chip chip-neutral';
        }
        if (frameTailCut) frameTailCut.classList.add('is-disabled');
        if (tailScissor) tailScissor.classList.add('is-muted');
      }

      if (headToggle) headToggle.checked = state.trimHead;
      if (tailToggle) tailToggle.checked = state.trimTail;

      var dirty =
        state.start !== p.defaultStart ||
        state.end !== p.defaultEnd ||
        state.trimHead !== p.defaultTrimHead ||
        state.trimTail !== p.defaultTrimTail;
      if (resetBtn) resetBtn.hidden = !dirty;

      if (pulseTarget === 'head') {
        triggerPulse(headScissor);
        triggerPulse(headTc);
      } else if (pulseTarget === 'tail') {
        triggerPulse(tailScissor);
        triggerPulse(tailTc);
      }
    }

    function loadPreset(key) {
      presetKey = key;
      var p = PRESETS[key];
      state = {
        start: p.defaultStart,
        end: p.defaultEnd,
        trimHead: p.defaultTrimHead,
        trimTail: p.defaultTrimTail
      };
      setArt('sim-art-head-cut', p.art.headCut);
      setArt('sim-art-head-keep', p.art.headKeep);
      setArt('sim-art-tail-keep', p.art.tailKeep);
      setArt('sim-art-tail-cut', p.art.tailCut);
      updateUI(null);
    }

    function nudge(target, delta) {
      var p = getPreset();
      var maxFrame = p.totalFrames - 1;
      if (target === 'head') {
        if (!state.trimHead) state.trimHead = true;
        var limitMax = (state.trimTail ? state.end : maxFrame) - 1;
        state.start = Math.max(0, Math.min(limitMax, state.start + delta));
        updateUI('head');
      } else {
        if (!state.trimTail) state.trimTail = true;
        var limitMin = (state.trimHead ? state.start : 0) + 1;
        state.end = Math.max(limitMin, Math.min(maxFrame, state.end + delta));
        updateUI('tail');
      }
    }

    // Preset tabs
    var presetTabs = document.querySelectorAll('.preset-tab');
    presetTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var key = tab.getAttribute('data-preset');
        if (!PRESETS[key]) return;
        presetTabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        loadPreset(key);
      });
    });

    // Nudge buttons
    document.querySelectorAll('.nudge-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        nudge(btn.getAttribute('data-target'), Number(btn.getAttribute('data-delta')));
      });
    });

    // Toggles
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
        var maxFrame = getPreset().totalFrames - 1;
        if (state.trimTail && state.end === maxFrame) state.end = Math.max(state.start + 1, maxFrame - 1);
        updateUI('tail');
      });
    }

    // Reset button
    if (resetBtn) {
      resetBtn.addEventListener('click', function () { loadPreset(presetKey); });
    }

    // Pointer-drag & keyboard for blade sliders
    function bindBlade(handle, which) {
      if (!handle) return;
      handle.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        handle.classList.add('is-dragging');
        handle.setPointerCapture(e.pointerId);

        function onMove(ev) {
          var rect = track.getBoundingClientRect();
          var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
          var p = getPreset();
          var maxFrame = p.totalFrames - 1;
          var frame = Math.round(ratio * p.totalFrames);
          if (which === 'head') {
            state.start = Math.max(0, Math.min((state.trimTail ? state.end : maxFrame) - 1, frame));
          } else {
            state.end = Math.max((state.trimHead ? state.start : 0) + 1, Math.min(maxFrame, frame - 1));
          }
          updateUI(null);
        }

        function onUp(ev) {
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
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          nudge(which, -step);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          nudge(which, step);
        }
      });
    }

    bindBlade(handleHead, 'head');
    bindBlade(handleTail, 'tail');

    loadPreset('coast');
  }

  /* ==================== 4. Screenshot Gallery, Split Compare & Lightbox ==================== */
  var VIEWS = {
    light: {
      src: './screenshots/02-workbench-light.png',
      alt: 'TrimCut 暖白浅色审片工作台实机截图',
      caption: '默认暖白浅色工作台：左侧队列标签直观展示裁切量，右侧四帧并排对照并支持 ±1/±5 帧实时抽帧刷新。'
    },
    dark: {
      src: './screenshots/03-workbench-dark.png',
      alt: 'TrimCut 中性暗房深色工作台实机截图',
      caption: '中性暗房深色模式：零蓝紫偏色炭灰底色，更适合暗光环境长时间批量审片，且窗口底色与主题实时同步。'
    },
    empty: {
      src: './screenshots/01-empty-light.png',
      alt: 'TrimCut 极简空态拖拽导入界面截图',
      caption: '启动即聚焦拖拽区域，顶部可预设全局识别规则；支持拖入单个/多个视频或包含多级子目录的文件夹。'
    }
  };

  function initShowcase() {
    var tabs = document.querySelectorAll('.gallery-tab');
    var singlePane = document.getElementById('gallery-single');
    var comparePane = document.getElementById('gallery-compare');
    var mainImg = document.getElementById('gallery-main-img');
    var caption = document.getElementById('gallery-caption');
    var zoomBtn = document.getElementById('screenshot-zoom-btn');
    var currentView = 'light';

    function setView(viewKey) {
      currentView = viewKey;
      tabs.forEach(function (t) {
        var active = t.getAttribute('data-view') === viewKey;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      if (viewKey === 'compare') {
        if (singlePane) singlePane.hidden = true;
        if (comparePane) comparePane.hidden = false;
      } else {
        var info = VIEWS[viewKey] || VIEWS.light;
        if (singlePane) singlePane.hidden = false;
        if (comparePane) comparePane.hidden = true;
        if (mainImg) {
          mainImg.src = info.src;
          mainImg.alt = info.alt;
        }
        if (caption) caption.textContent = info.caption;
      }
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        setView(tab.getAttribute('data-view'));
      });
    });

    // Sync gallery light/dark workbench view when user toggles site theme
    onThemeChangeCallbacks.push(function (theme) {
      if (currentView === 'light' || currentView === 'dark') {
        setView(theme === 'dark' ? 'dark' : 'light');
      }
    });

    // Split-curtain comparator
    var compareFrame = document.getElementById('compare-frame');
    var compareOverlay = document.getElementById('compare-overlay');
    var compareDivider = document.getElementById('compare-divider');
    var splitPct = 50;

    function updateSplit(pct) {
      splitPct = Math.max(5, Math.min(95, pct));
      if (compareOverlay) compareOverlay.style.clipPath = 'inset(0 ' + (100 - splitPct) + '% 0 0)';
      if (compareDivider) {
        compareDivider.style.left = splitPct + '%';
        compareDivider.setAttribute('aria-valuenow', String(Math.round(splitPct)));
      }
    }

    if (compareDivider && compareFrame) {
      compareDivider.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        compareDivider.setPointerCapture(e.pointerId);

        function onMove(ev) {
          var rect = compareFrame.getBoundingClientRect();
          updateSplit(((ev.clientX - rect.left) / rect.width) * 100);
        }
        function onUp(ev) {
          compareDivider.releasePointerCapture(ev.pointerId);
          compareDivider.removeEventListener('pointermove', onMove);
          compareDivider.removeEventListener('pointerup', onUp);
          compareDivider.removeEventListener('pointercancel', onUp);
        }
        compareDivider.addEventListener('pointermove', onMove);
        compareDivider.addEventListener('pointerup', onUp);
        compareDivider.addEventListener('pointercancel', onUp);
      });

      compareDivider.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); updateSplit(splitPct - 5); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); updateSplit(splitPct + 5); }
      });
    }

    // Lightbox modal
    var lightbox = document.getElementById('lightbox');
    var lbImg = document.getElementById('lightbox-img');
    var lbCaption = document.getElementById('lightbox-caption');
    var lbClose = document.getElementById('lightbox-close');
    var lbBackdrop = document.getElementById('lightbox-backdrop');
    var lastFocused = null;

    function openLightbox() {
      var info = VIEWS[currentView] || VIEWS.light;
      if (!lightbox || !lbImg) return;
      lastFocused = document.activeElement;
      lbImg.src = info.src;
      lbImg.alt = info.alt;
      if (lbCaption) lbCaption.textContent = info.caption;
      lightbox.hidden = false;
      document.body.classList.add('modal-open');
      if (lbClose) lbClose.focus();
    }

    function closeLightbox() {
      if (!lightbox || lightbox.hidden) return;
      lightbox.hidden = true;
      document.body.classList.remove('modal-open');
      if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    }

    if (zoomBtn) zoomBtn.addEventListener('click', openLightbox);
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    if (lbBackdrop) lbBackdrop.addEventListener('click', closeLightbox);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLightbox();
    });

    // Honor initial saved theme on gallery default tab
    if (document.documentElement.getAttribute('data-theme') === 'dark') {
      setView('dark');
    }
  }

  /* ==================== 5. Interactive Keycap Matrix ==================== */
  function initKeymap() {
    var groups = document.querySelectorAll('.key-group');
    var readout = document.getElementById('keymap-readout');
    if (!groups.length || !readout) return;

    function activate(group) {
      groups.forEach(function (g) { g.classList.toggle('is-active', g === group); });
      var titleEl = group.querySelector('.key-title');
      var title = titleEl ? titleEl.textContent : '';
      var desc = group.getAttribute('data-key-desc') || '';
      clearEl(readout);
      var strong = document.createElement('strong');
      strong.textContent = title;
      readout.appendChild(strong);
      readout.appendChild(document.createTextNode(' — ' + desc));
    }

    groups.forEach(function (group) {
      group.addEventListener('click', function () { activate(group); });
      group.addEventListener('mouseenter', function () { activate(group); });
      group.addEventListener('focus', function () { activate(group); });
    });
  }

  /* ==================== 6. Scroll Reveal ==================== */
  function initScrollReveal() {
    var items = document.querySelectorAll('.reveal');
    if (!items.length) return;
    if (
      !('IntersectionObserver' in window) ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      items.forEach(function (el) { el.classList.add('is-visible'); });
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
      { threshold: 0.12, rootMargin: '0px 0px -32px 0px' }
    );
    items.forEach(function (el) { io.observe(el); });
  }

  /* ==================== Boot ==================== */
  document.addEventListener('DOMContentLoaded', function () {
    initTheme();
    initGitHubReleases();
    initSimulator();
    initShowcase();
    initKeymap();
    initScrollReveal();
  });
})();

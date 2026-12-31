/* TrimCut · Stitch v3 Swiss Constructivist Website Logic */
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
      body: '交互层级精修、暖白与中性暗房优化、三档物理弹簧动效与审片快捷键修复。',
      assets: [
        {
          name: 'TrimCut-Setup-1.0.3.exe',
          size: 130109221,
          browser_download_url: 'https://github.com/' + REPO + '/releases/download/v1.0.3/TrimCut-Setup-1.0.3.exe'
        },
        {
          name: 'TrimCut-1.0.3-Portable.exe',
          size: 118276166,
          browser_download_url: 'https://github.com/' + REPO + '/releases/download/v1.0.3/TrimCut-1.0.3-Portable.exe'
        }
      ]
    },
    {
      tag_name: 'v1.0.2',
      name: 'TrimCut v1.0.2',
      published_at: '2026-12-25T06:23:26Z',
      html_url: 'https://github.com/' + REPO + '/releases/tag/v1.0.2',
      body: '安装版与便携版应用内自动覆盖/替换更新，本地构建自动清理旧版产物。',
      assets: []
    },
    {
      tag_name: 'v1.0.1',
      name: 'TrimCut v1.0.1',
      published_at: '2026-12-25T05:29:24Z',
      html_url: 'https://github.com/' + REPO + '/releases/tag/v1.0.1',
      body: '初始发布：内置 FFmpeg、NVIDIA NVENC 硬编与首尾四帧对照微调。',
      assets: []
    }
  ];

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function formatMB(bytes) {
    if (!bytes || !isFinite(bytes)) return '';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function formatDate(iso) {
    return iso ? String(iso).slice(0, 10) : '';
  }

  function firstSummaryLine(body) {
    if (!body) return '点击查看完整发布说明';
    var lines = String(body).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim().replace(/^[-*#]+\s*/, '').replace(/\*\*/g, '').replace(/`/g, '');
      if (t && t.indexOf('TrimCut 去头尾工作台') !== 0) {
        return t.length > 68 ? t.slice(0, 68) + '…' : t;
      }
    }
    return '点击查看完整发布说明';
  }

  /* ==================== 0. Scroll Progress Scrubber ==================== */
  function initScrollRule() {
    var rule = document.getElementById('scroll-rule');
    if (!rule) return;
    var ticking = false;
    function update() {
      ticking = false;
      var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      rule.style.transform = 'scaleX(' + Math.max(0, Math.min(1, window.scrollY / max)).toFixed(4) + ')';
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
    var meta = document.querySelector('meta[name="theme-color"]');
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      if (meta) meta.setAttribute('content', '#0e0e0f');
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (meta) meta.setAttribute('content', '#f2f0ea');
    }
    if (notify) themeListeners.forEach(function (fn) { fn(theme); });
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

  /* ==================== 2. GitHub Releases Sync ==================== */
  function matchAssets(release) {
    var assets = Array.isArray(release.assets) ? release.assets : [];
    var exes = assets.filter(function (a) {
      var n = (a.name || '').toLowerCase();
      return n.endsWith('.exe') && !n.endsWith('.blockmap') && n !== 'latest.yml';
    });
    return {
      setup: exes.find(function (a) { return /setup.*\.exe$/i.test(a.name || ''); }) || null,
      portable: exes.find(function (a) { return /portable.*\.exe$/i.test(a.name || ''); }) || null
    };
  }

  function renderChangelog(releases) {
    var list = document.getElementById('changelog-list');
    if (!list) return;
    clearEl(list);
    releases.slice(0, 4).forEach(function (rel) {
      var item = document.createElement('a');
      item.className = 'cl-item';
      item.href = rel.html_url;
      item.target = '_blank';
      item.rel = 'noopener noreferrer';

      var top = document.createElement('div');
      top.className = 'cl-item-top mono';
      var tag = document.createElement('span');
      tag.className = 'cl-tag';
      tag.textContent = rel.tag_name;
      var date = document.createElement('span');
      date.className = 'cl-date';
      date.textContent = formatDate(rel.published_at);
      top.appendChild(tag);
      top.appendChild(date);

      var sum = document.createElement('div');
      sum.className = 'cl-summary';
      sum.textContent = firstSummaryLine(rel.body);

      item.appendChild(top);
      item.appendChild(sum);
      list.appendChild(item);
    });
  }

  function hydrateReleases(releases, isLive) {
    var pub = releases.filter(function (r) { return !r.draft && !r.prerelease; });
    var latest = pub[0] || releases[0];
    if (!latest) return;

    var tag = latest.tag_name || 'v1.0.3';
    var matched = matchAssets(latest);

    setText('nav-ver-box', tag + ' / WIN x64');
    setText('hero-sync-text', (isLive ? '已同步 GitHub Releases · ' : '直连 GitHub Releases · ') + tag);
    setText('release-sync-status', (isLive ? '● 已实时同步 GitHub Releases · ' : '● 直连 GitHub Releases · ') + tag);

    var setupUrl = matched.setup ? matched.setup.browser_download_url : latest.html_url;
    var setupSize = matched.setup ? formatMB(matched.setup.size) : '';
    var setupName = matched.setup ? matched.setup.name : 'Releases';
    ['hero-setup-btn', 'dl-setup-btn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.href = setupUrl;
    });
    if (setupSize) {
      setText('nav-dl-size', setupSize);
      setText('hero-setup-size', setupSize);
    }
    setText('dl-setup-label', setupName + (setupSize ? ' · ' + setupSize : ''));

    var portUrl = matched.portable ? matched.portable.browser_download_url : latest.html_url;
    var portSize = matched.portable ? formatMB(matched.portable.size) : '';
    var portName = matched.portable ? matched.portable.name : 'Releases';
    ['hero-portable-btn', 'dl-portable-btn'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.href = portUrl;
    });
    if (portSize) setText('hero-portable-size', portSize);
    setText('dl-portable-label', portName + (portSize ? ' · ' + portSize : ''));

    renderChangelog(pub.length ? pub : releases);
  }

  function initGitHubReleases() {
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
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (!Array.isArray(data) || !data.length) return;
        hydrateReleases(data, true);
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data })); } catch (e) {}
      })
      .catch(function () {});
  }

  /* ==================== 3. Interactive 35mm Horizontal Cutting Reel ==================== */
  var REELS = {
    coast: {
      inIdx: 1,
      outIdx: 7,
      frames: [
        { code: 'F00', src: './assets/frames/cover-drama.jpg' },
        { code: 'F01', src: './assets/frames/coast-head.jpg' },
        { code: 'F12', src: './assets/frames/seq-f01.jpg' },
        { code: 'F24', src: './assets/frames/city-night.jpg' },
        { code: 'F36', src: './assets/frames/seq-f03.jpg' },
        { code: 'F48', src: './assets/frames/seq-f04.jpg' },
        { code: 'F49', src: './assets/frames/coast-thumb.jpg' },
        { code: 'F50', kind: 'flash' },
        { code: 'TAIL', kind: 'tail' }
      ]
    },
    city: {
      inIdx: 2,
      outIdx: 7,
      frames: [
        { code: 'F00', src: './assets/frames/cover-drama.jpg' },
        { code: 'F18', src: './assets/frames/cover-drama.jpg' },
        { code: 'F36', src: './assets/frames/city-night.jpg' },
        { code: 'F48', src: './assets/frames/seq-f04.jpg' },
        { code: 'F60', src: './assets/frames/seq-f03.jpg' },
        { code: 'F72', src: './assets/frames/seq-f01.jpg' },
        { code: 'F84', src: './assets/frames/coast-head.jpg' },
        { code: 'F85', kind: 'flash' },
        { code: 'TAIL', kind: 'tail' }
      ]
    },
    clean: {
      inIdx: 0,
      outIdx: 9,
      frames: [
        { code: 'F00', src: './assets/frames/clean-dialog.jpg' },
        { code: 'F12', src: './assets/frames/seq-f01.jpg' },
        { code: 'F24', src: './assets/frames/seq-f03.jpg' },
        { code: 'F36', src: './assets/frames/coast-head.jpg' },
        { code: 'F48', src: './assets/frames/coast-thumb.jpg' },
        { code: 'F60', src: './assets/frames/city-night.jpg' },
        { code: 'F72', src: './assets/frames/seq-f04.jpg' },
        { code: 'F84', src: './assets/frames/clean-dialog.jpg' },
        { code: 'F96', src: './assets/frames/seq-f01.jpg' }
      ]
    }
  };

  function initReel() {
    var container = document.getElementById('reel-frames');
    var track = document.getElementById('reel-track');
    var bladeIn = document.getElementById('blade-in');
    var bladeOut = document.getElementById('blade-out');
    if (!container || !track) return;

    var key = 'coast';
    var inIdx = 1;
    var outIdx = 7;

    function updateBlades() {
      var data = REELS[key];
      var items = container.querySelectorAll('.rf-item');
      items.forEach(function (el, idx) {
        var keep = idx >= inIdx && idx < outIdx;
        el.classList.toggle('is-keep', keep);
        el.classList.toggle('is-cut', !keep);
        var oldBadge = el.querySelector('.rf-keep-badge');
        if (keep && idx === inIdx) {
          if (!oldBadge) {
            var b = document.createElement('span');
            b.className = 'rf-keep-badge';
            b.textContent = '■ KEEP';
            el.appendChild(b);
          }
        } else if (oldBadge) {
          oldBadge.remove();
        }
      });

      var trackRect = track.getBoundingClientRect();
      if (bladeIn && items[inIdx]) {
        if (inIdx === 0) {
          bladeIn.classList.add('is-hidden');
        } else {
          bladeIn.classList.remove('is-hidden');
          var rIn = items[inIdx].getBoundingClientRect();
          bladeIn.style.left = Math.round(rIn.left - trackRect.left - 6) + 'px';
          setText('blade-in-tag', 'CUT IN · ' + data.frames[inIdx].code);
        }
      }
      if (bladeOut) {
        if (outIdx >= items.length) {
          bladeOut.classList.add('is-hidden');
        } else {
          bladeOut.classList.remove('is-hidden');
          var rOut = items[outIdx].getBoundingClientRect();
          bladeOut.style.left = Math.round(rOut.left - trackRect.left - 6) + 'px';
          setText('blade-out-tag', 'CUT OUT · ' + (data.frames[outIdx].kind === 'flash' ? '255 闪白' : data.frames[outIdx].code));
        }
      }

      setText('rt-in', inIdx === 0 ? '无切头' : data.frames[inIdx].code);
      setText('rt-keep', (outIdx - inIdx) + ' 帧');
      setText('rt-out', outIdx >= items.length ? '无切尾' : data.frames[outIdx].code);
    }

    function renderReel(reelKey) {
      key = reelKey;
      var data = REELS[key];
      inIdx = data.inIdx;
      outIdx = data.outIdx;
      clearEl(container);

      data.frames.forEach(function (f, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rf-item';
        btn.setAttribute('aria-label', '帧 ' + f.code);

        if (f.kind === 'flash') {
          var fl = document.createElement('div');
          fl.className = 'rf-flash';
          var sp = document.createElement('span');
          sp.textContent = 'LUMA 255';
          fl.appendChild(sp);
          btn.appendChild(fl);
        } else if (f.kind === 'tail') {
          var tl = document.createElement('div');
          tl.className = 'rf-tail';
          tl.textContent = 'TAIL 00';
          btn.appendChild(tl);
        } else {
          var img = document.createElement('img');
          img.src = f.src;
          img.alt = f.code;
          btn.appendChild(img);
        }

        var code = document.createElement('span');
        code.className = 'rf-code';
        code.textContent = f.code;
        btn.appendChild(code);

        btn.addEventListener('click', function () {
          if (idx <= 3) inIdx = idx === inIdx ? 0 : idx;
          else outIdx = idx === outIdx ? data.frames.length : idx;
          if (inIdx >= outIdx) outIdx = Math.min(data.frames.length, inIdx + 1);
          updateBlades();
        });

        container.appendChild(btn);
      });

      window.requestAnimationFrame(updateBlades);
    }

    var tabs = document.querySelectorAll('.reel-tab');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) {
          var a = t === tab;
          t.classList.toggle('is-active', a);
          t.setAttribute('aria-selected', a ? 'true' : 'false');
        });
        renderReel(tab.getAttribute('data-reel'));
      });
    });

    window.addEventListener('resize', updateBlades);
    renderReel('coast');
  }

  /* ==================== 4. Embedded Remotion Video Beat Controls ==================== */
  function initWorkflowVideo() {
    var video = document.getElementById('workflow-video');
    var btns = document.querySelectorAll('.beat-btn');
    if (!video || !btns.length) return;

    function setActive(activeBtn) {
      btns.forEach(function (b) { b.classList.toggle('is-active', b === activeBtn); });
    }

    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = Number(btn.getAttribute('data-seek')) || 0;
        video.currentTime = t;
        video.play().catch(function () {});
        setActive(btn);
      });
    });

    video.addEventListener('timeupdate', function () {
      var t = video.currentTime;
      var idx = t < 3.0 ? 0 : t < 6.6 ? 1 : t < 9.5 ? 2 : 3;
      setActive(btns[idx]);
    });
  }

  /* ==================== 5. Band 01 Rule Switcher & Key Matrix ==================== */
  function initLedgerAndKeys() {
    var rows = document.querySelectorAll('.ledger-row');
    rows.forEach(function (row) {
      row.addEventListener('click', function () {
        rows.forEach(function (r) {
          var a = r === row;
          r.classList.toggle('is-active', a);
          r.setAttribute('aria-selected', a ? 'true' : 'false');
        });
      });
    });

    var keys = document.querySelectorAll('.km-cell');
    var readout = document.getElementById('key-readout');
    keys.forEach(function (cell) {
      function show() {
        keys.forEach(function (k) { k.classList.toggle('is-active', k === cell); });
        if (readout) readout.textContent = cell.getAttribute('data-key-tip') || '';
      }
      cell.addEventListener('click', show);
      cell.addEventListener('mouseenter', show);
      cell.addEventListener('focus', show);
    });
  }

  /* ==================== 6. Real Screenshots & Lightbox ==================== */
  var VIEWS = {
    light: {
      src: './screenshots/02-workbench-light.png',
      alt: 'TrimCut 暖白浅色工作台实机截图',
      caption: '默认暖白浅色工作台：冷雾灰画框底衬托闪白帧边界，被切除帧悬停恢复 100% 原色。'
    },
    dark: {
      src: './screenshots/03-workbench-dark.png',
      alt: 'TrimCut 中性暗房工作台实机截图',
      caption: '中性暗房深色主题：炭灰无偏色底，适合暗光环境长时间批量审片。'
    },
    empty: {
      src: './screenshots/01-empty-light.png',
      alt: 'TrimCut 极简空态拖拽导入截图',
      caption: '拖拽空态界面：直接拖入文件夹或视频即可递归扫描。'
    }
  };

  function initScreens() {
    var tabs = document.querySelectorAll('.u-tab');
    var img = document.getElementById('gallery-main-img');
    var cap = document.getElementById('gallery-caption');
    var zoomBtn = document.getElementById('screenshot-zoom-btn');
    var current = 'light';

    function setView(key) {
      var info = VIEWS[key] || VIEWS.light;
      current = key;
      tabs.forEach(function (t) {
        var a = t.getAttribute('data-view') === key;
        t.classList.toggle('is-active', a);
        t.setAttribute('aria-selected', a ? 'true' : 'false');
      });
      if (img && img.getAttribute('src') !== info.src) {
        img.classList.add('is-swapping');
        window.setTimeout(function () {
          img.src = info.src;
          img.alt = info.alt;
          img.classList.remove('is-swapping');
        }, 110);
      }
      if (cap) cap.textContent = info.caption;
    }

    tabs.forEach(function (t) {
      t.addEventListener('click', function () { setView(t.getAttribute('data-view')); });
    });
    themeListeners.push(function (theme) {
      if (current === 'light' || current === 'dark') setView(theme === 'dark' ? 'dark' : 'light');
    });
    if (document.documentElement.getAttribute('data-theme') === 'dark') setView('dark');

    var lb = document.getElementById('lightbox');
    var lbImg = document.getElementById('lightbox-img');
    var lbCap = document.getElementById('lightbox-caption');
    var lbClose = document.getElementById('lightbox-close');
    var lbBack = document.getElementById('lightbox-backdrop');
    var prevFocus = null;

    function openLb() {
      var info = VIEWS[current] || VIEWS.light;
      if (!lb || !lbImg) return;
      prevFocus = document.activeElement;
      lbImg.src = info.src;
      lbImg.alt = info.alt;
      if (lbCap) lbCap.textContent = info.caption;
      lb.hidden = false;
      document.body.classList.add('modal-open');
      if (lbClose) lbClose.focus();
    }

    function closeLb() {
      if (!lb || lb.hidden) return;
      lb.hidden = true;
      document.body.classList.remove('modal-open');
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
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
    if (!('IntersectionObserver' in window) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      els.forEach(function (e) { e.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -20px 0px' });
    els.forEach(function (e) { io.observe(e); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initScrollRule();
    initTheme();
    initGitHubReleases();
    initReel();
    initWorkflowVideo();
    initLedgerAndKeys();
    initScreens();
    initReveal();
  });
})();

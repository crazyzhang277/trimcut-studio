import type {
  DetectionOptions,
  ExportProgressEvent,
  ExportRequestItem,
  TrimCutAPI,
  UpdateEvent,
  VideoItem
} from '../shared/types';

declare global {
  interface Window {
    trimcut: TrimCutAPI & { getPathForFile: (file: File) => string };
  }
}

const api = window.trimcut;

// State
let items: VideoItem[] = [];
let activeId: string | null = null;
let customOutputDir: string | null = null;
let lastOutputDir: string | null = null;
let isScanning = false;
let isExporting = false;
let scanGeneration = 0;

// DOM refs
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const encoderChip = el<HTMLSpanElement>('encoderChip');
const encoderLabel = el<HTMLSpanElement>('encoderLabel');
const btnUpdate = el<HTMLButtonElement>('btnUpdate');
const updateLabel = el<HTMLSpanElement>('updateLabel');
const btnThemeToggle = el<HTMLButtonElement>('btnThemeToggle');
const themeToggleLabel = el<HTMLSpanElement>('themeToggleLabel');
const emptyStage = el<HTMLElement>('emptyStage');
const workbench = el<HTMLElement>('workbench');
const btnRescan = el<HTMLButtonElement>('btnRescan');
const btnClearList = el<HTMLButtonElement>('btnClearList');
const optHead = el<HTMLInputElement>('optHead');
const optTail = el<HTMLInputElement>('optTail');
const optFreezeOnly = el<HTMLInputElement>('optFreezeOnly');

const chkSelectAll = el<HTMLInputElement>('chkSelectAll');
const queueCountLabel = el<HTMLSpanElement>('queueCountLabel');
const scanIndicator = el<HTMLSpanElement>('scanIndicator');
const scanIndicatorText = el<HTMLSpanElement>('scanIndicatorText');
const queueList = el<HTMLDivElement>('queueList');

const inspectorEmpty = el<HTMLDivElement>('inspectorEmpty');
const inspectorContent = el<HTMLDivElement>('inspectorContent');
const inspTitle = el<HTMLHeadingElement>('inspTitle');
const inspSpecs = el<HTMLDivElement>('inspSpecs');
const btnResetItem = el<HTMLButtonElement>('btnResetItem');
const btnPlayOutput = el<HTMLButtonElement>('btnPlayOutput');
const btnRevealOutput = el<HTMLButtonElement>('btnRevealOutput');

const tlStartLabel = el<HTMLSpanElement>('tlStartLabel');
const tlSummary = el<HTMLSpanElement>('tlSummary');
const tlEndLabel = el<HTMLSpanElement>('tlEndLabel');
const tlSegHead = el<HTMLDivElement>('tlSegHead');
const tlSegKeep = el<HTMLDivElement>('tlSegKeep');
const tlSegTail = el<HTMLDivElement>('tlSegTail');

const headBadge = el<HTMLSpanElement>('headBadge');
const headDetail = el<HTMLParagraphElement>('headDetail');
const itemApplyHead = el<HTMLInputElement>('itemApplyHead');
const slotHeadRemoved = el<HTMLElement>('slotHeadRemoved');
const imgHeadRemoved = el<HTMLImageElement>('imgHeadRemoved');
const phHeadRemoved = el<HTMLDivElement>('phHeadRemoved');
const capHeadRemoved = el<HTMLSpanElement>('capHeadRemoved');
const imgHeadKept = el<HTMLImageElement>('imgHeadKept');
const phHeadKept = el<HTMLDivElement>('phHeadKept');
const capHeadKept = el<HTMLSpanElement>('capHeadKept');
const readoutHead = el<HTMLSpanElement>('readoutHead');

const tailBadge = el<HTMLSpanElement>('tailBadge');
const tailDetail = el<HTMLParagraphElement>('tailDetail');
const itemApplyTail = el<HTMLInputElement>('itemApplyTail');
const imgTailKept = el<HTMLImageElement>('imgTailKept');
const phTailKept = el<HTMLDivElement>('phTailKept');
const capTailKept = el<HTMLSpanElement>('capTailKept');
const slotTailRemoved = el<HTMLElement>('slotTailRemoved');
const imgTailRemoved = el<HTMLImageElement>('imgTailRemoved');
const phTailRemoved = el<HTMLDivElement>('phTailRemoved');
const capTailRemoved = el<HTMLSpanElement>('capTailRemoved');
const readoutTail = el<HTMLSpanElement>('readoutTail');

const outputDirText = el<HTMLSpanElement>('outputDirText');
const btnResetOutputDir = el<HTMLButtonElement>('btnResetOutputDir');
const btnOpenOutputDir = el<HTMLButtonElement>('btnOpenOutputDir');
const dockSummary = el<HTMLSpanElement>('dockSummary');
const overallProgressWrap = el<HTMLDivElement>('overallProgressWrap');
const overallProgressFill = el<HTMLDivElement>('overallProgressFill');
const btnExport = el<HTMLButtonElement>('btnExport');
const btnExportText = el<HTMLSpanElement>('btnExportText');

const dragOverlay = el<HTMLDivElement>('dragOverlay');
const lightbox = el<HTMLDivElement>('lightbox');
const lightboxImg = el<HTMLImageElement>('lightboxImg');
const lightboxCaption = el<HTMLSpanElement>('lightboxCaption');
const toastStack = el<HTMLDivElement>('toastStack');

// Formatting helpers
function formatTimecode(frame: number, fps: number): string {
  const sec = Math.max(0, frame / Math.max(fps, 1));
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(3).padStart(6, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function pathBasename(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

function pathDirname(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  return idx > 0 ? filePath.slice(0, idx) : '';
}

function getEffectiveStart(item: VideoItem): number {
  return item.applyHead ? item.trimStartFrame : 0;
}

function getEffectiveEnd(item: VideoItem): number {
  const total = item.meta?.totalFrames ?? item.trimEndFrame;
  return item.applyTail ? item.trimEndFrame : total;
}

function getDetectionOptions(): DetectionOptions {
  return {
    removeHead: optHead.checked,
    removeTail: optTail.checked,
    allowFreezeOnlyTail: optFreezeOnly.checked
  };
}

function showToast(message: string, type: 'info' | 'success' | 'error' = 'info', action?: { label: string; onClick: () => void }): void {
  const node = document.createElement('div');
  node.className = `toast ${type}`;

  const text = document.createElement('span');
  text.textContent = message;
  node.appendChild(text);

  if (action) {
    const btn = document.createElement('button');
    btn.className = 'link-btn';
    btn.type = 'button';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      action.onClick();
      dismiss();
    });
    node.appendChild(btn);
  }

  toastStack.appendChild(node);
  const dismiss = () => {
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 190);
  };
  setTimeout(dismiss, action ? 6500 : 3400);
}

// Rendering
function syncStageVisibility(): void {
  const hasItems = items.length > 0;
  emptyStage.classList.toggle('hidden', hasItems);
  workbench.classList.toggle('hidden', !hasItems);
  btnRescan.classList.toggle('hidden', !hasItems);
  btnClearList.classList.toggle('hidden', !hasItems);
  updateOutputDirUI();
  updateDockUI();
}

function updateOutputDirUI(): void {
  if (customOutputDir) {
    outputDirText.textContent = customOutputDir;
    btnResetOutputDir.classList.remove('hidden');
  } else if (items.length > 0) {
    const firstDir = items[0].dirPath;
    const sameDir = items.every((i) => i.dirPath === firstDir);
    outputDirText.textContent = sameDir ? `${firstDir}\\已处理` : '各自源文件夹\\已处理';
    btnResetOutputDir.classList.add('hidden');
  } else {
    outputDirText.textContent = '源文件夹\\已处理';
    btnResetOutputDir.classList.add('hidden');
  }
  btnOpenOutputDir.classList.toggle('hidden', !lastOutputDir && !customOutputDir);
}

function updateDockUI(): void {
  const readyItems = items.filter((i) => i.meta && i.status !== 'scanning' && i.status !== 'queued');
  const selected = readyItems.filter((i) => i.selected);
  const trimCount = selected.filter((i) => {
    const total = i.meta?.totalFrames ?? 0;
    return getEffectiveStart(i) > 0 || getEffectiveEnd(i) < total;
  }).length;
  const copyCount = selected.length - trimCount;

  queueCountLabel.textContent = `共 ${items.length} 个视频`;
  const allSelected = items.length > 0 && items.every((i) => i.selected);
  chkSelectAll.checked = allSelected;

  if (items.length === 0) {
    dockSummary.textContent = '拖入视频即可开始扫描';
    btnExport.disabled = true;
    btnExportText.textContent = '全部导出';
    overallProgressWrap.classList.add('hidden');
    return;
  }

  if (isExporting) {
    const finished = selected.filter((i) => i.status === 'done' || i.status === 'copied' || i.status === 'error').length;
    const totalPct =
      selected.length > 0
        ? selected.reduce((acc, i) => acc + (i.status === 'done' || i.status === 'copied' ? 100 : i.progress), 0) /
          (selected.length * 100)
        : 0;
    dockSummary.textContent = `正在导出 ${finished}/${selected.length} 条`;
    overallProgressWrap.classList.remove('hidden');
    overallProgressFill.style.transform = `scaleX(${Math.max(0.02, Math.min(1, totalPct))})`;
    btnExport.disabled = false;
    btnExport.classList.add('exporting');
    btnExportText.textContent = '取消导出';
    return;
  }

  btnExport.classList.remove('exporting');
  overallProgressWrap.classList.add('hidden');

  if (isScanning) {
    const doneScan = items.filter((i) => i.status !== 'queued' && i.status !== 'scanning').length;
    dockSummary.textContent = `正在扫描首尾切点 (${doneScan}/${items.length})...`;
    btnExport.disabled = true;
    btnExportText.textContent = '等待扫描完成';
    return;
  }

  if (selected.length === 0) {
    dockSummary.textContent = '请至少勾选 1 个视频';
    btnExport.disabled = true;
    btnExportText.textContent = '全部导出';
  } else {
    dockSummary.textContent = `已选 ${selected.length}/${items.length} 条 · ${trimCount} 条裁剪 · ${copyCount} 条原样复制`;
    btnExport.disabled = false;
    btnExportText.textContent = `全部导出 (${selected.length})`;
  }
}

function renderQueue(animateNew = false): void {
  const prevScroll = queueList.scrollTop;
  queueList.innerHTML = '';
  items.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = `q-row status-${item.status}${item.id === activeId ? ' active' : ''}${animateNew ? ' entering' : ''}`;
    row.dataset.id = item.id;
    if (animateNew) {
      row.style.animationDelay = `${Math.min(index * 20, 240)}ms`;
    }
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(item.id === activeId));

    const prog = document.createElement('div');
    prog.className = 'q-row-progress';
    const pct = item.status === 'done' || item.status === 'copied' ? 1 : item.status === 'exporting' ? item.progress / 100 : 0;
    prog.style.transform = `scaleX(${pct})`;
    row.appendChild(prog);

    // Checkbox
    const chkLabel = document.createElement('label');
    chkLabel.className = 'q-check';
    chkLabel.addEventListener('click', (e) => e.stopPropagation());
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = item.selected;
    chk.disabled = isExporting;
    chk.addEventListener('change', () => {
      item.selected = chk.checked;
      updateDockUI();
    });
    const chkBox = document.createElement('span');
    chkBox.className = 'custom-check';
    chkLabel.append(chk, chkBox);
    row.appendChild(chkLabel);

    // Mini thumb
    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'q-thumb';
    row.appendChild(thumbWrap);

    // Info
    const info = document.createElement('div');
    info.className = 'q-info';

    const top = document.createElement('div');
    top.className = 'q-top';
    const name = document.createElement('span');
    name.className = 'q-name';
    name.textContent = item.fileName;
    name.title = item.filePath;

    const status = document.createElement('span');
    status.className = 'q-status';
    top.append(name, status);

    const tags = document.createElement('div');
    tags.className = 'q-tags';

    info.append(top, tags);
    row.appendChild(info);

    populateRowDynamic(row, item);

    row.addEventListener('click', () => {
      selectItem(item.id);
    });

    queueList.appendChild(row);
  });
  queueList.scrollTop = prevScroll;
}

function populateRowDynamic(row: HTMLDivElement, item: VideoItem): void {
  row.classList.remove('status-queued', 'status-scanning', 'status-ready', 'status-exporting', 'status-done', 'status-copied', 'status-error');
  row.classList.add(`status-${item.status}`);
  row.classList.toggle('active', item.id === activeId);

  const prog = row.querySelector<HTMLDivElement>('.q-row-progress');
  if (prog) {
    const pct = item.status === 'done' || item.status === 'copied' ? 1 : item.status === 'exporting' ? item.progress / 100 : 0;
    prog.style.transform = `scaleX(${pct})`;
  }

  const chk = row.querySelector<HTMLInputElement>('.q-check input');
  if (chk) {
    chk.checked = item.selected;
    chk.disabled = isExporting;
  }

  const thumbWrap = row.querySelector<HTMLDivElement>('.q-thumb');
  if (thumbWrap) {
    const isPending = item.status === 'scanning' || item.status === 'queued';
    thumbWrap.classList.toggle('shimmer', isPending);
    const thumbSrc = item.detection?.thumbnails.headKept || item.detection?.thumbnails.headRemoved;
    const existingImg = thumbWrap.querySelector('img');
    if (thumbSrc) {
      if (existingImg) {
        if (existingImg.src !== thumbSrc) existingImg.src = thumbSrc;
      } else {
        const img = document.createElement('img');
        img.src = thumbSrc;
        img.alt = '';
        thumbWrap.appendChild(img);
      }
    } else if (existingImg) {
      existingImg.remove();
    }
  }

  const st = row.querySelector<HTMLSpanElement>('.q-status');
  if (st) {
    st.className = `q-status ${item.status}`;
    st.textContent = statusText(item);
  }

  const tags = row.querySelector<HTMLDivElement>('.q-tags');
  if (tags) {
    tags.innerHTML = '';
    if (item.status === 'scanning') {
      tags.appendChild(makeTag('分析首尾帧...', ''));
    } else if (item.status === 'queued') {
      tags.appendChild(makeTag('排队中', ''));
    } else if (item.status === 'error') {
      tags.appendChild(makeTag('失败', 'cut'));
    } else if (item.meta && item.detection) {
      const s = getEffectiveStart(item);
      const e = getEffectiveEnd(item);
      const tailCut = item.meta.totalFrames - e;
      if (s > 0) tags.appendChild(makeTag(`去头 ${s}帧`, 'cut'));
      if (tailCut > 0) {
        const secs = (tailCut / Math.max(item.meta.fps, 1)).toFixed(2);
        tags.appendChild(makeTag(`去尾 ${secs}s`, 'cut'));
      }
      if (s === 0 && tailCut === 0) {
        tags.appendChild(makeTag('原样复制', 'clean'));
      }
    }
  }
}

function makeTag(text: string, variant: '' | 'cut' | 'clean'): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `q-tag${variant ? ` ${variant}` : ''}`;
  span.textContent = text;
  return span;
}

function statusText(item: VideoItem): string {
  switch (item.status) {
    case 'queued':
      return '待扫描';
    case 'scanning':
      return '扫描中';
    case 'ready':
      return item.meta ? `${item.meta.duration.toFixed(1)}s` : '就绪';
    case 'exporting':
      return `${item.progress}%`;
    case 'done':
      return item.elapsedMs ? `已完成 ${(item.elapsedMs / 1000).toFixed(1)}s` : '已完成';
    case 'copied':
      return '已复制';
    case 'error':
      return '出错';
  }
}

function updateQueueRowFast(item: VideoItem): void {
  const row = queueList.querySelector<HTMLDivElement>(`.q-row[data-id="${CSS.escape(item.id)}"]`);
  if (!row) {
    renderQueue(false);
    return;
  }
  populateRowDynamic(row, item);
}

function selectItem(id: string): void {
  activeId = id;
  queueList.querySelectorAll<HTMLDivElement>('.q-row').forEach((r) => {
    const isAct = r.dataset.id === id;
    r.classList.toggle('active', isAct);
    r.setAttribute('aria-selected', String(isAct));
  });
  renderInspector();
}

function renderInspector(): void {
  const item = items.find((i) => i.id === activeId);
  if (!item || !item.meta || !item.detection) {
    inspectorEmpty.classList.remove('hidden');
    inspectorContent.classList.add('hidden');
    inspectorEmpty.querySelector('p')!.textContent =
      item?.status === 'scanning'
        ? `正在扫描 ${item.fileName} 的开头封面与结尾闪白...`
        : item?.status === 'error'
          ? `扫描失败：${item.error || '未知错误'}`
          : '点击左侧任意视频查看首尾切点对比与按帧微调';
    return;
  }

  inspectorEmpty.classList.add('hidden');
  inspectorContent.classList.remove('hidden');

  const { meta, detection } = item;
  const effStart = getEffectiveStart(item);
  const effEnd = getEffectiveEnd(item);
  const fps = Math.max(meta.fps, 1);

  inspTitle.textContent = item.fileName;
  inspSpecs.textContent = `${meta.width}×${meta.height} · ${fps.toFixed(fps % 1 === 0 ? 0 : 2)} fps · ${meta.duration.toFixed(2)}s · ${formatBytes(meta.fileSize)} · 共 ${meta.totalFrames} 帧`;

  const hasOutput = Boolean(item.outputPath && (item.status === 'done' || item.status === 'copied'));
  btnPlayOutput.classList.toggle('hidden', !hasOutput);
  btnRevealOutput.classList.toggle('hidden', !hasOutput);

  // Timeline
  const keptFrames = Math.max(1, effEnd - effStart);
  const cutHeadFrames = effStart;
  const cutTailFrames = Math.max(0, meta.totalFrames - effEnd);
  const totalCutSec = (cutHeadFrames + cutTailFrames) / fps;
  const keptSec = keptFrames / fps;

  tlStartLabel.textContent = `起：第 ${effStart} 帧 (${formatTimecode(effStart, fps)})`;
  tlEndLabel.textContent = `止：第 ${Math.max(effStart, effEnd - 1)} 帧 (${formatTimecode(Math.max(effStart, effEnd - 1), fps)})`;
  tlSummary.textContent =
    cutHeadFrames + cutTailFrames > 0
      ? `保留 ${keptSec.toFixed(2)}s，共切除 ${totalCutSec.toFixed(2)}s (${cutHeadFrames + cutTailFrames} 帧)`
      : `首尾均无切除，将原样复制 (${meta.duration.toFixed(2)}s)`;

  // Ensure tiny cuts (like 1 frame) stay visually legible as a crisp sliver on the bar
  const headFlex = cutHeadFrames > 0 ? Math.max(2.5, (cutHeadFrames / meta.totalFrames) * 100) : 0;
  const tailFlex = cutTailFrames > 0 ? Math.max(3.5, (cutTailFrames / meta.totalFrames) * 100) : 0;
  const keepFlex = Math.max(10, 100 - headFlex - tailFlex);
  tlSegHead.style.flexGrow = String(headFlex);
  tlSegKeep.style.flexGrow = String(keepFlex);
  tlSegTail.style.flexGrow = String(tailFlex);

  // Head Panel
  itemApplyHead.checked = item.applyHead;
  const headModified = item.trimStartFrame !== detection.headTrimFrames;
  if (!item.applyHead || effStart === 0) {
    headBadge.className = 'badge clean';
    headBadge.textContent = item.applyHead ? '无需切除' : '已关闭';
  } else if (headModified) {
    headBadge.className = 'badge manual';
    headBadge.textContent = `手动微调 · 切 ${effStart} 帧`;
  } else {
    headBadge.className = 'badge';
    headBadge.textContent =
      detection.headReason === 'single_frame_cover' ? '单帧封面' : `多帧封面 · ${effStart} 帧`;
  }
  headDetail.textContent = detection.headDetail;

  if (effStart > 0 && detection.thumbnails.headRemoved) {
    slotHeadRemoved.classList.remove('inactive');
    imgHeadRemoved.src = detection.thumbnails.headRemoved;
    imgHeadRemoved.classList.remove('hidden');
    phHeadRemoved.classList.add('hidden');
    capHeadRemoved.textContent = effStart === 1 ? '第 0 帧' : `第 0–${effStart - 1} 帧`;
  } else {
    slotHeadRemoved.classList.add('inactive');
    imgHeadRemoved.classList.add('hidden');
    phHeadRemoved.classList.remove('hidden');
    phHeadRemoved.textContent = '开头不切除';
    capHeadRemoved.textContent = '—';
  }

  if (detection.thumbnails.headKept) {
    imgHeadKept.src = detection.thumbnails.headKept;
    imgHeadKept.classList.remove('hidden');
    phHeadKept.classList.add('hidden');
  } else {
    imgHeadKept.classList.add('hidden');
    phHeadKept.classList.remove('hidden');
  }
  capHeadKept.textContent = `第 ${effStart} 帧`;
  readoutHead.textContent = formatTimecode(effStart, fps);

  // Tail Panel
  itemApplyTail.checked = item.applyTail;
  const tailModified = item.trimEndFrame !== detection.tailCutFrame;
  if (!item.applyTail || cutTailFrames === 0) {
    tailBadge.className = 'badge clean';
    tailBadge.textContent = item.applyTail ? '无需切除' : '已关闭';
  } else if (tailModified) {
    tailBadge.className = 'badge manual';
    tailBadge.textContent = `手动微调 · 切 ${(cutTailFrames / fps).toFixed(2)}s`;
  } else {
    tailBadge.className = 'badge';
    tailBadge.textContent =
      detection.tailReason === 'white_flash_freeze'
        ? `闪白+定格 · ${(cutTailFrames / fps).toFixed(2)}s`
        : `纯定格 · ${(cutTailFrames / fps).toFixed(2)}s`;
  }
  tailDetail.textContent = detection.tailDetail;

  if (detection.thumbnails.tailKept) {
    imgTailKept.src = detection.thumbnails.tailKept;
    imgTailKept.classList.remove('hidden');
    phTailKept.classList.add('hidden');
  } else {
    imgTailKept.classList.add('hidden');
    phTailKept.classList.remove('hidden');
  }
  capTailKept.textContent = `第 ${Math.max(effStart, effEnd - 1)} 帧`;
  readoutTail.textContent = formatTimecode(Math.max(effStart, effEnd - 1), fps);

  if (cutTailFrames > 0 && detection.thumbnails.tailRemoved) {
    slotTailRemoved.classList.remove('inactive');
    imgTailRemoved.src = detection.thumbnails.tailRemoved;
    imgTailRemoved.classList.remove('hidden');
    phTailRemoved.classList.add('hidden');
    capTailRemoved.textContent = `第 ${effEnd} 帧起`;
  } else {
    slotTailRemoved.classList.add('inactive');
    imgTailRemoved.classList.add('hidden');
    phTailRemoved.classList.remove('hidden');
    phTailRemoved.textContent = '结尾不切除';
    capTailRemoved.textContent = '—';
  }
}

// Import & Scanning
async function addVideoFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const existing = new Set(items.map((i) => i.filePath.toLowerCase()));
  const newlyAdded: VideoItem[] = [];

  for (const fp of paths) {
    if (existing.has(fp.toLowerCase())) continue;
    existing.add(fp.toLowerCase());
    const item: VideoItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      filePath: fp,
      fileName: pathBasename(fp),
      dirPath: pathDirname(fp),
      status: 'queued',
      selected: true,
      trimStartFrame: 0,
      trimEndFrame: 0,
      applyHead: optHead.checked,
      applyTail: optTail.checked,
      progress: 0
    };
    items.push(item);
    newlyAdded.push(item);
  }

  if (newlyAdded.length === 0) {
    showToast('这些视频已经在列表中了', 'info');
    return;
  }

  if (!activeId) activeId = newlyAdded[0].id;
  syncStageVisibility();
  renderQueue(true);
  renderInspector();
  await runScanQueue(newlyAdded);
}

async function runScanQueue(targets: VideoItem[]): Promise<void> {
  if (targets.length === 0) return;
  const gen = ++scanGeneration;
  isScanning = true;

  // Reset all target states upfront so re-scans never leave stale status or mismatched counts
  for (const t of targets) {
    t.status = 'queued';
    t.error = undefined;
    t.outputPath = undefined;
    t.progress = 0;
    updateQueueRowFast(t);
  }

  scanIndicator.classList.remove('hidden');
  scanIndicatorText.textContent = `扫描中 0/${targets.length}`;
  updateDockUI();

  const options = getDetectionOptions();
  let completed = 0;
  let cursor = 0;
  const concurrency = 3;

  const worker = async () => {
    while (gen === scanGeneration) {
      const idx = cursor++;
      if (idx >= targets.length) break;
      const item = targets[idx];
      item.status = 'scanning';
      updateQueueRowFast(item);
      if (item.id === activeId) renderInspector();
      scanIndicatorText.textContent = `扫描中 ${completed}/${targets.length}`;

      try {
        const { meta, detection } = await api.scanVideo(item.filePath, options);
        if (gen !== scanGeneration) return;
        item.meta = meta;
        item.detection = detection;
        item.trimStartFrame = detection.headTrimFrames;
        item.trimEndFrame = detection.tailCutFrame;
        item.applyHead = options.removeHead && detection.headTrimFrames > 0;
        item.applyTail = options.removeTail && detection.tailCutFrame < meta.totalFrames;
        item.status = 'ready';
      } catch (err) {
        if (gen !== scanGeneration) return;
        item.status = 'error';
        item.selected = false;
        item.error = err instanceof Error ? err.message : String(err);
      }

      completed++;
      scanIndicatorText.textContent = `扫描中 ${completed}/${targets.length}`;
      updateQueueRowFast(item);
      if (item.id === activeId) renderInspector();
      updateDockUI();
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));

  if (gen === scanGeneration) {
    isScanning = false;
    scanIndicator.classList.add('hidden');
    updateDockUI();
    const okCount = targets.filter((t) => t.status === 'ready').length;
    showToast(`扫描完成：已识别 ${okCount} 个视频，可预览微调后一键导出`, 'success');
  }
}

// Live Frame Nudging
async function nudgeFrame(which: 'head' | 'tail', delta: number): Promise<void> {
  const item = items.find((i) => i.id === activeId);
  if (!item || !item.meta || !item.detection || isExporting) return;

  const total = item.meta.totalFrames;
  const minGap = Math.max(5, Math.round(item.meta.fps * 0.25));

  if (which === 'head') {
    const next = Math.max(0, Math.min(getEffectiveEnd(item) - minGap, item.trimStartFrame + delta));
    if (next === item.trimStartFrame && item.applyHead) return;
    item.trimStartFrame = next;
    item.applyHead = next > 0;
    renderInspector();
    updateQueueRowFast(item);
    updateDockUI();

    imgHeadKept.parentElement?.classList.add('loading');
    const [keptUrl, removedUrl] = await Promise.all([
      api.grabFrame(item.filePath, next, item.meta.fps),
      next > 0 && !item.detection.thumbnails.headRemoved
        ? api.grabFrame(item.filePath, 0, item.meta.fps)
        : Promise.resolve(item.detection.thumbnails.headRemoved || '')
    ]);
    imgHeadKept.parentElement?.classList.remove('loading');
    if (keptUrl) item.detection.thumbnails.headKept = keptUrl;
    if (removedUrl) item.detection.thumbnails.headRemoved = removedUrl;
    if (activeId === item.id) renderInspector();
    updateQueueRowFast(item);
  } else {
    const next = Math.max(getEffectiveStart(item) + minGap, Math.min(total, item.trimEndFrame + delta));
    if (next === item.trimEndFrame && item.applyTail) return;
    item.trimEndFrame = next;
    item.applyTail = next < total;
    renderInspector();
    updateQueueRowFast(item);
    updateDockUI();

    imgTailKept.parentElement?.classList.add('loading');
    const [keptUrl, removedUrl] = await Promise.all([
      api.grabFrame(item.filePath, Math.max(0, next - 1), item.meta.fps),
      next < total ? api.grabFrame(item.filePath, Math.min(total - 1, next), item.meta.fps) : Promise.resolve('')
    ]);
    imgTailKept.parentElement?.classList.remove('loading');
    if (keptUrl) item.detection.thumbnails.tailKept = keptUrl;
    if (removedUrl) item.detection.thumbnails.tailRemoved = removedUrl;
    if (activeId === item.id) renderInspector();
  }
}

// Batch Export
async function startOrCancelExport(): Promise<void> {
  if (isExporting) {
    await api.cancelExport();
    isExporting = false;
    items.forEach((i) => {
      if (i.status === 'exporting') {
        i.status = 'ready';
        i.progress = 0;
      }
      updateQueueRowFast(i);
    });
    updateDockUI();
    showToast('已取消剩余导出任务', 'info');
    return;
  }

  const targets = items.filter((i) => i.selected && i.meta && i.status !== 'scanning' && i.status !== 'queued');
  if (targets.length === 0) return;

  isExporting = true;
  for (const t of targets) {
    t.status = 'exporting';
    t.progress = 0;
    t.error = undefined;
  }
  items.forEach(updateQueueRowFast);
  updateDockUI();

  const req: ExportRequestItem[] = targets.map((t) => ({
    id: t.id,
    filePath: t.filePath,
    fileName: t.fileName,
    dirPath: t.dirPath,
    fps: t.meta!.fps,
    totalFrames: t.meta!.totalFrames,
    duration: t.meta!.duration,
    bitRate: t.meta!.bitRate,
    trimStartFrame: getEffectiveStart(t),
    trimEndFrame: getEffectiveEnd(t),
    hasAudio: Boolean(t.meta!.audioCodec)
  }));

  try {
    const summary = await api.exportBatch(req, customOutputDir);
    if (!isExporting) return; // cancelled
    isExporting = false;

    const firstOut = targets.find((t) => t.outputPath)?.outputPath;
    if (firstOut) lastOutputDir = pathDirname(firstOut);
    updateOutputDirUI();
    items.forEach(updateQueueRowFast);
    renderInspector();
    updateDockUI();

    const parts: string[] = [];
    if (summary.ok > 0) parts.push(`裁剪导出 ${summary.ok} 条`);
    if (summary.copied > 0) parts.push(`原样复制 ${summary.copied} 条`);
    if (summary.failed > 0) parts.push(`失败 ${summary.failed} 条`);

    showToast(
      `全部完成：${parts.join('，')}`,
      summary.failed > 0 ? 'error' : 'success',
      lastOutputDir
        ? {
            label: '打开已处理文件夹',
            onClick: () => void api.openPath(lastOutputDir!)
          }
        : undefined
    );
  } catch (err) {
    isExporting = false;
    updateDockUI();
    showToast(`导出过程出错：${err instanceof Error ? err.message : String(err)}`, 'error');
  }
}

// Event Listeners
el('btnMin').addEventListener('click', () => void api.windowAction('minimize'));
el('btnMax').addEventListener('click', () => void api.windowAction('maximize'));
el('btnClose').addEventListener('click', () => void api.windowAction('close'));

const handlePickFolder = async () => {
  if (isExporting) return;
  const res = await api.pickFolder();
  if (!res) return;
  if (res.files.length === 0) {
    showToast('所选文件夹中没有找到支持的视频文件', 'info');
    return;
  }
  await addVideoFiles(res.files);
};

const handlePickFiles = async () => {
  if (isExporting) return;
  const files = await api.pickFiles();
  if (files.length > 0) await addVideoFiles(files);
};

el('btnPickFolder').addEventListener('click', () => void handlePickFolder());
el('btnEmptyFolder').addEventListener('click', () => void handlePickFolder());
el('btnPickFiles').addEventListener('click', () => void handlePickFiles());
el('btnEmptyFiles').addEventListener('click', () => void handlePickFiles());

btnRescan.addEventListener('click', () => {
  if (isExporting || items.length === 0) return;
  void runScanQueue(items);
});

btnClearList.addEventListener('click', () => {
  if (isExporting) return;
  scanGeneration++;
  isScanning = false;
  items = [];
  activeId = null;
  lastOutputDir = null;
  scanIndicator.classList.add('hidden');
  renderQueue();
  renderInspector();
  syncStageVisibility();
});

for (const sw of [optHead, optTail, optFreezeOnly]) {
  sw.addEventListener('change', () => {
    if (items.length > 0 && !isExporting) {
      void runScanQueue(items);
    }
  });
}

chkSelectAll.addEventListener('change', () => {
  if (isExporting) return;
  const checked = chkSelectAll.checked;
  items.forEach((i) => {
    if (i.status !== 'error') i.selected = checked;
    updateQueueRowFast(i);
  });
  updateDockUI();
});

itemApplyHead.addEventListener('change', () => {
  const item = items.find((i) => i.id === activeId);
  if (!item || !item.detection) return;
  item.applyHead = itemApplyHead.checked;
  if (item.applyHead && item.trimStartFrame === 0) {
    item.trimStartFrame = Math.max(1, item.detection.headTrimFrames);
  }
  renderInspector();
  updateQueueRowFast(item);
  updateDockUI();
});

itemApplyTail.addEventListener('change', () => {
  const item = items.find((i) => i.id === activeId);
  if (!item || !item.detection || !item.meta) return;
  item.applyTail = itemApplyTail.checked;
  if (item.applyTail && item.trimEndFrame >= item.meta.totalFrames) {
    item.trimEndFrame =
      item.detection.tailCutFrame < item.meta.totalFrames
        ? item.detection.tailCutFrame
        : Math.max(1, item.meta.totalFrames - Math.round(item.meta.fps * 2));
  }
  renderInspector();
  updateQueueRowFast(item);
  updateDockUI();
});

btnResetItem.addEventListener('click', () => {
  const item = items.find((i) => i.id === activeId);
  if (!item || !item.detection || !item.meta || isExporting) return;
  item.trimStartFrame = item.detection.headTrimFrames;
  item.trimEndFrame = item.detection.tailCutFrame;
  item.applyHead = item.detection.headTrimFrames > 0;
  item.applyTail = item.detection.tailCutFrame < item.meta.totalFrames;
  // Refresh thumbnails to original detected frames
  void Promise.all([
    api.grabFrame(item.filePath, item.trimStartFrame, item.meta.fps),
    api.grabFrame(item.filePath, Math.max(0, item.trimEndFrame - 1), item.meta.fps)
  ]).then(([hk, tk]) => {
    if (hk && item.detection) item.detection.thumbnails.headKept = hk;
    if (tk && item.detection) item.detection.thumbnails.tailKept = tk;
    renderInspector();
    updateQueueRowFast(item);
    updateDockUI();
  });
});

btnPlayOutput.addEventListener('click', () => {
  const item = items.find((i) => i.id === activeId);
  if (item?.outputPath) void api.openPath(item.outputPath);
});

btnRevealOutput.addEventListener('click', () => {
  const item = items.find((i) => i.id === activeId);
  if (item?.outputPath) void api.showInFolder(item.outputPath);
});

document.querySelectorAll<HTMLButtonElement>('.nudge-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const [which, deltaStr] = (btn.dataset.nudge || '').split(':');
    const delta = Number(deltaStr);
    if ((which === 'head' || which === 'tail') && Number.isFinite(delta)) {
      void nudgeFrame(which, delta);
    }
  });
});

// Output directory controls
el('btnPickOutputDir').addEventListener('click', async () => {
  if (isExporting) return;
  const picked = await api.pickOutputDir(customOutputDir || items[0]?.dirPath);
  if (picked) {
    customOutputDir = picked;
    updateOutputDirUI();
  }
});

btnResetOutputDir.addEventListener('click', () => {
  customOutputDir = null;
  updateOutputDirUI();
});

btnOpenOutputDir.addEventListener('click', () => {
  const target = customOutputDir || lastOutputDir;
  if (target) void api.openPath(target);
});

btnExport.addEventListener('click', () => void startOrCancelExport());

// Lightbox zoom for frames
function bindZoom(imgEl: HTMLImageElement, getCap: () => string): void {
  imgEl.parentElement?.addEventListener('click', () => {
    if (!imgEl.src || imgEl.classList.contains('hidden')) return;
    lightboxImg.src = imgEl.src;
    lightboxCaption.textContent = getCap();
    lightbox.classList.remove('hidden');
  });
}

bindZoom(imgHeadRemoved, () => `开头将被切除 · ${capHeadRemoved.textContent}`);
bindZoom(imgHeadKept, () => `开头新首帧 · ${capHeadKept.textContent} (${readoutHead.textContent})`);
bindZoom(imgTailKept, () => `结尾新尾帧 · ${capTailKept.textContent} (${readoutTail.textContent})`);
bindZoom(imgTailRemoved, () => `结尾将被切除 · ${capTailRemoved.textContent}`);

const closeLightbox = () => lightbox.classList.add('hidden');
el('btnCloseLightbox').addEventListener('click', closeLightbox);
el('lightboxBackdrop').addEventListener('click', closeLightbox);

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !lightbox.classList.contains('hidden')) {
    closeLightbox();
    return;
  }
  if (items.length === 0 || !lightbox.classList.contains('hidden')) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const cur = items.findIndex((i) => i.id === activeId);
    const next =
      e.key === 'ArrowDown'
        ? Math.min(items.length - 1, cur + 1)
        : Math.max(0, cur - 1);
    if (items[next]) {
      selectItem(items[next].id);
      const row = queueList.querySelector<HTMLDivElement>(`.q-row[data-id="${CSS.escape(items[next].id)}"]`);
      row?.scrollIntoView({ block: 'nearest' });
    }
  }
});

// Window-wide Drag & Drop
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  if (isExporting) return;
  dragDepth++;
  dragOverlay.classList.remove('hidden');
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
});

window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragOverlay.classList.add('hidden');
});

window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dragOverlay.classList.add('hidden');
  if (isExporting) return;

  const droppedFiles = Array.from(e.dataTransfer?.files || []);
  const rawPaths = droppedFiles
    .map((f) => {
      try {
        return api.getPathForFile(f);
      } catch {
        return (f as unknown as { path?: string }).path || '';
      }
    })
    .filter(Boolean);

  if (rawPaths.length === 0) return;
  const expanded = await api.expandDroppedPaths(rawPaths);
  if (expanded.files.length === 0) {
    showToast('拖入的内容中没有找到支持的视频文件', 'info');
    return;
  }
  await addVideoFiles(expanded.files);
});

// Export progress stream from main process
api.onExportProgress((ev: ExportProgressEvent) => {
  const item = items.find((i) => i.id === ev.id);
  if (!item) return;
  item.status = ev.status;
  item.progress = ev.progress;
  if (ev.outputPath) item.outputPath = ev.outputPath;
  if (ev.outputSize) item.outputSize = ev.outputSize;
  if (ev.elapsedMs) item.elapsedMs = ev.elapsedMs;
  if (ev.error) item.error = ev.error;

  updateQueueRowFast(item);
  if (item.id === activeId && (ev.status === 'done' || ev.status === 'copied' || ev.status === 'error')) {
    renderInspector();
  }
  updateDockUI();
});

// Theme management (defaults to light)
const THEME_KEY = 'trimcut-theme';
function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.setAttribute('data-theme', theme);
  themeToggleLabel.textContent = theme === 'light' ? '浅色' : '深色';
  btnThemeToggle.title = theme === 'light' ? '当前浅色主题，点击切换到深色' : '当前深色主题，点击切换到浅色';
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

btnThemeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'light' ? 'dark' : 'light');
});

// Auto-update management
let appVersion = '1.0.1';
let latestUpdateState: UpdateEvent = { status: 'idle' };

function renderUpdatePill(ev: UpdateEvent): void {
  latestUpdateState = ev;
  btnUpdate.classList.remove('checking', 'available', 'downloaded');

  switch (ev.status) {
    case 'checking':
      btnUpdate.classList.add('checking');
      updateLabel.textContent = '检查中';
      btnUpdate.title = '正在连接 GitHub 检查新版本...';
      break;
    case 'available':
      btnUpdate.classList.add('available');
      updateLabel.textContent = `新版 v${ev.version || ''}`;
      btnUpdate.title = ev.isPortable ? '点击前往下载新版本' : '点击下载并安装新版本';
      showToast(
        ev.message || `发现新版本 v${ev.version || ''}`,
        'info',
        {
          label: ev.isPortable ? '前往下载' : '立即下载更新',
          onClick: () => void api.downloadUpdate()
        }
      );
      break;
    case 'downloading':
      btnUpdate.classList.add('available', 'checking');
      updateLabel.textContent = `下载 ${ev.percent ?? 0}%`;
      btnUpdate.title = '正在后台下载更新包...';
      break;
    case 'downloaded':
      btnUpdate.classList.add('downloaded');
      updateLabel.textContent = '重启安装';
      btnUpdate.title = `v${ev.version || ''} 已下载完成，点击重启应用完成安装`;
      showToast(
        ev.message || '新版本已下载就绪',
        'success',
        {
          label: '立即重启安装',
          onClick: () => void api.installUpdate()
        }
      );
      break;
    case 'not-available':
      updateLabel.textContent = `v${appVersion}`;
      btnUpdate.title = '已是最新版本，点击重新检查';
      showToast(ev.message || `已是最新版本 v${appVersion}`, 'success');
      break;
    case 'error':
      updateLabel.textContent = `v${appVersion}`;
      btnUpdate.title = '检查更新失败，点击重试';
      showToast(ev.message || '检查更新失败', 'error');
      break;
    default:
      updateLabel.textContent = `v${appVersion}`;
      btnUpdate.title = '点击检查新版本';
  }
}

api.onUpdateEvent((ev) => {
  renderUpdatePill(ev);
});

btnUpdate.addEventListener('click', () => {
  if (latestUpdateState.status === 'checking' || latestUpdateState.status === 'downloading') {
    return;
  }
  if (latestUpdateState.status === 'available') {
    void api.downloadUpdate();
  } else if (latestUpdateState.status === 'downloaded') {
    void api.installUpdate();
  } else {
    void api.checkForUpdates();
  }
});

// Init
async function bootstrap(): Promise<void> {
  const saved = (() => {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  })();
  applyTheme(saved === 'dark' ? 'dark' : 'light');

  try {
    const info = await api.getAppInfo();
    appVersion = info.version || appVersion;
    updateLabel.textContent = `v${appVersion}`;
    encoderLabel.textContent = info.encoder.label;
    if (info.encoder.hardware) encoderChip.classList.add('hw');
  } catch {
    encoderLabel.textContent = 'CPU x264';
  }
}

void bootstrap();

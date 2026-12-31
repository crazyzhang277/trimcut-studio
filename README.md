<div align="center">

# TrimCut 去头尾工作台

**智能识别并批量去除视频开头封面与结尾闪白定格的 Windows 桌面工具**

[![Latest Release](https://img.shields.io/github/v/release/crazyzhang277/trimcut-studio?color=dd5629&label=Release)](https://github.com/crazyzhang277/trimcut-studio/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-475569)](https://github.com/crazyzhang277/trimcut-studio/releases/latest)
[![Electron](https://img.shields.io/badge/Electron-35-3b82f6)](https://www.electronjs.org/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-Built--in-168567)](https://ffmpeg.org/)

无需安装 Python 或额外配置 FFmpeg 环境变量，下载即用，支持安装版与单文件便携版。

[官方网站](https://crazyzhang277.github.io/trimcut-studio/) · [前往下载最新版](https://github.com/crazyzhang277/trimcut-studio/releases/latest) · [功能亮点](#核心功能) · [界面预览](#运行界面预览) · [快捷键](#审片快捷键) · [开发构建](#本地开发与构建)

</div>

---

## 运行界面预览

### 1. 批量扫描与四帧对照工作台（默认暖白浅色主题）
拖入文件夹后自动并发分析开头封面与结尾闪白定格，左侧队列以标签直观展示每条视频的裁切量，右侧呈现时间轴占比、首尾四帧对照与按帧微调工具栏：

![TrimCut 浅色审片工作台](docs/screenshots/02-workbench-light.png)

### 2. 空态导入界面
启动即聚焦拖拽区域，顶部可提前配置全局识别规则；支持直接拖入单个/多个视频或包含多级子目录的文件夹：

![TrimCut 空态导入界面](docs/screenshots/01-empty-light.png)

### 3. 中性暗房深色主题
右上角一键切换深色暗房模式，中性低偏色炭灰底更适合暗光环境长时间批量审片，且窗口底色与主题实时同步：

![TrimCut 深色暗房工作台](docs/screenshots/03-workbench-dark.png)

---

## 核心功能

### 智能首尾识别引擎
- **开头封面识别**：基于抽帧灰度均值与帧间差分（MAD）分析，自动区分：
  - **单帧封面**：第 0 帧跳变进入正片，精准切掉第 0 帧。
  - **静态多帧封面**：识别持续 `0.1s–3.5s` 的静态图文封面并在画面跳变点切入正片。
  - **纯正片素材**：自动判定无需裁剪，导出时原样无损复制。
- **结尾闪白定格识别**：
  - 自动剥离末尾偶发近黑屏帧，追踪定格段前的闪白亮度峰值并沿泛白坡道回溯，精确卡在**泛白前 1 帧**切除。
  - 可选开启 **「兼容纯定格结尾」**，同时切除没有闪白但结尾长时间完全定格的片段。
- **全局规则与单条微调互不干扰**：顶部勾选切换全局识别规则时，会自动保护已经手动微调过的视频不被无声覆盖（如需全部重置可点击「重新扫描」）。

### 可视化审片与按帧精调
- **四帧并排对照**：同时对比「将被切除的封面 vs 新首帧」与「新尾帧 vs 将被切除的闪白/定格帧」，被切除帧以轻度去饱和 + 切刀角标区分（悬停恢复 100% 原色，不遮挡关键画面细节）。
- **实时按帧微调**：支持 `±1帧 / ±5帧` 实时抽帧刷新，支持单条独立开关「切除开头 / 切除结尾」，改动后自动出现「恢复识别值」按钮。
- **灯箱放大预览**：点击任意预览帧即可弹出高清大图核对细节，按 `Esc` 关闭。

### 高画质硬件加速批量导出
- **自动启用 GPU 硬编**：启动时自动探测本机可用编码器，优先级依次为：
  `NVIDIA NVENC` → `Intel QSV` → `AMD AMF` → `Windows MediaFoundation` → `CPU libx264 (CRF 18)`。
- **音频与画质保障**：视频按原码率区间高画质导出，音频原样硬切不做淡入淡出，避免音画漂移。
- **安全输出机制**：默认导出至 `源文件夹\已处理\原文件名`（也可自定义全局输出目录）；内置防覆盖保护，永不修改原始视频文件；未裁剪视频自动原样复制。
- **支持随时取消与快速定位**：每条视频与总进度条实时更新，完成后支持一键「播放成品」「定位文件」或「打开输出目录」。

### 自动检查与一键覆盖更新
- 基于 GitHub Releases 自动检查新版本，右上角版本标签在发现更新时自动高亮提示。
- **安装版（NSIS）**：应用内下载更新包并静默原地覆盖旧版目录，完成后自动重启新版。
- **便携版（Portable）**：应用内直接下载新版单文件程序，校验完整后自动替换删除旧版 `.exe` 并重启。

---

## 下载与安装

前往 [Releases 页面](https://github.com/crazyzhang277/trimcut-studio/releases/latest) 按需下载（仅支持 Windows 64 位）：

| 版本 | 文件名示例 | 适用场景 | 自动更新方式 |
| :--- | :--- | :--- | :--- |
| **Windows 安装版（推荐）** | `TrimCut-Setup-1.0.3.exe` | 常规使用，创建桌面/开始菜单快捷方式 | 应用内下载并原地覆盖安装后自动重启 |
| **单文件便携版** | `TrimCut-1.0.3-Portable.exe` | 免安装、放 U 盘或任意目录即开即用 | 应用内下载后自动替换旧 `.exe` 并重启 |

> **提示**：开源个人项目暂未配置商业代码签名证书，Windows 首次运行安装包可能出现 SmartScreen 提示，点击「更多信息」→「仍要运行」即可。

---

## 使用流程

1. **导入视频**：直接将文件夹或视频文件拖入窗口（自动递归扫描子文件夹，并跳过已存在的 `已处理` 目录），或点击「选择视频文件夹 / 添加视频」。
2. **预览与微调**：等待并发扫描完成后，用鼠标或方向键逐条浏览四帧对比图，必要时通过 `±1帧 / ±5帧` 或单条开关微调起止切点。
3. **批量导出**：确认输出目录后点击右下角 **「全部导出」**，处理完成后即可在 `已处理` 文件夹查看成品。

---

## 审片快捷键

| 快捷键 | 作用 |
| :--- | :--- |
| `↑` / `↓` | 切换上一条 / 下一条视频 |
| `Space` | 勾选 / 取消勾选当前视频（参与或跳过导出） |
| `Q` / `E` | 开头新首帧 `-1帧` / `+1帧` |
| `Shift + Q` / `Shift + E` | 开头新首帧 `-5帧` / `+5帧` |
| `←` / `→` | 结尾新尾帧 `-1帧` / `+1帧` |
| `Shift + ←` / `Shift + →` | 结尾新尾帧 `-5帧` / `+5帧` |
| `Esc` | 关闭帧画面放大预览（Lightbox） |

---

## 支持格式

- **视频容器**：`.mp4`、`.mov`、`.mkv`、`.avi`、`.webm`、`.m4v`、`.flv`、`.ts`
- **运行依赖**：内置 `ffmpeg-static` 与 `ffprobe-static`，无需用户手动安装。

---

## 项目结构

```text
trimcut-studio/
├── assets/                   # 应用图标 (icon.ico / icon.png)
├── docs/screenshots/         # README 运行截图
├── scripts/
│   ├── copy-assets.mjs       # 复制渲染层静态资源到 dist/
│   ├── clean-old-releases.mjs# 打包后自动清理 release/ 旧版产物
│   ├── test-core.mjs         # 实测样本扫描 + 端到端导出回归测试
│   └── test-edge-cases.mjs   # 首尾切点识别算法单元测试
├── src/
│   ├── main/
│   │   ├── index.ts          # Electron 主进程、窗口与 IPC 注册
│   │   ├── detector.ts       # 开头封面 & 结尾闪白定格检测算法
│   │   ├── exporter.ts       # 硬件加速并发裁剪导出与原样复制
│   │   ├── ffmpeg.ts         # FFmpeg/FFprobe 封装与 GPU 编码器探测
│   │   └── updater.ts        # GitHub Releases 安装版/便携版自动更新
│   ├── preload.ts            # ContextBridge 安全桥接与拖拽路径解析
│   ├── shared/types.ts       # 主/渲染进程共享 TypeScript 类型定义
│   └── renderer/
│       ├── index.html        # 工作台页面结构
│       ├── styles.css        # 浅色/深色双主题与三档弹簧动效系统
│       └── app.ts            # 队列管理、四帧预览、微调与快捷键逻辑
└── package.json
```

---

## 本地开发与构建

环境要求：**Node.js 20+**、**Windows x64**。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/crazyzhang277/trimcut-studio.git
cd trimcut-studio
npm install

# 2. 编译并启动桌面端开发运行
npm start

# 3. 仅编译 TypeScript 与静态资源
npm run build

# 4. 运行核心识别单元测试
node scripts/test-edge-cases.mjs

# 5. 构建 Windows 安装包与便携版（输出到 release/ 并自动清理旧版）
npm run dist
```

---

## 常见问题

**Q：本地 `npm start` 运行时，从资源管理器拖入文件夹没有反应（鼠标显示禁止图标）？**  
A：这是因为运行 `npm start` 的终端处于**管理员权限**，而 Windows 资源管理器是普通权限，系统 UIPI 机制会拦截跨权限拖拽。请改用**普通权限终端**运行 `npm start`，或直接点击窗口内的「选择视频文件夹」导入。

**Q：导出会修改或覆盖我的原始视频吗？**  
A：不会。默认写入 `源文件夹\已处理\` 子目录，且导出前有强制路径校验，若目标路径与源文件一致会直接阻止写入。

**Q：为什么部分视频标记为「原样复制」？**  
A：表示该视频开头未检测到静态封面且结尾未检测到闪白定格（或你手动关闭了切除开关），导出时会直接无损复制文件，避免不必要的重编码损耗与耗时。

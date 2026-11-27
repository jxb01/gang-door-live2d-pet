# 刚的门 · Live2D 桌面宠物

**Gang's Door — a Live2D desktop pet for Windows**

![platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0078D6?style=flat-square)
![electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)
![live2d](https://img.shields.io/badge/Live2D-Cubism%205-2563EB?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-green?style=flat-square)

[简体中文](#简体中文) · [English](#english)

---

## 简体中文

把 [Xnmk029/L2D_library](https://github.com/Xnmk029/L2D_library) 里的 **刚的门** 做成一只 Windows 桌面宠物：透明无边框、始终置顶、可拖动、点击有反应，并且**只有角色本身的像素挡住鼠标**，其余区域照常点到下面的窗口。

本仓库只有代码，**不含任何模型文件**。首次运行会自动从上游仓库下载模型、从 Live2D 官方地址下载 Cubism Core（原因见 [资源从哪来](#资源从哪来)）。

### 特性

- 透明无边框窗口，`screen-saver` 级置顶，托盘常驻，位置/大小/置顶状态持久化
- 左键拖动搬家、单击随机反应、右键原生菜单、`Ctrl` + 滚轮缩放
- 鼠标靠近时视线跟随（`ParamAngleX/Y` + `ParamEyeBallX/Y`）
- 呼吸、随机眨眼、偶尔自己蹦一下／捏扁一下
- 像素级点击穿透：按 drawable 顶点算凸包，鼠标不在图形内就让窗口整体穿透
- 拖到屏幕边缘会被夹在可用区域内，不会半挂在屏幕外

### 快速开始

需要 Windows 10/11 和 Node.js 18+。

```bash
git clone https://github.com/<your-name>/gang-door-live2d-pet.git
cd gang-door-live2d-pet
npm install
```

然后双击 **`启动桌宠.cmd`**。第一次启动会先下载模型和 Cubism Core（约 3 MB），完成后再打开宠物。

也可以命令行：

```bash
npm start              # 缺资源会先自动下载
npm run fetch-model    # 只准备资源
```

### 操作

| 操作 | 效果 |
| --- | --- |
| 左键拖动 | 搬动位置，松手记住 |
| 左键单击 | 随机反应：吐舌 / 冒水滴 / 蹦一下 / 捏扁 |
| 右键 | 菜单：表情、跳一下、大小、置顶、回右下角、隐藏、退出 |
| Ctrl + 滚轮（在它身上） | 80% / 100% / 125% / 150%（不带 Ctrl 不响应，避免刷网页时误缩放） |
| 托盘图标 | 单击显示/隐藏，右键同菜单 |

### 资源从哪来

模型是第三方作品，仓库里放它等于替别人再分发，所以这里只放**下载并改造成本项目形态的脚本**：

`scripts/fetch-model.mjs` 做三件事：

1. 从 `L2D_library` 下载 `刚的门` 的全部运行文件。`.moc3` 在 Git LFS 里，必须走 `media.githubusercontent.com`，普通 raw 地址只会拿到 131 字节的指针文件。
2. 生成 `刚的门.pet.model3.json`：在原始 model3 基础上补两个表情引用（吐舌 / 无语）和 `EyeBlink`/`LipSync` 参数组——上游的 model3 里这两个组是空的，框架因此不会自动眨眼。
3. 从 `cubism.live2d.com` 下载 Cubism Core。

Cubism Core 是 Live2D 的专有二进制，所以也不入库。授权说明见 [NOTICE](NOTICE)。

### 实现要点

| 问题 | 做法 |
| --- | --- |
| 模型是 **moc3 v5** | 只有 Cubism Core 5 能解析。pixi-live2d-display 自带的 Cubism 4 框架 + Core 5 实测可用；换成 Core 4 会直接报版本不支持 |
| 没有动作文件 | 没有 motion3 可播，全部表现靠参数：`Param10` 吐舌、`Param9` 水滴、`Param3` 全体 y 蹦跳、`Param` 收缩；呼吸走框架内置的 CubismBreath |
| 点击穿透 | 不用整窗矩形，取每个 drawable 顶点求凸包，命中才 `setIgnoreMouseEvents(false)`，否则 `true + forward`（forward 让鼠标移动事件继续进来才能再判定） |
| 拖动越拖越大 | Windows 150% 缩放下 `win.setPosition()` 会让无边框透明窗口每次涨 1~2px；改用 `setBounds()` 并每次钉死宽高，`--dragtest` 是这个问题的回归测试 |
| `ELECTRON_RUN_AS_NODE=1` 的机器 | 直接开 `electron.exe` 会被当成 node 跑，启动脚本里清掉该变量 |

### 目录

```text
.
├─ main.js                     主进程：窗口 / 托盘 / pet:// 协议 / IPC / 自测入口
├─ preload.js                  contextBridge 暴露的 pet API
├─ renderer/
│  ├─ index.html               加载 Core → PIXI → pixi-live2d-display → app.js
│  └─ app.js                   渲染、参数动画、凸包命中、拖拽、反应
├─ scripts/fetch-model.mjs      下载模型 + 生成 pet 配置 + 下载 Cubism Core
├─ tools/windowfrompoint.ps1    自测用：查某个屏幕坐标最终落在哪个窗口
├─ 启动桌宠.cmd                 缺资源自动补，然后启动
└─ 准备模型.cmd                 只跑下载脚本
```

运行时会生成（不入库）：`assets/刚的门/`、`vendor/live2dcubismcore.min.js`。

### 自测

```bash
node scripts/fetch-model.mjs --check   # 资源是否齐全
npm run capture                        # 隔离 userData 启动，逐帧截图到 shots/
npm run selftest                       # 合成鼠标事件，检查穿透/点击/拖拽
```

`--selftest` 的判定方式：窗口中心 —— `ignoring=false` 且 `WindowFromPoint` 落到本窗口；四角 —— `ignoring=true` 且落到下层窗口；单击后反应计数 +1；拖拽后窗口位置按位移变化。`--dragtest` 连拖 8 次，窗口尺寸必须保持不变。

### 换成别的模型

1. 改 `scripts/fetch-model.mjs` 顶部的 `UPSTREAM` / `FILES`（如果要换模型来源）；
2. 改 `renderer/app.js` 里的 `MODEL_URL`；
3. 参数反应按新模型的 cdi3.json 调整 `animate()` 里那几个 `setNorm`。

### 许可与免责

- 代码：MIT，见 [LICENSE](LICENSE)。
- 第三方组件与模型的权利说明：见 [NOTICE](NOTICE)。
- 模型「刚的门」由第三方制作，角色形象权利归原作者/权利人；本项目不附带、不再分发该模型，只提供下载脚本。是否可用、可否公开分发由使用者自行确认。

---

## English

A Windows desktop pet built around the **刚的门 (Gang's Door)** Live2D model from [Xnmk029/L2D_library](https://github.com/Xnmk029/L2D_library): frameless and transparent, always on top, draggable, reacts to clicks — and **only the character's own pixels block the mouse**; everywhere else clicks fall through to whatever is underneath.

This repository ships **code only** — no model assets. On first run it downloads the model from the upstream repository and Cubism Core from Live2D's official CDN (see [Where the assets come from](#where-the-assets-come-from)).

### Features

- Transparent frameless window, `screen-saver` z-order, tray icon, persisted position / scale / pin state
- Drag with the left button, click for random reactions, native right-click menu, `Ctrl` + wheel to resize
- Eyes and head follow the cursor (`ParamAngleX/Y`, `ParamEyeBallX/Y`)
- Breathing, random blinking, occasional hop or squash
- Pixel-accurate click-through: per-drawable convex hulls decide whether the window should swallow the mouse
- Dragging into a screen edge clamps inside the work area instead of leaving the pet half off-screen

### Quick start

Windows 10/11 and Node.js 18+.

```bash
git clone https://github.com/<your-name>/gang-door-live2d-pet.git
cd gang-door-live2d-pet
npm install
```

Then double-click **`启动桌宠.cmd`** — the first launch fetches the model and Cubism Core (~3 MB) before showing the pet.

Or from a terminal:

```bash
npm start              # fetches missing assets, then launches
npm run fetch-model    # assets only
```

### Controls

| Input | Action |
| --- | --- |
| Drag (left button) | Move the pet; the position is remembered |
| Left click | Random reaction: tongue / sweat drop / hop / squash |
| Right click | Menu: expressions, hop, size, always-on-top, reset position, hide, quit |
| Ctrl + wheel over the pet | 80% / 100% / 125% / 150% |
| Tray icon | Click to show/hide, right click for the same menu |

### Where the assets come from

The model is third-party work, so shipping it here would mean redistributing someone else's art. Instead, `scripts/fetch-model.mjs`:

1. Downloads every runtime file of `刚的门` from `L2D_library`. The `.moc3` lives in Git LFS — it must come from `media.githubusercontent.com`, otherwise the raw URL returns a 131-byte pointer file.
2. Generates `刚的门.pet.model3.json`: the original settings plus two expression references (tongue / speechless) and the `EyeBlink` / `LipSync` parameter groups, which are empty upstream — without them the framework never blinks.
3. Downloads Cubism Core from `cubism.live2d.com`.

Cubism Core is proprietary, so it is not committed either. See [NOTICE](NOTICE) for licensing.

### Implementation notes

| Problem | Solution |
| --- | --- |
| Model is **moc3 v5** | Only Cubism Core 5 can parse it. The Cubism 4 framework bundled with pixi-live2d-display works together with Core 5; Core 4 fails with an unsupported version error |
| No motion files | Nothing to play, so every expression is parameter-driven: `Param10` tongue, `Param9` sweat drop, `Param3` vertical hop, `Param` squash; breathing uses the built-in CubismBreath |
| Click-through | Instead of a bounding box, convex hulls of each drawable are tested; only then `setIgnoreMouseEvents(false)`, otherwise `true + forward` so pointer moves still arrive |
| Window grows while dragging | At 150% scaling on Windows, `win.setPosition()` enlarges frameless transparent windows by 1–2 px per call. Switched to `setBounds()` with a pinned size; `--dragtest` is the regression test |
| `ELECTRON_RUN_AS_NODE=1` machines | `electron.exe` then runs as plain node; the launcher clears the variable |

### Self-test

```bash
node scripts/fetch-model.mjs --check   # are assets complete?
npm run capture                        # isolated userData, screenshot each state to shots/
npm run selftest                       # synthetic mouse events: click-through, click, drag
```

### Adapting another model

1. Edit `UPSTREAM` / `FILES` at the top of `scripts/fetch-model.mjs` if the source differs;
2. Point `MODEL_URL` in `renderer/app.js` at your model;
3. Re-map the `setNorm(...)` calls in `animate()` against your model's cdi3.json.

### License & disclaimer

- Code: MIT — see [LICENSE](LICENSE).
- Third-party components and the model: see [NOTICE](NOTICE).
- The 刚的门 model is third-party work; the character rights belong to its creators. This project does not bundle or redistribute it — it only provides a fetch script. Whether you may use or redistribute the model is your call.

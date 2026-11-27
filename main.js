'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, protocol, net, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = __dirname;
const IS_CAPTURE = process.argv.includes('--capture');
if (IS_CAPTURE) app.setPath('userData', path.join(ROOT, '.capture-userdata'));
const BASE_SIZE = 440;            // 100% 时的窗口边长（CSS 像素）
const SCALES = [0.8, 1.0, 1.25, 1.5];
const CONFIG_PATH = path.join(app.getPath('userData'), 'pet-config.json');

let win = null;
let tray = null;
let config = { x: null, y: null, scale: 1, alwaysOnTop: true };

protocol.registerSchemesAsPrivileged([
  { scheme: 'pet', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

function readConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    Object.assign(config, raw);
  } catch {}
}
function writeConfig() {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  } catch (e) { console.error('save config failed', e); }
}

const winSize = () => Math.round(BASE_SIZE * config.scale);

function isUsablePosition(x, y, size) {
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return x + size > a.x + 30 && x < a.x + a.width - 30 && y + size > a.y + 30 && y < a.y + a.height - 30;
  });
}

function defaultPosition(size) {
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - size - 48, y: a.y + a.height - size - 8 };
}

function createWindow() {
  const size = winSize();
  let pos = { x: config.x, y: config.y };
  if (pos.x == null || pos.y == null || !isUsablePosition(pos.x, pos.y, size)) pos = defaultPosition(size);

  win = new BrowserWindow({
    width: size,
    height: size,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: config.alwaysOnTop,
    show: false,
    title: '刚的门',
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.setMenu(null);
  win.setAlwaysOnTop(config.alwaysOnTop, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadURL('pet://app/renderer/index.html');

  win.webContents.on('console-message', (event) => {
    console.log('[renderer]', event.message, '(' + event.sourceId + ':' + event.lineNumber + ')');
  });
  win.webContents.on('render-process-gone', (_e, details) => console.error('renderer gone:', details.reason));
  win.webContents.on('did-fail-load', (_e, code, desc, url) => console.error('load failed', code, desc, url));

  win.once('ready-to-show', () => {
    win.showInactive();
    placeWindow(pos.x, pos.y);   // 创建时的 DPI 取整差异在这里抹平
    if (IS_CAPTURE) runCapture();
    if (process.argv.includes('--selftest')) runSelfTest();
    if (process.argv.includes('--dragtest')) runDragTest();
  });
  win.on('moved', () => {
    if (!win) return;
    const [x, y] = win.getPosition();
    config.x = x; config.y = y;
    if (!win.isDestroyed()) win.webContents.send('pet:moved', x, y);
  });
  win.on('close', () => {
    if (win) { const [x, y] = win.getPosition(); config.x = x; config.y = y; }
    writeConfig();
  });
  win.on('closed', () => { win = null; });
}

async function runCapture() {
  const dir = path.join(ROOT, 'shots');
  fs.mkdirSync(dir, { recursive: true });
  const shot = async (name) => {
    const image = await win.capturePage();
    fs.writeFileSync(path.join(dir, name + '.png'), image.toPNG());
    console.log('shot', name, JSON.stringify(image.getSize()));
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await wait(3500);
    await shot('idle');
    win.webContents.send('pet:action', 'tongue');
    await wait(550);
    await shot('tongue');
    win.webContents.send('pet:action', 'sweat');
    await wait(900);
    await shot('sweat');
    win.webContents.send('pet:action', 'bounce');
    await wait(140);
    await shot('bounce');
    await wait(1200);
    const probe = await win.webContents.executeJavaScript('window.__debug ? window.__debug() : null');
    console.log('probe', JSON.stringify(probe));
  } catch (e) {
    console.error('capture failed', e);
  }
  app.quit();
}

async function windowFromPoint(x, y) {
  const { execFileSync } = require('node:child_process');
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'windowfrompoint.ps1'), String(Math.round(x)), String(Math.round(y))], { encoding: 'utf8' });
    return out.trim();
  } catch (e) { return 'ERR ' + e.message; }
}

async function runSelfTest() {
  const log = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const dbg = () => win.webContents.executeJavaScript('window.__debug()');
  const push = (k, v) => { log.push([k, v]); console.log('TEST', k, JSON.stringify(v)); };
  const send = (type, x, y, extra) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',
    Object.assign({ type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: 0 }, extra || {}));

  try {
    win.webContents.debugger.attach('1.3');
    await wait(3000);
    const dsf = screen.getPrimaryDisplay().scaleFactor;
    const [wx, wy] = win.getPosition();
    const [ww, wh] = win.getSize();
    const center = { x: ww / 2, y: wh / 2 };
    const corner = { x: 4, y: 4 };
    push('start', { win: [wx, wy, ww, wh], dsf, center, state: await dbg() });
    push('wfp-corner-before', await windowFromPoint(wx + 4 * dsf, wy + 4 * dsf));
    push('wfp-center-before', await windowFromPoint(wx + center.x * dsf, wy + center.y * dsf));

    await send('mouseMoved', corner.x, corner.y, { button: 'none', buttons: 0 });
    await wait(400);
    push('corner-hover', { state: await dbg(), pointer: await win.webContents.executeJavaScript('window.__lastPointer') });

    await send('mouseMoved', center.x, center.y, { button: 'none', buttons: 0 });
    await wait(400);
    push('center-hover', { state: await dbg(), pointer: await win.webContents.executeJavaScript('window.__lastPointer') });
    push('wfp-center-after', await windowFromPoint(wx + center.x * dsf, wy + center.y * dsf));

    const before = await dbg();
    await send('mousePressed', center.x, center.y);
    await wait(80);
    await send('mouseReleased', center.x, center.y);
    await wait(160);
    const afterClick = await dbg();
    push('click-reaction', { before: before.params, after: afterClick.params, last: afterClick.lastReaction, count: afterClick.reactionCount });

    const posBefore = win.getPosition();
    await send('mousePressed', center.x, center.y);
    await wait(60);
    await send('mouseMoved', center.x - 30, center.y - 20, { buttons: 1 });
    await wait(60);
    await send('mouseMoved', center.x - 90, center.y - 60, { buttons: 1 });
    await wait(120);
    await send('mouseReleased', center.x - 90, center.y - 60);
    await wait(400);
    push('drag', { posBefore: posBefore, posAfter: win.getPosition(), state: await dbg() });
  } catch (e) {
    push('error', String(e && e.stack || e));
  }
  console.log('SELFTEST ' + JSON.stringify(log));
  app.quit();
}

async function runDragTest() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const send = (type, x, y, extra) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',
    Object.assign({ type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: 0 }, extra || {}));
  const info = async (tag) => {
    const [w, h] = win.getSize();
    const [cw, ch] = win.getContentSize();
    const vb = await win.webContents.executeJavaScript('[window.innerWidth, window.innerHeight, devicePixelRatio]');
    console.log('DRAG', tag, JSON.stringify({ size: [w, h], content: [cw, ch], viewport: vb, pos: win.getPosition() }));
  };
  try {
    win.webContents.debugger.attach('1.3');
    await wait(3000);
    await info('initial');
    const [ww, wh] = win.getSize();
    const cx = ww / 2, cy = wh / 2;
    for (let i = 0; i < 8; i++) {
      await send('mousePressed', cx, cy);
      await wait(50);
      await send('mouseMoved', cx, cy - 30, { buttons: 1 });
      await wait(60);
      await send('mouseMoved', cx, cy - 60, { buttons: 1 });
      await wait(60);
      await send('mouseReleased', cx, cy - 60);
      await wait(250);
      await info('after-drag-' + i);
    }
  } catch (e) {
    console.log('DRAG-ERR', String(e && e.stack || e));
  }
  app.quit();
}

function send(action) {
  if (win && !win.isDestroyed()) win.webContents.send('pet:action', action);
}

function buildMenu() {
  const scaleItems = SCALES.map((s) => ({
    label: Math.round(s * 100) + '%',
    type: 'radio',
    checked: Math.abs(config.scale - s) < 0.001,
    click: () => { config.scale = s; applyScale(); },
  }));

  return Menu.buildFromTemplate([
    { label: '刚的门', enabled: false },
    { type: 'separator' },
    { label: '吐舌', click: () => send('tongue') },
    { label: '无语（水滴）', click: () => send('sweat') },
    { label: '跳一下', click: () => send('bounce') },
    { type: 'separator' },
    {
      label: '大小',
      submenu: scaleItems,
    },
    {
      label: '窗口置顶',
      type: 'checkbox',
      checked: config.alwaysOnTop,
      click: (item) => { config.alwaysOnTop = item.checked; if (win) win.setAlwaysOnTop(item.checked, 'screen-saver'); writeConfig(); },
    },
    { label: '回到右下角', click: () => centerPet() },
    { type: 'separator' },
    { label: '隐藏（托盘图标可恢复）', click: () => win && win.hide() },
    { label: '退出', click: () => app.quit() },
  ]);
}

function centerPet() {
  if (!win) return;
  const size = winSize();
  const p = defaultPosition(size);
  placeWindow(p.x, p.y);
  config.x = p.x; config.y = p.y;
  writeConfig();
}

function applyScale() {
  if (!win) return;
  const size = winSize();
  const [x, y] = win.getPosition();
  const [ow] = win.getSize();
  const nx = Math.round(x + (ow - size) / 2);
  const ny = Math.round(y + (ow - size));
  win.setBounds({ x: nx, y: ny, width: size, height: size });
  config.x = nx; config.y = ny;
  writeConfig();
  win.webContents.send('pet:resize');
}

function trayIcon() {
  const p = path.join(ROOT, 'assets', '刚的门', 'thumbnail.png');
  const img = nativeImage.createFromPath(p);
  if (img.isEmpty()) return nativeImage.createEmpty();
  return img.resize({ width: 32, height: 32, quality: 'best' });
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('刚的门 · 桌宠');
  tray.setContextMenu(buildMenu());
  tray.on('click', () => {
    if (!win) return;
    if (win.isVisible()) win.hide(); else { win.showInactive(); }
  });
}

function registerProtocol() {
  protocol.handle('pet', (request) => {
    const u = new URL(request.url);
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '') rel = '/renderer/index.html';
    const filePath = path.join(ROOT, path.normalize(rel).replace(/^([/\\])+/, ''));
    if (!filePath.startsWith(ROOT)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(filePath).toString());
  });
}

ipcMain.handle('pet:get-state', () => {
  if (!win) return null;
  const [x, y] = win.getPosition();
  const [w] = win.getSize();
  return { x, y, w, scale: config.scale, alwaysOnTop: config.alwaysOnTop };
});

// Windows + 150% 缩放下，setPosition() 会让无边框透明窗口每次涨 1px；
// 统一改用 setBounds 并且每次都把宽高钉死成当前比例，窗口才不会越拖越大。
function placeWindow(x, y) {
  if (!win || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const size = winSize();
  const d = screen.getDisplayNearestPoint({ x: Math.round(x + size / 2), y: Math.round(y + size / 2) });
  const a = d.workArea;
  const nx = Math.round(Math.min(Math.max(x, a.x), Math.max(a.x, a.x + a.width - size)));
  const ny = Math.round(Math.min(Math.max(y, a.y), Math.max(a.y, a.y + a.height - size)));
  win.setBounds({ x: nx, y: ny, width: size, height: size });
}

ipcMain.on('pet:move', (_e, x, y) => {
  placeWindow(x, y);
});

ipcMain.on('pet:settle', () => {
  if (!win) return;
  const [x, y] = win.getPosition();
  config.x = x; config.y = y;
  writeConfig();
});

ipcMain.on('pet:ignore', (_e, ignore) => {
  if (!win) return;
  win.setIgnoreMouseEvents(!!ignore, { forward: true });
});

ipcMain.on('pet:menu', () => {
  if (!win) return;
  buildMenu().popup({ window: win });
});

ipcMain.on('pet:hide', () => win && win.hide());
ipcMain.on('pet:quit', () => app.quit());
ipcMain.handle('pet:set-scale', (_e, s) => { config.scale = s; applyScale(); return winSize(); });

// 第三方资源都不入库，缺任何一个都提示先去跑 scripts/fetch-model.mjs
const REQUIRED_FILES = [
  [path.join(ROOT, 'assets', '刚的门', '刚的门.pet.model3.json'), 64],
  [path.join(ROOT, 'assets', '刚的门', '刚的门.moc3'), 100000],
  [path.join(ROOT, 'assets', '刚的门', '刚的门.2048', 'texture_00.png'), 10000],
  [path.join(ROOT, 'vendor', 'live2dcubismcore.min.js'), 150000],
];

function missingModelFiles() {
  return REQUIRED_FILES
    .filter(([abs, min]) => {
      try { return fs.statSync(abs).size < min; } catch { return true; }
    })
    .map(([abs]) => path.relative(ROOT, abs));
}

function ensureModelOrExplain() {
  const missing = missingModelFiles();
  if (!missing.length) return true;

  const script = path.join(ROOT, 'scripts', 'fetch-model.mjs');
  const choice = dialog.showMessageBoxSync({
    type: 'warning',
    title: '还缺模型文件',
    message: '这个仓库不附带第三方模型，需要先从上游仓库下载「刚的门」。',
    detail: '缺少：' + missing.join('、') + '\n\n点「自动下载」会打开一个终端运行 scripts/fetch-model.mjs，下载完成后重新打开桌宠即可。',
    buttons: ['自动下载', '退出'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });

  if (choice === 0 && fs.existsSync(script)) {
    const child = require('node:child_process').spawn('cmd.exe', ['/c', 'start', '""', 'node', script], {
      detached: true,
      stdio: 'ignore',
      cwd: ROOT,
    });
    child.unref();
    setTimeout(() => app.quit(), 800);
  }
  return false;
}

if (!IS_CAPTURE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    readConfig();
    if (!IS_CAPTURE && !ensureModelOrExplain()) return;
    registerProtocol();
    createWindow();
    createTray();
  });
}

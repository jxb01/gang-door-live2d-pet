'use strict';

// 刚的门 · Live2D 桌宠渲染进程
// 依赖：Live2DCubismCore（Cubism 5） + PIXI + pixi-live2d-display(cubism4)

const MODEL_URL = 'pet://app/assets/' + encodeURIComponent('刚的门') + '/' + encodeURIComponent('刚的门.pet.model3.json');

const state = {
  ready: false,
  hover: false,
  dragging: false,
  winX: 0,
  winY: 0,
  scale: 1,
  reaction: {
    tongue: 0, tongueTarget: 0,
    sweat: 0, sweatTarget: 0,
    bounce: 0, bounceTarget: 0,
    squash: 0, squashTarget: 0,
  },
  params: {},
  timers: new Set(),
  mask: null,
  maskAt: 0,
  lastHitSample: 0,
};

let app = null;
let model = null;
let core = null;
let canvas = null;

const later = (fn, ms) => {
  const t = setTimeout(() => { state.timers.delete(t); if (state.ready) fn(); }, ms);
  state.timers.add(t);
  return t;
};

function param(id) {
  if (state.params[id] !== undefined) return state.params[id];
  const i = core.getParameterIndex(id);
  if (i < 0) { state.params[id] = null; return null; }
  const p = {
    index: i,
    min: core.getParameterMinimumValue(i),
    max: core.getParameterMaximumValue(i),
    def: core.getParameterDefaultValue(i),
  };
  state.params[id] = p;
  return p;
}

function setNorm(id, t) {
  const p = param(id);
  if (!p) return;
  core.setParameterValueById(id, p.def + t * (p.max - p.def));
}

// ---------------------------------------------------------------- 渲染初始化

async function boot() {
  app = new PIXI.Application({
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundAlpha: 0,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    powerPreference: 'high-performance',
  });
  canvas = app.view;
  document.body.appendChild(canvas);

  model = await PIXI.live2d.Live2DModel.from(MODEL_URL, { autoInteract: false, autoUpdate: true });
  core = model.internalModel.coreModel;
  app.stage.addChild(model);
  fit();

  console.log('model loaded', {
    size: [model.internalModel.width, model.internalModel.height],
    expressions: model.internalModel.settings.expressions,
  });

  model.internalModel.on('beforeModelUpdate', animate);
  state.ready = true;
  bindInput();
  scheduleIdle();
}

function viewSize() {
  return { w: window.innerWidth, h: window.innerHeight };
}

function fit() {
  if (!model) return;
  const { w, h } = viewSize();
  const a = artBounds();
  const s = Math.min((w * 0.94) / Math.max(1, a.w), (h * 0.94) / Math.max(1, a.h));
  model.anchor.set(0.5, 0.5);
  model.scale.set(s);
  const cw = model.internalModel.width || 1024;
  const ch = model.internalModel.height || 1024;
  const cx = (a.minX + a.maxX) / 2;
  const cy = (a.minY + a.maxY) / 2;
  model.position.set(w / 2 - (cx - cw / 2) * s, h / 2 - (cy - ch / 2) * s);
  hitShapes = null;
}

// ---------------------------------------------------------------- 参数动画

function animate() {
  const r = state.reaction;
  const k = 0.18;
  r.tongue += (r.tongueTarget - r.tongue) * k;
  r.sweat += (r.sweatTarget - r.sweat) * k;
  r.bounce += (r.bounceTarget - r.bounce) * 0.28;
  r.squash += (r.squashTarget - r.squash) * k;

  setNorm('Param10', r.tongue);                       // 吐舌
  setNorm('Param9', r.sweat);                         // 水滴开关（无语）
  setNorm('Param3', -r.bounce * 0.35);                // 全体 y：向上跳
  setNorm('Param', r.squash * 0.6);                   // 收缩
  setNorm('ParamMouthOpenY', Math.max(0, r.tongue * 0.5));

  // 被摸的时候微微歪头
  if (state.hover && !state.dragging) {
    core.addParameterValueById('ParamBodyAngleZ', Math.sin(performance.now() / 900) * 2);
  }
}

function setReaction(kind) {
  state.lastReaction = kind;
  state.reactionCount = (state.reactionCount || 0) + 1;
  const r = state.reaction;
  if (kind === 'tongue') {
    r.tongueTarget = 1; r.squashTarget = 0.35;
    later(() => { r.tongueTarget = 0; r.squashTarget = 0; }, 1100);
  } else if (kind === 'sweat') {
    r.sweatTarget = 1; r.squashTarget = 0.2;
    later(() => { r.sweatTarget = 0; r.squashTarget = 0; }, 2200);
  } else if (kind === 'bounce') {
    r.bounceTarget = 1;
    later(() => { r.bounceTarget = 0; }, 160);
    later(() => { r.bounceTarget = 0.45; }, 320);
    later(() => { r.bounceTarget = 0; }, 470);
  } else if (kind === 'squash') {
    r.squashTarget = 0.8;
    later(() => { r.squashTarget = 0; }, 220);
  }
}

function reactRandom() {
  const pool = ['tongue', 'sweat', 'bounce', 'squash', 'bounce'];
  setReaction(pool[Math.floor(Math.random() * pool.length)]);
}

// 隔一段时间自己动一下，避免像图片
function scheduleIdle() {
  if (!state.ready) return;
  const delay = 9000 + Math.random() * 14000;
  later(() => {
    if (!state.dragging) {
      setReaction(Math.random() < 0.5 ? 'bounce' : 'squash');
    }
    scheduleIdle();
  }, delay);
}


// ---------------------------------------------------------------- 命中测试（几何）
// 用每个 drawable 的顶点求凸包，比整张位图读回更准也更快。

function convexHull(points) {
  const pts = points.slice().sort((a, b) => (a.x - b.x) || (a.y - b.y));
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

function pointInPoly(pt, poly) {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if ((yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function buildHitShapes() {
  const shapes = [];
  const ids = model.internalModel.getDrawableIDs();
  for (const id of ids) {
    const v = model.internalModel.getDrawableVertices(id);
    if (!v || v.length < 8) continue;
    const pts = [];
    for (let k = 0; k + 1 < v.length; k += 2) {
      const g = model.toGlobal(new PIXI.Point(v[k], v[k + 1]));
      pts.push(g);
    }
    const hull = convexHull(pts);
    if (hull.length < 3) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of hull) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    shapes.push({ hull, minX, minY, maxX, maxY });
  }
  return shapes;
}

let hitShapes = null;
let hitShapesAt = 0;

function hitShapesFor() {
  const now = performance.now();
  if (!hitShapes || now - hitShapesAt > 250) {
    hitShapes = buildHitShapes();
    hitShapesAt = now;
  }
  return hitShapes;
}

function artBounds() {
  // 模型自身画布坐标（0..1024）里实际图形占用的范围
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const id of model.internalModel.getDrawableIDs()) {
    const v = model.internalModel.getDrawableVertices(id);
    if (!v) continue;
    for (let k = 0; k + 1 < v.length; k += 2) {
      if (v[k] < minX) minX = v[k];
      if (v[k] > maxX) maxX = v[k];
      if (v[k + 1] < minY) minY = v[k + 1];
      if (v[k + 1] > maxY) maxY = v[k + 1];
    }
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

// ---------------------------------------------------------------- 命中测试（点击穿透）

function hitTest(x, y) {
  if (!model) return false;
  for (const s of hitShapesFor()) {
    if (x < s.minX - 2 || x > s.maxX + 2 || y < s.minY - 2 || y > s.maxY + 2) continue;
    if (pointInPoly({ x, y }, s.hull)) return true;
  }
  return false;
}

function setIgnoring(ignore) {
  if (state.ignoring === ignore) return;
  state.ignoring = ignore;
  window.pet.setIgnoreMouse(ignore);
}
state.ignoring = true;

// ---------------------------------------------------------------- 输入

let drag = null;

function bindInput() {
  window.addEventListener('pointermove', (e) => {
    if (!state.ready) return;
    window.__lastPointer = { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY };
    if (drag) {
      const sx = Number.isFinite(e.screenX) ? e.screenX : drag.sx;
      const sy = Number.isFinite(e.screenY) ? e.screenY : drag.sy;
      const dx = sx - drag.sx;
      const dy = sy - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        setReaction('squash');
      }
      if (drag.moved) window.pet.moveWindow(drag.wx + dx, drag.wy + dy);
      return;
    }
    const over = hitTest(e.clientX, e.clientY);
    if (over !== state.hover) {
      state.hover = over;
    }
    setIgnoring(!over);
    if (over) {
      model.focus(e.clientX, e.clientY);
      canvas.style.cursor = 'grab';
    } else {
      canvas.style.cursor = 'default';
      model.internalModel.focusController.focus(0, 0);
    }
  });

  window.addEventListener('pointerdown', (e) => {
    if (!state.ready || e.button !== 0) return;
    if (!hitTest(e.clientX, e.clientY)) return;
    drag = {
      sx: e.screenX, sy: e.screenY,
      wx: state.winX, wy: state.winY,
      moved: false,
      started: performance.now(),
    };
    canvas.style.cursor = 'grabbing';
    canvas.setPointerCapture?.(e.pointerId);
    window.pet.setIgnoreMouse(false);
  });

  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const wasClick = !drag.moved && performance.now() - drag.started < 450;
    drag = null;
    canvas.style.cursor = 'grab';
    window.pet.settle();
    if (wasClick) reactRandom();
  });

  window.addEventListener('pointerleave', () => {
    if (drag) return;
    state.hover = false;
    setIgnoring(true);
  });

  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (hitTest(e.clientX, e.clientY)) window.pet.showMenu();
  });

  window.addEventListener('resize', () => {
    if (!app) return;
    app.renderer.resize(window.innerWidth, window.innerHeight);
    fit();
    state.maskAt = 0;
  });

  window.pet.onMoved((x, y) => { state.winX = x; state.winY = y; });

  window.pet.onResize(() => {
    app.renderer.resize(window.innerWidth, window.innerHeight);
    fit();
    state.maskAt = 0;
  });

  let wheelAt = 0;
  window.addEventListener('wheel', (e) => {
    if (!state.ready || !e.ctrlKey || !hitTest(e.clientX, e.clientY)) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 500) return;
    wheelAt = now;
    const steps = [0.8, 1.0, 1.25, 1.5];
    let i = steps.findIndex((s) => Math.abs(s - state.scale) < 0.01);
    if (i < 0) i = 1;
    const next = steps[Math.min(steps.length - 1, Math.max(0, i + (e.deltaY > 0 ? -1 : 1)))];
    if (next !== state.scale) {
      state.scale = next;
      window.pet.setScale(next);
    }
  }, { passive: false });

  window.pet.onAction((action) => {
    if (action === 'tongue') setReaction('tongue');
    else if (action === 'sweat') setReaction('sweat');
    else if (action === 'bounce') setReaction('bounce');
  });

  window.pet.getState().then((s) => {
    if (s) { state.winX = s.x; state.winY = s.y; state.scale = s.scale; }
  });
}

window.__debug = () => {
  if (!model) return null;
  const b = model.getBounds();
  const shapes = hitShapesFor();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const sh of shapes) { minX = Math.min(minX, sh.minX); minY = Math.min(minY, sh.minY); maxX = Math.max(maxX, sh.maxX); maxY = Math.max(maxY, sh.maxY); }
  const pts = [
    [b.x + b.width / 2, b.y + b.height / 2],
    [b.x + 3, b.y + 3],
    [b.x + b.width - 3, b.y + b.height - 3],
    [b.x + b.width / 2, b.y + 2],
  ];
  return {
    view: [window.innerWidth, window.innerHeight],
    res: app.renderer.resolution,
    model: { w: model.internalModel.width, h: model.internalModel.height, scale: Number(model.scale.x.toFixed(4)) },
    art: (() => { const a = artBounds(); return { x: Math.round(a.minX), y: Math.round(a.minY), w: Math.round(a.w), h: Math.round(a.h) }; })(),
    bounds: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) },
    shapes: shapes.length,
    shapesBBox: [Math.round(minX), Math.round(minY), Math.round(maxX), Math.round(maxY)],
    hits: pts.map((p) => hitTest(p[0], p[1])),
    centerHit: hitTest(window.innerWidth / 2, window.innerHeight / 2),
    hover: state.hover,
    ignoring: state.ignoring,
    lastReaction: state.lastReaction || null,
    reactionCount: state.reactionCount || 0,
    winPos: [state.winX, state.winY],
    params: ['Param10', 'Param9', 'Param3', 'Param'].map((id) => {
      const p = param(id);
      return { id, value: p ? Number(core.getParameterValueById(id).toFixed(3)) : null };
    }),
  };
};

boot().catch((e) => {
  console.error('boot failed', e && e.message, e && e.stack);
});

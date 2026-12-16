import { loadAssets, buildCard, processImage, cardSize, cutBox } from './builder.js';
import {
  loadToken,
  saveToken,
  clearToken,
  loadHistory,
  addHistory,
  newId,
  publishCard,
  waitForPages,
  OWNER,
  REPO,
} from './publish.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const DEBOUNCE = 420;

const els = {
  status: $('.status'),
  statusText: $('#statusText'),
  stage: $('#stage'),
  stageEmpty: $('#stageEmpty'),
  preview: $('#preview'),
  downloadBtn: $('#downloadBtn'),
  tryBtn: $('#tryBtn'),
  shareBtn: $('#shareBtn'),
  shareDialog: $('#shareDialog'),
  shareFile: $('#shareFile'),
  shareFileNote: $('#shareFileNote'),
  shareCopy: $('#shareCopy'),
  shareClose: $('#shareClose'),
  shareSize: $('#shareSize'),
  sharePublish: $('#sharePublish'),
  publishPanel: $('#publishPanel'),
  publishSetup: $('#publishSetup'),
  publishToken: $('#publishToken'),
  publishSave: $('#publishSave'),
  publishBusy: $('#publishBusy'),
  publishProgress: $('#publishProgress'),
  publishDone: $('#publishDone'),
  publishLink: $('#publishLink'),
  publishCopy: $('#publishCopy'),
  publishOpen: $('#publishOpen'),
  publishNote: $('#publishNote'),
  publishAgain: $('#publishAgain'),
  publishError: $('#publishError'),
  publishErrorText: $('#publishErrorText'),
  publishRetry: $('#publishRetry'),
  publishReset: $('#publishReset'),
  publishManage: $('#publishManage'),
  publishForget: $('#publishForget'),
  shareHistory: $('#shareHistory'),
  shareHistoryList: $('#shareHistoryList'),
  toast: $('#toast'),
  drop: $('#drop'),
  file: $('#file'),
  photoMeta: $('#photoMeta'),
  photoThumb: $('#photoThumb'),
  photoName: $('#photoName'),
  photoSpec: $('#photoSpec'),
  changePhoto: $('#changePhoto'),
  sampleBtn: $('#sampleBtn'),
  message: $('#message'),
  messageHint: $('#messageHint'),
  sign1: $('#sign1'),
  sign2: $('#sign2'),
  heading: $('#heading'),
  subheading: $('#subheading'),
  name: $('#name'),
  alt: $('#alt'),
  finishGrid: $('#finishGrid'),
  foilColourField: $('#foilColourField'),
  foilColourLegend: $('#foilColourLegend'),
  foilColourHint: $('#foilColourHint'),
  foilOnField: $('#foilOnField'),
  foilOn: $('#foilOn'),
  pickRow: $('#pickRow'),
  pickHex: $('#pickHex'),
  pickNote: $('#pickNote'),
  pickCanvas: $('#pickCanvas'),
  borderRow: $('#borderRow'),
  border: $('#border'),
  paperCustom: $('#paperCustom'),
};

const MESSAGE_HINT =
  '换行会保留。一张卡大约能舒服地写下 60 个英文单词或 8 行左右的短句；中文每行建议不超过 8 个字。';

const state = {
  assets: null,
  photo: null, // { dataUrl, w, h, name }
  finish: 'foil',
  foilColour: 'gold',
  foilOn: 'details',
  foilPick: null, // [r, g, b]
  pickTouched: false,
  border: true,
  paper: 'cream',
  shape: 'portrait',
  effects: { snow: false, hearts: false, fireflies: false, shootingStars: false, sparkle: true },
  crop: null, // 按卡片形状裁好的 canvas（取色用）
  altTouched: false, // 用户手动改过图片描述后，就不再自动替换
  built: null, // { html, config }
};

const PRESETS = {
  birthday: {
    finish: 'foil', foilColour: 'gold', foilOn: 'details', paper: 'cream', shape: 'portrait',
    effects: { snow: false, hearts: true, fireflies: false, shootingStars: false, sparkle: true },
  },
  christmas: {
    finish: 'foil', foilColour: 'silver', foilOn: 'details', paper: 'white', shape: 'portrait',
    effects: { snow: true, hearts: false, fireflies: false, shootingStars: false, sparkle: true },
  },
  thanks: {
    finish: 'foil', foilColour: 'gold', foilOn: 'details', paper: 'cream', shape: 'square',
    effects: { snow: false, hearts: false, fireflies: false, shootingStars: false, sparkle: true },
  },
  valentine: {
    finish: 'foil', foilColour: 'rose', foilOn: 'details', paper: 'blush', shape: 'portrait',
    effects: { snow: false, hearts: true, fireflies: false, shootingStars: false, sparkle: true },
  },
};

let buildTimer = 0;

/* ─────────────────────────────── 状态提示 ─────────────────────────────── */

function setStatus(text, kind = '') {
  els.statusText.textContent = text;
  els.status.dataset.state = kind;
}

/* ─────────────────────────────── 照片处理 ─────────────────────────────── */

async function setPhoto(blob, name) {
  setStatus('正在处理照片…', 'busy');
  try {
    const img = await processImage(blob);
    state.photo = { ...img, name };
    state.pickTouched = false;
    state.foilPick = null;
    state.crop = null;
    rebuildCrop();
    updatePhotoUI();
    scheduleBuild(0);
  } catch (err) {
    console.error(err);
    setStatus('这张图片读不出来，换一张 JPG / PNG / WebP 试试', 'error');
  }
}

async function useSample() {
  setStatus('正在载入示例图…', 'busy');
  try {
    const res = await fetch('assets/sample.svg');
    if (!res.ok) throw new Error('sample missing');
    await setPhoto(await res.blob(), '示例插画 · 月夜山丘');
  } catch (err) {
    console.error(err);
    setStatus('示例图加载失败', 'error');
  }
}

function updatePhotoUI() {
  const p = state.photo;
  if (!p) {
    els.drop.hidden = false;
    els.photoMeta.hidden = true;
    return;
  }
  els.drop.hidden = true;
  els.photoMeta.hidden = false;
  els.photoThumb.src = p.dataUrl;
  els.photoName.textContent = p.name || '已选照片';
  const [cw, ch] = cardSize(p.w, p.h, state.shape);
  els.photoSpec.textContent = `原图 ${p.w}×${p.h} → 卡片 ${cw}×${ch} 像素`;
  // 图片描述没被手动改过时，按文件名给一句默认的读屏文字
  if (!state.altTouched) {
    const base = (p.name || '').replace(/\.[a-z0-9]{2,5}$/i, '').trim();
    els.alt.value = base ? `贺卡封面照片：${base}` : '';
  }
}

/* ─────────────────────────────── 取色与裁切 ───────────────────────────── */

function rebuildCrop() {
  if (!state.photo) {
    state.crop = null;
    return;
  }
  const { w, h, dataUrl } = state.photo;
  const [cw, ch] = cardSize(w, h, state.shape);
  const [bx, by, bw, bh] = cutBox(w, h, state.shape);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, bx, by, bw, bh, 0, 0, cw, ch);
    state.crop = c;
    if (!state.pickTouched || !state.foilPick) state.foilPick = autoPick(c);
    drawPickCanvas();
    updatePickUI();
    if (state.finish === 'foil' && state.foilOn === 'colour') scheduleBuild(0);
  };
  img.src = dataUrl;
}

/** 自动挑一个「最像图案主体」的颜色：出现得多、又比较有彩度的色块。 */
function autoPick(src) {
  const small = document.createElement('canvas');
  small.width = 64;
  small.height = 64;
  const g = small.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
    const lum = r * 0.299 + gg * 0.587 + b * 0.114;
    if (lum > 238 || lum < 18) continue; // 纸白或死黑
    const sat = max ? (max - min) / max : 0;
    const key = ((r >> 5) << 10) | ((gg >> 5) << 5) | (b >> 5);
    let v = buckets.get(key);
    if (!v) buckets.set(key, (v = { n: 0, r: 0, g: 0, b: 0, colorful: 0 }));
    v.n++;
    v.r += r;
    v.g += gg;
    v.b += b;
    if (sat > 0.22 && lum > 45 && lum < 232) v.colorful++;
  }
  let best = null, bestScore = -1;
  for (const v of buckets.values()) {
    const score = v.n * (v.colorful / v.n + 0.15);
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  if (!best) return [214, 170, 92];
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawPickCanvas() {
  const c = els.pickCanvas;
  if (!state.crop) return;
  const gw = 240;
  const gh = Math.max(1, Math.round((gw * state.crop.height) / state.crop.width));
  if (c.width !== gw || c.height !== gh) {
    c.width = gw;
    c.height = gh;
  }
  const g = c.getContext('2d');
  g.clearRect(0, 0, gw, gh);
  g.imageSmoothingQuality = 'high';
  g.drawImage(state.crop, 0, 0, gw, gh);
}

function updatePickUI() {
  if (!state.foilPick) return;
  const hex = rgbToHex(state.foilPick);
  els.pickHex.value = hex;
  els.pickNote.textContent = state.pickTouched
    ? `已取色 ${hex} · rgb(${state.foilPick.join(', ')})，可在小图上重新点选`
    : `已自动取色 ${hex}，也可以在下面小图上点一下换成别的颜色`;
}

function sampleCropAt(cx, cy) {
  if (!state.crop) return null;
  const g = state.crop.getContext('2d', { willReadFrequently: true });
  const x = Math.min(state.crop.width - 1, Math.max(0, Math.round(cx)));
  const y = Math.min(state.crop.height - 1, Math.max(0, Math.round(cy)));
  const d = g.getImageData(Math.max(0, x - 1), Math.max(0, y - 1), Math.min(3, state.crop.width - x + 1), Math.min(3, state.crop.height - y + 1)).data;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
  }
  if (!n) return null;
  return [Math.round(r / n), Math.round(gg / n), Math.round(b / n)];
}

els.pickCanvas.addEventListener('click', (ev) => {
  if (!state.crop) return;
  const rect = els.pickCanvas.getBoundingClientRect();
  const u = (ev.clientX - rect.left) / rect.width;
  const v = (ev.clientY - rect.top) / rect.height;
  const rgb = sampleCropAt(u * state.crop.width, v * state.crop.height);
  if (!rgb) return;
  state.foilPick = rgb;
  state.pickTouched = true;
  updatePickUI();
  scheduleBuild(0);
});

els.pickHex.addEventListener('input', () => {
  const rgb = hexToRgb(els.pickHex.value);
  if (!rgb) return;
  state.foilPick = rgb;
  state.pickTouched = true;
  els.pickNote.textContent = `已取色 ${els.pickHex.value} · rgb(${rgb.join(', ')})，可在小图上重新点选`;
  scheduleBuild(DEBOUNCE);
});

/* ─────────────────────────────── 生成配置 ─────────────────────────────── */

function makeConfig() {
  const p = state.photo;
  const heading = els.heading.value.trim();
  const subheading = els.subheading.value.trim();
  const card = {
    image: p ? p.dataUrl : '',
    alt: els.alt.value.trim() || `贺卡封面照片${p && p.name ? '：' + p.name.replace(/\.[a-z0-9]{2,5}$/i, '') : ''}`,
    name: els.name.value.trim() || (heading || 'A Card for You'),
    shape: state.shape,
    finish: state.finish,
    paper: state.paper,
    message: els.message.value.replace(/\r\n?/g, '\n'),
  };

  if (state.finish === 'foil') {
    const foil = { colour: state.foilColour, on: state.foilOn };
    if (state.foilOn === 'colour') foil.pick = state.foilPick || [214, 170, 92];
    card.foil = foil;
  } else if (state.finish === 'print' && state.border) {
    card.foil = { colour: state.foilColour, border: true };
  }

  const sign = [els.sign1.value.trim(), els.sign2.value.trim()].filter(Boolean);
  if (sign.length) card.signature = sign;

  const effects = {};
  for (const [k, on] of Object.entries(state.effects)) if (on) effects[k] = true;
  if (Object.keys(effects).length) card.effects = effects;

  const page = {};
  if (heading) page.heading = heading;
  if (subheading) page.subheading = subheading;
  page.hintText = '点一下卡片打开 · 左右拖动可以翻到背面';

  const title = heading || card.name;
  return {
    title,
    description: `${title} · 一张可以翻开、会发光的互动贺卡。`,
    lang: 'zh',
    page,
    cards: [card],
  };
}

/* ─────────────────────────────── 构建与预览 ───────────────────────────── */

function scheduleBuild(delay = DEBOUNCE) {
  window.clearTimeout(buildTimer);
  buildTimer = window.setTimeout(() => buildNow(), delay);
}

function buildNow() {
  updateMessageHint();
  if (!state.assets) {
    if (!state.assetsError) setStatus('正在准备字体和渲染器…', 'busy');
    return;
  }
  if (!state.photo) {
    setStatus('等待照片…', '');
    return;
  }
  let html;
  try {
    const config = makeConfig();
    html = buildCard(config, state.assets);
    state.built = { html, config };
  } catch (err) {
    console.error(err);
    setStatus('生成失败：' + (err && err.message ? err.message : err), 'error');
    return;
  }
  els.stageEmpty.hidden = true;
  els.preview.hidden = false;
  // ?nopreview 仅供自动化测试时跳过 WebGL 预览，正常访问始终渲染预览
  if (!new URLSearchParams(location.search).has('nopreview')) els.preview.srcdoc = html;
  els.downloadBtn.disabled = false;
  els.tryBtn.disabled = false;
  els.shareBtn.disabled = false;
  const mb = (new Blob([html]).size / 1048576).toFixed(2);
  setStatus(`预览已是最新 · ${mb} MB`, 'ready');
}

function updateMessageHint() {
  const empty = !els.message.value.trim();
  els.messageHint.classList.toggle('warn', empty);
  els.messageHint.textContent = empty
    ? '还没写祝福语——翻开卡片后，内页会是空白的。'
    : MESSAGE_HINT;
}

/* ─────────────────────────────── 界面同步 ─────────────────────────────── */

function syncControls() {
  const { finish } = state;

  $$('input[name="finish"]').forEach((r) => {
    r.checked = r.value === finish;
  });

  els.foilOnField.hidden = finish !== 'foil';
  els.foilOn.value = state.foilOn;
  els.pickRow.hidden = !(finish === 'foil' && state.foilOn === 'colour');

  els.foilColourField.hidden = finish === 'paint';
  els.foilColourLegend.textContent = finish === 'print' ? '边框颜色' : '箔色';
  els.foilColourHint.textContent =
    finish === 'print'
      ? '这圈细金边用的颜色：暖色照片配金，冷色照片配银。'
      : '暖色画面配金色、古铜；冷色配银色；浪漫的场合试玫瑰金或粉色；生日可以试试镭射。';
  $$('[data-foil]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.foil === state.foilColour)));

  els.borderRow.hidden = finish !== 'print';
  els.border.checked = state.border;

  $$('[data-paper]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.paper === state.paper)));
  if (state.paper.startsWith('#')) els.paperCustom.value = state.paper;

  $$('[data-shape]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shape === state.shape)));
  $$('[data-effect]').forEach((b) => b.setAttribute('aria-pressed', String(!!state.effects[b.dataset.effect])));

  drawPickCanvas();
  updatePickUI();
  updatePhotoUI();
}

/* ─────────────────────────────── 事件绑定 ─────────────────────────────── */

function wireEvents() {
  // 照片
  els.drop.addEventListener('click', () => els.file.click());
  els.drop.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      els.file.click();
    }
  });
  els.changePhoto.addEventListener('click', () => els.file.click());
  els.file.addEventListener('change', () => {
    const f = els.file.files && els.file.files[0];
    els.file.value = '';
    if (f) setPhoto(f, f.name);
  });
  els.sampleBtn.addEventListener('click', useSample);

  // 拖放（整页都接受图片）
  let dragDepth = 0;
  const hasFiles = (ev) => ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files');
  window.addEventListener('dragenter', (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    dragDepth++;
    els.drop.dataset.over = '';
  });
  window.addEventListener('dragover', (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
  });
  window.addEventListener('dragleave', (ev) => {
    if (!hasFiles(ev)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) delete els.drop.dataset.over;
  });
  window.addEventListener('drop', (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    dragDepth = 0;
    delete els.drop.dataset.over;
    const f = ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) {
      if (f.type && !f.type.startsWith('image/')) {
        setStatus('请拖入图片文件（JPG / PNG / WebP）', 'error');
        return;
      }
      setPhoto(f, f.name);
    }
  });

  // 文字
  els.message.addEventListener('input', () => {
    updateMessageHint();
    scheduleBuild();
  });
  [els.sign1, els.sign2, els.heading, els.subheading, els.name].forEach((el) => {
    el.addEventListener('input', () => scheduleBuild());
  });
  els.alt.addEventListener('input', () => {
    state.altTouched = els.alt.value.trim() !== '';
    scheduleBuild();
  });

  // 工艺
  $$('input[name="finish"]').forEach((r) => {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      state.finish = r.value;
      if (state.finish === 'foil' && state.foilOn === 'colour' && !state.foilPick && state.crop) {
        state.foilPick = autoPick(state.crop);
      }
      syncControls();
      scheduleBuild(0);
    });
  });

  // 箔色
  $$('[data-foil]').forEach((b) => {
    b.addEventListener('click', () => {
      state.foilColour = b.dataset.foil;
      syncControls();
      scheduleBuild(0);
    });
  });

  // 烫金范围
  els.foilOn.addEventListener('change', () => {
    state.foilOn = els.foilOn.value;
    if (state.foilOn === 'colour' && state.crop && (!state.foilPick || !state.pickTouched)) {
      state.foilPick = autoPick(state.crop);
    }
    syncControls();
    scheduleBuild(0);
  });

  // 细金边
  els.border.addEventListener('change', () => {
    state.border = els.border.checked;
    scheduleBuild(0);
  });

  // 纸张
  $$('[data-paper]').forEach((b) => {
    b.addEventListener('click', () => {
      state.paper = b.dataset.paper;
      syncControls();
      scheduleBuild(0);
    });
  });
  els.paperCustom.addEventListener('input', () => {
    state.paper = els.paperCustom.value;
    syncControls();
    scheduleBuild(DEBOUNCE);
  });

  // 形状
  $$('[data-shape]').forEach((b) => {
    b.addEventListener('click', () => {
      if (state.shape === b.dataset.shape) return;
      state.shape = b.dataset.shape;
      state.crop = null;
      rebuildCrop();
      syncControls();
      scheduleBuild(0);
    });
  });

  // 动效
  $$('[data-effect]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.dataset.effect;
      state.effects[k] = !state.effects[k];
      syncControls();
      scheduleBuild(0);
    });
  });

  // 场合预设
  $$('[data-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      const preset = PRESETS[b.dataset.preset];
      if (!preset) return;
      const shapeChanged = state.shape !== preset.shape;
      Object.assign(state, { ...preset, effects: { ...preset.effects } });
      if (shapeChanged) {
        state.crop = null;
        rebuildCrop();
      }
      syncControls();
      scheduleBuild(0);
    });
  });

  // 下载 / 试玩
  els.downloadBtn.addEventListener('click', downloadCard);
  els.tryBtn.addEventListener('click', () => {
    if (!state.built) return;
    const blob = new Blob([state.built.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  });

  // 分享
  $$('[data-share]').forEach((btn) => btn.addEventListener('click', openShare));
  els.shareFile.addEventListener('click', shareCardFile);
  els.shareCopy.addEventListener('click', shareSiteLink);
  els.shareClose.addEventListener('click', closeShare);
  els.shareDialog.addEventListener('click', (ev) => {
    if (ev.target === els.shareDialog) closeShare(); // 点遮罩关闭
  });

  // 生成贺卡链接（发布到 GitHub Pages）
  els.sharePublish.addEventListener('click', startPublish);
  els.publishSave.addEventListener('click', saveTokenAndPublish);
  els.publishToken.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') saveTokenAndPublish();
  });
  els.publishCopy.addEventListener('click', async () => {
    const ok = await copyText(els.publishLink.value);
    toast(ok ? '链接已复制，发给朋友吧' : '复制失败，请手动选中链接复制');
  });
  els.publishLink.addEventListener('focus', () => els.publishLink.select());
  els.publishAgain.addEventListener('click', () => {
    setPublishView('idle');
    startPublish();
  });
  els.publishRetry.addEventListener('click', () => {
    const token = loadToken();
    if (token) runPublish(token);
    else setPublishView('setup');
  });
  els.publishReset.addEventListener('click', () => {
    clearToken();
    syncTokenUI();
    els.publishToken.value = '';
    setPublishView('setup');
    els.publishToken.focus();
  });
  els.publishForget.addEventListener('click', () => {
    clearToken();
    syncTokenUI();
    setPublishView('idle');
    toast('已清除这台设备上保存的 GitHub 令牌');
  });
}

/* ─────────────────────────────── 下载与分享 ───────────────────────────── */

function downloadCard() {
  if (!state.built) return;
  const blob = new Blob([state.built.html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = outputFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** 当前的贺卡文件（浏览器分享面板需要 File 对象）。 */
function cardFile() {
  if (!state.built) return null;
  return new File([state.built.html], outputFileName(), { type: 'text/html' });
}

function openShare() {
  const file = cardFile();
  const canShareFiles = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
  els.shareFile.disabled = !file;
  // 每次重新打开面板都回到主操作；正在发布时保留发布进度
  if (!publishing) setPublishView('idle');
  els.sharePublish.disabled = !file || publishing;
  renderHistory();
  syncTokenUI();
  els.shareSize.textContent = file ? (file.size / 1048576).toFixed(2) : '—';
  els.shareFileNote.textContent = !file
    ? '先在左边放一张照片、把贺卡做好，就能把文件发出去。'
    : canShareFiles
      ? '会打开系统分享面板，微信、邮件、隔空投送都可以。'
      : '这个浏览器不支持直接分享，点一下会下载文件，你再发给朋友。';
  if (typeof els.shareDialog.showModal === 'function') {
    if (!els.shareDialog.open) els.shareDialog.showModal();
  } else {
    els.shareDialog.setAttribute('open', '');
  }
}

function closeShare() {
  if (typeof els.shareDialog.close === 'function' && els.shareDialog.open) els.shareDialog.close();
  else els.shareDialog.removeAttribute('open');
}

async function shareCardFile() {
  const file = cardFile();
  if (!file) return;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: document.title,
        text: '给你做了一张会打开的贺卡，点开就能看。',
      });
      closeShare();
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return; // 用户取消了分享
      console.error(err);
    }
  }
  downloadCard();
  closeShare();
  toast('这个浏览器不支持直接分享，已下载贺卡文件');
}

async function shareSiteLink() {
  const url = location.origin + location.pathname;
  const ok = await copyText(url);
  if (ok) {
    closeShare();
    toast('网站链接已复制，发给朋友吧');
  } else {
    toast('复制失败，请手动复制地址栏里的网址');
  }
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      // 有些浏览器会拒绝剪贴板权限，用下面的老办法再试一次
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-1000px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  ta.remove();
  return ok;
}

let toastTimer = 0;
function toast(text) {
  els.toast.textContent = text;
  els.toast.dataset.show = '';
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    delete els.toast.dataset.show;
  }, 2800);
}

/* ─────────────────────────────── 生成贺卡链接 ─────────────────────────── */

let publishing = false;

function syncTokenUI() {
  els.publishManage.hidden = !loadToken() || publishing;
}

function setPublishView(view) {
  els.publishPanel.hidden = view === 'idle';
  els.publishSetup.hidden = view !== 'setup';
  els.publishBusy.hidden = view !== 'busy';
  els.publishDone.hidden = view !== 'done';
  els.publishError.hidden = view !== 'error';
  els.sharePublish.disabled = view !== 'idle' || !state.built;
  syncTokenUI();
}

function publishErrorMessage(err) {
  if (!err) return '发布失败，请稍后再试。';
  if (err.kind === 'network') return '连不上 GitHub（api.github.com），请检查网络后再试。';
  if (err.status === 401) return '令牌无效或已过期，请重新生成一个 GitHub 令牌。';
  if (err.status === 403)
    return '这个令牌没有写入权限：需要把 Contents 设为 Read and write；也可能是触发了 GitHub 的限流，稍后再试。';
  if (err.status === 404)
    return `这个令牌访问不到 ${OWNER}/${REPO} 仓库：请确认仓库访问里勾选了 greeting-card-studio，并给它 Contents 权限。`;
  if (err.status === 422) return '提交被 GitHub 拒绝了，通常稍等几秒重试就好。';
  return '发布失败：' + (err.message || err);
}

/** 发布后的贺卡网址：当前站点目录下的 cards/<id>.html（线上就是 …/greeting-card-studio/cards/<id>.html）。 */
function cardLink(id) {
  return new URL(`cards/${id}.html`, new URL('.', location.href)).href;
}

function startPublish() {
  if (!state.built) {
    toast('先在左边放一张照片，把贺卡做好');
    return;
  }
  const token = loadToken();
  if (!token) {
    els.publishToken.value = '';
    setPublishView('setup');
    window.setTimeout(() => els.publishToken.focus(), 60);
    return;
  }
  runPublish(token);
}

function saveTokenAndPublish() {
  const token = els.publishToken.value.trim();
  if (!/^(github_pat_|ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9_]+$/.test(token)) {
    toast('请粘贴 GitHub 令牌（github_pat_… 或 ghp_…）');
    els.publishToken.focus();
    return;
  }
  saveToken(token);
  syncTokenUI();
  runPublish(token);
}

async function runPublish(token) {
  if (publishing || !state.built) return;
  publishing = true;
  const html = state.built.html; // 发布的是点下按钮时的版本
  const id = newId();
  const name = els.name.value.trim() || els.heading.value.trim() || '贺卡';
  setPublishView('busy');
  els.publishProgress.textContent = '正在上传贺卡…';
  try {
    const { commit } = await publishCard({ token, html, id });
    els.publishProgress.textContent = '正在等 GitHub Pages 部署…（通常 30–60 秒）';
    const status = await waitForPages(token, commit, (s) => {
      els.publishProgress.textContent =
        s === 'building' ? 'GitHub Pages 正在部署…（通常 30–60 秒）' : 'GitHub Pages 正在排队…';
    });
    const url = cardLink(id);
    addHistory({ id, url, name, at: Date.now() });
    renderHistory();
    els.publishLink.value = url;
    els.publishOpen.href = url;
    els.publishNote.textContent =
      {
        built: '已经上线了，点「打开贺卡」就能看；这个链接指向这次发布的内容。',
        errored: '链接已经生成，但 GitHub Pages 这次构建失败了；过一会儿可以再生成一次。',
        unknown: '链接已生成。GitHub Pages 通常要 30–60 秒部署，稍等一会儿再打开。',
        timeout: '链接已生成，Pages 还在部署中，再等半分钟应该就能打开了。',
      }[status] || '链接已生成。';
    publishing = false;
    setPublishView('done');
  } catch (err) {
    console.error(err);
    els.publishErrorText.textContent = publishErrorMessage(err);
    els.publishRetry.hidden = !loadToken();
    els.publishReset.hidden = !(err.status === 401 || err.status === 403 || err.status === 404);
    publishing = false;
    setPublishView('error');
  }
}

function renderHistory() {
  const list = loadHistory().filter((item) => item && item.url);
  els.shareHistory.hidden = !list.length;
  els.shareHistoryList.textContent = '';
  for (const item of list) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = item.name || item.id || '贺卡';
    a.title = item.url;
    const time = document.createElement('span');
    time.textContent = formatWhen(item.at);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link-btn';
    btn.textContent = '复制';
    btn.addEventListener('click', async () => {
      const ok = await copyText(item.url);
      toast(ok ? '链接已复制' : '复制失败，请手动复制');
    });
    li.append(a, time, btn);
    els.shareHistoryList.append(li);
  }
}

function formatWhen(at) {
  if (!at) return '';
  const d = new Date(at);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function outputFileName() {
  const raw = els.name.value.trim() || els.heading.value.trim() || '贺卡';
  const safe = raw.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '-').slice(0, 40);
  return `${safe || '贺卡'}.html`;
}

/* ─────────────────────────────── 启动 ─────────────────────────────────── */

async function init() {
  wireEvents();
  syncControls();
  updateMessageHint();
  setStatus('正在准备字体和渲染器…', 'busy');
  try {
    state.assets = await loadAssets('assets/');
    setStatus('等待照片…', '');
  } catch (err) {
    console.error(err);
    state.assetsError = err;
    setStatus('资源加载失败：请通过网站地址（http/https）打开本页，而不是直接双击 HTML 文件', 'error');
  }
  // 供调试/自动化测试使用
  window.__studio = {
    state,
    buildNow,
    makeConfig,
    setPhoto,
    useSample,
    getHtml: () => (state.built ? state.built.html : null),
  };
}

init();

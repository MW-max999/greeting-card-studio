// 客户端版 make_card.py：在浏览器里把「照片 + 设置」拼成一张自包含的贺卡 HTML。
// 逻辑与技能脚本 scripts/make_card.py 保持一致（卡片尺寸、裁切、模板占位符、转义规则）。

export const LONG = 1280; // 卡片长边的像素数（渲染器也以此为准）
export const MAX_SIDE = 1800; // 图片长边超过这个值就先缩小
export const SHAPES = { portrait: 5 / 7, square: 1.0, landscape: 7 / 5, original: null };

/** 和渲染器、Python 一样的四舍五入（.5 进位）。 */
export function jsRound(x) {
  return Math.floor(x + 0.5);
}

/** 卡片自身的像素尺寸（长边 1280）。 */
export function cardSize(iw, ih, shape) {
  const own = iw / ih;
  const aspect = SHAPES[shape] || Math.min(1.5, Math.max(0.62, own));
  if (aspect >= 1) return [LONG, jsRound(LONG / aspect)];
  return [jsRound(LONG * aspect), LONG];
}

/** 卡片从图片里取的那一块：居中、裁成卡片形状。(x, y, w, h) */
export function cutBox(iw, ih, shape) {
  const own = iw / ih;
  const aspect = SHAPES[shape] || Math.min(1.5, Math.max(0.62, own));
  const sw = own > aspect ? ih * aspect : iw;
  const sh = own > aspect ? ih : iw / aspect;
  return [(iw - sw) / 2, (ih - sh) / 2, sw, sh];
}

function bytesToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 取回模板、渲染器与手写字体（Caveat，四个子集），字体转成 base64。 */
export async function loadAssets(base = 'assets/') {
  const get = async (name, kind) => {
    const res = await fetch(base + name);
    if (!res.ok) throw new Error(`读取 ${base + name} 失败（${res.status}）`);
    return kind === 'json' ? res.json() : kind === 'buf' ? res.arrayBuffer() : res.text();
  };
  const [template, renderer, manifest] = await Promise.all([
    get('template.html', 'text'),
    get('greeting-card.js', 'text'),
    get('fonts/caveat.json', 'json'),
  ]);
  const faces = await Promise.all(
    manifest.faces.map(async (face) => ({
      file: face.file,
      unicodeRange: face.unicodeRange,
      data: bytesToBase64(await get('fonts/' + face.file, 'buf')),
    })),
  );
  return { template, renderer, manifest, faces };
}

export function fontCss(assets) {
  const weight = assets.manifest.weight;
  return assets.faces
    .map(
      (f) =>
        `@font-face { font-family: 'Caveat'; font-style: normal; font-weight: ${weight}; font-display: block; ` +
        `src: url(data:font/woff2;base64,${f.data}) format('woff2'); unicode-range: ${f.unicodeRange}; }`,
    )
    .join('\n');
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' };
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ESC[c]);
}

/** JSON 放在 <script> 里仍然安全：把所有 < 写成 \u003c。 */
function jsonSafe(text) {
  return text.replace(/</g, '\\u003c');
}

/** 渲染器代码放在 <script> 里不会提前结束脚本。 */
function scriptSafe(text) {
  return text.replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');
}

/**
 * config 形如 make_card.py 读的 card.json：
 * { title, description, lang, page, cards: [ { image: <dataURL>, ... } ] }
 * 也接受单张卡片写在顶层。
 */
export function buildCard(config, assets) {
  const cards = Array.isArray(config.cards) && config.cards.length
    ? config.cards
    : [{ ...config }];
  for (const card of cards) {
    if (!card.image) throw new Error('卡片缺少图片');
  }
  const page = { ...(config.page || {}) };
  const title = config.title || cards[0].name || 'A card for you';
  const description = config.description || 'An interactive greeting card. Tap it to open it.';
  const turn = page.turnOver !== false;
  const hint =
    page.hintText ||
    (turn ? 'Tap the card to open it · drag it to turn it over' : 'Tap the card to open it');
  const zh = String(config.lang || '').toLowerCase().startsWith('zh');
  const label = zh
    ? '一张立体的互动贺卡。点一下，或按 O 键，打开它读里面的祝福' +
      (turn ? '；左右拖动，或按 T 键，可以翻到背面' : '') +
      (cards.length > 1 ? '；方向键可以切换卡片。' : '。')
    : 'A greeting card in 3D. Tap it, or press O, to open it and read inside' +
      (turn ? '; drag it sideways, or press T, to turn it over' : '') +
      (cards.length > 1 ? '; the arrow keys go between the cards.' : '.');
  const data = { page, cards };

  const values = {
    '/*__FONTS__*/': fontCss(assets),
    __LANG__: escapeHtml(config.lang || 'en'),
    __TITLE__: escapeHtml(title),
    __DESCRIPTION__: escapeHtml(description),
    __HINT__: escapeHtml(hint),
    __CANVAS_LABEL__: escapeHtml(label),
    __CARD_DATA__: jsonSafe(JSON.stringify(data)),
    __RENDERER__: scriptSafe(assets.renderer),
  };
  // 一次扫描替换，用户文字里即使出现占位符也不会被二次替换
  return assets.template.replace(
    /\/\*__FONTS__\*\/|__LANG__|__TITLE__|__DESCRIPTION__|__HINT__|__CANVAS_LABEL__|__CARD_DATA__|__RENDERER__/g,
    (token) => values[token],
  );
}

const MAX_SIDE_DEFAULT = MAX_SIDE;

/** 解码图片：支持手机照片的方向（EXIF），SVG 走 <img> 路线。 */
async function decodeImage(blob) {
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { source: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close && bmp.close() };
  } catch (_) {
    // 老浏览器或不支持解码的格式：用 <img> 再试一次
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (img.decode) await img.decode();
    else
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('decode failed'));
      });
    return { source: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * 处理用户上传的图片：摆正方向、透明处铺白、长边缩到 maxSide 以内，导出 JPEG data URL。
 * 与 make_card.py 的 picture() 对应（JPEG 编码由浏览器负责，质量 0.9）。
 */
export async function processImage(blob, maxSide = MAX_SIDE_DEFAULT) {
  const decoded = await decodeImage(blob);
  const { source, w, h } = decoded;
  try {
    if (!w || !h) throw new Error('这张图片没有尺寸信息');
    const k = Math.min(1, maxSide / Math.max(w, h));
    const tw = Math.max(1, Math.round(w * k));
    const th = Math.max(1, Math.round(h * k));
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const g = canvas.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, tw, th);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, tw, th);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    return { dataUrl, w: tw, h: th };
  } finally {
    decoded.done();
  }
}

# 贺卡工坊 · Greeting Card Studio

用一张照片和几句心里话，在浏览器里做出一张**会发光的 3D 互动贺卡**。

- 在线使用：<https://mw-max999.github.io/greeting-card-studio/>
- 源码仓库：<https://github.com/MW-max999/greeting-card-studio>

做好的贺卡是**一个自包含的 HTML 文件**——照片、手写字体、3D 渲染器全部内嵌在里面，双击就能打开，离线也能看，发给朋友对方直接打开就行。

## 功能

- **上传照片**：点击选择或把图片拖到页面上；自动处理手机照片方向（EXIF），透明处铺白，长边超过 1800px 会先缩小再导出 JPEG。图片只在浏览器本地处理，只有你主动点「生成贺卡链接」时，贺卡才会提交到你自己的 GitHub 仓库。
- **写下祝福**：内页祝福语（保留换行）、两行落款、封面标题 / 副标题、卡片名，以及给读屏软件用的图片描述（会按文件名自动填一句，可手动修改）。
- **三种质感**：
  - **烫金 Foil**：把线条细节、深色剪影或指定颜色压成金箔，随光流动；
  - **厚涂 Paint**：颜料笔触立起来，跟着光发亮；
  - **冲印 Print**：哑光纸卡上印照片，可选加一圈细金边。
- **箔色**：金色、银色、玫瑰金、古铜、粉色、镭射。
- **纸张**：纯白、奶油、胭脂粉、鼠尾草绿、天空蓝、午夜蓝，或任意自定义颜色。
- **卡片形状**：竖版 5:7、方形 1:1、横版 7:5、跟随原图比例。
- **会动的小魔法**：飘雪、爱心、萤火、流星、箔光。
- **场合预设**：生日、圣诞、感谢、情人节，一键搭配。
- **实时预览**：右边直接是最终贺卡本身——晃一晃鼠标看光走，点一下翻开，左右拖动翻到背面。
- **下载与分享**：一键下载 `<卡片名>.html`，或在新标签页里先试玩；点「分享」可以：
  - **生成贺卡链接**：把这张贺卡发布到本站的 GitHub Pages，得到一个点开就能看的网址（见下方「生成贺卡链接」）；
  - **发送贺卡文件**：手机上调起系统分享面板，直接发到微信 / 邮件；
  - **复制网站链接**：把「贺卡工坊」本身分享给朋友。
- **生成的链接**：同一浏览器里会记住最近发布的链接，方便再次复制。
- 全程适配手机和电脑，支持键盘操作（`O` 翻开、`T` 翻面）。

## 本地运行

这是一个纯静态网站，没有构建步骤，也没有后端。因为用到了 ES Module 和 `fetch`，需要一个本地 HTTP 服务（不能直接双击 `index.html`）：

```bash
cd greeting-card-studio
python -m http.server 8765
# 打开 http://127.0.0.1:8765/
```

部署到 GitHub Pages 或任意静态托管时，直接托管整个目录即可（所有资源都是相对路径，可以放在子路径下）。

## 目录结构

```
index.html            页面结构（编辑表单 + 预览区）
styles.css            页面样式
js/builder.js         浏览器版「造卡器」：裁切取色、拼装模板、转义、字体内嵌
js/app.js             页面交互：上传、设置、实时预览、下载、分享面板
js/publish.js         发布贺卡到 GitHub Pages（Git Data API + 等待 Pages 部署）
assets/
  template.html       贺卡页面模板（来自互动贺卡技能）
  greeting-card.js    3D 贺卡渲染器（来自互动贺卡技能，含 three.js）
  fonts/              Caveat 手写字体（4 个 woff2 子集 + caveat.json 清单）
  licenses/           Caveat（SIL OFL）与 three.js（MIT）许可全文
  sample.svg          自制的示例插画（月夜山丘），用于「用示例图试试」
  favicon.svg         站点图标
```

## 工作原理

站点的造卡逻辑是互动贺卡技能里 `scripts/make_card.py` 的浏览器移植版：

1. `processImage()` 用 `createImageBitmap(blob, { imageOrientation: 'from-image' })` 解码照片（不支持时回退到 `<img>`），铺白底、缩小、通过 canvas 导出为 JPEG data URL。
2. `cardSize()` / `cutBox()` 按所选形状算出卡片像素尺寸（长边 1280）和需要从原图裁出的居中区域，与 Python 版算法一致（包括四舍五入）。
3. `buildCard()` 把模板中的 `/*__FONTS__*/`、`__LANG__`、`__TITLE__`、`__DESCRIPTION__`、`__HINT__`、`__CANVAS_LABEL__`、`__CARD_DATA__`、`__RENDERER__` 一次性替换：
   - 页面上的文字做 HTML 转义；
   - 卡片 JSON 里的 `<` 写成 `\u003c`，放进 `<script type="application/json">`；
   - 渲染器脚本里的 `</` 与 `<!--` 做转义；
   - 四个 Caveat 字体子集以 base64 的 `@font-face` 形式内嵌。
4. 生成好的 HTML 直接作为预览 iframe 的 `srcdoc`，点「下载贺卡 HTML」时用 `Blob` 保存成文件。

## 生成贺卡链接

纯静态站点没有自己的服务器，所以「生成贺卡链接」借用了本站所在的 GitHub Pages 仓库 `MW-max999/greeting-card-studio`：

1. 第一次使用时，需要粘贴一个 GitHub 令牌（推荐 fine-grained PAT：只勾选本仓库，`Contents` 设为 Read and write；想看到部署进度可再把 `Pages` 设为 Read）。令牌只保存在本机浏览器的 `localStorage`，只发往 `api.github.com`，可随时在分享面板里清除。
2. 点「生成贺卡链接」后，`js/publish.js` 用 Git Data API 在 `main` 分支新增**一个**文件 `cards/<id>.html`（读最新提交 → 建 blob → 建 tree → 建 commit → 移动分支指针），不会改动站点的其它文件。
3. 之后轮询 Pages 构建状态（通常 30–60 秒），完成后给出 `https://<用户名>.github.io/greeting-card-studio/cards/<id>.html`。每次发布生成一个新的随机短 id，所以旧链接不会失效。
4. 贺卡发布后是公开的，任何拿到链接的人都能打开；不想公开时到 GitHub 上删除 `cards/` 下对应文件即可。

> 如果把自己的站点部署在别的仓库 / 账号下，改 `js/publish.js` 顶部的 `OWNER`、`REPO`、`BRANCH` 即可。

## 致谢与许可

- **互动贺卡技能 / 3D 渲染器**：来自 [Ann Nguyen 的 Interactive Greeting Card](https://github.com/annnguyentt/interactive-greeting-card-skill)（MIT），设计灵感来自 [bubbbly.com](https://bubbbly.com)；`assets/template.html`、`assets/greeting-card.js` 及字体清单原样取自该技能。
- **字体**：[Caveat](https://fonts.google.com/specimen/Caveat)，SIL Open Font License 1.1（见 `assets/licenses/Caveat-OFL.txt`）。
- **3D 引擎**：渲染器内置 [three.js](https://threejs.org)，MIT（见 `assets/licenses/three.js-LICENSE.txt`）。
- 示例插画 `assets/sample.svg` 与页面本身为本项目原创。

本项目页面代码以 MIT 许可发布。

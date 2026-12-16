// 把做好的贺卡发布到本站的 GitHub Pages 仓库，生成一个能直接打开的链接。
// 需要用户提供一次 GitHub 令牌（只保存在本机浏览器里，只发往 api.github.com）。

export const OWNER = 'MW-max999';
export const REPO = 'greeting-card-studio';
export const BRANCH = 'main';
const API = 'https://api.github.com';
const TOKEN_KEY = 'gcs.github.token';
const HISTORY_KEY = 'gcs.cards.history';

/* ─────────────────────────────── 本机存储 ─────────────────────────────── */

export function loadToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch (_) {
    return '';
  }
}

export function saveToken(token) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch (_) {
    // 无痕模式等场景写不进去也没关系，本次会话仍可用
  }
}

export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch (_) {
    // 忽略
  }
}

export function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

export function addHistory(entry) {
  const list = [entry, ...loadHistory().filter((e) => e && e.id !== entry.id)].slice(0, 6);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch (_) {
    // 忽略
  }
  return list;
}

/* ─────────────────────────────── GitHub API ───────────────────────────── */

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function gh(token, method, path, body) {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (_) {
    const err = new Error('network');
    err.kind = 'network';
    throw err;
  }
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    // 空响应
  }
  if (!res.ok) {
    const err = new Error((data && data.message) || `GitHub 返回了 ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 生成一个短而不会撞车的贺卡编号。 */
export function newId() {
  return Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 8);
}

/**
 * 通过 Git Data API 在 main 分支上新增 cards/<id>.html 这一个文件：
 * 读最新提交 → 建 blob → 建 tree → 建 commit → 移动分支指针。
 * 贺卡约 1 MB，比 Contents API 更稳，也不会动到其它文件。
 */
export async function publishCard({ token, html, id }) {
  const ref = await gh(token, 'GET', `/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}`);
  const parent = ref.object.sha;
  const parentCommit = await gh(token, 'GET', `/repos/${OWNER}/${REPO}/git/commits/${parent}`);

  const blob = await gh(token, 'POST', `/repos/${OWNER}/${REPO}/git/blobs`, {
    content: toBase64(html),
    encoding: 'base64',
  });
  const tree = await gh(token, 'POST', `/repos/${OWNER}/${REPO}/git/trees`, {
    base_tree: parentCommit.tree.sha,
    tree: [{ path: `cards/${id}.html`, mode: '100644', type: 'blob', sha: blob.sha }],
  });
  const commit = await gh(token, 'POST', `/repos/${OWNER}/${REPO}/git/commits`, {
    message: `发布贺卡 ${id}`,
    tree: tree.sha,
    parents: [parent],
  });
  await gh(token, 'PATCH', `/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, { sha: commit.sha });
  return { commit: commit.sha };
}

/**
 * 等 GitHub Pages 把这次提交部署完，好让链接立刻能打开。
 * 返回 'built' | 'errored' | 'timeout' | 'unknown'（令牌没有 Pages 读权限时）。
 */
export async function waitForPages(token, commitSha, onStatus) {
  for (let i = 0; i < 50; i++) {
    let data;
    try {
      data = await gh(token, 'GET', `/repos/${OWNER}/${REPO}/pages/builds/latest`);
    } catch (err) {
      if (err.kind === 'network') throw err;
      if (err.status === 403 || err.status === 404) return 'unknown';
      throw err;
    }
    if (data.commit === commitSha) {
      if (data.status === 'errored') return 'errored';
      if (data.status === 'built') return 'built';
    }
    if (onStatus) onStatus(data.status === 'building' && data.commit === commitSha ? 'building' : 'queued');
    await sleep(3000);
  }
  return 'timeout';
}

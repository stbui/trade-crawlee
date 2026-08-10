/**
 * 浏览器可执行文件探测（Playwright 渲染快照用）
 *
 * 探测顺序（逐级回退）：
 * 1. 环境变量 APIFY_BROWSER_EXECUTABLE（生产/Docker 注入，路径存在校验）
 * 2. ms-playwright 缓存 glob `chromium-*`（revision 按数字降序取最新，
 *    宿主 playwright-core 期望的修订号与缓存不一定一致，必须 glob 任意 revision）
 * 3. 系统浏览器（Google Chrome / Chromium 常见安装路径）
 * 全部失败返回 null → 渲染 URL 降级静态快照（不中断 run）
 */
import { existsSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

/** 平台相关：ms-playwright 缓存目录下候选可执行文件相对路径（按优先级） */
const CANDIDATES: Record<string, string[]> = {
  darwin: [
    'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac-x64/Chromium.app/Contents/MacOS/Chromium',
  ],
  linux: ['chrome-linux/chrome', 'chrome-linux/headless_shell'],
  win32: ['chrome-win/chrome.exe'],
};

/** 系统浏览器常见路径（按优先级） */
const SYSTEM_PATHS: Record<string, string[]> = {
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  ],
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ],
  win32: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ],
};

/** ms-playwright 缓存根目录（按平台） */
function playwrightCacheRoot(): string {
  const platform = process.platform;
  if (platform === 'win32') {
    return join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'ms-playwright');
  }
  if (platform === 'linux') return join(homedir(), '.cache', 'ms-playwright');
  return join(homedir(), 'Library', 'Caches', 'ms-playwright');
}

/** 在缓存根目录内探测 chromium-* 目录下的可执行文件，返回第一个存在的路径 */
function detectInCache(): string | null {
  const root = playwrightCacheRoot();
  let dirs: string[] = [];
  try {
    dirs = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^chromium(-\d+)?$/.test(d.name))
      .map((d) => d.name);
  } catch {
    return null; // 缓存目录不存在
  }
  // revision 按数字降序（chromium-1223 > chromium-9，避免字典序陷阱）
  dirs.sort((a, b) => {
    const na = Number(a.split('-')[1] || 0);
    const nb = Number(b.split('-')[1] || 0);
    return nb - na;
  });
  const candidates = CANDIDATES[process.platform] || [];
  for (const dir of dirs) {
    for (const rel of candidates) {
      const p = join(root, dir, rel);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

/** 探测系统浏览器 */
function detectSystem(): string | null {
  const paths = SYSTEM_PATHS[process.platform] || [];
  for (const p of paths) {
    if (existsSync(p)) return p;
  }
  return null;
}

/**
 * 探测可用的 chromium 可执行文件路径。
 * 返回 null 表示未找到 → 子进程渲染 URL 将降级静态快照。
 */
export function detectBrowserExecutable(): string | null {
  // 1. 显式环境变量（最高优先级，生产/Docker 注入）
  const explicit = process.env.APIFY_BROWSER_EXECUTABLE;
  if (explicit && existsSync(explicit)) return explicit;
  // 2. ms-playwright 缓存
  const cached = detectInCache();
  if (cached) return cached;
  // 3. 系统浏览器
  return detectSystem();
}

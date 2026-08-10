/**
 * Actor 包生成器
 *
 * 自动扫描 src/main.js 中的 import 语句，提取裸依赖（bare specifiers），
 * 生成或更新 package.json，确保：
 *   1. "type": "module" 始终存在
 *   2. 检测到的外部依赖自动添加到 dependencies
 *
 * 已知的包名映射（import 名 → npm 包名）：
 *   - crawlee / @crawlee/*  →  crawlee / @crawlee/*
 *   - 大部分包名与 import 名一致
 */

/** 已知的外部包及其推荐版本 */
const KNOWN_PACKAGES: Record<string, string> = {
  apify: '^3.7.2',
  crawlee: '^3.17.0',
  '@crawlee/cheerio': '^3.17.0',
  '@crawlee/playwright': '^3.17.0',
  '@crawlee/puppeteer': '^3.17.0',
  '@crawlee/http': '^3.17.0',
  '@crawlee/jsdom': '^3.17.0',
  '@crawlee/basic': '^3.17.0',
  puppeteer: '^24.0.0',
  playwright: '^1.62.1',
  'playwright-core': '^1.62.1',
  cheerio: '^1.0.0',
  'got-scraping': '^4.1.0',
  axios: '^1.7.0',
  dayjs: '^1.11.0',
  lodash: '^4.17.21',
  'iconv-lite': '^0.6.3',
};

/** 可被 Node.js 原生解析的包（不添加到 dependencies） */
const NATIVE_MODULES = new Set([
  'fs', 'path', 'child_process', 'os', 'http', 'https', 'url', 'util',
  'crypto', 'stream', 'buffer', 'events', 'assert', 'querystring',
  'module', 'process', 'timers', 'dns', 'net', 'tls', 'zlib',
]);

/** 从 import 语句中提取裸依赖包名 */
export function extractBareSpecifiers(sourceCode: string): string[] {
  const specifiers = new Set<string>();
  // import ... from '...' 或 import '...'（副作用导入）
  // 注意：from 组用 [^;]*? 限定在单条 import 语句内，禁止跨分号扫描 ——
  // 否则 "import 'x'"（无 from 形式）后面存在其他 " from " 时会被非贪婪组跨越吞掉（如
  // crawlee-adapter.mjs 的 import 'playwright' 拼接 utils 后丢失的 bug）
  const importPattern = /import\s+(?:[^;]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  // import('...')
  const dynamicPattern = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  // require('...')
  const requirePattern = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  const patterns = [importPattern, dynamicPattern, requirePattern];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(sourceCode)) !== null) {
      const spec = match[1];

      // 跳过相对路径、绝对路径、内部引用
      if (spec.startsWith('.') || spec.startsWith('/')) continue;

      // 跳过 Node.js 原生模块（含 node: 前缀，如 node:fs）
      if (spec.startsWith('node:')) continue;
      if (NATIVE_MODULES.has(spec)) continue;

      specifiers.add(spec);
    }
  }

  return Array.from(specifiers).sort();
}

/** 为 detected packages 生成依赖版本映射 */
export function resolveDependencyVersions(packages: string[]): Record<string, string> {
  const deps: Record<string, string> = {};
  for (const pkg of packages) {
    // 尝试精确匹配，再尝试 @scope/name 精确匹配
    if (KNOWN_PACKAGES[pkg]) {
      deps[pkg] = KNOWN_PACKAGES[pkg];
    } else {
      // 未知包使用通配符
      deps[pkg] = '*';
    }
  }
  return deps;
}

/** 从已有 package.json 对象中读取依赖清单 */
export function readExistingDeps(pkgJson: any): Record<string, string> {
  return { ...(pkgJson.dependencies || {}) };
}

/**
 * 为 actor 生成或合并 package.json
 *
 * @param existingPkgJson 已有的 package.json 内容（空字符串或 null 表示不存在）
 * @param sourceCode      当前 src/main.js 源码
 * @param actorName       Actor 名称
 * @returns 新的 package.json 对象，如果无变化则返回 null
 */
export function generatePackageJson(
  existingPkgJson: string | null,
  sourceCode: string,
  actorName: string,
): Record<string, any> | null {
  const existing: any = existingPkgJson ? tryParseJson(existingPkgJson) : null;

  // 解析 import 裸依赖
  const detected = extractBareSpecifiers(sourceCode);
  const autoDeps = resolveDependencyVersions(detected);

  // 合并已有的手工依赖（用户手动添加的保留，node: 前缀的无效残留除外）
  const mergedDeps: Record<string, string> = {};
  if (existing?.dependencies) {
    for (const [name, ver] of Object.entries(existing.dependencies)) {
      if (String(name).startsWith('node:')) continue;
      mergedDeps[name] = ver as string;
    }
  }
  // 自动检测的覆盖已有（保持版本更新）
  for (const [name, ver] of Object.entries(autoDeps)) {
    mergedDeps[name] = mergedDeps[name] || ver;
  }

  const newPkg: Record<string, any> = {
    name: existing?.name || actorName || 'unnamed-actor',
    version: existing?.version || '1.0.0',
    type: 'module',
  };

  if (Object.keys(mergedDeps).length > 0) {
    newPkg.dependencies = mergedDeps;
  }

  // 如果内容无变化，返回 null 避免不必要的写入
  if (existing) {
    const normalized = { ...existing };
    delete normalized.name;
    delete normalized.version;
    // 忽略已有手册添加的自定义字段
    const existingDeps = existing.dependencies || {};
    const sameDeps =
      Object.keys(mergedDeps).length === Object.keys(existingDeps).length &&
      Object.entries(mergedDeps).every(([k, v]) => existingDeps[k] === v);
    const sameType = existing.type === 'module';
    if (sameType && sameDeps && Object.keys(normalized).every((k) => ['name', 'version', 'type', 'dependencies'].includes(k))) {
      return null; // 无变化
    }
  }

  return newPkg;
}

function tryParseJson(str: string): any {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

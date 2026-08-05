/**
 * 引擎配置校验与解析（配置即引擎，显式声明）
 *
 * sourceType 枚举：script | crawlee | http | html | browser | list-detail
 * httpTemplate.mode 白名单：undefined | http | html | browser | list-detail
 * site 模式已迁移到独立爬虫实体（apify_crawler），不再属于 Actor
 */

export const SOURCE_TYPES = ['script', 'crawlee', 'http', 'html', 'browser', 'list-detail'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const TEMPLATE_MODES = ['http', 'html', 'browser', 'list-detail'] as const;
export type TemplateMode = (typeof TEMPLATE_MODES)[number];

/** 遗留别名：cheerio 与 html 语义一致（存量数据迁移已改写，此处兜底） */
export const SOURCE_TYPE_LEGACY_ALIASES: Record<string, SourceType> = { cheerio: 'html' };

export function isValidSourceType(v: unknown): v is SourceType {
  return typeof v === 'string' && (SOURCE_TYPES as readonly string[]).includes(v);
}

export function normalizeSourceType(v: unknown): SourceType {
  if (typeof v === 'string' && SOURCE_TYPE_LEGACY_ALIASES[v]) return SOURCE_TYPE_LEGACY_ALIASES[v];
  if (isValidSourceType(v)) return v;
  return 'script';
}

/** 校验引擎配置，返回错误信息；null 表示通过 */
export function validateEngineConfig(
  sourceType: unknown,
  httpTemplate: Record<string, unknown> | null | undefined,
): string | null {
  if (sourceType !== undefined && sourceType !== null && !isValidSourceType(sourceType) && !(typeof sourceType === 'string' && SOURCE_TYPE_LEGACY_ALIASES[sourceType])) {
    return `sourceType 非法: ${String(sourceType)}，合法值: ${SOURCE_TYPES.join(' | ')}`;
  }
  const mode = httpTemplate?.mode;
  if (mode === 'site') {
    return 'site 模式已迁移到独立爬虫实体（/v2/crawlers），请创建爬虫而非 Actor';
  }
  if (mode !== undefined && mode !== null && !(TEMPLATE_MODES as readonly string[]).includes(String(mode))) {
    return `httpTemplate.mode 非法: ${String(mode)}，合法值: ${TEMPLATE_MODES.join(' | ')}`;
  }
  return null;
}

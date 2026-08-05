import {
  validateEngineConfig,
  normalizeSourceType,
  isValidSourceType,
  SOURCE_TYPES,
} from './engine-config';

describe('engine-config', () => {
  describe('isValidSourceType', () => {
    it('接受全部合法枚举', () => {
      for (const s of SOURCE_TYPES) expect(isValidSourceType(s)).toBe(true);
    });
    it('拒绝 site/cheerio/空值', () => {
      expect(isValidSourceType('site')).toBe(false);
      expect(isValidSourceType('cheerio')).toBe(false);
      expect(isValidSourceType('')).toBe(false);
      expect(isValidSourceType(undefined)).toBe(false);
    });
  });

  describe('normalizeSourceType', () => {
    it('cheerio 归一为 html', () => {
      expect(normalizeSourceType('cheerio')).toBe('html');
    });
    it('合法值原样返回', () => {
      expect(normalizeSourceType('crawlee')).toBe('crawlee');
      expect(normalizeSourceType('list-detail')).toBe('list-detail');
    });
    it('未知值兜底 script', () => {
      expect(normalizeSourceType('hack')).toBe('script');
      expect(normalizeSourceType(undefined)).toBe('script');
    });
  });

  describe('validateEngineConfig', () => {
    it('合法配置通过', () => {
      expect(validateEngineConfig('crawlee', { mode: 'http' })).toBeNull();
      expect(validateEngineConfig('script', undefined)).toBeNull();
      expect(validateEngineConfig(undefined, {})).toBeNull();
      expect(validateEngineConfig('html', { mode: 'list-detail' })).toBeNull();
    });
    it('拒绝非法 sourceType', () => {
      expect(validateEngineConfig('site', undefined)).toContain('sourceType 非法');
      expect(validateEngineConfig('site', { mode: 'html' })).toContain('sourceType 非法');
    });
    it('cheerio 遗留别名放行', () => {
      expect(validateEngineConfig('cheerio', undefined)).toBeNull();
    });
    it('拒绝 site mode 并提示迁移 crawler', () => {
      const err = validateEngineConfig('html', { mode: 'site' });
      expect(err).toContain('site');
      expect(err).toContain('crawler');
    });
    it('拒绝未知 mode', () => {
      expect(validateEngineConfig('html', { mode: 'crawlee' })).toContain('httpTemplate.mode 非法');
      expect(validateEngineConfig('html', { mode: 'bogus' })).toContain('httpTemplate.mode 非法');
    });
    it('mode 缺省放行', () => {
      expect(validateEngineConfig('html', {})).toBeNull();
      expect(validateEngineConfig('http', { mode: null })).toBeNull();
    });
  });
});

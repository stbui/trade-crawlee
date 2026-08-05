/**
 * URL Frontier 规范化单元测试
 */

import { FrontierService } from './frontier.service';

const svc = new FrontierService({} as any);

describe('normalizeUrl', () => {
  it('去 fragment', () => {
    expect(svc.normalizeUrl('https://example.com/page#section')?.urlNormalized)
      .toBe('https://example.com/page');
  });

  it('去追踪参数', () => {
    expect(svc.normalizeUrl('https://example.com/page?utm_source=x&utm_medium=y&a=1')?.urlNormalized)
      .toBe('https://example.com/page?a=1');
  });

  it('去会话参数', () => {
    expect(svc.normalizeUrl('https://example.com/page?PHPSESSID=abc123&sid=xyz')?.urlNormalized)
      .toBe('https://example.com/page');
  });

  it('尾斜杠折叠（非根路径）', () => {
    expect(svc.normalizeUrl('https://example.com/a/')?.urlNormalized)
      .toBe('https://example.com/a');
  });

  it('根路径尾斜杠保留', () => {
    expect(svc.normalizeUrl('https://example.com/')?.urlNormalized)
      .toBe('https://example.com/');
  });

  it('目录默认页折叠', () => {
    // /dir/index.html → /dir/ → 尾斜杠折叠 → /dir（等价 URL 归一为同一值）
    expect(svc.normalizeUrl('https://example.com/dir/index.html')?.urlNormalized)
      .toBe('https://example.com/dir');
    expect(svc.normalizeUrl('https://example.com/index.php')?.urlNormalized)
      .toBe('https://example.com/');
  });

  it('host 小写', () => {
    expect(svc.normalizeUrl('https://EXAMPLE.com/Page')?.urlNormalized)
      .toBe('https://example.com/Page');
  });

  it('默认端口折叠', () => {
    expect(svc.normalizeUrl('https://example.com:443/a')?.urlNormalized)
      .toBe('https://example.com/a');
    expect(svc.normalizeUrl('http://example.com:80/a')?.urlNormalized)
      .toBe('http://example.com/a');
  });

  it('非 http 协议返回 null', () => {
    expect(svc.normalizeUrl('ftp://example.com/file')).toBeNull();
    expect(svc.normalizeUrl('javascript:void(0)')).toBeNull();
  });

  it('相对 URL 需要 base', () => {
    expect(svc.normalizeUrl('/a/b', 'https://example.com')?.urlNormalized)
      .toBe('https://example.com/a/b');
    expect(svc.normalizeUrl('/a/b')).toBeNull();
  });
});

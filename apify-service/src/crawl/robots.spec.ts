/**
 * robots.txt 解析与匹配单元测试
 */

import { parseRobotsTxt, isAllowedByRobots } from './robots';

describe('parseRobotsTxt', () => {
  it('解析 User-agent * 组', () => {
    const r = parseRobotsTxt('User-agent: *\nDisallow: /private/');
    expect(r.rules).toHaveLength(1);
    expect(r.rules[0]).toMatchObject({ path: '/private/', allowed: false });
  });

  it('空 Disallow 忽略（默认允许）', () => {
    const r = parseRobotsTxt('User-agent: *\nDisallow:');
    expect(r.rules).toHaveLength(0);
  });

  it('$ 结尾精确匹配', () => {
    const r = parseRobotsTxt('User-agent: *\nDisallow: /exact.php$');
    expect(r.rules[0].exact).toBe(true);
    expect(r.rules[0].path).toBe('/exact.php');
  });

  it('忽略非 * 的 UA 组', () => {
    const r = parseRobotsTxt('User-agent: Googlebot\nDisallow: /x/\nUser-agent: *\nDisallow: /y/');
    expect(r.rules).toHaveLength(1);
    expect(r.rules[0].path).toBe('/y/');
  });
});

describe('isAllowedByRobots', () => {
  const rule = parseRobotsTxt([
    'User-agent: *',
    'Disallow: /private/',
    'Disallow: /*?p=',
    'Disallow: /tmp/*.php',
    'Allow: /private/public.html',
  ].join('\n'));

  it('无规则时全部允许', () => {
    expect(isAllowedByRobots('http://example.com/anything', null)).toBe(true);
  });

  it('前缀匹配 Disallow', () => {
    expect(isAllowedByRobots('http://example.com/private/a.html', rule)).toBe(false);
    expect(isAllowedByRobots('http://example.com/public/a.html', rule)).toBe(true);
  });

  it('* 通配符匹配任意序列（?p= 场景）', () => {
    // Disallow: /*?p= → /a?p=1 被禁（RFC 9309 通配）
    expect(isAllowedByRobots('http://example.com/a?p=1', rule)).toBe(false);
  });

  it('* 通配符匹配文件名后缀（*.php 场景）', () => {
    // Disallow: /tmp/*.php → /tmp/a.php 被禁，/tmp/a.html 放行
    expect(isAllowedByRobots('http://example.com/tmp/a.php', rule)).toBe(false);
    expect(isAllowedByRobots('http://example.com/tmp/a.html', rule)).toBe(true);
  });

  it('Allow 覆盖更短 Disallow（最长匹配优先）', () => {
    // /private/public.html 精确放行，覆盖 /private/ 前缀禁
    expect(isAllowedByRobots('http://example.com/private/public.html', rule)).toBe(true);
  });
});

/**
 * SSRF 防护单元测试
 */

import { isPrivateIp } from './safe-fetch';

describe('isPrivateIp', () => {
  const cases: [string, boolean][] = [
    // IPv4 私网/保留段
    ['10.0.0.1', true],
    ['10.255.255.255', true],
    ['127.0.0.1', true],
    ['127.255.255.255', true],
    ['169.254.1.1', true],
    ['172.16.0.1', true],
    ['172.31.255.255', true],
    ['192.168.1.1', true],
    ['192.168.255.255', true],
    ['100.64.0.1', true],
    ['100.127.255.255', true],
    ['0.0.0.0', true],
    // 公网
    ['8.8.8.8', false],
    ['114.114.114.114', false],
    ['172.32.0.1', false],
    ['192.169.0.1', false],
    // IPv6
    ['::1', true],
    ['::', true],
    ['fe80::1', true],
    ['fc00::1', true],
    ['fd00::1', true],
    ['2001:4860:4860::8888', false],
    ['2400:3200::1', false],
    // IPv4-mapped IPv6
    ['::ffff:127.0.0.1', true],
    ['::ffff:8.8.8.8', false],
  ];

  it.each(cases)('%s → %s', (ip, expected) => {
    expect(isPrivateIp(ip)).toBe(expected);
  });
});

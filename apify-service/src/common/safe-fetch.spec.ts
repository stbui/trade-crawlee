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
    // hex 编码的 IPv4-mapped（::ffff:a00:1 = 10.0.0.1）
    ['::ffff:a00:1', true],
    ['::ffff:0a00:0001', true],
    ['::ffff:808:808', false],
    // IPv4-translated（无 ffff 前缀）
    ['::10.0.0.1', true],
    ['::192.168.1.1', true],
    ['::8.8.8.8', false],
    // link-local 全段（fe80::/10）
    ['fe80::1', true],
    ['fe81::1', true],
    ['febf::1', true],
    // ULA 全段（fc00::/7）
    ['fc00::1', true],
    ['fdff::1', true],
    // 全零
    ['0:0:0:0:0:0:0:0', true],
  ];

  it.each(cases)('%s → %s', (ip, expected) => {
    expect(isPrivateIp(ip)).toBe(expected);
  });
});

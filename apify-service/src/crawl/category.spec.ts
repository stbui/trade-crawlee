/**
 * URL → 菜单分类推导单元测试
 * 用例基于永州公共资源交易中心真实 URL（ggzy.yzcity.gov.cn，webBuilder 建站系统）
 */

import { categorizeUrl, parseCategoryRules } from './category';

const YZ_RULES = [
  {
    name: '交易信息',
    urlPattern: 'jyxx',
    codeMap: {
      '003001': '工程建设',
      '003001001': '招标公告',
      '003001006': '招标计划',
      '003001006001': '房屋市政',
      '003002': '政府采购',
      '003002001': '招标公告',
      '003002003': '中标公示',
      '003003': '产权交易',
      '003006': '简易交易',
    },
  },
];

describe('categorizeUrl — yzcity 真实 URL', () => {
  it('12 位三级详情页 → 三级路径', () => {
    expect(categorizeUrl(
      'https://ggzy.yzcity.gov.cn/jyxx/003001/003001006/003001006001/20260724/62a5d1ea-894e-4cec-865a-8fcc92199286.html',
      YZ_RULES,
    )).toEqual({
      category: '工程建设/招标计划/房屋市政',
      categoryCodes: ['003001', '003001006', '003001006001'],
    });
  });

  it('9 位叶子详情页（无 12 位段）→ 二级路径', () => {
    expect(categorizeUrl(
      'https://ggzy.yzcity.gov.cn/jyxx/003002/003002003/20260804/a1b2c3d4.html',
      YZ_RULES,
    )).toEqual({
      category: '政府采购/中标公示',
      categoryCodes: ['003002', '003002003'],
    });
  });

  it('6 位大类列表页 → 一级路径', () => {
    expect(categorizeUrl(
      'https://ggzy.yzcity.gov.cn/jyxx/003001/about-trade.html',
      YZ_RULES,
    )?.category).toBe('工程建设');
  });

  it('9 位二级列表页 → 二级路径', () => {
    expect(categorizeUrl(
      'https://ggzy.yzcity.gov.cn/jyxx/003001/003001006/about-trade.html',
      YZ_RULES,
    )?.category).toBe('工程建设/招标计划');
  });

  it('带 categoryNum query 的分页列表页仍按 path 推导', () => {
    expect(categorizeUrl(
      'https://ggzy.yzcity.gov.cn/jyxx/003001/003001001/about-trade.html?categoryNum=003001001&pageIndex=101',
      YZ_RULES,
    )?.category).toBe('工程建设/招标公告');
  });

  it('无码表覆盖的 URL（政务公开段）→ null', () => {
    expect(categorizeUrl(
      'https://ggzy.yzcity.gov.cn/zwgk/002001/20260622/4cb30e3c-27e7-4bc3-a23a-181041d03068.html',
      YZ_RULES,
    )).toBeNull();
  });

  it('8 位日期段不参与码链', () => {
    const r = categorizeUrl(
      'https://ggzy.yzcity.gov.cn/jyxx/003002/003002001/20260622/x.html',
      YZ_RULES,
    );
    expect(r?.categoryCodes).toEqual(['003002', '003002001']);
  });
});

describe('categorizeUrl — 规则边界', () => {
  it('非子码的下一段断链（003001 后接 003002 不构成父子）', () => {
    expect(categorizeUrl(
      'https://x.com/jyxx/003001/003002/about-trade.html',
      YZ_RULES,
    )?.category).toBe('工程建设'); // 链停在 003001
  });

  it('urlPattern 不匹配 → 跳过该规则', () => {
    expect(categorizeUrl(
      'https://x.com/other/003001/about.html',
      YZ_RULES,
    )).toBeNull();
  });

  it('空规则/非法入参 → null', () => {
    expect(categorizeUrl('https://x.com/jyxx/003001/about.html', null)).toBeNull();
    expect(categorizeUrl('https://x.com/jyxx/003001/about.html', [])).toBeNull();
    expect(categorizeUrl('https://x.com/jyxx/003001/about.html', undefined)).toBeNull();
    expect(categorizeUrl('', YZ_RULES)).toBeNull();
  });

  it('多规则：第一条命中即生效', () => {
    const rules = [
      { name: 'A', urlPattern: 'jyxx', codeMap: { '003001': '甲' } },
      { name: 'B', urlPattern: 'jyxx', codeMap: { '003001': '乙' } },
    ];
    expect(categorizeUrl('https://x.com/jyxx/003001/about.html', rules)?.category).toBe('甲');
  });

  it('码表缺失码 → 链不成立 → null', () => {
    expect(categorizeUrl(
      'https://x.com/jyxx/999999/about.html',
      YZ_RULES,
    )).toBeNull();
  });

  it('非法 URL 不抛异常（按原文 path 推导）', () => {
    expect(() => categorizeUrl('not-a-url/jyxx/003001/x.html', YZ_RULES)).not.toThrow();
  });
});

describe('parseCategoryRules', () => {
  it('过滤非对象/无 codeMap 的规则', () => {
    const rules = parseCategoryRules([
      { name: 'a', urlPattern: 'jyxx', codeMap: { '1': 'x' } },
      'bad',
      { name: 'b' },
      null,
    ]);
    expect(rules?.length).toBe(1);
  });

  it('非数组 → null', () => {
    expect(parseCategoryRules('{}')).toBeNull();
    expect(parseCategoryRules(undefined)).toBeNull();
  });
});

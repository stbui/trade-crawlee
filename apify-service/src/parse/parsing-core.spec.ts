/**
 * 离线解析抽取核心（模块 B）单元测试
 *
 * 覆盖 CSS 正则引擎 / XPath 轻量解析器 / 类型转换三条路径，
 * 与 scraper.service 共享同一实现，测试即双引擎行为契约。
 */

import {
  isXPathSelector,
  extractHtmlElements,
  extractFieldValue,
  extractFieldsFromHtml,
  extractAll,
  castField,
} from './parsing-core';

describe('isXPathSelector', () => {
  it('/ 开头识别为 XPath', () => {
    expect(isXPathSelector('/html/body')).toBe(true);
  });

  it('./ 开头识别为 XPath', () => {
    expect(isXPathSelector('./a')).toBe(true);
  });

  it('含 // 识别为 XPath', () => {
    expect(isXPathSelector('div//span')).toBe(true);
  });

  it('括号开头识别为 XPath', () => {
    expect(isXPathSelector('(//div)[1]')).toBe(true);
  });

  it('CSS 选择器不是 XPath', () => {
    expect(isXPathSelector('div')).toBe(false);
    expect(isXPathSelector('.price')).toBe(false);
    expect(isXPathSelector('#name')).toBe(false);
    expect(isXPathSelector('a[href]')).toBe(false);
  });
});

describe('extractHtmlElements — CSS 正则引擎', () => {
  it('标签名提取文本', () => {
    expect(extractHtmlElements('<h1>标题</h1>', 'h1')).toEqual(['标题']);
  });

  it('class 选择器', () => {
    const html = '<div class="price">12.5</div>';
    expect(extractHtmlElements(html, '.price')).toEqual(['12.5']);
  });

  it('id 选择器', () => {
    const html = '<span id="name">张三</span>';
    expect(extractHtmlElements(html, '#name')).toEqual(['张三']);
  });

  it('属性选择器 a[href]', () => {
    const html = '<a href="/detail/1">详情</a>';
    expect(extractHtmlElements(html, 'a[href]')).toEqual(['详情']);
  });

  it('attribute=href 提取链接', () => {
    const html = '<a href="/detail/1">详情</a>';
    expect(extractHtmlElements(html, 'a[href]', 'href')).toEqual(['/detail/1']);
  });

  it('attribute=attr:href 提取链接', () => {
    const html = '<a href="/detail/1">详情</a>';
    expect(extractHtmlElements(html, 'a', 'attr:href')).toEqual(['/detail/1']);
  });

  it('多个匹配返回全部（保持文档顺序）', () => {
    const html = '<a href="1">一</a><a href="2">二</a><a href="3">三</a>';
    expect(extractHtmlElements(html, 'a', 'href')).toEqual(['1', '2', '3']);
  });

  it('不存在的选择器返回空数组', () => {
    expect(extractHtmlElements('<div>x</div>', '.missing')).toEqual([]);
  });
});

describe('extractHtmlElements — XPath 引擎', () => {
  it('绝对路径 //h1', () => {
    expect(extractHtmlElements('<html><body><h1>标题</h1></body></html>', '//h1')).toEqual(['标题']);
  });

  it('属性谓词 [@class="price"]', () => {
    const html = '<div><div class="price">12.5</div></div>';
    expect(extractHtmlElements(html, '//div[@class="price"]')).toEqual(['12.5']);
  });

  it('存在性谓词 [@href]', () => {
    const html = '<a href="x">有</a><span>无</span>';
    expect(extractHtmlElements(html, '//a[@href]')).toEqual(['有']);
  });

  it('contains 谓词', () => {
    const html = '<a href="/detail/1">d1</a><a href="/list">l1</a>';
    expect(extractHtmlElements(html, '//a[contains(@href,"detail")]')).toEqual(['d1']);
  });

  it('位置谓词 [N]', () => {
    const html = '<ul><li>1</li><li>2</li><li>3</li></ul>';
    expect(extractHtmlElements(html, '//li[2]')).toEqual(['2']);
  });

  it('/@attr 提取属性', () => {
    const html = '<a href="/detail/1">详情</a>';
    expect(extractHtmlElements(html, '//a/@href')).toEqual(['/detail/1']);
  });

  it('/text() 提取文本', () => {
    const html = '<h1>标题</h1>';
    expect(extractHtmlElements(html, '//h1/text()')).toEqual(['标题']);
  });

  it('相对路径 ./a（根级元素）', () => {
    expect(extractHtmlElements('<a href="x">链接</a>', './a')).toEqual(['链接']);
  });

  it('attribute 参数覆盖 XPath 末步为属性提取', () => {
    const html = '<a href="/d/1">x</a>';
    expect(extractHtmlElements(html, '//a', 'href')).toEqual(['/d/1']);
  });

  it('不存在的 XPath 返回空数组', () => {
    expect(extractHtmlElements('<div>x</div>', '//h1')).toEqual([]);
  });

  it('非法 XPath 回退 CSS 提取不抛异常', () => {
    expect(() => extractHtmlElements('<div>x</div>', '//a[broken((')).not.toThrow();
  });
});

describe('castField — 类型转换', () => {
  it('空值返回 defaultValue', () => {
    expect(castField('', { type: 'string', defaultValue: '默认' })).toBe('默认');
    expect(castField(null, { type: 'number', defaultValue: 0 })).toBe(0);
    expect(castField(undefined, {})).toBeNull();
  });

  it('number 转换', () => {
    expect(castField('12.5', { type: 'number' })).toBe(12.5);
    expect(castField('abc', { type: 'number' })).toBe(0);
  });

  it('boolean 转换', () => {
    expect(castField('true', { type: 'boolean' })).toBe(true);
    expect(castField('1', { type: 'boolean' })).toBe(true);
    expect(castField('false', { type: 'boolean' })).toBe(false);
  });

  it('date/string 原样字符串化', () => {
    expect(castField(20260101, { type: 'date' })).toBe('20260101');
    expect(castField(12.5, { type: 'string' })).toBe('12.5');
  });

  it('缺省类型按字符串处理', () => {
    expect(castField(42, {})).toBe('42');
  });
});

describe('extractFieldValue — 单字段抽取', () => {
  it('engine=css 显式指定', () => {
    const field = { name: 'title', selector: 'h1', engine: 'css' as const };
    expect(extractFieldValue('<h1>标题</h1>', field)).toBe('标题');
  });

  it('engine=xpath 显式指定', () => {
    const field = { name: 'title', selector: '//h1', engine: 'xpath' as const };
    expect(extractFieldValue('<h1>标题</h1>', field)).toBe('标题');
  });

  it('number 类型自动转换', () => {
    const field = { name: 'price', selector: '.price', type: 'number' as const };
    expect(extractFieldValue('<div class="price">12.5</div>', field)).toBe(12.5);
  });

  it('boolean 类型自动转换', () => {
    const field = { name: 'inStock', selector: '.stock', type: 'boolean' as const };
    expect(extractFieldValue('<div class="stock">true</div>', field)).toBe(true);
  });

  it('attribute=html 取整块 HTML（XPath 定位）', () => {
    const field = { name: 'block', selector: '//div[@class="item"]', attribute: 'html' };
    const html = '<div class="item"><b>加粗</b></div>';
    expect(extractFieldValue(html, field)).toContain('<b>');
    expect(extractFieldValue(html, field)).toContain('加粗');
  });

  it('attribute=html 取整块 HTML（CSS 定位）', () => {
    const field = { name: 'block', selector: 'div.item', attribute: 'html' };
    const html = '<div class="item"><b>加粗</b></div>';
    expect(extractFieldValue(html, field)).toContain('<b>');
  });

  it('attribute=html CSS 块提取支持嵌套 div（不截断在首个闭合标签）', () => {
    const field = { name: 'block', selector: 'div.item', attribute: 'html' };
    const html = '<div class="item"><div class="meta">来源</div><p>正文段落</p></div>';
    expect(extractFieldValue(html, field)).toContain('正文段落');
    expect(extractFieldValue(html, field)).toContain('来源');
  });

  it('attribute=html CSS 块提取支持 CRLF 换行快照', () => {
    const field = { name: 'block', selector: 'div.item', attribute: 'html' };
    const html = '<div class="item">\r\n<h1>标题</h1>\r\n<p>正文</p>\r\n</div>';
    const result = extractFieldValue(html, field);
    expect(result).not.toBeNull();
    expect(String(result)).toContain('正文');
  });

  it('提取不到返回 defaultValue', () => {
    const field = { name: 'title', selector: 'h1', defaultValue: '无标题' };
    expect(extractFieldValue('<div>x</div>', field)).toBe('无标题');
  });

  it('提取不到且无默认值返回 null', () => {
    const field = { name: 'title', selector: 'h1' };
    expect(extractFieldValue('<div>x</div>', field)).toBeNull();
  });
});

describe('extractFieldsFromHtml — 多字段', () => {
  it('按字段配置逐项抽取', () => {
    const html = '<h1>标题</h1><div class="price">9.9</div>';
    const fields = [
      { name: 'title', selector: 'h1' },
      { name: 'price', selector: '.price', type: 'number' as const },
      { name: 'missing', selector: '.nope' },
    ];
    expect(extractFieldsFromHtml(html, fields)).toEqual({
      title: '标题',
      price: 9.9,
      missing: null,
    });
  });
});

describe('extractAll — 列表页链接提取', () => {
  it('提取选择器命中的全部 href（list 规则回注 frontier 用）', () => {
    const html = '<a href="/d/1">1</a><a href="/d/2">2</a>';
    expect(extractAll(html, 'a', 'href')).toEqual(['/d/1', '/d/2']);
  });

  it('XPath 链接提取', () => {
    const html = '<div><a href="/d/1">1</a></div>';
    expect(extractAll(html, '//a/@href')).toEqual(['/d/1']);
  });
});

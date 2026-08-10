/**
 * 公告类型识别单元测试
 *
 * 覆盖：8 类各自命中、混淆场景优先级（候选人 vs 结果、废标 vs 变更、更正 vs 澄清、
 * 成交候选人 vs 成交结果、单一来源）、正文兜底、无法识别返回 null。
 */
import { detectAnnounceType, TENDER_TYPE_LABELS } from './announce-type';

describe('detectAnnounceType — 8 类识别', () => {
  it('招标公告类', () => {
    expect(detectAnnounceType('某某市人民医院门诊楼改造项目公开招标公告')).toBe('tender');
    expect(detectAnnounceType('某某项目竞争性磋商公告')).toBe('tender');
    expect(detectAnnounceType('某某项目询价公告')).toBe('tender');
    expect(detectAnnounceType('某某单位采购公告')).toBe('tender');
  });

  it('资格预审公告', () => {
    expect(detectAnnounceType('某某大桥施工总承包资格预审公告')).toBe('prequal');
  });

  it('澄清答疑', () => {
    expect(detectAnnounceType('某某项目招标文件澄清公告')).toBe('clarification');
    expect(detectAnnounceType('某某项目答疑纪要')).toBe('clarification');
    expect(detectAnnounceType('某某项目补遗公告')).toBe('clarification');
  });

  it('变更公告（更正/补充归入变更，不与澄清混淆）', () => {
    expect(detectAnnounceType('某某项目变更公告')).toBe('change');
    expect(detectAnnounceType('某某项目更正公告')).toBe('change');
    expect(detectAnnounceType('某某项目补充公告')).toBe('change');
  });

  it('中标候选人公示（优先于中标结果）', () => {
    expect(detectAnnounceType('某某项目中标候选人公示')).toBe('candidate');
    expect(detectAnnounceType('某某项目评标结果公示')).toBe('candidate');
    expect(detectAnnounceType('某某项目成交候选人公示')).toBe('candidate');
  });

  it('中标结果公告', () => {
    expect(detectAnnounceType('某某项目中标结果公告')).toBe('result');
    expect(detectAnnounceType('某某项目中标公告')).toBe('result');
    expect(detectAnnounceType('某某项目成交结果公告')).toBe('result');
    expect(detectAnnounceType('某某项目成交公告')).toBe('result');
  });

  it('流标/废标（优先于变更/招标）', () => {
    expect(detectAnnounceType('某某项目废标公告')).toBe('failed');
    expect(detectAnnounceType('某某项目流标公告')).toBe('failed');
    expect(detectAnnounceType('某某项目终止招标公告')).toBe('failed');
    expect(detectAnnounceType('某某项目采购失败公告')).toBe('failed');
  });

  it('单一来源公示', () => {
    expect(detectAnnounceType('某某项目单一来源采购公示')).toBe('single-source');
  });

  it('混淆：废标 vs 变更 vs 招标', () => {
    expect(detectAnnounceType('某某项目废标变更情况说明')).toBe('failed');
    expect(detectAnnounceType('某某项目招标变更公告')).toBe('change');
  });

  it('标题未命中时正文兜底（强信号词）', () => {
    expect(detectAnnounceType('某某项目情况说明', '本项目因投标不足三家流标。')).toBe('failed');
    expect(detectAnnounceType('某某项目情况说明', '正常公告内容无关键词')).toBeNull();
  });

  it('完全无法识别返回 null（含空标题空正文）', () => {
    expect(detectAnnounceType('关于做好节假日期间工作的通知')).toBeNull();
    expect(detectAnnounceType('')).toBeNull();
    expect(detectAnnounceType(undefined as unknown as string)).toBeNull();
  });

  it('标签表齐全（8 类中文名）', () => {
    expect(Object.keys(TENDER_TYPE_LABELS)).toHaveLength(8);
    expect(TENDER_TYPE_LABELS.tender).toBe('招标公告');
    expect(TENDER_TYPE_LABELS.failed).toBe('流标/废标');
  });
});

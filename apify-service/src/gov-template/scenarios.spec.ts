/**
 * 场景标准 Schema 单元测试
 *
 * 覆盖：五大场景齐全、字段名唯一（含公共核）、required 字段存在、分类码表唯一、查询辅助函数。
 */

import {
  GOV_COMMON_FIELDS,
  GOV_SCENARIOS,
  GOV_SCENARIO_LIST,
  getGovScenario,
  getGovScenarioFields,
  getGovScenarioRequiredFields,
  isGovScenarioId,
} from './scenarios';

describe('GOV_SCENARIOS — 场景完整性', () => {
  it('五大场景齐全', () => {
    expect(GOV_SCENARIO_LIST.map((s) => s.id).sort()).toEqual([
      'announcement',
      'consultation',
      'personnel',
      'recruitment',
      'tender',
    ]);
  });

  it('公共核字段名唯一', () => {
    const names = GOV_COMMON_FIELDS.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('每个场景字段名唯一且不与公共核冲突', () => {
    const common = new Set(GOV_COMMON_FIELDS.map((f) => f.name));
    for (const s of GOV_SCENARIO_LIST) {
      const names = s.fields.map((f) => f.name);
      expect(new Set(names).size).toBe(names.length);
      for (const n of names) {
        expect(common.has(n)).toBe(false);
      }
    }
  });

  it('每个场景有中文名与描述', () => {
    for (const s of GOV_SCENARIO_LIST) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.description.length).toBeGreaterThan(0);
    }
  });

  it('required 字段必须存在于字段列表', () => {
    for (const s of GOV_SCENARIO_LIST) {
      const fieldNames = new Set(getGovScenarioFields(s.id).map((f) => f.name));
      for (const f of getGovScenarioRequiredFields(s.id)) {
        expect(fieldNames.has(f.name)).toBe(true);
      }
    }
  });

  it('每个场景至少有一个 required 字段（质检有统计口径）', () => {
    for (const s of GOV_SCENARIO_LIST) {
      expect(getGovScenarioRequiredFields(s.id).length).toBeGreaterThan(0);
    }
  });

  it('分类码表 code 唯一、label 非空', () => {
    for (const s of GOV_SCENARIO_LIST) {
      const codes = s.categories.map((c) => c.code);
      expect(new Set(codes).size).toBe(codes.length);
      expect(codes.length).toBeGreaterThan(0);
      for (const c of s.categories) expect(c.label.length).toBeGreaterThan(0);
    }
  });
});

describe('查询辅助函数', () => {
  it('isGovScenarioId 白名单校验', () => {
    expect(isGovScenarioId('tender')).toBe(true);
    expect(isGovScenarioId('bogus')).toBe(false);
    expect(isGovScenarioId(undefined)).toBe(false);
  });

  it('getGovScenario 未知 id 返回 undefined', () => {
    expect(getGovScenario('tender')?.name).toBe('招投标全量');
    expect(getGovScenario('nope')).toBeUndefined();
  });

  it('getGovScenarioFields = 公共核 + 场景扩展', () => {
    const fields = getGovScenarioFields('tender');
    const names = fields.map((f) => f.name);
    expect(names).toContain('title');
    expect(names).toContain('projectName');
    expect(fields.length).toBe(GOV_COMMON_FIELDS.length + GOV_SCENARIOS.tender.fields.length);
  });

  it('getGovScenarioRequiredFields 仅含 required 字段', () => {
    const req = getGovScenarioRequiredFields('tender');
    expect(req.every((f) => f.required)).toBe(true);
    expect(req.map((f) => f.name)).toContain('title');
    expect(req.map((f) => f.name)).toContain('projectName');
  });
});

/** 政务平台类型定义（与 apify-service gov-template 模块对齐） */

export interface GovField {
  name: string;
  label: string;
  type: 'string' | 'number' | 'date' | 'array' | 'object';
  required?: boolean;
  description?: string;
}

export interface GovCategory {
  code: string;
  label: string;
}

export interface GovQualityThresholds {
  minHitRate: number;
  maxEmptyRate: number;
  completenessDrop: number;
}

export interface GovTemplateConfig {
  crawler: {
    perHostDelayMs: number;
    maxConcurrency: number;
    maxPagesPerRun: number;
    refreshIntervalDays: number;
    respectRobots: boolean;
    snapshot: { keepVersionsPerUrl: number; maxAgeDays: number; storeHeaders: boolean };
    browserConfig?: { urlPatterns: string[] };
  };
  suggestedTasks: Array<{ id: string; name: string; description?: string; rules: unknown[] }>;
  attachmentRules: string[];
  qualityThresholds: GovQualityThresholds;
}

export interface GovTemplateItem {
  id: string;
  name: string;
  description: string;
  scenario: string;
  builtin: boolean;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  fields: GovField[];
  categories: GovCategory[];
  config: GovTemplateConfig;
}

/**
 * Schema 转换工具函数
 */
// SchemaField 类型定义 — 与 styled.ts 保持一致
interface SchemaField {
  key: string; title: string; description: string
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'
  default: unknown; enum?: string[]; minLength?: number; maxLength?: number
  pattern?: string; minimum?: number; maximum?: number
  minItems?: number; maxItems?: number; required?: boolean
  placeholder?: string; children?: SchemaField[]
}

export function schemaToFields(schema: Record<string, unknown> | null | undefined): SchemaField[] {
  if (!schema || !schema.properties) return [];
  const props = schema.properties as Record<string, Record<string, unknown>>;
  const required = (schema.required as string[]) || [];
  return Object.entries(props).map(([key, def]) => {
    const f: SchemaField = {
      key,
      title: (def.title as string) || key,
      description: (def.description as string) || '',
      type: (def.type as SchemaField['type']) || 'string',
      default: def.default,
      enum: def.enum as string[] | undefined,
      required: required.includes(key),
      minLength: def.minLength as number | undefined,
      maxLength: def.maxLength as number | undefined,
      pattern: def.pattern as string | undefined,
      minimum: def.minimum as number | undefined,
      maximum: def.maximum as number | undefined,
      minItems: def.minItems as number | undefined,
      maxItems: def.maxItems as number | undefined,
    };
    if (f.type === 'object' && def.properties && typeof def.properties === 'object') {
      f.children = schemaToFields({ type: 'object', properties: def.properties });
    }
    return f;
  });
}

export function fieldsToSchema(fields: SchemaField[]): Record<string, unknown> {
  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];
  for (const f of fields) {
    const prop: Record<string, unknown> = { type: f.type, title: f.title, description: f.description };
    if (f.default !== undefined && f.default !== '') prop.default = f.default;
    if (f.enum && f.enum.length > 0) prop.enum = f.enum;
    if (f.required) required.push(f.key);
    // Draft 7 校验
    if (f.minLength !== undefined) prop.minLength = f.minLength;
    if (f.maxLength !== undefined) prop.maxLength = f.maxLength;
    if (f.pattern) prop.pattern = f.pattern;
    if (f.minimum !== undefined) prop.minimum = f.minimum;
    if (f.maximum !== undefined) prop.maximum = f.maximum;
    if (f.minItems !== undefined) prop.minItems = f.minItems;
    if (f.maxItems !== undefined) prop.maxItems = f.maxItems;
    // 嵌套对象
    if (f.type === 'object' && f.children && f.children.length > 0) {
      const child = fieldsToSchema(f.children);
      if (child.properties) prop.properties = child.properties;
      if ((child as Record<string, unknown>).required) prop.required = (child as Record<string, unknown>).required;
    }
    properties[f.key] = prop;
  }
  const schema: Record<string, unknown> = { type: 'object', properties, $schema: 'http://json-schema.org/draft-07/schema#' };
  if (required.length > 0) schema.required = required;
  return schema;
}


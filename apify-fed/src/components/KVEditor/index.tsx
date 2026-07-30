'use client';

/**
 * 通用键值对编辑器（KVEditor）
 *
 * 用于编辑 HTTP Headers、查询参数、Form Body 等键值对列表。
 * 支持动态添加/删除/编辑行。
 */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';

export interface KVEditorProps {
  value: { key: string; value: string }[]
  onChange: (v: { key: string; value: string }[]) => void
  keyPlaceholder?: string
  valuePlaceholder?: string
  keyStyle?: 'text' | 'monospace'
  valueStyle?: 'text' | 'monospace'
  readOnly?: boolean
}

export function KVEditor({
  value, onChange,
  keyPlaceholder = 'KEY', valuePlaceholder = 'VALUE',
  keyStyle = 'text', valueStyle = 'monospace',
  readOnly = false,
}: KVEditorProps) {
  const rows = value || [];
  const add = () => onChange([...rows, { key: '', value: '' }]);
  const remove = (i: number) => onChange(rows.filter((_, idx) => idx !== i));
  const update = (i: number, patch: Partial<{ key: string; value: string }>) => {
    const next = [...rows]; next[i] = { ...next[i], ...patch }; onChange(next);
  };

  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', marginBottom: '0.4rem' }}>
          <input
            value={r.key} onChange={e => update(i, { key: e.target.value })}
            placeholder={keyPlaceholder}
            readOnly={readOnly}
            style={{
              flex: 1, padding: '4px 8px', border: '1px solid #d9d9d9', borderRadius: 4,
              fontSize: '1.2rem', fontFamily: keyStyle === 'monospace' ? 'monospace' : undefined,
            }}
          />
          <input
            value={r.value} onChange={e => update(i, { value: e.target.value })}
            placeholder={valuePlaceholder}
            readOnly={readOnly}
            style={{
              flex: 2, padding: '4px 8px', border: '1px solid #d9d9d9', borderRadius: 4,
              fontSize: '1.2rem', fontFamily: valueStyle === 'monospace' ? 'monospace' : undefined,
            }}
          />
          {!readOnly && rows.length > 1 && (
            <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => remove(i)} />
          )}
        </div>
      ))}
      {!readOnly && (
        <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={add}
          style={{ fontSize: '1.1rem', marginTop: '0.2rem' }}>
          添加
        </Button>
      )}
    </div>
  );
}

export default KVEditor;

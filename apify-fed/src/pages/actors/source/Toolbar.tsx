/**
 * 顶部操作栏 — 保存 / 构建 / 运行
 */

import { SaveOutlined, BuildOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { Button } from 'antd';


interface ToolbarProps {
  onSave: () => void
  onBuild: () => void
  onRun: () => void
  saving: boolean
  building: boolean
}

export default function Toolbar({ onSave, onBuild, onRun, saving, building }: ToolbarProps) {
  return (
    <div className="flex items-center justify-between gap-5 border-b border-neutral-200 bg-white pb-3">
      <div className="flex min-w-0 items-center gap-5" />
      <div className="flex shrink-0 items-center gap-2.5">
        <Button icon={<SaveOutlined />} onClick={onSave} loading={saving}>保存</Button>
        <Button type="primary" icon={<BuildOutlined />} onClick={onBuild} loading={building}>构建</Button>
        <Button
          icon={<PlayCircleOutlined />}
          onClick={onRun}
          style={{ background: '#52c41a', borderColor: '#52c41a', color: '#fff' }}
        >
          运行
        </Button>
      </div>
    </div>
  );
}

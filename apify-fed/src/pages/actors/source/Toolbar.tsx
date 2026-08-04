/**
 * 顶部操作栏 — 保存 / 构建 / 运行 / 最后运行记录
 */

import { SaveOutlined, BuildOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { Button } from 'antd';

import { AiToggleBtn } from '@/components/AiChatPanel';


interface ToolbarProps {
  onSave: () => void
  onBuild: () => void
  onRun: () => void
  saving: boolean
  building: boolean
  /** 存在未保存的修改 */
  dirty?: boolean
  /** AI 助手开关（可选） */
  aiOpen?: boolean
  onToggleAi?: () => void
  /** 跳转到最近一次运行记录（可选） */
  onShowLastRun?: () => void
}

export default function Toolbar({ onSave, onBuild, onRun, saving, building, dirty, aiOpen, onToggleAi, onShowLastRun }: ToolbarProps) {
  return (
    <div className="flex items-center justify-between gap-5 border-b border-line bg-surface pb-3">
      <div className="flex min-w-0 items-center gap-5">
        {dirty && <span className="text-xs text-pending">● 未保存</span>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <Button onClick={onShowLastRun}>最后运行记录</Button>
        {onToggleAi && (
          <AiToggleBtn $active={aiOpen} onClick={onToggleAi}>AI</AiToggleBtn>
        )}
        <Button icon={<SaveOutlined />} onClick={onSave} loading={saving}>保存</Button>
        <Button type="primary" icon={<BuildOutlined />} onClick={onBuild} loading={building}>构建</Button>
        <Button
          icon={<PlayCircleOutlined />}
          onClick={onRun}
          type="dashed"
        >
          运行
        </Button>
      </div>
    </div>
  );
}

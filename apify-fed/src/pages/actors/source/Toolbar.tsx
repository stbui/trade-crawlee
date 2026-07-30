/**
 * 顶部操作栏 — 保存 / 构建 / 运行
 */

import { SaveOutlined, BuildOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { Button } from 'antd';

import { TopBar, TopBarLeft, TopBarRight } from './styled';

interface ToolbarProps {
  onSave: () => void
  onBuild: () => void
  onRun: () => void
  saving: boolean
  building: boolean
}

export default function Toolbar({ onSave, onBuild, onRun, saving, building }: ToolbarProps) {
  return (
    <TopBar>
      <TopBarLeft />
      <TopBarRight>
        <Button icon={<SaveOutlined />} onClick={onSave} loading={saving}>保存</Button>
        <Button type="primary" icon={<BuildOutlined />} onClick={onBuild} loading={building}>构建</Button>
        <Button
          icon={<PlayCircleOutlined />}
          onClick={onRun}
          style={{ background: '#52c41a', borderColor: '#52c41a', color: '#fff' }}
        >
          运行
        </Button>
      </TopBarRight>
    </TopBar>
  );
}

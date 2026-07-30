'use client';

import { Typography } from 'antd';

import type { Run } from '@/types';

import { JsonBlock } from './styles';

const { Title } = Typography;

interface InputTabProps {
  run: Run | null
}

export function Input({ run }: InputTabProps) {
  return (
    <div>
      <Title level={5} style={{ marginBottom: '1.2rem' }}>输入</Title>
      <JsonBlock>{JSON.stringify(run?.input || {}, null, 2)}</JsonBlock>
    </div>
  );
}

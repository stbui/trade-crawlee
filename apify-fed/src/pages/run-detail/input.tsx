'use client';

import { Typography } from 'antd';

import type { Run } from '@/types';


const { Title } = Typography;

interface InputTabProps {
  run: Run | null
}

export function Input({ run }: InputTabProps) {
  return (
    <div>
      <Title level={5} className="mb-5">输入</Title>
      <pre className="m-0 max-h-[70vh] overflow-x-auto overflow-y-auto rounded-lg border border-neutral-200 bg-neutral-100 p-6 font-mono text-xl leading-relaxed">{JSON.stringify(run?.input || {}, null, 2)}</pre>
    </div>
  );
}

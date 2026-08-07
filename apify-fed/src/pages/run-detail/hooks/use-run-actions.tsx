import type { MenuProps } from 'antd';
import { useCallback, useMemo } from 'react';

import type { Run } from '@/types';

import { useColors } from '../icons';


interface UseRunActionsOptions {
  run: Run | null
  retryRun: (run: Run, fromStart: boolean) => Promise<string | undefined>
  abortRun: (id: string) => Promise<void>
  refetchRun: () => void
  navigate: (path: string) => void
  modal: { confirm: (opts: Record<string, unknown>) => void }
  message: { success: (msg: string) => void }
  baseRunPath: string
}

export function useRunActions({ run, retryRun, abortRun, refetchRun, navigate, modal, message, baseRunPath }: UseRunActionsOptions) {
  const C = useColors();
  const handleAction = useCallback((key: string) => {
    if (!run) return;
    if (key === 'retry') {
      retryRun(run, false).then(newId => {
        if (newId) navigate(`${baseRunPath}/${newId}`);
      });
    } else if (key === 'retry-from-start') {
      retryRun(run, true).then(newId => {
        if (newId) navigate(`${baseRunPath}/${newId}`);
      });
    } else if (key === 'abort') {
      modal.confirm({
        title: 'Abort this run?',
        content: '该操作将立即停止当前运行，已处理的数据将保留。',
        okText: 'Abort',
        okButtonProps: { danger: true },
        cancelText: 'Cancel',
        onOk: () => abortRun(run.id).then(() => refetchRun()),
      });
    } else if (key === 'open-cli') {
      const cmd = `apify actor run ${run.actorId} -i '${JSON.stringify(run.input ?? {})}'`;
      navigator.clipboard?.writeText(cmd);
      message.success('CLI 命令已复制到剪贴板');
    } else if (key === 'open-new-tab') {
      window.open(`${baseRunPath}/${run.id}#output`, '_blank');
    } else if (key === 'open-live-view') {
      navigate(`${baseRunPath}/${run.id}#live-view`);
    }
  }, [run, retryRun, abortRun, refetchRun, navigate, modal, message, baseRunPath]);

  const actionMenuItems: MenuProps['items'] = useMemo(() => {
    if (!run) return [];
    const items: MenuProps['items'] = [];
    const isRunning = run.status === 'running' || run.status === 'pending';
    const isFinished = ['succeeded', 'failed', 'aborted', 'timeout'].includes(run.status);

    if (isRunning) {
      items.push({ key: 'abort', label: <span style={{ color: C.dangerText }}>中止</span>, danger: true });
    }
    if (isFinished) {
      items.push({ key: 'retry', label: '重试' });
      items.push({ key: 'retry-from-start', label: '从头重试' });
    }
    items.push({ type: 'divider' });
    // crawler run 无 CLI 语义（apify actor run 需要 actorId）
    if (!run.crawlerId) {
      items.push({ key: 'open-cli', label: '在 CLI 中打开' });
    }
    items.push({ key: 'open-new-tab', label: '在新标签页打开' });
    if (isRunning) {
      items.push({ key: 'open-live-view', label: '打开实时视图' });
    }
    return items;
  }, [run]);

  return { handleAction, actionMenuItems };
}

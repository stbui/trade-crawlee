/**
 * useDeleteConfirm — 统一删除确认（单删 + 批量删）
 *
 * 全库曾散布 19+ 处同构 modal.confirm + apiFetch DELETE 块，收敛于此：
 * 文案 / 危险按钮 / 成功提示统一；错误由 apiFetch 全局 toast（此处 catch 静默）。
 */
import { App } from 'antd';

import { apiFetch } from '@/lib/api-client';

interface DeleteConfirmOptions {
  /** 对象类型名（弹窗标题：删除{subject}） */
  subject: string
  /** 对象名（确认文案「」内），缺省用 subject */
  name?: string
  /** DELETE 端点 */
  apiUrl: string
  /** 覆盖默认确认文案 */
  content?: string
  /** 删除成功后回调（刷新/跳转） */
  onDone?: () => void
}

interface BatchDeleteConfirmOptions {
  /** 对象类型名（如「数据集」「任务」） */
  subject: string
  /** id → DELETE 端点 */
  apiUrl: (id: string) => string
  /** 待删除 id 列表 */
  ids: string[]
  /** 删除成功后回调（刷新/清空选中） */
  onDone?: () => void
}

export function useDeleteConfirm() {
  const { modal, message } = App.useApp();

  /** 单个删除确认 */
  const confirmDelete = ({
    subject,
    name,
    apiUrl,
    content,
    onDone,
  }: DeleteConfirmOptions): void => {
    modal.confirm({
      title: `删除${subject}`,
      content: content ?? `确定删除「${name ?? subject}」吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await apiFetch(apiUrl, { method: 'DELETE' });
          message.success('已删除');
          onDone?.();
        } catch { /* apiFetch 已提示错误 */ }
      },
    });
  };

  /** 批量删除确认（循环删除，统计成功数） */
  const confirmBatchDelete = ({
    subject,
    apiUrl,
    ids,
    onDone,
  }: BatchDeleteConfirmOptions): void => {
    const count = ids.length;
    modal.confirm({
      title: '批量删除',
      content: `确定删除选中的 ${count} 个${subject}吗？此操作不可撤销。`,
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        let success = 0;
        for (const id of ids) {
          try {
            await apiFetch(apiUrl(id), { method: 'DELETE' });
            success++;
          } catch { /* 忽略单个失败 */ }
        }
        message.success(`已删除 ${success} 个${subject}`);
        onDone?.();
      },
    });
  };

  return { confirmDelete, confirmBatchDelete };
}

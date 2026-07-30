/**
 * Refine Notification Provider — 封装 antd message
 *
 * 将 Refine 的 notify 调用映射到 antd message API，
 * 统一全局通知样式，替代各页面散落的 App.useApp().message 调用。
 */

import type { NotificationProvider } from '@refinedev/core';
import { message } from 'antd';

export const notificationProvider: NotificationProvider = {
  open: ({ message: msg, type, description, key }) => {
    switch (type) {
      case 'success':
        message.success({ content: description ? `${msg}：${description}` : msg, key });
        break;
      case 'error':
        message.error({ content: description ? `${msg}：${description}` : msg, key, duration: 4 });
        break;
      case 'progress':
        message.loading({ content: msg, key, duration: 0 });
        break;
      default:
        message.open({ content: msg, key });
    }
  },

  close: (key: string) => {
    message.destroy(key);
  },
};

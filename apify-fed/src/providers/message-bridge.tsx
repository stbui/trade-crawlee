'use client';

/**
 * Message Bridge — 非组件环境（data-provider 等模块级工具）获取 antd message API
 *
 * antd v6 静态 message 无法消费动态主题（控制台警告），
 * 且 App.useApp() 只能在组件内调用。此桥接组件在 antd `<App>` 内
 * 挂载并持有 message 实例，供模块级代码调用。
 */
import { App } from 'antd';
import { useEffect } from 'react';

let messageApi: ReturnType<typeof App.useApp>['message'] | null = null;

export function MessageBridge() {
  const { message } = App.useApp();
  useEffect(() => {
    messageApi = message;
    return () => { messageApi = null; };
  }, [message]);
  return null;
}

/** 获取 message API；桥接组件未挂载时返回 null（调用方自行降级） */
export function getAppMessage() {
  return messageApi;
}

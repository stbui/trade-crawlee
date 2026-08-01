/**
 * 全局错误边界
 *
 * 捕获渲染/生命周期错误，避免白屏。
 * 显示错误信息 + 重试/返回按钮。
 */

import { Component, type ReactNode } from 'react';
import { Button, Result, Space } from 'antd';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[ErrorBoundary] 捕获未处理错误:', error);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#f5f5f5]">
        <Result
          status="error"
          title="页面出现错误"
          subTitle={this.state.error.message || '未知错误，请重试'}
          extra={
            <Space>
              <Button type="primary" onClick={this.handleReset}>
                重试
              </Button>
              <Button onClick={() => window.location.assign('/apify')}>
                返回首页
              </Button>
            </Space>
          }
        />
      </div>
    );
  }
}

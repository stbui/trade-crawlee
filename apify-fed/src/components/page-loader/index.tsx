'use client';

import { LoadingOutlined } from '@ant-design/icons';
import { Flex, Spin } from 'antd';
import { memo } from 'react';

/**
 * 全局页面加载态 — antd v6 Spin + 主题自适应
 * 用于 Suspense fallback，路由切换时展示
 */
const PageLoader = memo(() => (
  <Flex
    justify="center"
    align="center"
    style={{
      width: '100%',
      height: '100%',
      minHeight: 320,
    }}
  >
    <Spin
      indicator={<LoadingOutlined spin />}
      size="large"
    />
  </Flex>
));

export default PageLoader;

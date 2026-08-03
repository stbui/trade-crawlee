/**
 * RunsPage — 全局运行记录列表页（薄壳）
 * 数据请求/筛选/工具栏/操作全部内聚在 components/RunsTable，本文件只负责页面骨架。
 */

import { RunsTable } from './list';
import { ContentContainer } from '@/components';

const PageList = ({ title }: { title: string }) => {

  return <ContentContainer>
    <div className="text-lg font-bold py-2" >{title}</div>
    <RunsTable />
  </ContentContainer>
}

export default function RunsPage() {
  return <PageList title="运行记录" />
}

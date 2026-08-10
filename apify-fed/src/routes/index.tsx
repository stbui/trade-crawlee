/**
 * Apify Console 路由配置 — 根据 apify.com/actors 结构设计
 *
 * 路由树：
 *   /apify (Layout)
 *     /              -> Dashboard
 *     /store         -> Store
 *     /actors        -> Actors 列表
 *     /actors/:id    -> Actor 详情 (9 个子页)
 *     /actors/runs   -> 全局 Runs 列表
 *     /actors/tasks  -> Saved Tasks
 *     /actors/integrations
 *     /actors/development -> /my/actors
 *     /actors/insights -> /my/insights
 *     /actors/messaging -> /my/messaging
 *     /schedules
 *     /proxy
 *     /storage
 *     /billing
 *     /settings
 */

import { lazy } from 'react';

import ApifyLayout from '@/layouts/apify-layout';

// ===== 页面组件 — 全部懒加载 =====
const DashboardPage = lazy(() => import('@/pages/dashboard'));
const ActorsListPage = lazy(() => import('@/pages/actor-list'));
const ActorDetailPage = lazy(() => import('@/pages/actor-detail'));
const ActorInputPage = lazy(() => import('@/pages/actors/input'));
const ActorInformationPage = lazy(() => import('@/pages/actors/information'));
const ActorRunsPage = lazy(() => import('@/pages/actors/runs'));
const ActorBuildsPage = lazy(() => import('@/pages/actors/builds'));
const ActorIntegrationsPage = lazy(() => import('@/pages/actors/integrations'));
const ActorMonitoringPage = lazy(() => import('@/pages/actors/monitoring'));
const ActorStatisticsPage = lazy(() => import('@/pages/actors/statistics'));
const ActorSavedTasksPage = lazy(() => import('@/pages/actors/saved-tasks'));
const ActorIssuesPage = lazy(() => import('@/pages/actors/issues'));
const ActorReviewsPage = lazy(() => import('@/pages/actors/reviews'));
const ActorVersionsPage = lazy(() => import('@/pages/actors/versions'));
const ActorSourcePage = lazy(() => import('@/pages/actors/source'));
const ActorRunPage = lazy(() => import('@/pages/actors/run'));
const CrawlersListPage = lazy(() => import('@/pages/crawlers'));
const NewCrawlerPage = lazy(() => import('@/pages/crawlers/new'));
const CrawlerDetailPage = lazy(() => import('@/pages/crawlers/detail'));
const CrawlerConfigPage = lazy(() => import('@/pages/crawlers/config'));
const CrawlerSnapshotsPage = lazy(() => import('@/pages/crawlers/snapshots'));
const CrawlerFrontierPage = lazy(() => import('@/pages/crawlers/frontier'));
const CrawlerRunsPage = lazy(() => import('@/pages/crawlers/runs'));
const CrawlerParseTasksPage = lazy(() => import('@/pages/crawlers/parse-tasks'));
const CrawlerStoragePage = lazy(() => import('@/pages/crawlers/storage'));
const CrawlerAttachmentsPage = lazy(() => import('@/pages/crawlers/attachments'));
const CrawlerQualityPage = lazy(() => import('@/pages/crawlers/quality'));
const GovTemplatesPage = lazy(() => import('@/pages/gov'));
const GovWizardPage = lazy(() => import('@/pages/gov/wizard'));
const GovSitesOverviewPage = lazy(() => import('@/pages/gov/sites'));
const TenderLedgerPage = lazy(() => import('@/pages/industry/tender'));
const ActorEndpointsPage = lazy(() => import('@/pages/actors/endpoints'));
const ActorSettingsPage = lazy(() => import('@/pages/actors/settings'));
const RunsPage = lazy(() => import('@/pages/runs'));
const RunDetailPage = lazy(() => import('@/pages/run-detail'));
const TasksPage = lazy(() => import('@/pages/tasks'));
const TaskDetailPage = lazy(() => import('@/pages/task-detail'));
const TaskInputPage = lazy(() => import('@/pages/task-detail/input'));
const TaskRunsPage = lazy(() => import('@/pages/task-detail/runs'));
const DevelopmentPage = lazy(() => import('@/pages/development'));
const InsightsPage = lazy(() => import('@/pages/insights'));
const InsightsMonetizationPage = lazy(() => import('@/pages/insights/monetization'));
const MessagingPage = lazy(() => import('@/pages/messaging'));
const SchedulesPage = lazy(() => import('@/pages/schedules'));
const ScheduleDetailPage = lazy(() => import('@/pages/schedules/detail'));
const ScheduleNewPage = lazy(() => import('@/pages/schedules/new'));
const ScheduleEditPage = lazy(() => import('@/pages/schedules/edit'));
const ProxyPage = lazy(() => import('@/pages/proxy'));
const ProxyGroupsPage = lazy(() => import('@/pages/proxy/groups'));
const ProxyHTTPSettingsPage = lazy(() => import('@/pages/proxy/http-settings'));
const StoragePage = lazy(() => import('@/pages/storage'));
const DatasetDetailPage = lazy(() => import('@/pages/storage/dataset-detail'));
const KvStoreDetailPage = lazy(() => import('@/pages/storage/kvstore-detail'));
const RequestQueueDetailPage = lazy(() => import('@/pages/storage/queue-detail'));
const BillingPage = lazy(() => import('@/pages/billing'));
const SettingsPage = lazy(() => import('@/pages/settings'));
const StorePage = lazy(() => import('@/pages/store'));
const ActorDevPage = lazy(() => import('@/pages/actor-dev'));
const IntegrationsListPage = lazy(() => import('@/pages/integrations'));

const router = {
  path: 'apify',
  Component: ApifyLayout,
  children: [
    // Dashboard
    { index: true, Component: DashboardPage },

    // Apify Store
    { path: 'store', Component: StorePage },

    // 政务平台（模板建站 / 站点总览）
    { path: 'gov', Component: GovTemplatesPage },
    { path: 'gov/wizard', Component: GovWizardPage },
    { path: 'gov/sites', Component: GovSitesOverviewPage },

    // 行业垂直（招投标台账）
    { path: 'industry/tender', Component: TenderLedgerPage },

    // 爬虫模块（整站采集独立实体）
    { path: 'crawlers', Component: CrawlersListPage },
    { path: 'crawlers/new', Component: NewCrawlerPage },
    {
      path: 'crawlers/:crawlerId',
      Component: CrawlerDetailPage,
      children: [
        { index: true, Component: CrawlerConfigPage },
        { path: 'config', Component: CrawlerConfigPage },
        { path: 'snapshots', Component: CrawlerSnapshotsPage },
        { path: 'frontier', Component: CrawlerFrontierPage },
        { path: 'runs', Component: CrawlerRunsPage },
        { path: 'parse-tasks', Component: CrawlerParseTasksPage },
        { path: 'attachments', Component: CrawlerAttachmentsPage },
        { path: 'quality', Component: CrawlerQualityPage },
        { path: 'storage', Component: CrawlerStoragePage },
      ],
    },

    // Actors 模块
    { path: 'actors', Component: ActorsListPage },
    { path: 'actors/new', Component: ActorDetailPage }, // 新建 Actor
    {
      path: 'actors/:actorId',
      Component: ActorDetailPage,
      children: [
        // Actor 详情子页
        { index: true, Component: ActorSourcePage }, // 默认页 source
        { path: 'source', Component: ActorSourcePage },
        { path: 'run', Component: ActorRunPage },
        { path: 'settings', Component: ActorSettingsPage },
        { path: 'endpoints', Component: ActorEndpointsPage },
        { path: 'input', Component: ActorInputPage },
        { path: 'information', Component: ActorInformationPage },
        { path: 'runs', Component: ActorRunsPage },
        { path: 'runs/:runId', Component: RunDetailPage },
        { path: 'builds', Component: ActorBuildsPage },
        { path: 'builds/:buildVersion', Component: ActorBuildsPage },
        { path: 'versions', Component: ActorVersionsPage },
        { path: 'integrations', Component: ActorIntegrationsPage },
        { path: 'monitoring', Component: ActorMonitoringPage },
        { path: 'statistics', Component: ActorStatisticsPage },
        { path: 'saved-tasks', Component: ActorSavedTasksPage },
        { path: 'issues', Component: ActorIssuesPage },
        { path: 'reviews', Component: ActorReviewsPage },
      ],
    },

    // 全局 Runs / Tasks
    { path: 'actors/runs/:runId', Component: RunDetailPage },
    { path: 'actors/runs', Component: RunsPage },
    { path: 'actors/tasks/:taskId', Component: TaskDetailPage, children: [
      { index: true, Component: TaskInputPage },
      { path: 'input', Component: TaskInputPage },
      { path: 'runs', Component: TaskRunsPage },
    ] },
    { path: 'actors/tasks', Component: TasksPage },
    { path: 'actors/integrations', Component: IntegrationsListPage },

    // Development 展开页
    { path: 'actors/dev', Component: ActorDevPage },
    { path: 'my/actors', Component: DevelopmentPage },
    { path: 'my/insights', Component: InsightsPage, children: [
      { path: 'monetization', Component: InsightsMonetizationPage },
    ] },
    { path: 'my/messaging', Component: MessagingPage },

    // 底部导航页
    { path: 'schedules/new', Component: ScheduleNewPage },
    { path: 'schedules/:id/edit', Component: ScheduleEditPage },
    { path: 'schedules/:scheduleId', Component: ScheduleDetailPage },
    { path: 'schedules', Component: SchedulesPage },
    { path: 'proxy', Component: ProxyPage, children: [
      { path: 'groups', Component: ProxyGroupsPage },
      { path: 'http-settings', Component: ProxyHTTPSettingsPage },
    ] },
    { path: 'storage/datasets/:storageId', Component: DatasetDetailPage },
    { path: 'storage/kv-stores/:storageId', Component: KvStoreDetailPage },
    { path: 'storage/queues/:storageId', Component: RequestQueueDetailPage },
    { path: 'storage', Component: StoragePage, children: [
      { path: 'kv-stores', Component: StoragePage },
      { path: 'queues', Component: StoragePage },
    ] },
    { path: 'billing', Component: BillingPage },
    { path: 'settings/:tab?', Component: SettingsPage },
  ],
};

export default router;

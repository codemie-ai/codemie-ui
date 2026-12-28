// Copyright 2026 EPAM Systems, Inc. ("EPAM")
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

import { createBrowserRouter, Navigate, Outlet, RouteObject, redirect } from 'react-router'

import SignInPage from '@/authentication/local/SignInPage'
import SignUpPage from '@/authentication/local/SignUpPage'
import { AssistantTab, SettingsTab } from '@/constants'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import {
  ANALYTICS,
  ANALYTICS_EDIT_DASHBOARD,
  ANALYTICS_NEW_DASHBOARD,
  APPLICATION_FEDERATION,
  APPLICATION_IFRAME,
  APPLICATIONS,
  CLONE_DATA_SOURCE,
  CODEMINIONS_ADMIN_PATH,
  COHORTS_MANAGEMENT,
  COHORTS_MANAGEMENT_CREATE,
  COHORTS_MANAGEMENT_EDIT,
  COHORTS_MANAGEMENT_MEMBERS,
  COHORTS_MANAGEMENT_MODELS,
  COHORTS_MANAGEMENT_OVERVIEW,
  COHORTS_PATH,
  HOSTED_APPLICATION,
  HOSTED_APPLICATION_EDIT,
  HOSTED_APPLICATION_MANAGE,
  HOSTED_APPLICATION_PREVIEW,
  HOSTED_APPLICATION_SHARE,
  HOSTED_APPLICATION_VIEW,
  HOSTED_APPLICATIONS,
  HOSTED_APPLICATIONS_FAVORITES,
  HOSTED_APPLICATIONS_MARKETPLACE,
  HOSTED_APPLICATIONS_NEW,
  HOSTED_APPLICATIONS_PLATFORM,
  HOSTED_APPLICATIONS_PROJECT,
  HOSTED_APPLICATIONS_SHARED,
  MARKETPLACE_MANAGEMENT_PATH,
  NEW_CODEMINION,
  VIEW_WORKFLOW,
  WOKRFLOW_EXECUTIONS,
} from '@/constants/routes'
import AnalyticsDashboardFormPage from '@/pages/analytics/AnalyticsDashboardFormPage'
import AnalyticsPage from '@/pages/analytics/AnalyticsPage'
import ApplicationFederationPage from '@/pages/applications/ApplicationFederationPage'
import ApplicationIframePage from '@/pages/applications/ApplicationIframePage'
import ApplicationsPage from '@/pages/applications/ApplicationsPage'
import { APPS_ROOT } from '@/pages/applications/applicationsRoutes'
import EditHostedApplicationPage from '@/pages/applications/hosted/EditHostedApplicationPage'
import HostedApplicationDetails from '@/pages/applications/hosted/HostedApplicationDetails'
import HostedApplicationViewer from '@/pages/applications/hosted/HostedApplicationViewer'
import HostedSharePage from '@/pages/applications/hosted/HostedSharePage'
import { hostedRoutes } from '@/pages/applications/hosted/hostedRoutes'
import NewHostedApplicationPage from '@/pages/applications/hosted/NewHostedApplicationPage'
import AssistantChatStartPage from '@/pages/assistants/AssistantChatStartPage'
import AssistantDetailsPage from '@/pages/assistants/AssistantDetailsPage'
import AssistantsListPage from '@/pages/assistants/AssistantsListPage'
import EditAssistantPage from '@/pages/assistants/EditAssistantPage'
import EditRemoteAssistantPage from '@/pages/assistants/EditRemoteAssistantPage'
import NewAssistantPage from '@/pages/assistants/NewAssistantPage'
import NewRemoteAssistantPage from '@/pages/assistants/NewRemoteAssistantPage'
import Chat from '@/pages/chat/ChatPage'
import SharedChatPage from '@/pages/chat/SharedChatPage'
import DataSourceCreatePage from '@/pages/dataSources/DataSourceCreatePage'
import DataSourceDetailsPage from '@/pages/dataSources/DataSourceDetailsPage'
import DataSourceEditPage from '@/pages/dataSources/DataSourceEditPage'
import DataSourcesPage from '@/pages/dataSources/DataSourcesPage'
import ErrorPage from '@/pages/error/ErrorPage'
import FavoritesPage from '@/pages/favorites/FavoritesPage'
import HelpPage from '@/pages/help/HelpPage'
import ReadOnlyModelsCatalogPage from '@/pages/help/ModelsCatalog/ReadOnlyModelsCatalogPage'
import EditProjectIntegrationPage from '@/pages/integrations/EditProjectIntegrationPage'
import EditUserIntegrationPage from '@/pages/integrations/EditUserIntegrationPage'
import IntegrationsPage from '@/pages/integrations/IntegrationsPage'
import KataDetailView from '@/pages/katas/components/KataDetailView'
import EditKataPage from '@/pages/katas/EditKataPage'
import KatasPage, { KatasCategory } from '@/pages/katas/KatasPage'
import NewKataPage from '@/pages/katas/NewKataPage'
import LoginSuccessPage from '@/pages/login-success/LoginSuccessPage'
import ReleaseNotesPage from '@/pages/releaseNotes/ReleaseNotesPage'
import EditProjectSchedulerPage from '@/pages/schedulers/EditProjectSchedulerPage'
import EditUserSchedulerPage from '@/pages/schedulers/EditUserSchedulerPage'
import NewSchedulerPage from '@/pages/schedulers/NewSchedulerPage'
import SchedulerRunDetailsPage from '@/pages/schedulers/SchedulerRunDetailsPage'
import SchedulerRunHistoryPage from '@/pages/schedulers/SchedulerRunHistoryPage'
import SchedulersPage from '@/pages/schedulers/SchedulersPage'
import AdministrationPage from '@/pages/settings/AdministrationPage'
import ActivityEventsPage from '@/pages/settings/administration/ActivityEventsPage'
import BudgetsManagementPage from '@/pages/settings/administration/BudgetsManagementPage'
import CategoriesManagementPage from '@/pages/settings/administration/CategoriesManagementPage'
import CostCenterDetailsPage from '@/pages/settings/administration/CostCenterDetailsPage'
import CostCentersManagementPage from '@/pages/settings/administration/CostCentersManagementPage'
import CustomerConfigurationPage from '@/pages/settings/administration/CustomerConfigurationPage'
import CodeMinionsAdminPage from '@/pages/settings/administration/codeminions/CodeMinionsAdminPage'
import CohortDetailsPage from '@/pages/settings/administration/cohortsManagement/CohortDetailsPage'
import CohortsManagementPage from '@/pages/settings/administration/cohortsManagement/CohortsManagementPage'
import CreateCohortPage from '@/pages/settings/administration/cohortsManagement/CreateCohortPage'
import EditCohortPage from '@/pages/settings/administration/cohortsManagement/EditCohortPage'
import MarketplaceAssistantsPage from '@/pages/settings/administration/MarketplaceAssistantsPage'
import MarketplaceCleanupPage from '@/pages/settings/administration/MarketplaceCleanupPage'
import MarketplaceOverviewPage from '@/pages/settings/administration/MarketplaceOverviewPage'
import MCPManagementPage from '@/pages/settings/administration/MCPManagementPage'
import ModelsManagementPage from '@/pages/settings/administration/ModelsManagementPage'
import MarketplaceManagementLayout from '@/pages/settings/administration/marketplaceManagement/MarketplaceManagementLayout'
import MarketplaceSettingsTab from '@/pages/settings/administration/marketplaceManagement/MarketplaceSettingsTab'
import ProjectDetailsPage from '@/pages/settings/administration/ProjectDetailsPage'
import ProvidersCreatePage from '@/pages/settings/administration/ProvidersCreatePage'
import ProvidersEditPage from '@/pages/settings/administration/ProvidersEditPage'
import ProvidersManagementPage from '@/pages/settings/administration/ProvidersManagementPage'
import ProvidersViewPage from '@/pages/settings/administration/ProvidersViewPage'
import ProjectsManagementFull from '@/pages/settings/administration/projectsManagement/ProjectsManagementFull'
import UsersManagementPage from '@/pages/settings/administration/UsersManagementPage'
import {
  AwsAgentCoreRuntimeDetailPage,
  AwsAgentCoreRuntimesListPage,
  AwsAgentCoreRuntimesSettingsPage,
  AwsAssistantsPage,
  AwsDataSourcesPage,
  AwsGuardrailsPage,
  AwsWorkflowsPage,
} from '@/pages/settings/aws'
import ProfilePage from '@/pages/settings/ProfilePage'
import { SkillTab } from '@/pages/skills/components/SkillsNavigation'
import EditSkillPage from '@/pages/skills/EditSkillPage'
import NewSkillPage from '@/pages/skills/NewSkillPage'
import SkillDetailsPage from '@/pages/skills/SkillDetailsPage'
import SkillsListPage from '@/pages/skills/SkillsListPage'
import TermsAndConditionsPage from '@/pages/terms/TermsAndConditionsPage'
import { WORKFLOW_LIST_SCOPE } from '@/pages/workflows/constants'
import EditWorkflowPage from '@/pages/workflows/EditWorkflowPage'
import NewWorkflowPage from '@/pages/workflows/NewWorkflowPage'
import ViewWorkflowTemplatePage from '@/pages/workflows/ViewWorkflowTemplatePage'
import WorkflowDetailsPage from '@/pages/workflows/WorkflowDetailsPage'
import WorkflowsListPage from '@/pages/workflows/WorkflowsListPage'
import { setRouter } from '@/routerInstance'

import App from './App'
import { CoreGuard } from './components/CoreGuard'
import { FeatureGuard } from './components/FeatureGuard'
import { PlatformAdminGuard } from './components/PlatformAdminGuard'
import { useCoreAvailable } from './hooks/useFeatureFlags'
import NewIntegrationPage from './pages/integrations/NewIntegrationPage'

const chatRoutes: RouteObject[] = [
  {
    id: 'new-chat',
    path: 'chats',
    Component: Chat,
  },
  {
    id: 'chats',
    path: 'chats/:id',
    Component: Chat,
  },
  {
    id: 'chats-detail',
    path: 'chats/:id',
    Component: Chat,
  },
  {
    id: 'shared-chat',
    path: '/share/conversations/:token',
    Component: SharedChatPage,
  },
]

const assistantRoutes: RouteObject[] = [
  {
    id: 'assistants',
    path: 'assistants',
    element: <AssistantsListPage tab={AssistantTab.ALL} />,
  },
  {
    id: 'assistants-project',
    path: 'assistants/project',
    element: <AssistantsListPage tab={AssistantTab.ALL} />,
  },
  {
    id: 'assistants-marketplace',
    path: 'assistants/marketplace',
    element: <AssistantsListPage tab={AssistantTab.MARKETPLACE} />,
  },
  {
    id: 'assistants-templates',
    path: 'assistants/templates',
    element: <AssistantsListPage tab={AssistantTab.TEMPLATES} />,
  },
  {
    id: 'new-assistant',
    path: 'assistants/new',
    Component: NewAssistantPage,
  },
  {
    id: 'new-remote-assistant',
    path: 'assistants/remote/new',
    Component: NewRemoteAssistantPage,
  },
  {
    id: NEW_CODEMINION,
    path: 'assistants/codeminion/new',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.CODEMINIONS}>
        <NewAssistantPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'new-assistant-from-template',
    path: 'assistants/from-template/:slug',
    Component: NewAssistantPage,
  },
  {
    id: 'assistant',
    path: '/assistants/:id',
    Component: AssistantDetailsPage,
  },
  {
    id: 'assistant-template',
    path: 'assistants/templates/:id',
    element: <AssistantDetailsPage isTemplate />,
  },
  {
    id: 'clone-assistant',
    path: 'assistants/:id/clone',
    Component: NewAssistantPage,
  },
  {
    id: 'edit-assistant',
    path: 'assistants/:id/edit',
    Component: EditAssistantPage,
  },
  {
    id: 'edit-remote-assistant',
    path: 'assistants/remote/:id/edit',
    Component: EditRemoteAssistantPage,
  },
  // Human-readable routes, alongside the GUID routes above (both work). Least-specific under
  // /assistants, so the static routes rank higher; getAssistantLink.tsx skips readable links
  // for reserved project/slug values that would otherwise be shadowed.
  {
    id: 'assistant-by-slug',
    path: 'assistants/:projectName/:slug',
    Component: AssistantDetailsPage,
  },
  {
    id: 'edit-assistant-by-slug',
    path: 'assistants/:projectName/:slug/edit',
    Component: EditAssistantPage,
  },
  {
    id: 'start-assistant-chat',
    path: 'assistants/:slug/start',
    Component: AssistantChatStartPage,
  },
  {
    id: 'assistants-favorites',
    path: 'assistants/favorites',
    element: <AssistantsListPage tab={AssistantTab.FAVORITES} />,
  },
]

const skillRoutes: RouteObject[] = [
  {
    id: 'skills',
    path: 'skills',
    element: <SkillsListPage tab={SkillTab.PROJECT} />,
  },
  {
    id: 'skills-project',
    path: 'skills/project',
    element: <SkillsListPage tab={SkillTab.PROJECT} />,
  },
  {
    id: 'skills-marketplace',
    path: 'skills/marketplace',
    element: <SkillsListPage tab={SkillTab.MARKETPLACE} />,
  },
  {
    id: 'skills-favorites',
    path: 'skills/favorites',
    element: <SkillsListPage tab={SkillTab.FAVORITES} />,
  },
  {
    id: 'new-skill',
    path: 'skills/new',
    Component: NewSkillPage,
  },
  {
    id: 'skill-details',
    path: 'skills/:id',
    Component: SkillDetailsPage,
  },
  {
    id: 'edit-skill',
    path: 'skills/:id/edit',
    Component: EditSkillPage,
  },
]

const integrationRoutes: RouteObject[] = [
  {
    id: 'integrations',
    path: 'integrations',
    Component: IntegrationsPage,
  },
  {
    id: 'new-integration',
    path: '/integrations/new',
    Component: NewIntegrationPage,
  },
  {
    id: 'new-user-integration',
    path: '/integrations/user/new',
    Component: NewIntegrationPage,
  },
  {
    id: 'edit-user-integration',
    path: '/integrations/user/edit',
    Component: EditUserIntegrationPage,
  },
  {
    id: 'new-project-integration',
    path: '/integrations/project/new',
    Component: NewIntegrationPage,
  },
  {
    id: 'edit-project-integration',
    path: '/integrations/project/edit',
    Component: EditProjectIntegrationPage,
  },
]

const dataSourcesSurfaceFlags = [
  FEATURE_FLAGS.KNOWLEDGE_BASES,
  FEATURE_FLAGS.DATASOURCES,
  FEATURE_FLAGS.CODE_INDEXING,
]

const dataSourceRoutes: RouteObject[] = [
  {
    id: 'data-sources',
    path: 'data-sources',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <DataSourcesPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'data-source-details',
    path: 'data-sources/:id',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <DataSourceDetailsPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'edit-data-source',
    path: 'data-sources/:id/edit',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <DataSourceEditPage />
      </FeatureGuard>
    ),
  },
  {
    id: CLONE_DATA_SOURCE,
    path: 'data-sources/:id/clone',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <DataSourceCreatePage />
      </FeatureGuard>
    ),
  },
  {
    id: 'create-data-source',
    path: 'data-sources/create',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <DataSourceCreatePage />
      </FeatureGuard>
    ),
  },
]

const schedulerRoutes: RouteObject[] = [
  {
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.SCHEDULERS_VIEW}>
        <Outlet />
      </FeatureGuard>
    ),
    children: [
      {
        id: 'schedulers',
        path: 'schedulers',
        Component: SchedulersPage,
      },
      {
        id: 'scheduler-new',
        path: 'schedulers/new',
        Component: NewSchedulerPage,
      },
      {
        path: 'schedulers/user/new',
        loader: () => redirect('/schedulers/new?scope=user'),
      },
      {
        path: 'schedulers/project/new',
        loader: () => redirect('/schedulers/new?scope=project'),
      },
      {
        id: 'scheduler-user-edit',
        path: '/schedulers/user/edit',
        Component: EditUserSchedulerPage,
      },
      {
        id: 'scheduler-project-edit',
        path: '/schedulers/project/edit',
        Component: EditProjectSchedulerPage,
      },
      {
        id: 'scheduler-runs',
        path: 'schedulers/:schedulerId/runs',
        Component: SchedulerRunHistoryPage,
      },
      {
        id: 'scheduler-run-details',
        path: 'schedulers/:schedulerId/runs/:runId',
        Component: SchedulerRunDetailsPage,
      },
    ],
  },
]

const katasRoutes: RouteObject[] = [
  {
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.KATAS}>
        <Outlet />
      </FeatureGuard>
    ),
    children: [
      {
        id: 'katas',
        path: 'katas',
        Component: KatasPage,
      },
      {
        id: 'new-kata',
        path: 'katas/new',
        Component: NewKataPage,
      },
      {
        id: 'edit-kata',
        path: 'katas/:kataId/edit',
        Component: EditKataPage,
      },
      {
        id: 'katas-in-progress',
        path: 'katas/in-progress',
        element: <KatasPage category={KatasCategory.IN_PROGRESS} />,
      },
      {
        id: 'katas-completed',
        path: 'katas/completed',
        element: <KatasPage category={KatasCategory.COMPLETED} />,
      },
      {
        id: 'katas-leaderboard',
        path: 'katas/leaderboard',
        element: <KatasPage category={KatasCategory.LEADERBOARD} />,
      },
      {
        id: 'kata-detail',
        path: 'katas/:kataId',
        Component: KataDetailView,
      },
    ],
  },
]

const workflowRoutes: RouteObject[] = [
  {
    id: 'workflows',
    path: 'workflows',
    loader: () => redirect('/workflows/my'),
  },
  {
    id: 'workflows-all',
    path: 'workflows/all',
    element: <WorkflowsListPage scope={WORKFLOW_LIST_SCOPE.ALL} />,
  },
  {
    id: 'workflows-my',
    path: 'workflows/my',
    element: <WorkflowsListPage scope={WORKFLOW_LIST_SCOPE.MY} />,
  },
  {
    id: 'workflows-templates',
    path: 'workflows/templates',
    element: <WorkflowsListPage scope={WORKFLOW_LIST_SCOPE.TEMPLATES} />,
  },
  {
    id: 'workflows-favorites',
    path: 'workflows/favorites',
    element: <WorkflowsListPage scope={WORKFLOW_LIST_SCOPE.MY} isFavorites />,
  },
  {
    id: 'workflows-marketplace',
    path: 'workflows/marketplace',
    element: <WorkflowsListPage scope={WORKFLOW_LIST_SCOPE.MARKETPLACE} />,
  },
  {
    id: 'new-workflow',
    path: 'workflows/new',
    Component: NewWorkflowPage,
  },
  {
    id: 'new-workflow-from-template',
    path: 'workflows/from-template/:slug',
    Component: NewWorkflowPage,
  },
  {
    id: 'clone-workflow',
    path: 'workflows/:id/clone',
    Component: NewWorkflowPage,
  },
  {
    id: 'edit-workflow',
    path: 'workflows/:id/edit',
    Component: EditWorkflowPage,
  },
  {
    id: VIEW_WORKFLOW,
    path: 'workflows/:workflowId',
    Component: WorkflowDetailsPage,
  },
  {
    id: WOKRFLOW_EXECUTIONS,
    path: 'workflows/:workflowId/workflow-executions/:executionId?',
    Component: WorkflowDetailsPage,
  },
  {
    id: 'view-workflow-template',
    path: 'workflows/templates/:slug',
    Component: ViewWorkflowTemplatePage,
  },
]

// `/apps` is the canonical Applications area: the catalog, its collections, and the
// hosted applications themselves. Platform applications still open under `/applications/...`.
const APPS_PATH = APPS_ROOT.replace(/^\//, '')

const catalogRoute = (id: string, path: string): RouteObject => ({
  id,
  path,
  Component: ApplicationsPage,
})

const applicationRoutes: RouteObject[] = [
  catalogRoute(HOSTED_APPLICATIONS, APPS_PATH),
  catalogRoute(HOSTED_APPLICATIONS_PROJECT, `${APPS_PATH}/project`),
  catalogRoute(HOSTED_APPLICATIONS_MARKETPLACE, `${APPS_PATH}/marketplace`),
  catalogRoute(HOSTED_APPLICATIONS_SHARED, `${APPS_PATH}/shared`),
  catalogRoute(HOSTED_APPLICATIONS_FAVORITES, `${APPS_PATH}/favorites`),
  catalogRoute(HOSTED_APPLICATIONS_PLATFORM, `${APPS_PATH}/platform`),
  {
    id: HOSTED_APPLICATIONS_NEW,
    path: `${APPS_PATH}/new`,
    Component: NewHostedApplicationPage,
  },
  {
    id: HOSTED_APPLICATION_SHARE,
    path: hostedRoutes.share.path.replace(/^\//, ''),
    Component: HostedSharePage,
  },
  {
    // The details page moved from `/apps/:id/manage` to `/apps/:id`; keep old links working.
    id: HOSTED_APPLICATION_MANAGE,
    path: `${APPS_PATH}/:id/manage`,
    loader: ({ params }) => redirect(hostedRoutes.details(encodeURIComponent(params.id ?? ''))),
  },
  {
    id: HOSTED_APPLICATION_EDIT,
    path: `${APPS_PATH}/:id/edit`,
    Component: EditHostedApplicationPage,
  },
  {
    id: HOSTED_APPLICATION_VIEW,
    // The page the application shows follows the route: /apps/<id>/view/docs/a
    path: `${APPS_PATH}/:id/view/*`,
    Component: HostedApplicationViewer,
  },
  {
    // The standalone launch page is gone; hosted apps open only inside CodeMie.
    path: `${APPS_PATH}/:id/standalone`,
    loader: ({ params }) => redirect(hostedRoutes.view(encodeURIComponent(params.id ?? ''))),
  },
  {
    id: HOSTED_APPLICATION_PREVIEW,
    path: `${APPS_PATH}/:id/preview/:versionId/*`,
    Component: HostedApplicationViewer,
  },
  {
    // Static siblings such as `new`, `share/:token` and the collections rank above this param.
    id: HOSTED_APPLICATION,
    path: `${APPS_PATH}/:id`,
    Component: HostedApplicationDetails,
  },
  {
    // The Applications list moved to `/apps`; keep old links and bookmarks working.
    id: APPLICATIONS,
    path: 'applications',
    loader: () => redirect(APPS_ROOT),
  },
  {
    id: APPLICATION_FEDERATION,
    path: 'applications/:slug',
    Component: ApplicationFederationPage,
  },
  {
    id: APPLICATION_IFRAME,
    path: 'applications/iframe/:slug',
    Component: ApplicationIframePage,
  },
]

const settingsRoutes: RouteObject[] = [
  {
    id: 'settings',
    path: '/settings/profile',
    Component: ProfilePage,
  },
  {
    id: 'projects-management',
    path: '/settings/administration/projects',
    Component: ProjectsManagementFull,
  },
  {
    id: 'customer-configuration',
    path: '/settings/administration/customer-configuration',
    Component: CustomerConfigurationPage,
  },
  {
    id: 'projects-management-detail',
    path: '/settings/administration/projects/:projectName',
    Component: ProjectDetailsPage,
  },
  {
    id: 'projects-management-overview',
    path: '/settings/administration/projects/:projectName/overview',
    Component: ProjectDetailsPage,
  },
  {
    id: 'projects-management-members',
    path: '/settings/administration/projects/:projectName/members',
    Component: ProjectDetailsPage,
  },
  {
    id: 'projects-management-models',
    path: '/settings/administration/projects/:projectName/models',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.PROJECT_MODEL_OVERRIDE}>
        <ProjectDetailsPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'projects-management-budgets',
    path: '/settings/administration/projects/:projectName/budgets',
    Component: ProjectDetailsPage,
  },
  {
    id: 'projects-management-integrations',
    path: '/settings/administration/projects/:projectName/integrations',
    Component: ProjectDetailsPage,
  },
  {
    id: 'projects-management-audit',
    path: '/settings/administration/projects/:projectName/audit',
    Component: ProjectDetailsPage,
  },
  {
    id: 'cost-centers-management',
    path: '/settings/administration/cost-centers',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COST_CENTERS}>
        <CostCentersManagementPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'cost-centers-management-detail',
    path: '/settings/administration/cost-centers/:costCenterId',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COST_CENTERS}>
        <CostCenterDetailsPage />
      </FeatureGuard>
    ),
  },
  {
    id: COHORTS_MANAGEMENT,
    path: COHORTS_PATH,
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COHORTS}>
        <PlatformAdminGuard>
          <CohortsManagementPage />
        </PlatformAdminGuard>
      </FeatureGuard>
    ),
  },
  {
    // Registered before any `/cohorts/:cohortId` route so "new" is never read as an id.
    id: COHORTS_MANAGEMENT_CREATE,
    path: `${COHORTS_PATH}/new`,
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COHORTS}>
        <PlatformAdminGuard>
          <CreateCohortPage />
        </PlatformAdminGuard>
      </FeatureGuard>
    ),
  },
  {
    id: COHORTS_MANAGEMENT_EDIT,
    path: `${COHORTS_PATH}/:cohortId/edit`,
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COHORTS}>
        <PlatformAdminGuard>
          <EditCohortPage />
        </PlatformAdminGuard>
      </FeatureGuard>
    ),
  },
  {
    id: COHORTS_MANAGEMENT_OVERVIEW,
    path: `${COHORTS_PATH}/:cohortId`,
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COHORTS}>
        <PlatformAdminGuard>
          <CohortDetailsPage />
        </PlatformAdminGuard>
      </FeatureGuard>
    ),
  },
  {
    id: COHORTS_MANAGEMENT_MEMBERS,
    path: `${COHORTS_PATH}/:cohortId/members`,
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COHORTS}>
        <PlatformAdminGuard>
          <CohortDetailsPage />
        </PlatformAdminGuard>
      </FeatureGuard>
    ),
  },
  {
    id: COHORTS_MANAGEMENT_MODELS,
    path: `${COHORTS_PATH}/:cohortId/models`,
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.COHORTS}>
        <PlatformAdminGuard>
          <CohortDetailsPage />
        </PlatformAdminGuard>
      </FeatureGuard>
    ),
  },
  {
    id: 'activity-events',
    path: '/settings/administration/activity-events',
    Component: ActivityEventsPage,
  },
  {
    id: 'budgets-management',
    path: '/settings/administration/budgets',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.BUDGET_MANAGEMENT}>
        <BudgetsManagementPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'administration-users',
    path: '/settings/administration/users',
    element: <UsersManagementPage />,
  },
  {
    id: SettingsTab.CODEMINIONS,
    path: CODEMINIONS_ADMIN_PATH,
    Component: CodeMinionsAdminPage,
  },
  {
    // Single layout route: SettingsLayout + the tab bar are rendered once
    // here, so the chrome cannot drift between the three tabs.
    path: MARKETPLACE_MANAGEMENT_PATH,
    // Gated at the route as well as in the settings sidebar, so a direct URL
    // cannot reach the pages while the flag is off.
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.MARKETPLACE_MANAGEMENT}>
        <MarketplaceManagementLayout />
      </FeatureGuard>
    ),
    children: [
      {
        id: SettingsTab.MARKETPLACE_MANAGEMENT_OVERVIEW,
        index: true,
        Component: MarketplaceOverviewPage,
      },
      {
        id: SettingsTab.MARKETPLACE_MANAGEMENT_ASSISTANTS,
        path: 'marketplace-assistants',
        Component: MarketplaceAssistantsPage,
      },
      {
        // Redirect old /pending path to the replacement tab so that bookmarks
        // and in-product links from other services continue to work.
        path: 'pending',
        element: <Navigate to="../marketplace-assistants" replace />,
      },
      {
        id: SettingsTab.MARKETPLACE_MANAGEMENT_CLEANUP,
        path: 'cleanup',
        Component: MarketplaceCleanupPage,
      },
      {
        id: 'marketplace-management-settings',
        path: 'settings',
        Component: MarketplaceSettingsTab,
      },
    ],
  },
  {
    path: '/settings/administration/mcps',
    element: (
      <FeatureGuard featureFlags={[FEATURE_FLAGS.MCP_CONNECT, FEATURE_FLAGS.ENTERPRISE_EDITION]}>
        <MCPManagementPage />
      </FeatureGuard>
    ),
  },
  {
    path: '/settings/administration/categories',
    Component: CategoriesManagementPage,
  },
  {
    id: 'models-management',
    path: '/settings/administration/models',
    Component: ModelsManagementPage,
  },
  {
    id: 'providers-management',
    path: '/settings/administration/providers',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <ProvidersManagementPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'providers-create',
    path: '/settings/administration/providers/new',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <ProvidersCreatePage />
      </FeatureGuard>
    ),
  },
  {
    id: 'providers-view',
    path: '/settings/administration/providers/:id',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <ProvidersViewPage />
      </FeatureGuard>
    ),
  },
  {
    id: 'providers-edit',
    path: '/settings/administration/providers/:id/edit',
    element: (
      <FeatureGuard featureFlags={dataSourcesSurfaceFlags} match="any">
        <ProvidersEditPage />
      </FeatureGuard>
    ),
  },
  {
    path: '/settings/administration',
    Component: AdministrationPage,
  },
]

const awsSettingsRoutes: RouteObject[] = [
  {
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.VENDOR_INTEGRATION_AWS}>
        <Outlet />
      </FeatureGuard>
    ),
    children: [
      {
        id: 'aws-assistant-settings',
        path: 'settings/aws/assistants',
        Component: AwsAssistantsPage,
      },
      {
        id: 'aws-assistant-settings-detail',
        path: 'settings/aws/assistants/:settingId',
        Component: AwsAssistantsPage,
      },
      {
        path: 'settings/aws/assistants/:settingId/:agentId',
        Component: AwsAssistantsPage,
      },
      {
        id: 'aws-workflow-settings',
        path: 'settings/aws/workflows',
        Component: AwsWorkflowsPage,
      },
      {
        id: 'aws-workflow-settings-detail',
        path: 'settings/aws/workflows/:settingId',
        Component: AwsWorkflowsPage,
      },
      {
        path: 'settings/aws/workflows/:settingId/:flowId',
        Component: AwsWorkflowsPage,
      },
      {
        id: 'aws-data-source-settings',
        path: 'settings/aws/data-sources',
        Component: AwsDataSourcesPage,
      },
      {
        id: 'aws-data-source-settings-detail',
        path: 'settings/aws/data-sources/:settingId',
        Component: AwsDataSourcesPage,
      },
      {
        id: 'aws-guardrail-settings',
        path: 'settings/aws/guardrails',
        Component: AwsGuardrailsPage,
      },
      {
        id: 'aws-guardrail-settings-detail',
        path: 'settings/aws/guardrails/:settingId',
        Component: AwsGuardrailsPage,
      },
      {
        path: 'settings/aws/guardrails/:settingId/:guardrailId',
        Component: AwsGuardrailsPage,
      },
      {
        id: 'aws-agentcore-runtimes-settings',
        path: 'settings/aws/agentcore-runtimes',
        Component: AwsAgentCoreRuntimesSettingsPage,
      },
      {
        id: 'aws-agentcore-runtimes-settings-detail',
        path: 'settings/aws/agentcore-runtimes/:settingId',
        Component: AwsAgentCoreRuntimesListPage,
      },
      {
        id: 'aws-agentcore-runtimes-settings-runtime',
        path: 'settings/aws/agentcore-runtimes/:settingId/:runtimeId',
        Component: AwsAgentCoreRuntimeDetailPage,
      },
    ],
  },
]

const analyticsRoutes: RouteObject[] = [
  {
    id: ANALYTICS,
    path: 'analytics',
    Component: AnalyticsPage,
  },
  {
    id: ANALYTICS_NEW_DASHBOARD,
    path: 'analytics/dashboards/new',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.ENTERPRISE_EDITION}>
        <AnalyticsDashboardFormPage />
      </FeatureGuard>
    ),
  },
  {
    id: ANALYTICS_EDIT_DASHBOARD,
    path: 'analytics/dashboards/:dashboardId/edit',
    element: (
      <FeatureGuard featureFlags={FEATURE_FLAGS.ENTERPRISE_EDITION}>
        <AnalyticsDashboardFormPage isEditing />
      </FeatureGuard>
    ),
  },
]

const helpRoutes: RouteObject[] = [
  {
    id: 'help',
    path: 'help',
    Component: HelpPage,
  },
  {
    id: 'help-models',
    path: 'help/models',
    Component: ReadOnlyModelsCatalogPage,
  },
]

const IndexRoute = () => (useCoreAvailable() ? <Chat /> : <Navigate to="/analytics" replace />)

const otherRoutes: RouteObject[] = [
  {
    index: true,
    Component: IndexRoute,
  },
  {
    id: 'release-notes',
    path: 'release-notes',
    Component: ReleaseNotesPage,
  },
  {
    id: 'terms-and-conditions',
    path: 'terms-and-conditions',
    Component: TermsAndConditionsPage,
  },
]

const favoritesRoutes: RouteObject[] = [
  {
    element: (
      <FeatureGuard featureFlags={[FEATURE_FLAGS.FAVORITES, FEATURE_FLAGS.FAVORITES_PAGE]}>
        <Outlet />
      </FeatureGuard>
    ),
    children: [
      {
        id: 'favorites',
        path: 'favorites',
        element: <FavoritesPage filter="all" />,
      },
      {
        id: 'favorites-assistants',
        path: 'favorites/assistants',
        element: <FavoritesPage filter="assistant" />,
      },
      {
        id: 'favorites-workflows',
        path: 'favorites/workflows',
        element: <FavoritesPage filter="workflow" />,
      },
      {
        id: 'favorites-skills',
        path: 'favorites/skills',
        element: <FavoritesPage filter="skill" />,
      },
      {
        id: 'favorites-hosted-apps',
        path: 'favorites/hosted-apps',
        element: <FavoritesPage filter="hostedApp" />,
      },
    ],
  },
]

export const routes: RouteObject[] = [
  {
    id: 'root',
    path: '/',
    Component: App,
    ErrorBoundary: ErrorPage,
    children: [
      {
        element: (
          <CoreGuard>
            <Outlet />
          </CoreGuard>
        ),
        children: [
          ...chatRoutes,
          ...assistantRoutes,
          ...skillRoutes,
          ...favoritesRoutes,
          ...schedulerRoutes,
          ...workflowRoutes,
          ...helpRoutes,
        ],
      },
      ...integrationRoutes,
      ...dataSourceRoutes,
      ...katasRoutes,
      ...applicationRoutes,
      ...analyticsRoutes,
      ...settingsRoutes,
      ...awsSettingsRoutes,
      ...otherRoutes,
    ],
  },
  {
    id: 'login-success',
    path: '/login-success',
    Component: LoginSuccessPage,
  },
  {
    id: 'sign-in',
    path: '/auth/sign-in',
    Component: SignInPage,
  },
  {
    id: 'sign-up',
    path: '/auth/sign-up',
    Component: SignUpPage,
  },
]

export const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })
setRouter(router)

export default router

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

import { FC, useMemo, useState } from 'react'

import Select from '@/components/form/Select'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import DonutChartWidget from '@/pages/analytics/components/widgets/DonutChartWidget'
import MetricsWidget from '@/pages/analytics/components/widgets/MetricsWidget'
import StackedBarChartWidget from '@/pages/analytics/components/widgets/StackedBarChartWidget'
import TableWidget from '@/pages/analytics/components/widgets/TableWidget'
import { OverviewMetricType, TabularMetricType } from '@/types/analytics'
import type { AnalyticsQueryParams } from '@/types/analytics'

import HeadroomAnalyticsSection from './HeadroomAnalyticsSection'
import RoutingAnalyticsSection from './RoutingAnalyticsSection'
import HostedAppsUsageWidget from '../hosted-apps/HostedAppsUsageWidget'
import { TopNFilter, TOP_N_OPTIONS, toTopN, toPerPage, type TopN } from './utils/topNFilter'

interface InsightsTabProps {
  filters: AnalyticsQueryParams
}

const InsightsTab: FC<InsightsTabProps> = ({ filters }) => {
  const [topLlmsTopN, setTopLlmsTopN] = useState<TopN>(TopNFilter.TEN)
  const [topCliLlmsTopN, setTopCliLlmsTopN] = useState<TopN>(TopNFilter.TEN)
  const [isRoutingAnalyticsEnabled] = useFeatureFlag(FEATURE_FLAGS.ROUTING_ANALYTICS)
  const [isHeadroomEnabled] = useFeatureFlag(FEATURE_FLAGS.HEADROOM)
  const [isHostedAppsEnabled] = useFeatureFlag(FEATURE_FLAGS.HOSTED_APPLICATIONS)

  const topLlmsExtraParams = useMemo(() => ({ per_page: toPerPage(topLlmsTopN) }), [topLlmsTopN])

  const topCliLlmsExtraParams = useMemo(
    () => ({ per_page: toPerPage(topCliLlmsTopN) }),
    [topCliLlmsTopN]
  )

  const [topLlmsExpensesTopN, setTopLlmsExpensesTopN] = useState<TopN>(TopNFilter.TEN)
  const topLlmsExpensesExtraParams = useMemo(
    () => ({ per_page: toPerPage(topLlmsExpensesTopN) }),
    [topLlmsExpensesTopN]
  )

  return (
    <div className="flex flex-col gap-6">
      {/* ===== SUMMARY METRICS SECTION ===== */}
      <section>
        <MetricsWidget filters={filters} type={OverviewMetricType.SUMMARIES} />
      </section>

      {/* ===== SPENDING OVER TIME SECTION ===== */}
      <section>
        <h2 className="text-xl font-semibold mb-4 text-text-primary">Spending Over Time</h2>
        <StackedBarChartWidget
          metricType={TabularMetricType.ENGAGEMENT_WEEKLY_HISTOGRAM}
          title="Weekly Money Spent"
          description="Money spent per 3h window broken down by source"
          labelField="time"
          series={[
            { field: 'assistants_spent', label: 'Assistants' },
            { field: 'workflows_spent', label: 'Workflows' },
            { field: 'datasources_spent', label: 'Datasources' },
            { field: 'cli_spent', label: 'CLI' },
          ]}
          filters={filters}
        />
      </section>

      {/* ===== MONEY SPENT BREAKDOWN SECTION ===== */}
      <section>
        <h2 className="text-xl font-semibold mb-4 text-text-primary">Money Spent Breakdown</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <TableWidget
            metricType={TabularMetricType.PROJECTS_SPENDING}
            title="Total Spent by Project"
            description="Spending ranked by project"
            filters={filters}
          />
          <TableWidget
            metricType={TabularMetricType.USERS_SPENDING}
            title="Total Spent by User"
            description="Total spending ranked by user (all sources)"
            filters={filters}
          />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          <TableWidget
            metricType={TabularMetricType.PLATFORM_SPENDING_BY_USERS}
            title="Platform Spent by User"
            description="Assistants, Workflows, Datasources spending per user"
            filters={filters}
          />
          <TableWidget
            metricType={TabularMetricType.CLI_SPENDING_BY_USERS}
            title="CLI Spent by User"
            description="CLI proxy usage spending per user"
            filters={filters}
          />
        </div>
      </section>

      {/* ===== LLM & CLI USAGE SECTION ===== */}
      <section>
        <h2 className="text-xl font-semibold mb-4 text-text-primary">LLM Usage</h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <DonutChartWidget
            metricType={TabularMetricType.LLMS_USAGE}
            legendPosition="bottom"
            title="Requests by Model"
            labelField="model_name"
            valueField="total_requests"
            filters={filters}
            extraParams={topLlmsExtraParams}
            actions={
              <Select
                value={String(topLlmsTopN)}
                onChange={(e) => setTopLlmsTopN(toTopN(e.value))}
                options={TOP_N_OPTIONS}
                className="!h-8"
              />
            }
          />
          <DonutChartWidget
            metricType={TabularMetricType.CLI_LLMS}
            legendPosition="bottom"
            title="CLI Requests by Model"
            labelField="model_name"
            valueField="total_requests"
            filters={filters}
            extraParams={topCliLlmsExtraParams}
            actions={
              <Select
                value={String(topCliLlmsTopN)}
                onChange={(e) => setTopCliLlmsTopN(toTopN(e.value))}
                options={TOP_N_OPTIONS}
                className="!h-8"
              />
            }
          />
          <DonutChartWidget
            metricType={TabularMetricType.LLMS_EXPENSES}
            legendPosition="bottom"
            title="Top LLMs by Cost"
            labelField="model_name"
            valueField="total_cost_usd"
            emptyStateLabel={
              filters.client_source
                ? 'Cost is not available for the selected client source'
                : undefined
            }
            filters={filters}
            extraParams={topLlmsExpensesExtraParams}
            actions={
              <Select
                value={String(topLlmsExpensesTopN)}
                onChange={(e) => setTopLlmsExpensesTopN(toTopN(e.value))}
                options={TOP_N_OPTIONS}
                className="!h-8"
              />
            }
          />
        </div>
        {isRoutingAnalyticsEnabled && (
          <div className="mt-6">
            <h3 className="mb-4 text-lg font-semibold text-text-primary">Routing Analytics</h3>
            <RoutingAnalyticsSection filters={filters} />
          </div>
        )}
      </section>

      {/* ===== CONTEXT COMPRESSION SECTION ===== */}
      {isHeadroomEnabled && (
        <section>
          <h2 className="text-xl font-semibold mb-4 text-text-primary">Context Compression</h2>
          <HeadroomAnalyticsSection filters={filters} />
        </section>
      )}

      {/* ===== PLATFORM ACTIVITY SECTION ===== */}
      <section>
        <h2 className="text-xl font-semibold mb-4 text-text-primary">Platform Activity</h2>
        <div className="grid grid-cols-1 gap-6">
          <TableWidget
            metricType={TabularMetricType.POWER_USERS}
            title="Power Users"
            description="Assistant and workflow creation/update/deletion activity per user"
            filters={filters}
          />
        </div>
      </section>

      {/* Row 2: Top Agents + Top Workflow */}
      <section>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <TableWidget
            metricType={TabularMetricType.TOP_AGENTS_USAGE}
            title="Top Assistants Usage"
            description="Most used assistants with invocations, cost, and user metrics"
            filters={filters}
          />
          <TableWidget
            metricType={TabularMetricType.TOP_WORKFLOW_USAGE}
            title="Top Workflow Usage"
            description="Most used workflows with invocations, cost, and user metrics"
            filters={filters}
          />
        </div>
      </section>

      {/* Full-width: Assistants Chats + Workflows */}
      <section>
        <div className="grid grid-cols-1 gap-6">
          <TableWidget
            metricType={TabularMetricType.ASSISTANTS_CHATS}
            title="Assistants Chats"
            description="Chat performance metrics per assistant"
            filters={filters}
          />
        </div>
      </section>

      <section>
        <div className="grid grid-cols-1 gap-6">
          <TableWidget
            metricType={TabularMetricType.WORKFLOWS}
            title="Workflows"
            description="Workflow execution metrics"
            filters={filters}
          />
        </div>
      </section>

      {isHostedAppsEnabled && (
        <section>
          <div className="grid grid-cols-1 gap-6">
            <HostedAppsUsageWidget filters={filters} />
          </div>
        </section>
      )}

      {/* Row 3: Published to Marketplace + Webhooks Invocations */}
      <section>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <TableWidget
            metricType={TabularMetricType.PUBLISHED_TO_MARKETPLACE}
            title="Published to Marketplace"
            description="Assistants published to marketplace per user"
            filters={filters}
          />
          <TableWidget
            metricType={TabularMetricType.WEBHOOKS_INVOCATION}
            title="Webhooks Invocations"
            description="Webhook invocation counts per user"
            filters={filters}
          />
        </div>
      </section>
    </div>
  )
}

export default InsightsTab

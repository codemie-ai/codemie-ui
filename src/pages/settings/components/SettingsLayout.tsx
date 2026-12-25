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

import { FC, ReactNode, useEffect } from 'react'
import { useSnapshot } from 'valtio'

import { Layout } from '@/components/Layouts/Layout'
import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { appInfoStore } from '@/store/appInfo'
import { userStore } from '@/store/user'
import { isConfigItemEnabled } from '@/utils/settings'

import { getNavigationTabs } from '../tabs'

interface Props {
  contentTitle?: string
  content?: ReactNode
  onBack?: () => void
  rightContent?: ReactNode
  allowUnmatchedRoute?: boolean
}

const SettingsLayout: FC<Props> = ({
  contentTitle,
  content,
  onBack,
  rightContent,
  allowUnmatchedRoute,
}: Props) => {
  const { user } = useSnapshot(userStore) as typeof userStore
  const { configs } = useSnapshot(appInfoStore) as typeof appInfoStore

  useEffect(() => {
    appInfoStore.fetchCustomerConfig()
  }, [])

  const isFlagEnabled = (flag: string) =>
    configs.find((c) => c.id === flag)?.settings?.enabled ?? false

  return (
    <Layout
      tabs={getNavigationTabs({
        user,
        awsSupported: isConfigItemEnabled(configs, 'vendorIntegrationAWS'),
        flags: {
          mcp: isFlagEnabled(FEATURE_FLAGS.MCP_CONNECT),
          costCenters: isFlagEnabled(FEATURE_FLAGS.COST_CENTERS),
          cohorts: isFlagEnabled(FEATURE_FLAGS.COHORTS),
          budgetManagement: isFlagEnabled(FEATURE_FLAGS.BUDGET_MANAGEMENT),
          marketplaceManagement: isFlagEnabled(FEATURE_FLAGS.MARKETPLACE_MANAGEMENT),
          codeMinions: isFlagEnabled(FEATURE_FLAGS.CODEMINIONS),
          enterprise: isFlagEnabled(FEATURE_FLAGS.ENTERPRISE_EDITION),
        },
      })}
      content={content}
      title="Settings"
      subTitle="Manage settings and preferences for your workspace"
      contentTitle={contentTitle}
      onBack={onBack}
      rightContent={rightContent}
      allowUnmatchedRoute={allowUnmatchedRoute}
    />
  )
}

export default SettingsLayout

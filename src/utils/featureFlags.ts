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

/**
 * Feature Flag Utilities
 *
 * Non-reactive utility functions for feature flag checking.
 * For React components, use hooks from @/hooks/useFeatureFlags instead.
 */

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import { appInfoStore } from '@/store/appInfo'

/**
 * Check if a feature is enabled (non-reactive utility)
 *
 * For React components, prefer useFeatureFlag() hook which is reactive.
 * For non-React contexts, consider awaiting config initialization first.
 *
 * @param featureName - The feature config ID to check
 * @returns boolean indicating if feature is enabled
 *
 * @example
 * ```ts
 * // In non-React context (after initialization)
 * await appInfoStore.fetchCustomerConfig()
 * if (isFeatureEnabled('mcpConnect')) {
 *   // Do something
 * }
 * ```
 */
export const isFeatureEnabled = (featureName: string): boolean => {
  // Return false if configs haven't been fetched yet
  if (!appInfoStore.isConfigFetched || !appInfoStore.configs) {
    return false
  }
  const config = appInfoStore.configs.find((c) => c.id === featureName)
  return config?.settings?.enabled ?? false
}

export const isMcpEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.MCP_CONNECT)
}

/** CodeMinions: coding agents that run in a sandbox, switched per project by an admin. */
export const isCodeMinionsEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.CODEMINIONS)
}

export const isCostCentersEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.COST_CENTERS)
}

export const isCohortsEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.COHORTS)
}

/** Custom (hosted) applications: uploaded static web apps on the Applications page. */
export const isHostedApplicationsEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.HOSTED_APPLICATIONS)
}

export const isFavoritesEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.FAVORITES)
}

export const isPinnedAssistantsEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.PINNED_ASSISTANTS)
}

export const isFavoritesPageEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.FAVORITES_PAGE)
}

export const isRequestHedgingEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.REQUEST_HEDGING)
}

export const isHeadroomEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.HEADROOM)
}

export const isInteractiveElementsEnabled = (): boolean => {
  return isFeatureEnabled('features:interactiveElements')
}

export const isBudgetManagementEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.BUDGET_MANAGEMENT)
}

export const isProjectChargebackEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.PROJECT_CHARGEBACK)
}

/**
 * Check if Teams Bot Integration feature is enabled (non-reactive utility)
 */
export const isTeamsEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.TEAMS_BOT_INTEGRATION)
}

/**
 * Check if backend LLM-based contextual chat naming is enabled (non-reactive utility)
 */
export const isChatContextualNamingEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.CHAT_CONTEXTUAL_NAMING)
}

/**
 * Check if the marketplace management administration area is enabled
 * (non-reactive utility)
 */
export const isMarketplaceManagementEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.MARKETPLACE_MANAGEMENT)
}

/**
 * Check if the marketplace approval gate is armed on the backend, i.e. publishing
 * queues the assistant for review and editing a live one re-validates it. Independent
 * of the management console flag (non-reactive utility)
 */
export const isMarketplaceApprovalGateEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.MARKETPLACE_APPROVAL_GATE)
}

/**
 * Check if Mermaid diagram rendering is enabled (non-reactive utility)
 *
 * Unlike isFeatureEnabled()-based checks, this defaults to enabled: an absent
 * flag (older backend) or a config not yet fetched both mean "available".
 * Only an explicit `settings.enabled === false` disables it.
 */
export const isMermaidEnabled = (): boolean => {
  if (!appInfoStore.configs) {
    return true
  }
  const config = appInfoStore.configs.find((c) => c.id === FEATURE_FLAGS.MERMAID)
  return config?.settings?.enabled !== false
}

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

import type { Project } from '@/types/entity/project'
import type { ProjectDetail } from '@/types/entity/projectManagement'

import type { ProjectFormData, ProjectModalFormValues } from './ProjectModal'

interface PayloadContext {
  project?: Project | ProjectDetail | null
  isNameDisabled: boolean
  /** A writer is allowed to change CLI analytics for this project. */
  canChangeCliAnalytics: boolean
  /** The stored enforcement value is known, so the form value may be sent. */
  canSendEnforcement: boolean
}

export const buildProjectPayload = (
  data: ProjectModalFormValues,
  { project, isNameDisabled, canChangeCliAnalytics, canSendEnforcement }: PayloadContext
): ProjectFormData => {
  const trimmedDisplayName = data.display_name?.trim()
  const trimmedDescription = data.description?.trim()
  const clearingCostCenter = !!project && !data.cost_center_id
  // Attributing spend to a cost center that no longer exists on the project is an
  // invalid combination the backend rejects — reset attribution to the project
  // whenever the clear removes the cost center it was attributed to.
  const needsAttributionReset =
    clearingCostCenter && project?.chargeback_attribution === 'cost_center'
  // Only a writer's real change ever reaches the wire: undefined is dropped by JSON.stringify.
  const cliAnalyticsChanged =
    canChangeCliAnalytics && data.cli_analytics_enabled !== !!project?.cli_analytics_enabled
  return {
    name: isNameDisabled ? undefined : data.name,
    display_name: trimmedDisplayName || undefined,
    clear_display_name: !!project && !trimmedDisplayName,
    description: trimmedDescription || undefined,
    clear_description: !!project && !trimmedDescription,
    cost_center_id: data.cost_center_id || null,
    clear_cost_center: clearingCostCenter,
    enforce_member_spend_limits: canSendEnforcement ? data.enforce_member_spend_limits : undefined,
    cli_analytics_enabled: cliAnalyticsChanged ? data.cli_analytics_enabled : undefined,
    chargeback_attribution: needsAttributionReset ? 'project' : undefined,
  }
}

export const toFormValues = (project?: Project | ProjectDetail | null): ProjectModalFormValues => ({
  name: project?.name ?? '',
  display_name: project?.display_name || '',
  description: project?.description || '',
  cost_center_id: project?.cost_center_id || '',
  enforce_member_spend_limits: !!project?.enforce_member_spend_limits,
  cli_analytics_enabled: !!project?.cli_analytics_enabled,
})

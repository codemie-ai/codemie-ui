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

import { proxy } from 'valtio'

import { ToolkitGovernancePolicy } from '@/types/entity/toolkitGovernance'
import api from '@/utils/api'

const POLICY_URL = 'v1/toolkit-management/policy'

interface ToolkitGovernanceStore {
  policy: ToolkitGovernancePolicy | null
  loading: boolean
  error: string | null
  fetchPolicy: () => Promise<ToolkitGovernancePolicy>
  savePolicy: (policy: ToolkitGovernancePolicy) => Promise<ToolkitGovernancePolicy>
}

const toMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))

export const toolkitGovernanceStore = proxy<ToolkitGovernanceStore>({
  policy: null,
  loading: false,
  error: null,

  async fetchPolicy() {
    this.loading = true
    this.error = null

    try {
      const response = await api.get(POLICY_URL)
      const policy: ToolkitGovernancePolicy = await response.json()
      this.policy = policy
      return policy
    } catch (error) {
      this.error = toMessage(error)
      throw error
    } finally {
      this.loading = false
    }
  },

  // The PUT validates against the live catalog and rejects unknown/duplicate entries with a 400.
  // skipErrorHandling suppresses api.ts's toast so the caller (ToolkitGovernancePage) shows the
  // reason from the rejected Response's `parsedError` exactly once.
  async savePolicy(policy) {
    this.loading = true
    this.error = null

    try {
      const response = await api.put(POLICY_URL, policy, { skipErrorHandling: true })
      const saved: ToolkitGovernancePolicy = await response.json()
      this.policy = saved
      return saved
    } catch (error) {
      this.error = toMessage(error)
      throw error
    } finally {
      this.loading = false
    }
  },
})

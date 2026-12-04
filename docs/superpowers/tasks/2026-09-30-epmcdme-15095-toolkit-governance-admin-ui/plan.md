# EPMCDME-15095 Toolkit Governance Admin UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a governance ("approve, not select") mode to the shared `ToolsConfiguration` toolkit
tree, mount it on a new admin settings page behind `features:toolkitManagement` +
admin/maintainer role gating, and make the existing selection-mode consumers (assistant form,
skill form, workflow editor) surface blocked tools instead of silently dropping them.

**Architecture:** One new semantic `mode` prop on the existing shared component (no new tree
component); a new Valtio store + admin page copied structurally from `CustomerConfigurationPage`;
two small pure utility modules (policy↔toolkit conversion, catalog/selection reconciliation) kept
separate from the React components so they're unit-testable without rendering anything; route +
tab registration following the existing `schedulersView` flag and `customerConfigurationTab`
maintainer-visibility precedents exactly.

**Tech Stack:** React 18, TypeScript 5, Valtio, Vitest + Testing Library (unit project — mocks
`@/utils/api` and `valtio`'s reactivity; state must be set before `render()`).

**Spec:** `docs/superpowers/tasks/2026-09-30-epmcdme-15095-toolkit-governance-admin-ui/spec.md`

## Global Constraints

- Flag off → zero behavior change anywhere (`FEATURE_FLAGS.TOOLKIT_GOVERNANCE = 'features:toolkitManagement'`).
- **Load-bearing assumption** (spec, "Load-bearing assumption" section): `GET v1/assistants/tools`
  is assumed to already be filtered server-side against the approved-toolkits policy when the flag
  is on. No task in this plan adds a client-side policy fetch or filter to ordinary selection mode.
- The governance policy endpoints are `admin_access_only` on both `GET` and `PUT`
  (`v1/toolkit-management/policy`) — only the new admin page ever calls them.
- Three distinct backend error shapes (spec Section 4): save-time enforcement
  `{ error: { message, details, help } }` is handled for free by `src/utils/api.ts`. Policy-PUT
  validation uses the backend's generic ExtendedHTTPException envelope `{ code, message, details,
  help }` (no wrapper, used by many backend endpoints) — but this plan only ever reads `message`
  and `details` from it (`code`/`help` are never consumed), so no new named type is introduced for
  it anywhere; Task 7 parses the two fields it needs with a local, unexported type guard.
- No chat-metadata (`toolkit_governance_warnings`) work — explicitly out of scope per spec.
- **Naming**: user-facing wording is "Toolkit management" (flag `features:toolkitManagement`, route
  `/settings/administration/toolkit-management`, endpoint `v1/toolkit-management/policy`); internal
  identifiers keep "Governance". Tasks 11-13 record work already landed in commits `3cb5cbafd`,
  `636b4607d` and `62e511127`.
- Never regenerate `package-lock.json`; no new dependency is needed for any task below.

---

## Task 1: Toolkit governance types and feature flag wiring

**Files:**
- Create: `src/types/entity/toolkitGovernance.ts`
- Modify: `src/constants/featureFlags.ts`
- Modify: `src/hooks/useFeatureFlags.ts`
- Modify: `src/utils/featureFlags.ts`
- Test: `src/constants/__tests__/featureFlags.test.ts`
- Test: `src/utils/__tests__/featureFlags.test.ts`

**Interfaces:**
- Produces: `ApprovedToolkitEntry { toolkit: string; tools: string[] | null }`,
  `ToolkitGovernancePolicy { approved_toolkits: ApprovedToolkitEntry[] }` (used by Tasks 2, 6, 7).
- Produces: `FEATURE_FLAGS.TOOLKIT_GOVERNANCE`, `useToolkitGovernanceEnabled()`,
  `isToolkitGovernanceEnabled()` (used by Tasks 2, 4, 6, 8, 9).
- No type is produced for the policy-PUT error envelope. The backend's `ExtendedHTTPException`
  shape carries `code`/`help` too, but Task 7 only ever reads `message`/`details`, so it is parsed
  there with a local, unexported type guard instead of a named interface anywhere — adding fields
  this plan never reads would just be unused surface to maintain.

- [ ] **Step 1: Write the failing tests**

Append to `src/constants/__tests__/featureFlags.test.ts` (matches the existing per-constant
assertion style in that file):

```ts
it('defines TOOLKIT_GOVERNANCE', () => {
  expect(FEATURE_FLAGS.TOOLKIT_GOVERNANCE).toBe('features:toolkitManagement')
})
```

Append to `src/utils/__tests__/featureFlags.test.ts` (mirrors the existing
`isBudgetManagementEnabled`-style test in that file — check the file for the exact
`appInfoStore.configs`/`isConfigFetched` seeding pattern already used there and copy it):

```ts
describe('isToolkitGovernanceEnabled', () => {
  it('returns true when the config says enabled', () => {
    appInfoStore.isConfigFetched = true
    appInfoStore.configs = [{ id: 'features:toolkitManagement', settings: { enabled: true } }]
    expect(isToolkitGovernanceEnabled()).toBe(true)
  })

  it('returns false when configs have not been fetched yet', () => {
    appInfoStore.isConfigFetched = false
    appInfoStore.configs = []
    expect(isToolkitGovernanceEnabled()).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run --project unit src/constants/__tests__/featureFlags.test.ts src/utils/__tests__/featureFlags.test.ts`
Expected: FAIL — `FEATURE_FLAGS.TOOLKIT_GOVERNANCE` is `undefined`, `isToolkitGovernanceEnabled` is not exported.

- [ ] **Step 3: Create the types file**

```ts
// src/types/entity/toolkitGovernance.ts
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

export interface ApprovedToolkitEntry {
  toolkit: string
  tools: string[] | null
}

export interface ToolkitGovernancePolicy {
  approved_toolkits: ApprovedToolkitEntry[]
}
```

- [ ] **Step 4: Add the flag constant, hook, and utility**

In `src/constants/featureFlags.ts`, add to the `FEATURE_FLAGS` object (keep alphabetically loose
grouping consistent with the existing file — add next to `SCHEDULERS_VIEW`):

```ts
  TOOLKIT_GOVERNANCE: 'features:toolkitManagement',
```

In `src/hooks/useFeatureFlags.ts`, add after `useSchedulersViewEnabled`:

```ts
export const useToolkitGovernanceEnabled = (): FeatureFlagResult => {
  return useFeatureFlag(FEATURE_FLAGS.TOOLKIT_GOVERNANCE)
}
```

In `src/utils/featureFlags.ts`, add after `isCostCentersEnabled`:

```ts
export const isToolkitGovernanceEnabled = (): boolean => {
  return isFeatureEnabled(FEATURE_FLAGS.TOOLKIT_GOVERNANCE)
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run --project unit src/constants/__tests__/featureFlags.test.ts src/utils/__tests__/featureFlags.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/types/entity/toolkitGovernance.ts src/constants/featureFlags.ts src/hooks/useFeatureFlags.ts src/utils/featureFlags.ts src/constants/__tests__/featureFlags.test.ts src/utils/__tests__/featureFlags.test.ts
git commit -m "EPMCDME-15095: Add toolkit governance types and feature flag"
```

---

## Task 2: Toolkit governance policy store

**Files:**
- Create: `src/store/toolkitGovernance.ts`
- Modify: `src/store/index.ts`
- Test: `src/store/__tests__/toolkitGovernance.test.ts`

**Interfaces:**
- Consumes: `ToolkitGovernancePolicy` from `src/types/entity/toolkitGovernance.ts` (Task 1).
- Produces: `toolkitGovernanceStore: { policy: ToolkitGovernancePolicy | null, loading: boolean,
  error: string | null, fetchPolicy(): Promise<ToolkitGovernancePolicy>,
  savePolicy(policy: ToolkitGovernancePolicy): Promise<ToolkitGovernancePolicy> }` (used by Task 7).
  On a non-2xx `PUT`, `savePolicy` rejects with the raw `Response` object (this repo's existing
  `api.ts` convention — see `api.ts`'s own `// NOSONAR - callers use instanceof Response to detect
  API errors` comment); the caller (Task 7) reads the body itself via `response.json()`.

- [ ] **Step 1: Write the failing test**

```ts
// src/store/__tests__/toolkitGovernance.test.ts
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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import api from '@/utils/api'

import { toolkitGovernanceStore } from '../toolkitGovernance'

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), put: vi.fn() },
}))

describe('toolkitGovernanceStore', () => {
  beforeEach(() => {
    toolkitGovernanceStore.policy = null
    toolkitGovernanceStore.loading = false
    toolkitGovernanceStore.error = null
  })

  afterEach(() => vi.clearAllMocks())

  it('fetches the policy and stores it', async () => {
    const policy = { approved_toolkits: [{ toolkit: 'Git', tools: null }] }
    vi.mocked(api.get).mockResolvedValue({ json: () => Promise.resolve(policy) } as never)

    const result = await toolkitGovernanceStore.fetchPolicy()

    expect(api.get).toHaveBeenCalledWith('v1/toolkit-management/policy')
    expect(result).toEqual(policy)
    expect(toolkitGovernanceStore.policy).toEqual(policy)
    expect(toolkitGovernanceStore.loading).toBe(false)
  })

  it('records the error and rethrows when fetch fails', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('network down'))

    await expect(toolkitGovernanceStore.fetchPolicy()).rejects.toThrow('network down')
    expect(toolkitGovernanceStore.error).toBe('network down')
    expect(toolkitGovernanceStore.loading).toBe(false)
  })

  it('saves the policy with skipErrorHandling and stores the response', async () => {
    const policy = { approved_toolkits: [{ toolkit: 'Git', tools: null }] }
    vi.mocked(api.put).mockResolvedValue({ json: () => Promise.resolve(policy) } as never)

    const result = await toolkitGovernanceStore.savePolicy(policy)

    expect(api.put).toHaveBeenCalledWith('v1/toolkit-management/policy', policy, {
      skipErrorHandling: true,
    })
    expect(result).toEqual(policy)
    expect(toolkitGovernanceStore.policy).toEqual(policy)
  })

  it('rethrows the rejected response unchanged on a validation failure', async () => {
    const fakeResponse = { json: () => Promise.resolve({ code: 'UNKNOWN_TOOLKIT' }) }
    vi.mocked(api.put).mockRejectedValue(fakeResponse)

    await expect(
      toolkitGovernanceStore.savePolicy({ approved_toolkits: [] })
    ).rejects.toBe(fakeResponse)
    expect(toolkitGovernanceStore.loading).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/store/__tests__/toolkitGovernance.test.ts`
Expected: FAIL — cannot find module `../toolkitGovernance`.

- [ ] **Step 3: Write the store**

```ts
// src/store/toolkitGovernance.ts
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

  // The PUT validates against the live catalog and can reject with a
  // `{ code, message, details, help }` body that has no `error` wrapper — a shape `api.ts`'s
  // built-in handler doesn't understand. skipErrorHandling suppresses the generic toast so the
  // caller (ToolkitGovernancePage) can parse and show the real reason.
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
```

Add to `src/store/index.ts`, after the existing `export *` lines:

```ts
export { toolkitGovernanceStore } from './toolkitGovernance'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/store/__tests__/toolkitGovernance.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/store/toolkitGovernance.ts src/store/index.ts src/store/__tests__/toolkitGovernance.test.ts
git commit -m "EPMCDME-15095: Add toolkit governance policy store"
```

---

## Task 3: Policy ↔ toolkit-tree conversion utility

**Files:**
- Create: `src/pages/settings/administration/utils/toolkitGovernanceConversion.ts`
- Test: `src/pages/settings/administration/utils/__tests__/toolkitGovernanceConversion.test.ts`

**Interfaces:**
- Consumes: `ToolkitGovernancePolicy`, `ApprovedToolkitEntry` (Task 1); `AssistantToolkit`, `Tool`
  from `@/types/entity/assistant` (existing).
- Produces: `policyToSelectedToolkits(policy: ToolkitGovernancePolicy, catalog: AssistantToolkit[]):
  AssistantToolkit[]` and `selectedToolkitsToPolicy(selected: AssistantToolkit[], catalog:
  AssistantToolkit[]): ToolkitGovernancePolicy` (used by Task 7).

- [ ] **Step 1: Write the failing test**

```ts
// src/pages/settings/administration/utils/__tests__/toolkitGovernanceConversion.test.ts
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

import { describe, expect, it } from 'vitest'

import { AssistantToolkit } from '@/types/entity/assistant'

import { policyToSelectedToolkits, selectedToolkitsToPolicy } from '../toolkitGovernanceConversion'

const tool = (name: string): AssistantToolkit['tools'][number] => ({
  name,
  label: name,
  settings_config: false,
})

const toolkit = (id: string, tools: string[]): AssistantToolkit => ({
  toolkit: id as never,
  label: id,
  settings_config: false,
  is_external: false,
  tools: tools.map(tool),
})

const catalog: AssistantToolkit[] = [
  toolkit('Git', ['clone', 'push']),
  toolkit('FileSystem', ['read_file', 'write_file']),
]

describe('policyToSelectedToolkits', () => {
  it('selects every catalog tool for a toolkit approved with tools: null', () => {
    const result = policyToSelectedToolkits({ approved_toolkits: [{ toolkit: 'Git', tools: null }] }, catalog)

    expect(result).toEqual([toolkit('Git', ['clone', 'push'])])
  })

  it('selects only the listed tools for a narrowed toolkit', () => {
    const result = policyToSelectedToolkits(
      { approved_toolkits: [{ toolkit: 'FileSystem', tools: ['read_file'] }] },
      catalog
    )

    expect(result).toEqual([toolkit('FileSystem', ['read_file'])])
  })

  it('selects nothing for an empty policy', () => {
    expect(policyToSelectedToolkits({ approved_toolkits: [] }, catalog)).toEqual([])
  })
})

describe('selectedToolkitsToPolicy', () => {
  it('emits tools: null for a fully-selected toolkit', () => {
    const result = selectedToolkitsToPolicy([toolkit('Git', ['clone', 'push'])], catalog)

    expect(result).toEqual({ approved_toolkits: [{ toolkit: 'Git', tools: null }] })
  })

  it('emits the explicit tool list for a partially-selected toolkit', () => {
    const result = selectedToolkitsToPolicy([toolkit('FileSystem', ['read_file'])], catalog)

    expect(result).toEqual({
      approved_toolkits: [{ toolkit: 'FileSystem', tools: ['read_file'] }],
    })
  })

  it('omits an unselected toolkit entirely', () => {
    expect(selectedToolkitsToPolicy([], catalog)).toEqual({ approved_toolkits: [] })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/settings/administration/utils/__tests__/toolkitGovernanceConversion.test.ts`
Expected: FAIL — cannot find module `../toolkitGovernanceConversion`.

- [ ] **Step 3: Write the utility**

```ts
// src/pages/settings/administration/utils/toolkitGovernanceConversion.ts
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

import { AssistantToolkit } from '@/types/entity/assistant'
import { ToolkitGovernancePolicy } from '@/types/entity/toolkitGovernance'

export const policyToSelectedToolkits = (
  policy: ToolkitGovernancePolicy,
  catalog: AssistantToolkit[]
): AssistantToolkit[] => {
  const entryByToolkit = new Map(policy.approved_toolkits.map((entry) => [entry.toolkit, entry]))

  return catalog.reduce<AssistantToolkit[]>((selected, catalogToolkit) => {
    const entry = entryByToolkit.get(catalogToolkit.toolkit)
    if (!entry) return selected

    if (!entry.tools || entry.tools.length === 0) {
      selected.push(catalogToolkit)
      return selected
    }

    const approvedNames = new Set(entry.tools)
    selected.push({
      ...catalogToolkit,
      tools: catalogToolkit.tools.filter((tool) => approvedNames.has(tool.name)),
    })
    return selected
  }, [])
}

export const selectedToolkitsToPolicy = (
  selectedToolkits: AssistantToolkit[],
  catalog: AssistantToolkit[]
): ToolkitGovernancePolicy => {
  const catalogByToolkit = new Map(catalog.map((tk) => [tk.toolkit, tk]))

  const approved_toolkits = selectedToolkits.reduce<ToolkitGovernancePolicy['approved_toolkits']>(
    (entries, selected) => {
      if (selected.tools.length === 0) return entries

      const catalogToolkit = catalogByToolkit.get(selected.toolkit)
      const isFullySelected =
        !!catalogToolkit && selected.tools.length === catalogToolkit.tools.length

      entries.push({
        toolkit: selected.toolkit,
        tools: isFullySelected ? null : selected.tools.map((tool) => tool.name),
      })
      return entries
    },
    []
  )

  return { approved_toolkits }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/settings/administration/utils/__tests__/toolkitGovernanceConversion.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/settings/administration/utils/toolkitGovernanceConversion.ts src/pages/settings/administration/utils/__tests__/toolkitGovernanceConversion.test.ts
git commit -m "EPMCDME-15095: Add policy-to-toolkit-tree conversion utility"
```

---

## Task 4: Governance mode on `ToolsConfiguration` (hide MCP/external, optional popup)

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx`
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolsConfiguration.test.tsx` (new)

**Interfaces:**
- Consumes: existing `ToolsConfigurationProps` shape (this file).
- Produces: `ToolsConfigurationProps.mode?: 'select' | 'governance'` (default `'select'`),
  `ToolsConfigurationProps.showExternalTools?: boolean` (default `true`).
  `showNewIntegrationPopup` stays required, unchanged — Task 7's governance caller passes
  `showNewIntegrationPopup={() => {}}` explicitly rather than this component growing an optional-prop
  fallback. Adds `hideCredentialAffordances: boolean` to the `toolkitRenderProps` object already
  passed into `AvailableToolsSection`/`Toolkit` (consumed by Task 5). Used by Task 7 (governance page).

This is the first test file either `ToolsConfiguration.tsx` has ever had — this repo currently has
zero dedicated unit tests for this component, only indirect integration coverage. Mock the two
stores it reads (`assistantsStore`, `settingsStore`) and `useMcpEnabled` the way the unit-project
valtio mock expects: set store state directly, no reactivity assumed.

- [ ] **Step 1: Write the failing test**

```tsx
// src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolsConfiguration.test.tsx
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

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store'
import { settingsStore } from '@/store/settings'
import { AssistantToolkit } from '@/types/entity/assistant'

import ToolsConfiguration from '../ToolsConfiguration'

vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => [true, true],
}))

const catalogToolkit: AssistantToolkit = {
  toolkit: 'Git' as never,
  label: 'Git',
  settings_config: true,
  is_external: false,
  tools: [{ name: 'clone', label: 'Clone', settings_config: true }],
}

describe('ToolsConfiguration governance mode', () => {
  beforeEach(() => {
    assistantsStore.availableToolkits = [catalogToolkit]
    settingsStore.settings = {}
  })

  afterEach(cleanup)

  it('hides MCP and external tools sections when the caller turns them off for governance', () => {
    render(
      <ToolsConfiguration
        mode="governance"
        toolkits={[]}
        mcpServers={[]}
        onToolkitsChange={vi.fn()}
        onMcpServersChange={vi.fn()}
        showMcpServers={false}
        showExternalTools={false}
        showWrapper={false}
        showNewIntegrationPopup={() => {}}
      />
    )

    expect(screen.queryByText('External Tools')).not.toBeInTheDocument()
    expect(screen.queryByText(/mcp/i)).not.toBeInTheDocument()
  })

  it('renders in governance mode with a no-op integration popup handler', () => {
    expect(() =>
      render(
        <ToolsConfiguration
          mode="governance"
          toolkits={[]}
          mcpServers={[]}
          onToolkitsChange={vi.fn()}
          onMcpServersChange={vi.fn()}
          showMcpServers={false}
          showExternalTools={false}
          showWrapper={false}
          showNewIntegrationPopup={() => {}}
        />
      )
    ).not.toThrow()
  })

  it('still shows external tools and the wrapper in default select mode', () => {
    render(
      <ToolsConfiguration
        toolkits={[]}
        mcpServers={[]}
        onToolkitsChange={vi.fn()}
        onMcpServersChange={vi.fn()}
        showNewIntegrationPopup={vi.fn()}
      />
    )

    expect(screen.getByText('Tools configuration')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolsConfiguration.test.tsx`
Expected: FAIL — `mode` and `showExternalTools` don't exist on `ToolsConfigurationProps` yet (TS
error surfaces as a test failure), and even if that were ignored, `ExternalToolsSection` renders
unconditionally today so the first test's "External Tools" assertion would fail anyway.

- [ ] **Step 3: Add the `mode` and `showExternalTools` props**

In `ToolsConfiguration.tsx`, update the props interface and destructuring:

```ts
interface ToolsConfigurationProps {
  toolkits: AssistantToolkit[]
  mcpServers: MCPServerDetails[]
  onToolkitsChange: (toolkits: AssistantToolkit[]) => void
  onMcpServersChange: (mcpServers: MCPServerDetails[]) => void
  singleToolSelection?: boolean
  defaultOpenSection?: ToolkitSection
  showNewIntegrationPopup: (project: string, credentialType: string) => void
  customToolkitRenderer?: {
    [toolkitType: string]: React.ComponentType<ComponentProps<typeof Toolkit>>
  }
  showInternalTools?: boolean
  showMcpServers?: boolean
  showExternalTools?: boolean
  mode?: 'select' | 'governance'
  isAIGenerated?: boolean
  renderHint?: () => React.ReactNode
  renderTitleExtra?: () => React.ReactNode
  description?: string
  availableToolsDescription?: string
  showWrapper?: boolean
}
```

```ts
const ToolsConfiguration = ({
  toolkits: selectedToolkits,
  mcpServers,
  onToolkitsChange,
  onMcpServersChange,
  singleToolSelection = false,
  defaultOpenSection = undefined,
  showNewIntegrationPopup,
  customToolkitRenderer,
  showInternalTools = true,
  showMcpServers = true,
  showExternalTools = true,
  mode = 'select',
  isAIGenerated = false,
  renderHint,
  renderTitleExtra,
  description = DEFAULT_TOOLS_DESCRIPTION,
  availableToolsDescription,
  showWrapper = true,
}: ToolsConfigurationProps) => {
  const isGovernanceMode = mode === 'governance'
```

`showNewIntegrationPopup` stays required and untouched everywhere it's already used (the
`onAddSettingClick` in `toolkitRenderProps`, the `ExternalToolsSection` prop, the
`McpServersSection` prop) — no fallback local, no call-site changes. Task 7's governance caller is
responsible for passing `showNewIntegrationPopup={() => {}}` since the component no longer makes
the prop optional for it.

Wrap `ExternalToolsSection`'s render with the new flag (it currently renders unconditionally):

```tsx
{showExternalTools && (
  <ExternalToolsSection
    toolkits={selectedToolkits}
    onToolkitsChange={onToolkitsChange}
    project={project}
    singleToolSelection={singleToolSelection}
    showNewIntegrationPopup={showNewIntegrationPopup}
    isCompactView={isChatConfig}
  />
)}
```

The MCP section's existing condition (`showMcpServers && isMcpFeatureEnabled`) and its
`showNewIntegrationPopup` prop are both unchanged.

Governance mode does not force `showMcpServers`/`showExternalTools` off internally. The only
caller that ever passes `mode="governance"` is Task 7's `ToolkitGovernancePage`, which passes
`showMcpServers={false} showExternalTools={false}` explicitly alongside `mode="governance"` — the
same two props every other caller already sets per-call. Deriving an "effective" override from
`mode` inside the component would duplicate what the caller already states, for a second
governance caller that does not exist.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolsConfiguration.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolsConfiguration.test.tsx
git commit -m "EPMCDME-15095: Add governance mode to ToolsConfiguration"
```

**Shipped as commit `1e37ee2a2`** — the test snippet above has three defects found empirically while
implementing it; the actual committed test file fixes all three (behavior is otherwise identical
to what's shown above): it mocks `api.get` with a URL-branching `mockImplementation` (not direct
`assistantsStore.availableToolkits` seeding — that gets clobbered by `ToolsConfiguration`'s own
mount-time fetch, and a blanket mock pollutes `indexSettings()`'s unrelated `v1/settings/user/available`
call), it adds a second `externalToolkit` fixture (`is_external: true`) so the "hides external
tools" assertion isn't vacuously true against a catalog with no external toolkit, and tests 1/3
use `await screen.findByText(...)` instead of synchronous `getByText` since both `ToolsConfiguration`
and `ExternalToolsSection` fetch on mount. Also: `isGovernanceMode` is computed in this task but
not consumed until Task 5's `hideCredentialAffordances` wiring, so it's a transient
`noUnusedLocals`/`eslint` guard in-between — **Task 5 must delete that placeholder guard** when it
adds `hideCredentialAffordances: isGovernanceMode` to `toolkitRenderProps`.

---

## Task 5: Credential-affordance suppression in `Toolkit.tsx`

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx`
  (add `hideCredentialAffordances` to `toolkitRenderProps`)
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/AvailableToolsSection.tsx`
  (thread the new field through the `ToolkitRenderProps` type — it's already spread into `Toolkit`
  via `{...props}` in `renderContent`, so only the type needs the new field)
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.governance.test.tsx` (new)

**Interfaces:**
- Consumes: `hideCredentialAffordances` flows from Task 4's `isGovernanceMode` into
  `toolkitRenderProps`.
- Produces: `ToolkitProps.hideCredentialAffordances?: boolean` (default `false`) on `Toolkit.tsx` —
  when `true`, neither the per-tool integration switch/dropdown nor the toolkit-level
  "Integrations" column render.

- [ ] **Step 1: Write the failing test**

```tsx
// src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.governance.test.tsx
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

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const tool = { name: 'generic_jira_tool', label: 'Generic Jira', settings_config: true }

const baseProps = {
  toolkit: { toolkit: 'Project Management', label: 'Project Management', tools: [tool] } as never,
  selectedToolkits: [
    { toolkit: 'Project Management', tools: [tool] } as never,
  ],
  settings: { jira: [{ id: 'int-1', alias: 'My Jira', setting_type: 'USER' }] } as never,
  toggleTool: vi.fn(),
  toggleAllTools: vi.fn(),
  updateToolSetting: vi.fn(),
  updateToolkitSetting: vi.fn(),
  onAddSettingClick: vi.fn(),
}

describe('Toolkit — governance mode hides credential affordances', () => {
  afterEach(cleanup)

  it('shows the integration dropdown by default', () => {
    render(<Toolkit {...baseProps} />)

    expect(screen.getByText('Integrations')).toBeInTheDocument()
  })

  it('hides the integration dropdown and per-tool switch when hideCredentialAffordances is set', () => {
    render(<Toolkit {...baseProps} hideCredentialAffordances />)

    expect(screen.queryByText('Integrations')).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.governance.test.tsx`
Expected: FAIL — the first assertion passes but the second doesn't (the prop is not read yet, so
"Integrations" and the switch still render).

- [ ] **Step 3: Add the prop and gate both affordances**

In `Toolkit.tsx`, add to `ToolkitProps` and the destructuring:

```ts
interface ToolkitProps {
  // ...existing fields...
  hideCredentialAffordances?: boolean
}
```

```ts
const Toolkit = ({
  // ...existing params...
  hideCredentialAffordances = false,
}: ToolkitProps) => {
```

Change:

```ts
const showIntegration =
  isToolSelected(tool) && tool.settings_config && !toolkit.is_external
```

to:

```ts
const showIntegration =
  isToolSelected(tool) &&
  tool.settings_config &&
  !toolkit.is_external &&
  !hideCredentialAffordances
```

And gate the right-hand "Integrations" column's outer condition (currently
`toolkit.settings_config && selectedToolkit && !toolkit.is_external && (() => {...})()`) by adding
`&& !hideCredentialAffordances` to that same condition.

In `ToolsConfiguration.tsx` (Task 4's `toolkitRenderProps` `useMemo`), add the field and its
dependency:

```ts
const toolkitRenderProps = useMemo(
  () => ({
    settings: filteredSettings,
    selectedToolkits,
    toggleTool: singleToolSelection ? toggleSingleTool : toggleMultiTool,
    toggleAllTools,
    updateToolSetting,
    updateToolkitSetting,
    updateToolkitAutoLookup,
    updateToolAutoLookup,
    singleToolSelection,
    onAddSettingClick: (credentialType: string) =>
      showNewIntegrationPopup(project, credentialType),
    isChatConfig,
    onToolkitsChange,
    hideCredentialAffordances: isGovernanceMode,
  }),
  [
    filteredSettings,
    selectedToolkits,
    singleToolSelection,
    toggleSingleTool,
    toggleMultiTool,
    toggleAllTools,
    updateToolSetting,
    updateToolkitSetting,
    updateToolkitAutoLookup,
    updateToolAutoLookup,
    showNewIntegrationPopup,
    project,
    isChatConfig,
    onToolkitsChange,
    isGovernanceMode,
  ]
)
```

In `AvailableToolsSection.tsx`, add the field to the exported `ToolkitRenderProps` interface (it's
already spread into `Toolkit` via `{ ...toolkitRenderProps, toolkit: tk, searchQuery: search }`, so
no render-logic change is needed here, only the type):

```ts
export interface ToolkitRenderProps {
  // ...existing fields...
  hideCredentialAffordances?: boolean
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.governance.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/AvailableToolsSection.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.governance.test.tsx
git commit -m "EPMCDME-15095: Suppress credential affordances in governance mode"
```

---

## Task 6: Blocked-toolkit/tool reconciliation and badge (AC8)

**Files:**
- Create: `src/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits.ts`
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts`
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx`
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolkitHeader.tsx`
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.blocked.test.tsx` (new)

**Interfaces:**
- Produces: `reconcileBlockedToolkits(catalogToolkits: AssistantToolkit[], selectedToolkits:
  AssistantToolkit[]): { toolkits: AssistantToolkit[]; blockedReasons: Map<string, string> }` and
  `getBlockedReason(blockedReasons: Map<string, string>, toolkitId: string, toolName?: string):
  string | undefined` — omitting `toolName` checks the toolkit-level key, passing it checks the
  tool-level key first. Map keys: `toolkitId` for a toolkit-level block, ``
  `${toolkitId}::${toolName}` `` for a tool-level block.
- Consumes this in `ToolsConfiguration.tsx` to build the internal-toolkits render list in select
  mode; passes one `getBlockedReason: (toolkitId: string, toolName?: string) => string |
  undefined` closure into `toolkitRenderProps` (consumed by `Toolkit.tsx` with a `toolName`, and by
  `AvailableToolsSection`'s `renderHeader` closure with no `toolName`, consumed by
  `ToolkitHeader.tsx`).

- [ ] **Step 1: Write the failing test for the pure utility**

```ts
// src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts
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

import { describe, expect, it } from 'vitest'

import { AssistantToolkit } from '@/types/entity/assistant'

import { reconcileBlockedToolkits } from '../reconcileBlockedToolkits'

const tool = (name: string): AssistantToolkit['tools'][number] => ({
  name,
  label: name,
  settings_config: false,
})

const toolkit = (id: string, tools: string[]): AssistantToolkit => ({
  toolkit: id as never,
  label: id,
  settings_config: false,
  is_external: false,
  tools: tools.map(tool),
})

describe('reconcileBlockedToolkits', () => {
  it('returns the catalog unchanged when nothing selected is missing', () => {
    const catalog = [toolkit('Git', ['clone'])]
    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, [toolkit('Git', ['clone'])])

    expect(toolkits).toEqual(catalog)
    expect(blockedReasons.size).toBe(0)
  })

  it('synthesizes a whole toolkit missing from the catalog and marks it blocked', () => {
    const catalog: AssistantToolkit[] = []
    const selected = [toolkit('Git', ['clone'])]

    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    expect(toolkits).toEqual(selected)
    expect(blockedReasons.get('Git')).toBe("Toolkit 'Git' is not approved by platform policy.")
  })

  it('merges a missing tool into its still-present toolkit and marks only that tool blocked', () => {
    const catalog = [toolkit('FileSystem', ['read_file'])]
    const selected = [toolkit('FileSystem', ['read_file', 'write_file'])]

    const { toolkits, blockedReasons } = reconcileBlockedToolkits(catalog, selected)

    expect(toolkits).toEqual([toolkit('FileSystem', ['read_file', 'write_file'])])
    expect(blockedReasons.get('FileSystem::write_file')).toBe(
      "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy."
    )
    expect(blockedReasons.has('FileSystem')).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts`
Expected: FAIL — cannot find module `../reconcileBlockedToolkits`.

- [ ] **Step 3: Write the utility**

```ts
// src/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits.ts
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

import { AssistantToolkit } from '@/types/entity/assistant'

export interface ReconciledToolkits {
  toolkits: AssistantToolkit[]
  blockedReasons: Map<string, string>
}

const toolBlockKey = (toolkitId: string, toolName: string) => `${toolkitId}::${toolName}`

/**
 * A toolkit/tool an assistant already has saved can disappear from the (policy-filtered) catalog
 * once it's no longer approved. Without this, it would silently vanish from the tree instead of
 * showing as blocked — this reconstructs the backend's own message format so the reason is exact
 * without an extra round-trip.
 */
export const reconcileBlockedToolkits = (
  catalogToolkits: AssistantToolkit[],
  selectedToolkits: AssistantToolkit[]
): ReconciledToolkits => {
  const catalogByToolkit = new Map(catalogToolkits.map((tk) => [tk.toolkit, tk]))
  const blockedReasons = new Map<string, string>()
  const merged = [...catalogToolkits]

  selectedToolkits.forEach((selected) => {
    const catalogToolkit = catalogByToolkit.get(selected.toolkit)

    if (!catalogToolkit) {
      blockedReasons.set(
        selected.toolkit,
        `Toolkit '${selected.toolkit}' is not approved by platform policy.`
      )
      merged.push(selected)
      return
    }

    const catalogToolNames = new Set(catalogToolkit.tools.map((tool) => tool.name))
    const missingTools = selected.tools.filter((tool) => !catalogToolNames.has(tool.name))
    if (missingTools.length === 0) return

    missingTools.forEach((tool) => {
      blockedReasons.set(
        toolBlockKey(selected.toolkit, tool.name),
        `Tool '${tool.name}' in toolkit '${selected.toolkit}' is not approved by platform policy.`
      )
    })

    const mergedIndex = merged.findIndex((tk) => tk.toolkit === selected.toolkit)
    merged[mergedIndex] = {
      ...merged[mergedIndex],
      tools: [...merged[mergedIndex].tools, ...missingTools],
    }
  })

  return { toolkits: merged, blockedReasons }
}

/** Omit `toolName` to check the toolkit-level key; pass it to check the tool-level key. */
export const getBlockedReason = (
  blockedReasons: Map<string, string>,
  toolkitId: string,
  toolName?: string
): string | undefined =>
  toolName ? blockedReasons.get(toolBlockKey(toolkitId, toolName)) : blockedReasons.get(toolkitId)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts`
Expected: PASS

- [ ] **Step 5: Write the failing test for the badge in `Toolkit.tsx`**

```tsx
// src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.blocked.test.tsx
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

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const blockedTool = { name: 'write_file', label: 'Write File', settings_config: false }

const baseProps = {
  toolkit: { toolkit: 'FileSystem', label: 'FileSystem', tools: [blockedTool] } as never,
  selectedToolkits: [{ toolkit: 'FileSystem', tools: [blockedTool] } as never],
  settings: {} as never,
  toggleTool: vi.fn(),
  toggleAllTools: vi.fn(),
  updateToolSetting: vi.fn(),
  updateToolkitSetting: vi.fn(),
  onAddSettingClick: vi.fn(),
}

describe('Toolkit — blocked-by-policy badge', () => {
  afterEach(cleanup)

  it('shows no badge when the tool is not blocked', () => {
    render(<Toolkit {...baseProps} />)

    expect(screen.queryByText(/blocked by policy/i)).not.toBeInTheDocument()
  })

  it('shows a badge with the reason when getBlockedReason returns one', () => {
    render(
      <Toolkit
        {...baseProps}
        getBlockedReason={() =>
          "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy."
        }
      />
    )

    expect(screen.getByText(/blocked by policy/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.blocked.test.tsx`
Expected: FAIL — `getBlockedReason` prop doesn't exist, no badge renders.

- [ ] **Step 7: Add the badge to `Toolkit.tsx`/`ToolkitHeader.tsx` and wire reconciliation into `ToolsConfiguration.tsx`**

In `Toolkit.tsx`, add to `ToolkitProps`:

```ts
interface ToolkitProps {
  // ...existing fields (including hideCredentialAffordances from Task 5)...
  getBlockedReason?: (toolkitId: string, toolName?: string) => string | undefined
}
```

Destructure it (`getBlockedReason`), and inside the `toolkit.tools.map((tool) => { ... })`
block, compute and render the badge next to each tool's checkbox row:

```tsx
const blockedReason = getBlockedReason?.(toolkit.toolkit, tool.name)
```

```tsx
<div className="flex items-center justify-between gap-4">
  <div className="min-w-0">
    <Checkbox
      label={toolLabel}
      checked={isToolSelected(tool)}
      onChange={() => {
        toggleTool(toolkit, tool)
        integrationField?.onChange()
      }}
    />
  </div>
  {blockedReason && (
    <span
      className="shrink-0 text-xs text-text-status-error"
      title={blockedReason}
    >
      Blocked by policy
    </span>
  )}
</div>
```

In `ToolsConfiguration.tsx`:

```ts
import { getBlockedReason, reconcileBlockedToolkits } from './utils/reconcileBlockedToolkits'
```

```ts
const [isToolkitGovernanceFeatureEnabled] = useToolkitGovernanceEnabled()

const internalToolkits = useMemo(() => {
  const catalogInternal = availableToolkits.filter((tk) => !tk.is_external) as AssistantToolkit[]
  if (isGovernanceMode || !isToolkitGovernanceFeatureEnabled) {
    return { toolkits: catalogInternal, blockedReasons: new Map<string, string>() }
  }
  return reconcileBlockedToolkits(catalogInternal, selectedToolkits)
}, [availableToolkits, isGovernanceMode, isToolkitGovernanceFeatureEnabled, selectedToolkits])

const handleGetBlockedReason = useCallback(
  (toolkitId: string, toolName?: string) =>
    getBlockedReason(internalToolkits.blockedReasons, toolkitId, toolName),
  [internalToolkits.blockedReasons]
)
```

Update the two places that referenced the old plain `internalToolkits` array
(`<AvailableToolsSection internalToolkits={internalToolkits} .../>`) to
`internalToolkits.toolkits`, and add `getBlockedReason: handleGetBlockedReason` to the
`toolkitRenderProps` object (and `handleGetBlockedReason` to its `useMemo` dependency array).

In `AvailableToolsSection.tsx`, add `getBlockedReason?: (toolkitId: string, toolName?: string) =>
string | undefined` to the exported `ToolkitRenderProps` interface (already spread into `Toolkit`
via `{...props}`, so the tool-level call site needs no change), and pass it into the toolkit-level
`renderHeader` closure:

```tsx
const renderHeader = useCallback(
  (tk: AssistantToolkit) => (
    <ToolkitHeader
      toolkit={tk}
      selectedToolkits={toolkitRenderProps.selectedToolkits}
      singleToolSelection={singleToolSelection}
      getBlockedReason={toolkitRenderProps.getBlockedReason}
    />
  ),
  [toolkitRenderProps.selectedToolkits, toolkitRenderProps.getBlockedReason, singleToolSelection]
)
```

In `ToolkitHeader.tsx`, add to `ToolkitHeaderProps`:

```ts
interface ToolkitHeaderProps {
  toolkit: AssistantToolkit
  selectedToolkits?: AssistantToolkit[]
  mcpServers?: MCPServerDetails[]
  singleToolSelection?: boolean
  getBlockedReason?: (toolkitId: string) => string | undefined
}
```

Destructure it, compute `const blockedReason = getBlockedReason?.(tk.toolkit)`, and render a badge
next to the existing tools-description `div`:

```tsx
<div className={cn(/* ...existing classes... */)}>
  {selectedToolkits && toolsDescription}
  {mcpServers && getMcpDescription()}
</div>
{blockedReason && (
  <span className="text-xs text-text-status-error" title={blockedReason}>
    Blocked by policy
  </span>
)}
```

Import `useToolkitGovernanceEnabled` and `useCallback` (if not already imported) at the top of
`ToolsConfiguration.tsx`.

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.blocked.test.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolsConfiguration.test.tsx`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits.ts src/pages/assistants/components/AssistantForm/components/Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/Toolkit.blocked.test.tsx
git commit -m "EPMCDME-15095: Show blocked-by-policy badge for tools removed from the catalog"
```

---

## Task 7: `ToolkitGovernancePage`

**Files:**
- Create: `src/pages/settings/administration/ToolkitGovernancePage.tsx`
- Test: `src/pages/settings/administration/__tests__/ToolkitGovernancePage.test.tsx`

**Interfaces:**
- Consumes: `toolkitGovernanceStore` (Task 2), `policyToSelectedToolkits`/`selectedToolkitsToPolicy`
  (Task 3), `ToolsConfiguration` with `mode="governance"` (Tasks 4–6), `assistantsStore` (existing,
  for the catalog), `userStore` (existing).
- Produces: default-exported `ToolkitGovernancePage` component, consumed by Task 8's route.

- [ ] **Step 1: Write the failing test**

```tsx
// src/pages/settings/administration/__tests__/ToolkitGovernancePage.test.tsx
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

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { assistantsStore } from '@/store'
import { toolkitGovernanceStore } from '@/store/toolkitGovernance'
import { userStore } from '@/store/user'
import { AssistantToolkit } from '@/types/entity/assistant'
import { User } from '@/types/entity/user'
import toaster from '@/utils/toaster'

import ToolkitGovernancePage from '../ToolkitGovernancePage'

const mockNavigate = vi.fn()

vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router')
  return { ...actual, useNavigate: () => mockNavigate }
})

vi.mock('@/utils/toaster', () => ({
  default: { info: vi.fn(), error: vi.fn(), success: vi.fn() },
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useMcpEnabled: () => [false, true],
}))

const asUser = (isAdmin: boolean, isMaintainer = false) => ({ isAdmin, isMaintainer } as User)

const catalogToolkit: AssistantToolkit = {
  toolkit: 'Git' as never,
  label: 'Git',
  settings_config: false,
  is_external: false,
  tools: [{ name: 'clone', label: 'Clone', settings_config: false }],
}

describe('ToolkitGovernancePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    userStore.user = asUser(true)
    assistantsStore.availableToolkits = [catalogToolkit]
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue([catalogToolkit])
    toolkitGovernanceStore.policy = { approved_toolkits: [] }
    toolkitGovernanceStore.fetchPolicy = vi.fn().mockResolvedValue({ approved_toolkits: [] })
    toolkitGovernanceStore.savePolicy = vi.fn().mockResolvedValue({ approved_toolkits: [] })
  })

  afterEach(cleanup)

  it('shows the empty-policy banner when nothing is approved yet', async () => {
    render(<ToolkitGovernancePage />)

    expect(await screen.findByText(/no restrictions configured/i)).toBeInTheDocument()
  })

  it('redirects a non-admin, non-maintainer user without rendering the tree', () => {
    userStore.user = asUser(false, false)

    render(<ToolkitGovernancePage />)

    expect(screen.queryByText('Git')).not.toBeInTheDocument()
    expect(toaster.error).toHaveBeenCalled()
    expect(mockNavigate).toHaveBeenCalledWith('/settings/administration')
  })

  it('shows the parsed validation reason when save is rejected', async () => {
    toolkitGovernanceStore.savePolicy = vi.fn().mockRejectedValue({
      json: () =>
        Promise.resolve({
          code: 'UNKNOWN_TOOLKIT',
          message: 'Unknown toolkit',
          details: "'Foo' is not a known built-in toolkit",
        }),
    })

    render(<ToolkitGovernancePage />)

    const saveButton = await screen.findByRole('button', { name: /save/i })
    saveButton.click()

    await waitFor(() => {
      expect(toaster.error).toHaveBeenCalledWith(
        expect.stringContaining("'Foo' is not a known built-in toolkit")
      )
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/settings/administration/__tests__/ToolkitGovernancePage.test.tsx`
Expected: FAIL — cannot find module `../ToolkitGovernancePage`.

- [ ] **Step 3: Write the page**

```tsx
// src/pages/settings/administration/ToolkitGovernancePage.tsx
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

import { FC, useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import { ButtonType } from '@/constants'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { assistantsStore } from '@/store'
import { toolkitGovernanceStore } from '@/store/toolkitGovernance'
import { userStore } from '@/store/user'
import { AssistantToolkit } from '@/types/entity/assistant'
import toaster from '@/utils/toaster'

import {
  policyToSelectedToolkits,
  selectedToolkitsToPolicy,
} from './utils/toolkitGovernanceConversion'
import ToolsConfiguration from '../../assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration'
import { AssistantFormContext } from '../../assistants/components/AssistantForm/AssistantForm'

const PAGE_TITLE = 'Toolkit management'
const ACCESS_DENIED_MESSAGE =
  'Access denied. Only admins and maintainers can manage toolkit management.'
const ADMINISTRATION_URL = '/settings/administration'
const EMPTY_POLICY_MESSAGE =
  'No restrictions configured — every built-in toolkit is currently allowed. Approve toolkits below to start restricting access.'
const LOAD_FAILED_MESSAGE = 'Failed to load the toolkit management policy'
const SAVED_MESSAGE = 'Toolkit management policy saved.'
const SAVE_FAILED_MESSAGE = 'Failed to save the toolkit management policy'

// The backend's ExtendedHTTPException envelope also carries code/help; this page only ever
// shows message/details, so only those two are typed here rather than a full named interface.
const isErrorMessageBody = (body: unknown): body is { message: string; details?: string } =>
  typeof body === 'object' &&
  body !== null &&
  typeof (body as { message?: unknown }).message === 'string'

const ToolkitGovernancePage: FC = () => {
  const navigate = useNavigate()
  const { user } = useSnapshot(userStore)
  const { availableToolkits } = useSnapshot(assistantsStore)
  const { policy, loading } = useSnapshot(toolkitGovernanceStore)

  const [selectedToolkits, setSelectedToolkits] = useState<AssistantToolkit[]>([])
  const [isSaving, setIsSaving] = useState(false)

  const canEdit = (user?.isAdmin ?? false) || (user?.isMaintainer ?? false)

  useEffect(() => {
    if (user && !canEdit) {
      toaster.error(ACCESS_DENIED_MESSAGE)
      navigate(ADMINISTRATION_URL)
    }
  }, [canEdit, navigate, user])

  useEffect(() => {
    if (!canEdit) return
    assistantsStore.getAssistantToolkits().catch(() => toaster.error(LOAD_FAILED_MESSAGE))
    toolkitGovernanceStore.fetchPolicy().catch(() => toaster.error(LOAD_FAILED_MESSAGE))
  }, [canEdit])

  useEffect(() => {
    if (!policy) return
    setSelectedToolkits(
      policyToSelectedToolkits(policy, availableToolkits as AssistantToolkit[])
    )
    // Only re-derive when a freshly-fetched/saved policy arrives, not on every local edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policy])

  const handleSave = useCallback(async () => {
    setIsSaving(true)
    try {
      const nextPolicy = selectedToolkitsToPolicy(
        selectedToolkits,
        availableToolkits as AssistantToolkit[]
      )
      await toolkitGovernanceStore.savePolicy(nextPolicy)
      toaster.info(SAVED_MESSAGE)
    } catch (error) {
      const body =
        error instanceof Response ? await error.json().catch(() => null) : null
      if (isErrorMessageBody(body)) {
        toaster.error(body.details ? `${body.message}: ${body.details}` : body.message)
      } else {
        toaster.error(SAVE_FAILED_MESSAGE)
      }
    } finally {
      setIsSaving(false)
    }
  }, [selectedToolkits, availableToolkits])

  if (!canEdit) return null

  const isPolicyEmpty = (policy?.approved_toolkits.length ?? 0) === 0

  const content = (
    <div className="flex flex-col gap-6 w-full max-w-[816px] mx-auto pt-8">
      {isPolicyEmpty && !loading && (
        <p className="text-sm-1 text-text-secondary">{EMPTY_POLICY_MESSAGE}</p>
      )}
      <ToolsConfiguration
        mode="governance"
        toolkits={selectedToolkits}
        mcpServers={[]}
        onToolkitsChange={setSelectedToolkits}
        onMcpServersChange={() => {}}
        showMcpServers={false}
        showExternalTools={false}
        showWrapper={false}
        showNewIntegrationPopup={() => {}}
      />
    </div>
  )

  const headerActions = (
    <Button type={ButtonType.PRIMARY} isLoading={isSaving} onClick={handleSave}>
      Save
    </Button>
  )

  return (
    <AssistantFormContext.Provider value={{ project: '' }}>
      <SettingsLayout contentTitle={PAGE_TITLE} content={content} rightContent={headerActions} />
    </AssistantFormContext.Provider>
  )
}

export default ToolkitGovernancePage
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/settings/administration/__tests__/ToolkitGovernancePage.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/settings/administration/ToolkitGovernancePage.tsx src/pages/settings/administration/__tests__/ToolkitGovernancePage.test.tsx
git commit -m "EPMCDME-15095: Add ToolkitGovernancePage"
```

---

## Task 8: Route registration

**Files:**
- Modify: `src/router.tsx`

**Interfaces:**
- Consumes: `ToolkitGovernancePage` (Task 7), `FEATURE_FLAGS.TOOLKIT_GOVERNANCE` (Task 1),
  `FeatureGuard` (existing).

No new automated test for this task — route wiring is exercised end-to-end by Task 9's tab test
(which asserts the tab URL) and is otherwise the same one-line pattern as every other
`FeatureGuard`-wrapped settings route in this file (e.g. `schedulerRoutes`, the `mcps` route). A
dedicated router-mount test does not exist for any single settings route in this codebase; adding
one here would be new test infrastructure out of proportion to a one-route addition.

- [ ] **Step 1: Add the import**

Near the other administration page imports (alphabetical, after `SchedulersPage`'s neighboring
imports — follow the existing alphabetical-by-import-path convention in this block):

```ts
import ToolkitGovernancePage from '@/pages/settings/administration/ToolkitGovernancePage'
```

- [ ] **Step 2: Add the route**

In `settingsRoutes`, alongside the `mcps` route (both are `FeatureGuard`-wrapped administration
pages with no nested children):

```ts
{
  path: '/settings/administration/toolkit-management',
  element: (
    <FeatureGuard featureFlags={FEATURE_FLAGS.TOOLKIT_GOVERNANCE}>
      <ToolkitGovernancePage />
    </FeatureGuard>
  ),
},
```

- [ ] **Step 3: Manually verify the route mounts**

Run: `npm run dev` (per `README.md`), enable `features:toolkitManagement` for the local user, sign
in as an admin, and navigate to `/settings/administration/toolkit-management`. Confirm the page
renders. Then disable the flag and reload the same URL — confirm the 404 page renders instead
(`FeatureGuard`'s thrown error, caught by the router `ErrorBoundary`).

- [ ] **Step 4: Commit**

```bash
git add src/router.tsx
git commit -m "EPMCDME-15095: Register the toolkit governance route"
```

---

## Task 9: Tab registration (admin + maintainer)

**Files:**
- Modify: `src/constants/index.ts` (add `SettingsTab.TOOLKIT_GOVERNANCE`)
- Modify: `src/pages/settings/tabs.tsx`
- Test: `src/pages/settings/__tests__/tabs.toolkitGovernance.test.tsx` (new)

**Interfaces:**
- Consumes: `isToolkitGovernanceEnabled()` (Task 1), `SettingsTab.TOOLKIT_GOVERNANCE`.
- Produces: a `LayoutTab` entry with `id: SettingsTab.TOOLKIT_GOVERNANCE`, `url:
  '/settings/administration/toolkit-management'`, present in `buildAdministrationChildren`'s
  output for `isAdmin` (flag-gated) and for `isMaintainer` (unconditional, matching
  `customerConfigurationTab`'s precedent).

- [ ] **Step 1: Write the failing test**

```tsx
// src/pages/settings/__tests__/tabs.toolkitGovernance.test.tsx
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

import { describe, it, expect, vi } from 'vitest'

const mockFlags = {
  isBudgetManagementEnabled: () => false,
  isUserManagementEnabled: () => false,
  isMcpEnabled: () => false,
  isCostCentersEnabled: () => false,
  isTeamsEnabled: () => false,
  isToolkitGovernanceEnabled: vi.fn(() => true),
}

vi.mock('@/utils/featureFlags', () => mockFlags)

vi.mock('@/utils/enterpriseEdition', () => ({
  isEnterpriseEdition: () => false,
}))

vi.mock('@/assets/icons/lightning.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/profile-tab.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/aws.svg?react', () => ({ default: () => null }))

const adminChildIds = async (isAdmin: boolean, isMaintainer: boolean, isProjectAdmin = false) => {
  const { getNavigationTabs } = await import('@/pages/settings/tabs')
  const tabs = getNavigationTabs(isAdmin, false, isMaintainer, isProjectAdmin, false)
  const adminTab = tabs.find((t) => t.id === 'administration')
  return adminTab?.children?.map((c) => c.id) ?? []
}

describe('Toolkit governance tab visibility', () => {
  it('an admin sees the tab when the flag is on', async () => {
    mockFlags.isToolkitGovernanceEnabled.mockReturnValue(true)
    expect(await adminChildIds(true, false)).toContain('toolkit_governance')
  })

  it('an admin does not see the tab when the flag is off', async () => {
    mockFlags.isToolkitGovernanceEnabled.mockReturnValue(false)
    expect(await adminChildIds(true, false)).not.toContain('toolkit_governance')
  })

  // the write guard admits maintainers, so navigation must too — same precedent as
  // Customer Configuration's tab
  it('a maintainer who is not an admin sees the tab when the flag is on', async () => {
    mockFlags.isToolkitGovernanceEnabled.mockReturnValue(true)
    expect(await adminChildIds(false, true)).toContain('toolkit_governance')
  })

  it('a maintainer does not see the tab when the flag is off', async () => {
    mockFlags.isToolkitGovernanceEnabled.mockReturnValue(false)
    expect(await adminChildIds(false, true)).not.toContain('toolkit_governance')
  })

  it('a project admin does not see the tab', async () => {
    mockFlags.isToolkitGovernanceEnabled.mockReturnValue(true)
    expect(await adminChildIds(false, false, true)).not.toContain('toolkit_governance')
  })

  it('a regular user does not see the tab', async () => {
    mockFlags.isToolkitGovernanceEnabled.mockReturnValue(true)
    expect(await adminChildIds(false, false)).not.toContain('toolkit_governance')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/settings/__tests__/tabs.toolkitGovernance.test.tsx`
Expected: FAIL — `SettingsTab.TOOLKIT_GOVERNANCE` is `undefined`, tab never appears.

- [ ] **Step 3: Add the enum value and register the tab**

In `src/constants/index.ts`, add to the `SettingsTab` enum (after `CUSTOMER_CONFIGURATION`):

```ts
  TOOLKIT_GOVERNANCE = 'toolkit_governance',
```

In `src/pages/settings/tabs.tsx`, define the tab once and reference it from both branches:

```ts
const buildAdministrationChildren = (ctx: AdminChildrenContext): LayoutTab[] => {
  const customerConfigurationTab: LayoutTab = {
    id: SettingsTab.CUSTOMER_CONFIGURATION,
    name: 'Customer Configuration',
    title: 'Customer Configuration',
    url: '/settings/administration/customer-configuration',
  }
  const toolkitGovernanceTab: LayoutTab = {
    id: SettingsTab.TOOLKIT_GOVERNANCE,
    name: 'Toolkit management',
    title: 'Toolkit management',
    url: '/settings/administration/toolkit-management',
  }
  if (ctx.isAdmin) {
    return [
      ...ctx.activityEventsTab,
      customerConfigurationTab,
      ...(ctx.isToolkitGovernanceFeatureEnabled ? [toolkitGovernanceTab] : []),
      ...(ctx.isCostCentersFeatureEnabled
        ? [
            {
              id: SettingsTab.COST_CENTERS_MANAGEMENT,
              name: 'Cost centers management',
              title: 'Cost centers management',
              url: '/settings/administration/cost-centers',
            },
          ]
        : []),
      ctx.projectsTab,
      ...ctx.usersManagementTab,
      ...(ctx.isEnterprise
        ? getEnterpriseAdminItems(ctx.isMcpFeatureEnabled, ctx.budgetsManagementTab)
        : []),
    ].sort((a, b) => a.name.localeCompare(b.name))
  }
  if (ctx.isAuditor) {
    return [ctx.projectsTab, ...ctx.usersManagementTab, ...ctx.budgetsManagementTab].sort((a, b) =>
      a.name.localeCompare(b.name)
    )
  }
  return [
    ...ctx.activityEventsTab,
    // the write guard admits maintainers too, so the tab must reach them
    ...(ctx.isMaintainer ? [customerConfigurationTab] : []),
    ...(ctx.isMaintainer && ctx.isToolkitGovernanceFeatureEnabled ? [toolkitGovernanceTab] : []),
    ctx.projectsTab,
  ]
}
```

Add `isToolkitGovernanceFeatureEnabled: boolean` to the `AdminChildrenContext` interface, import
`isToolkitGovernanceEnabled` from `@/utils/featureFlags` alongside the other flag imports at the
top of the file, compute it in `getNavigationTabs` (`const isToolkitGovernanceFeatureEnabled =
isToolkitGovernanceEnabled()`, next to the other `is*Enabled()` calls), and pass it into the
`buildAdministrationChildren({...})` call.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/settings/__tests__/tabs.toolkitGovernance.test.tsx`
Expected: PASS

- [ ] **Step 5: Run the existing tab tests to confirm no regression**

Run: `npx vitest run --project unit src/pages/settings/__tests__/tabs.customerConfiguration.test.tsx src/pages/settings/__tests__/tabs.auditor.test.tsx`
Expected: PASS (unchanged)

- [ ] **Step 6: Commit**

```bash
git add src/constants/index.ts src/pages/settings/tabs.tsx src/pages/settings/__tests__/tabs.toolkitGovernance.test.tsx
git commit -m "EPMCDME-15095: Register the toolkit governance tab for admins and maintainers"
```

---

## Task 10: Blocked-tool badge coverage in the assistant integration tests

**Files:**
- Modify: `src/pages/assistants/__tests__/EditAssistantPage.integration.test.tsx`

**Interfaces:**
- Consumes: the existing `createToolkitFixture` helper already defined in this test file (or its
  `NewAssistantPage.integration.test.tsx` sibling — check which file already has `EditAssistantPage`
  fixtures and extend that one), `mockAPI` (existing test helper).

This is the one integration-level check that the blocked-badge reconciliation (Task 6) actually
fires end-to-end through the real component tree (unit tests in Task 6 cover the pure utility and
`Toolkit.tsx` in isolation, but not the full `EditAssistantPage` → `AssistantForm` →
`ToolsConfiguration` wiring).

- [ ] **Step 1: Write the failing test**

Add to the toolkit-related `describe` block in `EditAssistantPage.integration.test.tsx` (check the
file for its existing `createToolkitFixture` signature and match it exactly — the fixture in
`NewAssistantPage.integration.test.tsx` is shown below as reference):

```ts
it('shows a blocked-by-policy badge for a saved tool no longer in the catalog', async () => {
  const assistant = {
    id: 'assistant-1',
    name: 'Existing assistant',
    toolkits: [
      {
        toolkit: 'jira',
        label: 'Jira',
        is_external: false,
        settings_config: true,
        settings: null,
        tools: [
          { name: 'jira_create_issue', label: 'Create Issue', settings_config: true, settings: null },
        ],
      },
    ],
  }
  mockAPI('GET', 'v1/assistants/assistant-1', assistant)
  // The catalog no longer includes jira_create_issue — simulating a since-revoked policy approval.
  mockAPI('GET', 'v1/assistants/tools', [])

  renderPage('/assistants/edit/assistant-1')

  expect(await screen.findByText(/blocked by policy/i)).toBeInTheDocument()
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project integration src/pages/assistants/__tests__/EditAssistantPage.integration.test.tsx -t "blocked-by-policy"`
Expected: FAIL — no badge renders yet if this is run against a pre-Task-6 build; if Tasks 1–9 are
already applied, this should already pass. Run it anyway as the acceptance check for the full
wiring, and if it's green immediately, that confirms Task 6 already covers the integration path —
record that in the commit message instead of forcing an artificial red state.

- [ ] **Step 3: If red, fix the wiring (not the test)**

If this fails after Tasks 1–9 are applied, the most likely gap is that
`EditAssistantPage`/`AssistantForm` isn't passing the assistant's stored `toolkits` into
`ToolsConfiguration` as `selectedToolkits` before the catalog fetch resolves, or the
`useToolkitGovernanceEnabled` flag isn't mocked/seeded as `true` in this integration test's setup
— check how `NewAssistantPage.integration.test.tsx` seeds `appInfoStore.configs` for other flags in
this file and mirror it here, setting `features:toolkitManagement` to enabled for this test only.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project integration src/pages/assistants/__tests__/EditAssistantPage.integration.test.tsx -t "blocked-by-policy"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/__tests__/EditAssistantPage.integration.test.tsx
git commit -m "EPMCDME-15095: Cover the blocked-by-policy badge in the assistant edit integration test"
```

---

## Task 11: Rename to "Toolkit management" and non-collapsible governance accordion

Landed in `3cb5cbafd`.

**Files:**
- Modify: `src/constants/featureFlags.ts`, `src/store/toolkitGovernance.ts`, `src/router.tsx`,
  `src/pages/settings/tabs.tsx`, `src/pages/settings/administration/ToolkitGovernancePage.tsx`
- Modify: `src/components/Accordion/Accordion.tsx`
- Modify: `.../Toolkits/AvailableToolsSection.tsx`, `.../Toolkits/ToolsConfiguration.tsx`
- Test: `src/constants/__tests__/featureFlags.test.ts`, `src/utils/__tests__/featureFlags.test.ts`,
  `src/store/__tests__/toolkitGovernance.test.ts`,
  `src/pages/settings/administration/__tests__/ToolkitGovernancePage.test.tsx`,
  `NewAssistantPage.integration.test.tsx`, `EditAssistantPage.integration.test.tsx`

**Interfaces:**
- Produces: `AccordionProps.collapsible?: boolean` (default `true`);
  `AvailableToolsSection` prop `collapsible?: boolean` (default `true`).

- [x] **Step 1:** Change the flag value to `features:toolkitManagement`, the policy URL to
  `v1/toolkit-management/policy`, the route and tab URL to `/settings/administration/toolkit-management`,
  and the tab/page title and toast strings to "Toolkit management". Update the tests that assert them.
- [x] **Step 2:** Add `collapsible` to `Accordion`: initial active index is `0` when
  `defaultOpen || !collapsible`; `onTabChange` ignores events when not collapsible; the header gets
  `cursor-default` and no hover opacity; the chevron is not rendered.
- [x] **Step 3:** Thread `collapsible` through `AvailableToolsSection` and pass
  `collapsible={!isGovernanceMode}` from `ToolsConfiguration`.
- [x] **Step 4:** Run the touched unit and integration tests.
- [x] **Step 5:** Commit: `EPMCDME-15095: renamed toolkit management and implemented non-collapsible accordion`

---

## Task 12: Policy errors modal and hook for assistant and skill forms

Landed in `636b4607d`.

**Files:**
- Create: `src/components/PolicyErrorsModal/PolicyErrorsModal.tsx`
- Create: `src/hooks/usePolicyErrorsModal.ts`
- Modify: `.../Toolkits/utils/reconcileBlockedToolkits.ts`
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx`
- Modify: `src/pages/skills/components/SkillForm.tsx`
- Test: `src/components/PolicyErrorsModal/__tests__/PolicyErrorsModal.test.tsx`,
  `src/hooks/__tests__/usePolicyErrorsModal.test.ts`,
  `.../Toolkits/utils/__tests__/reconcileBlockedToolkits.test.ts`

**Interfaces:**
- Consumes: `reconcileBlockedToolkits` (Task 6), `useToolkitGovernanceEnabled` (Task 1).
- Produces: `PolicyBlockedItem`, `collectBlockedPolicyItems(blockedReasons, selectedToolkits)`,
  `stripBlockedToolkits(toolkits, blockedItems)`;
  `usePolicyErrorsModal<T extends { toolkits: AssistantToolkit[] }>({ internalCatalog, enabled })`
  returning `{ policyErrorsState, resolvePolicyErrors, handleCancelPolicyErrors, handleRemoveBlockedAndSave }`.

- [x] **Step 1:** Add `PolicyBlockedItem`, `collectBlockedPolicyItems` and `stripBlockedToolkits` to
  `reconcileBlockedToolkits.ts`, with tests. A toolkit-level block supersedes its per-tool entries;
  a toolkit left with no tools after stripping is dropped; external toolkits pass through.
- [x] **Step 2:** Build `PolicyErrorsModal` (`Popup`, header "Policy Errors", Cancel and
  "Remove Blocked & Save"), with tests for rendering, both buttons, and `isSubmitting`.
- [x] **Step 3:** Build `usePolicyErrorsModal`. `resolvePolicyErrors` resolves immediately when
  disabled or nothing is blocked; otherwise it opens the modal and resolves `null` on cancel, or the
  stripped values on confirm. Only non-external toolkits are checked.
- [x] **Step 4:** In `AssistantForm` and `SkillForm`, `await resolvePolicyErrors(values)` before
  submit, abort on `null`, and render `PolicyErrorsModal`. Pass `enabled` from the flag.
- [x] **Step 5:** Run the new and touched unit tests.
- [x] **Step 6:** Commit: `EPMCDME-15095: Add policy errors modal and management hook`

---

## Task 13: Policy errors check on workflow save

Landed in `62e511127`.

**Files:**
- Create: `src/pages/workflows/utils/reconcileWorkflowPolicy.ts`
- Create: `src/pages/workflows/hooks/useWorkflowPolicyErrorsModal.ts`
- Modify: `src/components/PolicyErrorsModal/PolicyErrorsModal.tsx` (`canAutoFix`)
- Modify: `.../Toolkits/utils/reconcileBlockedToolkits.ts` (`PolicyBlockedItem.fixable?`)
- Modify: `src/pages/workflows/components/WorkflowForm.tsx`
- Modify: `src/types/workflowEditor/configuration.ts` (`toolkit` on tool/assistant-tool types)
- Modify: `src/utils/workflows.ts` (`getToolkitsFromConfiguration`)
- Modify: `src/pages/workflows/editor/ConfigPanel.tsx`,
  `editor/configPanels/AssistantTab.tsx`, `editor/configPanels/ToolTab.tsx`,
  `editor/configPanels/components/ToolForm.tsx`,
  `editor/configPanels/components/VirtualAssistantForm.tsx`
- Test: `src/pages/workflows/utils/__tests__/reconcileWorkflowPolicy.test.ts`,
  `src/pages/workflows/hooks/__tests__/useWorkflowPolicyErrorsModal.test.ts`,
  `src/pages/workflows/components/__tests__/WorkflowForm.test.tsx`,
  `src/utils/__tests__/workflows.test.ts`,
  `src/components/PolicyErrorsModal/__tests__/PolicyErrorsModal.test.tsx`

**Interfaces:**
- Consumes: Task 12 exports.
- Produces: `collectWorkflowBlockedItems(config, internalCatalog, settings, meta?)` returning
  `{ fixable, unfixable }`; `stripFixableBlockedItems(config, fixableItems, internalCatalog,
  settings, meta?)`; `WorkflowPolicyMeta`; `useWorkflowPolicyErrorsModal({ internalCatalog,
  settings, enabled, meta? })` returning `{ policyErrorsState (adds canAutoFix),
  resolveWorkflowPolicyErrors, handleCancelPolicyErrors, handleRemoveBlockedAndSave }`;
  `PolicyErrorsModalProps.canAutoFix?: boolean` (default `true`).

- [x] **Step 1:** Persist `toolkit` on workflow tool and assistant-tool config (types, `ConfigPanel`,
  `AssistantTab`, `ToolTab`, `ToolForm`, `VirtualAssistantForm`) and use it in
  `getToolkitsFromConfiguration` to resolve a tool's toolkit. Cover it in `workflows.test.ts`.
- [x] **Step 2:** Add `reconcileWorkflowPolicy.ts`. Actor-level blocked tools are `fixable`;
  standalone Tool nodes are `unfixable` (states reference them by `tool_id`); MCP-backed tool nodes
  are skipped. Resolve toolkit via `WorkflowPolicyMeta` for tools saved before `toolkit` existed.
- [x] **Step 3:** Add `useWorkflowPolicyErrorsModal`, mirroring `usePolicyErrorsModal` over a
  `WorkflowConfiguration`. `canAutoFix` is `false` when any item is unfixable; unfixable items are
  listed first; confirm is a no-op while `canAutoFix` is `false`.
- [x] **Step 4:** Add `fixable?` to `PolicyBlockedItem`. In `PolicyErrorsModal`, hide "Remove
  Blocked & Save" and show an explanatory paragraph when `canAutoFix` is `false`, and show "Remove
  this node manually to save." on `fixable === false` items.
- [x] **Step 5:** In `WorkflowForm`, load the toolkit catalog eagerly when the flag is on, enable
  the check only once the catalog is non-empty, and in the save path deserialize the YAML, call
  `resolveWorkflowPolicyErrors`, abort on `null`, and re-serialize if the config changed. Render
  `PolicyErrorsModal`.
- [x] **Step 6:** Run the new and touched unit tests.
- [x] **Step 7:** Commit: `EPMCDME-15095: Add policy errors check to workflow save`

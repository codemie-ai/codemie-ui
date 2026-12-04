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

vi.mock('@/hooks/useFeatureFlags', async () => {
  const actual = await vi.importActual('@/hooks/useFeatureFlags')
  return { ...actual, useMcpEnabled: () => [false, true] }
})

const asUser = (isAdmin: boolean, isMaintainer = false) => ({ isAdmin, isMaintainer } as User)

const catalogToolkit: AssistantToolkit = {
  toolkit: 'Git' as never,
  label: 'Git',
  settings_config: false,
  is_external: false,
  tools: [{ name: 'clone', label: 'Clone', settings_config: false, tool: null }],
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

  it('disables Save until the policy has successfully loaded', async () => {
    // Regression: Save had no `disabled` condition tied to a successful policy load, so
    // clicking it before/without a loaded policy would persist an empty policy and wipe
    // the real, previously-approved toolkit list.
    toolkitGovernanceStore.policy = null
    toolkitGovernanceStore.fetchPolicy = vi.fn().mockRejectedValue(new Error('network down'))

    render(<ToolkitGovernancePage />)

    const saveButton = await screen.findByRole('button', { name: /save/i })
    expect(saveButton).toBeDisabled()
  })

  it('calls savePolicy with the expected payload and shows a success toast on save', async () => {
    render(<ToolkitGovernancePage />)

    const saveButton = await screen.findByRole('button', { name: /save/i })
    expect(saveButton).not.toBeDisabled()
    saveButton.click()

    await waitFor(() => {
      expect(toolkitGovernanceStore.savePolicy).toHaveBeenCalledWith({ approved_toolkits: [] })
    })
    expect(toaster.info).toHaveBeenCalledWith('Toolkit management policy saved.')
  })

  it('lists a catalog-missing policy entry in a notice and drops it on save', async () => {
    // A previously-approved toolkit that has since left the catalog has no way to render in
    // the tree, and the backend rejects the whole PUT with 400 "Unknown toolkit" if it is sent
    // back — so the page warns about it and leaves it out of the saved policy.
    toolkitGovernanceStore.policy = {
      approved_toolkits: [
        { toolkit: 'Git', tools: null },
        { toolkit: 'RemovedToolkit', tools: null },
      ],
    }
    toolkitGovernanceStore.fetchPolicy = vi.fn().mockResolvedValue(toolkitGovernanceStore.policy)

    render(<ToolkitGovernancePage />)

    expect(
      await screen.findByText(/no longer available and will be removed.*RemovedToolkit/i)
    ).toBeInTheDocument()

    const saveButton = await screen.findByRole('button', { name: /save/i })
    await waitFor(() => expect(saveButton).not.toBeDisabled())
    saveButton.click()

    await waitFor(() => {
      expect(toolkitGovernanceStore.savePolicy).toHaveBeenCalledWith({
        approved_toolkits: [{ toolkit: 'Git', tools: null }],
      })
    })
  })

  it('keeps Save disabled when the policy has loaded but the catalog has not', async () => {
    // Regression: Save was gated on `policy` alone. selectedToolkits is derived from
    // *both* policy and the catalog, so a policy-loaded/catalog-still-empty state had
    // nothing correct to save yet — Save must stay disabled, not just wait on policy.
    // (This unit project mocks valtio without reactivity — see src/setupTests.unit.ts —
    // so a live "catalog resolves after policy" transition can't be exercised here; this
    // asserts the resulting static guard instead.)
    assistantsStore.getAssistantToolkits = vi.fn().mockResolvedValue([])
    toolkitGovernanceStore.policy = { approved_toolkits: [{ toolkit: 'Git', tools: null }] }
    toolkitGovernanceStore.fetchPolicy = vi.fn().mockResolvedValue(toolkitGovernanceStore.policy)

    render(<ToolkitGovernancePage />)

    const saveButton = await screen.findByRole('button', { name: /save/i })
    expect(saveButton).toBeDisabled()
  })

  // No test for "an in-flight save doesn't clobber a concurrent edit": this unit
  // project's valtio mock has no reactivity (src/setupTests.unit.ts), so simulating the
  // store-reference change that would trigger the clobber only works by piggybacking on
  // an unrelated state flip (isSaving) — which made the test's timing racy against the
  // mock rather than the fix. Verified correct by hand-tracing both paths instead.

  it('shows the parsed validation reason when save is rejected', async () => {
    // Mirrors api.ts: the backend body is `{ error: { message, details, help } }` and api.ts
    // attaches the unwrapped `error` object to the rejected Response as `parsedError`.
    const rejected = Object.assign(new Response(null, { status: 400 }), {
      parsedError: {
        message: 'Unknown toolkit',
        details: "'Foo' is not a known built-in toolkit",
        help: null,
      },
    })
    toolkitGovernanceStore.savePolicy = vi.fn().mockRejectedValue(rejected)

    render(<ToolkitGovernancePage />)

    const saveButton = await screen.findByRole('button', { name: /save/i })
    saveButton.click()

    await waitFor(() => {
      expect(toaster.error).toHaveBeenCalledWith(
        "Unknown toolkit: 'Foo' is not a known built-in toolkit"
      )
    })
  })

  it('falls back to the generic message when the rejection carries no parsed error', async () => {
    toolkitGovernanceStore.savePolicy = vi.fn().mockRejectedValue(new Error('network down'))

    render(<ToolkitGovernancePage />)

    const saveButton = await screen.findByRole('button', { name: /save/i })
    saveButton.click()

    await waitFor(() => {
      expect(toaster.error).toHaveBeenCalledWith('Failed to save the toolkit management policy')
    })
  })
})

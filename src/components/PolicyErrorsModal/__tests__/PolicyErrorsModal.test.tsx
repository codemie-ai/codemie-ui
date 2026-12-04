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

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PolicyBlockedItem } from '@/pages/assistants/components/AssistantForm/components/Toolkits/utils/reconcileBlockedToolkits'

import PolicyErrorsModal from '../PolicyErrorsModal'

afterEach(cleanup)

const toolkitItem: PolicyBlockedItem = {
  toolkitId: 'Git',
  toolkitLabel: 'Git',
  reason: "Toolkit 'Git' is not approved by platform policy.",
}

const toolItem: PolicyBlockedItem = {
  toolkitId: 'FileSystem',
  toolkitLabel: 'FileSystem',
  toolName: 'write_file',
  toolLabel: 'Write File',
  reason: "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy.",
}

describe('PolicyErrorsModal', () => {
  it('renders nothing visible when not visible', () => {
    render(
      <PolicyErrorsModal
        visible={false}
        blockedItems={[toolkitItem]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    )

    expect(screen.queryByText('Policy Errors')).not.toBeInTheDocument()
  })

  it('lists a blocked toolkit by its label and reason', () => {
    render(
      <PolicyErrorsModal
        visible
        blockedItems={[toolkitItem]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />
    )

    expect(screen.getByText('Git')).toBeInTheDocument()
    expect(
      screen.getByText("Toolkit 'Git' is not approved by platform policy.")
    ).toBeInTheDocument()
  })

  it('lists a blocked tool with its toolkit and tool label combined', () => {
    render(
      <PolicyErrorsModal visible blockedItems={[toolItem]} onCancel={vi.fn()} onConfirm={vi.fn()} />
    )

    expect(screen.getByText('FileSystem — Write File')).toBeInTheDocument()
  })

  it('calls onCancel when Cancel is clicked', () => {
    const onCancel = vi.fn()
    render(
      <PolicyErrorsModal
        visible
        blockedItems={[toolkitItem]}
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('calls onConfirm when Remove Blocked & Save is clicked', () => {
    const onConfirm = vi.fn()
    render(
      <PolicyErrorsModal
        visible
        blockedItems={[toolkitItem]}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Remove Blocked & Save' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('disables both actions while submitting', () => {
    render(
      <PolicyErrorsModal
        visible
        blockedItems={[toolkitItem]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        isSubmitting
      />
    )

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Blocked & Save' })).toBeDisabled()
  })

  it('hides Remove Blocked & Save and shows a manual-fix note when canAutoFix is false', () => {
    const unfixableItem: PolicyBlockedItem = { ...toolkitItem, fixable: false }
    render(
      <PolicyErrorsModal
        visible
        blockedItems={[unfixableItem]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        canAutoFix={false}
      />
    )

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove Blocked & Save' })).not.toBeInTheDocument()
    expect(screen.getByText('Remove this node manually to save.')).toBeInTheDocument()
  })
})

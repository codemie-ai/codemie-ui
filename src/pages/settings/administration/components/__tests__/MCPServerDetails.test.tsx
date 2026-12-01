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

import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import MCPServerDetails from '../MCPServerDetails'

const actionsProps = vi.fn()
vi.mock('../MCPServerDetails/ServerActions', () => ({
  default: (props: { server: unknown; onDelete: (server: unknown) => void }) => {
    actionsProps(props)
    return <button onClick={() => props.onDelete(props.server)}>Delete Server</button>
  },
}))
vi.mock('@/components/ConfirmationModal', () => ({
  default: ({
    visible,
    onConfirm,
    onCancel,
  }: {
    visible: boolean
    onConfirm: () => void
    onCancel: () => void
  }) =>
    visible ? (
      <>
        <button onClick={onConfirm}>confirm-delete</button>
        <button onClick={onCancel}>cancel-delete</button>
      </>
    ) : null,
}))
vi.mock('../MCPServerDetails/ServerVariables', () => ({ default: () => null }))
vi.mock('@/assets/icons/cross.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/mcp.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/copy.svg?react', () => ({ default: () => <span /> }))
vi.mock('../MCPResourceCounters', () => ({
  default: ({ config }: any) => (
    <div data-testid="counters">
      {[config.linked_assistants_count, config.linked_skills_count, config.linked_workflows_count]
        .map((c) => (c === null ? '—' : c))
        .join(',')}
    </div>
  ),
}))

afterEach(() => {
  cleanup()
  actionsProps.mockClear()
})

const baseServer = { id: 'mcp-1', name: 'My MCP', is_active: true, categories: [] }

describe('MCPServerDetails', () => {
  it('does not render a LAST TEST section', () => {
    render(
      <MCPServerDetails
        server={baseServer as any}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onTest={vi.fn()}
      />
    )
    expect(screen.queryByText('LAST TEST')).not.toBeInTheDocument()
  })

  it('passes onTest and isTesting to ServerActions', () => {
    const onTest = vi.fn()
    render(
      <MCPServerDetails
        server={baseServer as any}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onTest={onTest}
        isTesting
      />
    )
    expect(actionsProps).toHaveBeenCalledWith(
      expect.objectContaining({ onTest, isTesting: true, server: baseServer })
    )
  })

  it('shows the three linked counts and no Usage Count', () => {
    const server = {
      ...baseServer,
      linked_assistants_count: 1,
      linked_skills_count: null,
      linked_workflows_count: 3,
    }
    render(
      <MCPServerDetails
        server={server as any}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onTest={vi.fn()}
      />
    )
    expect(screen.getByText('Linked resources:')).toBeInTheDocument()
    expect(screen.getByTestId('counters')).toHaveTextContent('1,—,3')
    expect(screen.queryByText('Usage Count:')).not.toBeInTheDocument()
  })
})

describe('MCPServerDetails delete confirmation', () => {
  const openDialog = async (onDelete: (server: unknown) => Promise<boolean>) => {
    const user = userEvent.setup()
    render(
      <MCPServerDetails
        server={baseServer as any}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={onDelete}
        onTest={vi.fn()}
      />
    )
    await user.click(screen.getByText('Delete Server'))
    return user
  }

  it('deletes nothing until the dialog is confirmed', async () => {
    const onDelete = vi.fn().mockResolvedValue(true)
    const user = await openDialog(onDelete)
    expect(onDelete).not.toHaveBeenCalled()

    await user.click(screen.getByText('confirm-delete'))
    await act(async () => {})

    expect(onDelete).toHaveBeenCalledWith(baseServer)
    expect(screen.queryByText('confirm-delete')).not.toBeInTheDocument()
  })

  it('closes the dialog without deleting on cancel', async () => {
    const onDelete = vi.fn().mockResolvedValue(true)
    const user = await openDialog(onDelete)

    await user.click(screen.getByText('cancel-delete'))

    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.queryByText('confirm-delete')).not.toBeInTheDocument()
  })

  it('keeps the dialog open when delete is refused', async () => {
    const user = await openDialog(vi.fn().mockResolvedValue(false))

    await user.click(screen.getByText('confirm-delete'))
    await act(async () => {})

    expect(screen.getByText('confirm-delete')).toBeInTheDocument()
  })

  it('deletes once on a double confirm', async () => {
    let resolveDelete: (value: boolean) => void = () => {}
    const onDelete = vi.fn().mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveDelete = resolve
        })
    )
    const user = await openDialog(onDelete)
    const confirm = screen.getByText('confirm-delete')

    await user.click(confirm)
    await user.click(confirm)

    expect(onDelete).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveDelete(true)
    })
  })
})

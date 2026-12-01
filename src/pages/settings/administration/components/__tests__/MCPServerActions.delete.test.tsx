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

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import MCPServerActions from '../MCPServerActions'

vi.mock('@/assets/icons/navigation-more.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/delete.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/edit.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/info.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/copy.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/play.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/components/ConfirmationModal', () => ({
  default: ({ visible, onConfirm }: { visible: boolean; onConfirm: () => void }) =>
    visible ? <button onClick={onConfirm}>confirm-delete</button> : null,
}))

const server = { id: 'mcp-1', name: 'My MCP Server' } as any

const setup = async (onDelete: () => Promise<boolean>) => {
  const user = userEvent.setup()
  render(
    <MCPServerActions
      server={server}
      onViewDetails={vi.fn()}
      onEdit={vi.fn()}
      onDelete={onDelete}
      canClone={false}
      cloneDisabled
      onCloneClick={vi.fn()}
      onTest={vi.fn()}
      isTesting={false}
    />
  )
  await user.click(screen.getByRole('button', { name: /More options/ }))
  await user.click(await screen.findByText('Delete'))
  return user
}

describe('MCPServerActions delete confirmation', () => {
  it('keeps the dialog open when delete is refused', async () => {
    const onDelete = vi.fn().mockResolvedValue(false)
    const user = await setup(onDelete)
    await user.click(screen.getByText('confirm-delete'))
    await act(async () => {})
    expect(onDelete).toHaveBeenCalledWith(server)
    expect(screen.getByText('confirm-delete')).toBeInTheDocument()
  })

  it('closes the dialog on success', async () => {
    const user = await setup(vi.fn().mockResolvedValue(true))
    await user.click(screen.getByText('confirm-delete'))
    await act(async () => {})
    expect(screen.queryByText('confirm-delete')).not.toBeInTheDocument()
  })

  it('ignores a second confirm click while the delete is in flight', async () => {
    let resolveDelete: (value: boolean) => void = () => {}
    const onDelete = vi.fn().mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveDelete = resolve
        })
    )
    const user = await setup(onDelete)
    const confirm = screen.getByText('confirm-delete')
    await user.click(confirm)
    await user.click(confirm)
    expect(onDelete).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveDelete(true)
    })
  })
})

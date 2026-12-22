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

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import MCPServerModal from '../index'

vi.mock('@/assets/icons/cross.svg?react', () => ({ default: () => null }))
vi.mock('@/assets/icons/copy.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/delete.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/plus-filled.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/utils/utils', async (orig) => ({ ...(await orig<object>()), copyToClipboard: vi.fn() }))

const waitPast100ms = () =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 200)
    })
  })

const Harness = () => {
  const [visible, setVisible] = useState(false)
  return (
    <>
      <button onClick={() => setVisible(true)}>Open modal</button>
      <MCPServerModal
        visible={visible}
        mode="add"
        server={null}
        onHide={() => setVisible(false)}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />
    </>
  )
}

describe('MCPServerModal focus', () => {
  it('focuses Close, not the Name input, after the 100ms window', async () => {
    render(
      <MCPServerModal
        visible
        mode="add"
        server={null}
        onHide={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />
    )

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await waitPast100ms()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    expect(document.activeElement).not.toBe(screen.getByLabelText('Name', { exact: false }))
  })

  it('keeps Close focused after the 100ms window when opened by a trigger', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: 'Open modal' }))
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await waitPast100ms()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    expect(document.activeElement).not.toBe(screen.getByLabelText('Name', { exact: false }))
  })

  it('restores focus to the opener after Close', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Open modal' })

    await user.click(trigger)
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await user.click(screen.getByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger)
    })
  })
})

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

import Popup from '../Popup'

vi.mock('@/assets/icons/cross.svg?react', () => ({ default: () => null }))

// Characterization tests: Popup owns focus on open and restores it to the opener on close.

const sleep = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms)
    })
  })

const ProgrammaticHarness = ({ hideClose = false }: { hideClose?: boolean }) => {
  const [visible, setVisible] = useState(false)
  return (
    <>
      <button onClick={() => setVisible(true)}>Open A</button>
      <button onClick={() => setVisible(true)}>Open B</button>
      <Popup
        hideFooter
        hideClose={hideClose}
        visible={visible}
        onHide={() => setVisible(false)}
        header="Harness popup"
      >
        <button>Copy</button>
        <button onClick={() => setVisible(false)}>Collapse</button>
      </Popup>
    </>
  )
}

const HiddenHarness = ({ onHidden }: { onHidden: () => void }) => {
  const [visible, setVisible] = useState(false)
  return (
    <>
      <button onClick={() => setVisible(true)}>Open</button>
      <Popup
        hideFooter
        visible={visible}
        onHide={() => setVisible(false)}
        onHidden={onHidden}
        header="Hidden harness"
      >
        <button>Inside</button>
      </Popup>
    </>
  )
}

const waitForDialogGone = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

describe('Popup focus restore', () => {
  it('names the default close button exactly "Close"', async () => {
    const user = userEvent.setup()
    render(<ProgrammaticHarness />)

    await user.click(screen.getByRole('button', { name: 'Open A' }))

    expect(await screen.findByRole('button', { name: 'Close' })).toBeInTheDocument()
  })

  it('focuses Close on open and restores focus to a programmatic opener after Close', async () => {
    const user = userEvent.setup()
    render(<ProgrammaticHarness />)
    const opener = screen.getByRole('button', { name: 'Open A' })

    await user.click(opener)
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await user.click(screen.getByRole('button', { name: 'Close' }))

    await waitForDialogGone()
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('restores focus to a programmatic opener after Escape', async () => {
    const user = userEvent.setup()
    render(<ProgrammaticHarness />)
    const opener = screen.getByRole('button', { name: 'Open A' })

    await user.click(opener)
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    })
    await user.keyboard('{Escape}')

    await waitForDialogGone()
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('calls onHidden once after the close, with focus already back on the opener', async () => {
    const user = userEvent.setup()
    const focusedWhenHidden: Array<Element | null> = []
    render(<HiddenHarness onHidden={() => focusedWhenHidden.push(document.activeElement)} />)
    const opener = screen.getByRole('button', { name: 'Open' })

    await user.click(opener)
    await screen.findByRole('dialog')
    expect(focusedWhenHidden).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitForDialogGone()
    await waitFor(() => expect(focusedWhenHidden).toHaveLength(1))
    expect(focusedWhenHidden[0]).toBe(opener)
  })

  describe('hideClose popup', () => {
    it('renders no Close button and focuses the first focusable on open', async () => {
      const user = userEvent.setup()
      render(<ProgrammaticHarness hideClose />)

      await user.click(screen.getByRole('button', { name: 'Open A' }))

      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy' }))
      })
      await sleep(150)
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy' }))
    })

    it.each(['Open A', 'Open B'])(
      'returns focus to the trigger "%s" on Escape and on Collapse',
      async (triggerName) => {
        const user = userEvent.setup()
        render(<ProgrammaticHarness hideClose />)
        const trigger = screen.getByRole('button', { name: triggerName })

        await user.click(trigger)
        await waitFor(() => {
          expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy' }))
        })
        await user.keyboard('{Escape}')
        await waitForDialogGone()
        await waitFor(() => expect(document.activeElement).toBe(trigger))

        await user.click(trigger)
        await waitFor(() => {
          expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy' }))
        })
        await user.click(screen.getByRole('button', { name: 'Collapse' }))
        await waitForDialogGone()
        await waitFor(() => expect(document.activeElement).toBe(trigger))
      }
    )
  })
})

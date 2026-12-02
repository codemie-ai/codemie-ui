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

import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ChatPromptDatasourcesButton from '../ChatPromptDatasourcesButton'

const { ctx, target, modal } = vi.hoisted(() => ({
  ctx: { contextOverride: null as any, setContextOverride: vi.fn() },
  target: {
    isAvailable: true,
    project: 'proj-x',
    defaultNames: ['Own DS'],
  },
  modal: { props: null as any },
}))

vi.mock('../../../hooks/useChatContext', () => ({ useChatContext: () => ctx }))
vi.mock('../../../hooks/useChatContextOverrideTarget', () => ({
  useChatContextOverrideTarget: () => target,
}))
vi.mock('../../ChatDatasourcesSelector', () => ({
  default: (props: any) => {
    modal.props = props
    return props.visible ? <div data-testid="modal" /> : null
  },
}))

const items = [
  { id: '1', name: 'One', context_type: 'code' },
  { id: '2', name: 'Two', context_type: 'code' },
]

beforeEach(() => {
  vi.clearAllMocks()
  ctx.contextOverride = null
  target.isAvailable = true
})

describe('ChatPromptDatasourcesButton', () => {
  it('renders nothing when the control is unavailable', () => {
    target.isAvailable = false
    const { container } = render(<ChatPromptDatasourcesButton />)
    expect(container.firstChild).toBeNull()
  })

  it('shows the label with no badge for the default selection', () => {
    render(<ChatPromptDatasourcesButton />)
    expect(screen.getByText('Datasources')).toBeTruthy()
    expect(screen.queryByTestId('datasources-count')).toBeNull()
  })

  it('shows the count of the shared selection and follows outside changes', () => {
    ctx.contextOverride = items
    const { rerender } = render(<ChatPromptDatasourcesButton />)
    expect(screen.getByTestId('datasources-count').textContent).toBe('2')
    ctx.contextOverride = [items[0]]
    rerender(<ChatPromptDatasourcesButton />)
    expect(screen.getByTestId('datasources-count').textContent).toBe('1')
    ctx.contextOverride = null
    rerender(<ChatPromptDatasourcesButton />)
    expect(screen.queryByTestId('datasources-count')).toBeNull()
  })

  it('opens the modal with the defaults and current selection', () => {
    ctx.contextOverride = items
    render(<ChatPromptDatasourcesButton />)
    expect(screen.queryByTestId('modal')).toBeNull()
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByTestId('modal')).toBeTruthy()
    expect(modal.props.defaultNames).toEqual(['Own DS'])
    expect(modal.props.selected).toEqual(items)
  })

  it('does not open while disabled', () => {
    render(<ChatPromptDatasourcesButton disabled />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByTestId('modal')).toBeNull()
  })

  it('writes the confirmed selection into the shared state, and an empty list as null', () => {
    render(<ChatPromptDatasourcesButton />)
    modal.props.onChange([items[0]])
    expect(ctx.setContextOverride).toHaveBeenLastCalledWith([items[0]])
    modal.props.onChange(items)
    expect(ctx.setContextOverride).toHaveBeenLastCalledWith(items)
    modal.props.onChange([])
    expect(ctx.setContextOverride).toHaveBeenLastCalledWith(null)
  })

  it('does not write shared state until the modal confirms a selection', () => {
    render(<ChatPromptDatasourcesButton />)
    fireEvent.click(screen.getByRole('button'))
    expect(ctx.setContextOverride).not.toHaveBeenCalled()
  })
})

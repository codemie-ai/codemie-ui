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

import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ChatDatasourcesSelector from '../ChatDatasourcesSelector'

const { hook } = vi.hoisted(() => ({
  hook: {
    options: [] as any[],
    loading: false,
    searchQuery: '',
    setSearchQuery: vi.fn(),
    initialLoad: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('../../../hooks/useChatDatasourcesSelector', () => ({
  useChatDatasourcesSelector: () => hook,
}))
vi.mock('@/components/Popup', () => ({
  default: ({ visible, header, children, footerContent, onHide }: any) =>
    visible ? (
      <div>
        <h2>{header}</h2>
        <button type="button" aria-label="close-popup" onClick={onHide} />
        {children}
        {footerContent}
      </div>
    ) : null,
}))

const ds = (id: string) => ({ id, name: `DS ${id}`, context_type: 'code' })

const setup = (selected: any[] = [], extra: Record<string, any> = {}) => {
  const props = {
    visible: true,
    onClose: vi.fn(),
    onChange: vi.fn(),
    selected,
    defaultNames: ['Own DS'],
    ...extra,
  }
  const view = render(<ChatDatasourcesSelector {...props} />)
  return { ...view, props }
}

const checkboxOf = (name: string) =>
  screen
    .getByText(name)
    .closest('label')!
    .querySelector('input[type="checkbox"]') as HTMLInputElement

beforeEach(() => {
  vi.clearAllMocks()
  hook.options = [ds('1'), ds('2')]
  hook.loading = false
  hook.searchQuery = ''
})

describe('ChatDatasourcesSelector', () => {
  it('resets and loads when it opens, and lists the options with the selection ticked', () => {
    setup([ds('2')])
    expect(hook.reset).toHaveBeenCalled()
    expect(hook.initialLoad).toHaveBeenCalled()
    expect(checkboxOf('DS 2').checked).toBe(true)
    expect(checkboxOf('DS 1').checked).toBe(false)
  })

  it('has Clear All, Cancel and Confirm (N) in the footer', () => {
    setup([ds('1')])
    expect(screen.getByText('Clear All')).toBeTruthy()
    expect(screen.getByText('Cancel')).toBeTruthy()
    expect(screen.getByText('Confirm (1)')).toBeTruthy()
  })

  it('stages a tick locally: the counter changes but onChange is not called', () => {
    const { props } = setup()
    fireEvent.click(checkboxOf('DS 1'))
    expect(checkboxOf('DS 1').checked).toBe(true)
    expect(screen.getByText('Confirm (1)')).toBeTruthy()
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it('Confirm commits the draft and closes', () => {
    const { props } = setup([ds('1')])
    fireEvent.click(checkboxOf('DS 2'))
    fireEvent.click(screen.getByText('Confirm (2)'))
    expect(props.onChange).toHaveBeenCalledWith([ds('1'), ds('2')])
    expect(props.onClose).toHaveBeenCalled()
  })

  it('unticking an item missing from the results is staged, then confirmed', () => {
    const { props } = setup([ds('9')])
    expect(checkboxOf('DS 9').checked).toBe(true)
    fireEvent.click(checkboxOf('DS 9'))
    expect(props.onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Confirm (0)'))
    expect(props.onChange).toHaveBeenCalledWith([])
  })

  it('Clear All empties only the draft and clears the search text', () => {
    const { props } = setup([ds('1')])
    fireEvent.click(screen.getByText('Clear All'))
    expect(props.onChange).not.toHaveBeenCalled()
    expect(hook.setSearchQuery).toHaveBeenCalledWith('')
    expect(screen.getByText('Confirm (0)')).toBeTruthy()
  })

  it('Cancel discards the draft without calling onChange', () => {
    const { props } = setup([ds('1')])
    fireEvent.click(checkboxOf('DS 2'))
    fireEvent.click(screen.getByText('Cancel'))
    expect(props.onChange).not.toHaveBeenCalled()
    expect(props.onClose).toHaveBeenCalled()
    expect(hook.reset).toHaveBeenCalled()
  })

  it('a reopened modal starts from the active selection, not the discarded draft', () => {
    const { rerender, props } = setup([ds('1')])
    fireEvent.click(checkboxOf('DS 2'))
    rerender(<ChatDatasourcesSelector {...props} visible={false} />)
    act(() => {
      rerender(<ChatDatasourcesSelector {...props} visible />)
    })
    expect(screen.getByText('Confirm (1)')).toBeTruthy()
  })

  it('shows the Default hint only when the draft is empty', () => {
    setup()
    expect(screen.getByTestId('datasources-default-hint').textContent).toBe('Default: Own DS')
    fireEvent.click(checkboxOf('DS 1'))
    expect(screen.queryByTestId('datasources-default-hint')).toBeNull()
  })

  it('closing with the close control discards the draft', () => {
    const { props } = setup([ds('1')])
    fireEvent.click(screen.getByLabelText('close-popup'))
    expect(hook.reset).toHaveBeenCalled()
    expect(props.onClose).toHaveBeenCalled()
    expect(props.onChange).not.toHaveBeenCalled()
  })

  it('passes the typed text to the search hook', () => {
    setup()
    fireEvent.change(screen.getByPlaceholderText('Search datasources...'), {
      target: { value: 'abc' },
    })
    expect(hook.setSearchQuery).toHaveBeenCalledWith('abc')
  })

  it('reloads the list each time the modal opens', () => {
    const { rerender, props } = setup()
    rerender(<ChatDatasourcesSelector {...props} visible={false} />)
    act(() => {
      rerender(<ChatDatasourcesSelector {...props} visible />)
    })
    expect(hook.initialLoad).toHaveBeenCalledTimes(2)
  })

  it('renders the loading and empty states', () => {
    hook.loading = true
    const { rerender, props } = setup()
    expect(screen.queryByText('DS 1')).toBeNull()
    hook.loading = false
    hook.options = []
    rerender(<ChatDatasourcesSelector {...props} />)
    expect(screen.getByText('No datasources available')).toBeTruthy()
  })
})

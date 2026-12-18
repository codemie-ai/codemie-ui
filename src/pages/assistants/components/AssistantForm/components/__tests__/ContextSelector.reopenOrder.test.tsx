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

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createContext, forwardRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ContextSelector from '../ContextSelector'

const getDataSourceOptions = vi.hoisted(() => vi.fn())
const renderedOptions = vi.hoisted(() => ({ current: [] as Array<Record<string, string>> }))

// jsdom has no layout, so the virtual scroller renders no rows: capture the (already sorted)
// options the real MultiSelect wrapper hands to PrimeReact instead.
vi.mock('primereact/multiselect', async (importOriginal) => {
  const original = await importOriginal<typeof import('primereact/multiselect')>()
  const Spy = forwardRef<any, any>((props, ref) => {
    renderedOptions.current = props.options
    return <original.MultiSelect {...props} ref={ref} />
  })
  return { ...original, MultiSelect: Spy }
})

vi.mock('../../AssistantFormContext', () => ({
  AssistantFormContext: createContext({ project: undefined }),
}))
vi.mock('@/store/dataSources', () => ({ dataSourceStore: { getDataSourceOptions } }))
vi.mock('@/store/assistants', () => ({ assistantsStore: { getAssistantContext: vi.fn() } }))
vi.mock('@/hooks/useFeatureFlags', () => ({ useFeatureFlag: () => [true] }))
vi.mock('@/pages/dataSources/components/DataSourceForm/EditIndexPopup', () => ({
  default: () => null,
}))

const idx = (id: string, name: string) => ({ id, repo_name: name, index_type: 'code' })
const stored = { id: 'zed', name: 'Zed', context_type: 'code' }

const optionLabels = () => renderedOptions.current.map((option) => option.label)

describe('ContextSelector reopen ordering (real MultiSelect)', () => {
  beforeEach(() => {
    getDataSourceOptions.mockReset()
    getDataSourceOptions.mockResolvedValue([idx('a', 'Alpha'), idx('b', 'Beta')])
  })

  it('lists selected first on reopen, including a selected item missing from the search result', async () => {
    const user = userEvent.setup()
    render(
      <ContextSelector
        paginated
        withID
        hideHeader
        keepSelectedOutsideOptions
        value={[stored]}
        onChange={vi.fn()}
      />
    )

    const trigger = await screen.findByRole('combobox')
    await waitFor(() => expect(getDataSourceOptions).toHaveBeenCalled())
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'))
    expect(optionLabels()).toEqual(['Zed', 'Alpha', 'Beta'])

    getDataSourceOptions.mockResolvedValue([idx('b', 'Beta')])
    await user.type(screen.getByPlaceholderText('Search'), 'Bet')
    await waitFor(() => expect(optionLabels()).toEqual(['Zed', 'Beta']))

    await user.keyboard('{Escape}')
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'))
    trigger.focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'))
    expect(optionLabels()[0]).toBe('Zed')
  })
})

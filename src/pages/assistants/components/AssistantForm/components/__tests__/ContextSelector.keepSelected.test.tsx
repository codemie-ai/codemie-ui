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
import { createContext } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ContextSelector from '../ContextSelector'

const getDataSourceOptions = vi.hoisted(() => vi.fn())

vi.mock('../../AssistantFormContext', () => ({
  AssistantFormContext: createContext({ project: undefined }),
}))
vi.mock('@/store/dataSources', () => ({ dataSourceStore: { getDataSourceOptions } }))
vi.mock('@/store/assistants', () => ({ assistantsStore: { getAssistantContext: vi.fn() } }))
vi.mock('@/hooks/useFeatureFlags', () => ({ useFeatureFlag: () => [true] }))
vi.mock('@/pages/dataSources/components/DataSourceForm/EditIndexPopup', () => ({
  default: () => null,
}))
vi.mock('@/components/form/MultiSelect', () => ({
  default: ({ options, value, onChange, onFilter }: any) => (
    <div>
      <input aria-label="filter" onChange={(e) => onFilter?.(e.target.value)} />
      {options.map((o: any) => (
        <label key={o.value}>
          <input
            type="checkbox"
            aria-label={o.label}
            checked={value.includes(o.value)}
            onChange={() =>
              onChange({
                value: value.includes(o.value)
                  ? value.filter((v: string) => v !== o.value)
                  : [...value, o.value],
              })
            }
          />
          {o.label}
        </label>
      ))}
    </div>
  ),
}))

const idx = (id: string, name: string) => ({ id, repo_name: name, index_type: 'code' })
const stored = { id: 'old', name: 'Old', context_type: 'code' }

const flush = () =>
  act(async () => {
    await Promise.resolve()
  })

describe('ContextSelector keepSelectedOutsideOptions', () => {
  beforeEach(() => {
    getDataSourceOptions.mockReset()
    getDataSourceOptions.mockResolvedValue([idx('a', 'Alpha')])
  })

  it('keeps a value absent from results ticked and untickable, and keeps it when ticking another', async () => {
    const onChange = vi.fn()
    render(
      <ContextSelector
        paginated
        withID
        hideHeader
        keepSelectedOutsideOptions
        value={[stored]}
        onChange={onChange}
      />
    )
    await flush()
    const old = screen.getByLabelText('Old')
    expect(old).toBeChecked()

    fireEvent.click(screen.getByLabelText('Alpha'))
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'old' }),
      expect.objectContaining({ id: 'a' }),
    ])

    fireEvent.click(old)
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('drops an absent value without the prop (existing behavior)', async () => {
    render(<ContextSelector paginated withID hideHeader value={[stored]} onChange={vi.fn()} />)
    await flush()
    expect(screen.queryByLabelText('Old')).toBeNull()
  })

  it('debounces search and ignores stale responses', async () => {
    vi.useFakeTimers()
    try {
      let resolveSlow: (v: any) => void = () => {}
      getDataSourceOptions
        .mockResolvedValueOnce([idx('a', 'Alpha')])
        .mockImplementationOnce(
          () =>
            new Promise((r) => {
              resolveSlow = r
            })
        )
        .mockResolvedValueOnce([idx('f', 'Fast')])
      render(
        <ContextSelector
          paginated
          withID
          hideHeader
          keepSelectedOutsideOptions
          value={[]}
          onChange={vi.fn()}
        />
      )
      await flush()

      fireEvent.change(screen.getByLabelText('filter'), { target: { value: 'slow' } })
      await act(async () => {
        vi.advanceTimersByTime(300)
      })
      fireEvent.change(screen.getByLabelText('filter'), { target: { value: 'fast' } })
      await act(async () => {
        vi.advanceTimersByTime(300)
      })
      await flush()
      expect(screen.getByLabelText('Fast')).toBeTruthy()

      await act(async () => {
        resolveSlow([idx('s', 'Slow')])
      })
      expect(screen.queryByLabelText('Slow')).toBeNull()
      expect(screen.getByLabelText('Fast')).toBeTruthy()
      expect(getDataSourceOptions).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })
})

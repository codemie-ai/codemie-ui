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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cohortsStore } from '@/store/cohorts'

import AttributeFilterSelect from '../components/AttributeFilterSelect'

let lastProps: any

vi.mock('@/components/form/MultiSelect/MultiSelect', () => ({
  default: (props: any) => {
    lastProps = props
    return <div data-testid="ms">{props.options.map((o: any) => o.value).join('|')}</div>
  },
}))

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('AttributeFilterSelect', () => {
  let getValues: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    getValues = vi.spyOn(cohortsStore, 'getEnrichmentValues').mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
    getValues.mockRestore()
  })

  const flush = () => act(async () => vi.advanceTimersByTimeAsync(0))

  it('calls getEnrichmentValues once, 500 ms after typing', async () => {
    render(<AttributeFilterSelect attribute="country" value={[]} onChange={vi.fn()} />)
    await flush()
    getValues.mockClear()

    act(() => lastProps.onFilter('Pol'))
    act(() => lastProps.onFilter('Pola'))
    await act(async () => vi.advanceTimersByTimeAsync(499))
    expect(getValues).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(getValues).toHaveBeenCalledTimes(1)
    expect(getValues).toHaveBeenCalledWith('country', 'Pola')
  })

  it('ignores an earlier slower response', async () => {
    render(<AttributeFilterSelect attribute="country" value={[]} onChange={vi.fn()} />)
    await flush()
    const slow = deferred<string[]>()
    const fast = deferred<string[]>()
    getValues.mockReset()
    getValues.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise)

    act(() => lastProps.onFilter('a'))
    await act(async () => vi.advanceTimersByTimeAsync(500))
    act(() => lastProps.onFilter('ab'))
    await act(async () => vi.advanceTimersByTimeAsync(500))

    await act(async () => fast.resolve(['Fast']))
    await act(async () => slow.resolve(['Slow']))

    expect(screen.getByTestId('ms').textContent).toBe('Fast')
  })

  it('shows a failed options load with Retry and recovers', async () => {
    getValues.mockRejectedValueOnce({ parsedError: { message: 'Enrichment down' } })
    render(<AttributeFilterSelect attribute="country" value={[]} onChange={vi.fn()} />)
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('Enrichment down')

    getValues.mockResolvedValueOnce(['Poland'])
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    })
    await flush()
    expect(getValues).toHaveBeenLastCalledWith('country', '')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('ms').textContent).toBe('Poland')
  })

  it('keeps selected values among the options', async () => {
    getValues.mockResolvedValue(['Poland'])
    render(<AttributeFilterSelect attribute="country" value={['Ukraine']} onChange={vi.fn()} />)
    await flush()
    expect(screen.getByTestId('ms').textContent).toBe('Ukraine|Poland')
  })
})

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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { dataSourceStore } from '@/store/dataSources'

import DataSourceDetailsPage from '../DataSourceDetailsPage'
import { REFRESH_TIMEOUT } from '../utils/dataSourceStatus'

vi.mock('../components/DataSourceDetails', () => ({
  default: ({ dataSource }: { dataSource: { text: string } }) => (
    <div data-testid="details">{dataSource.text}</div>
  ),
}))

vi.mock('@/components/Spinner', () => ({ default: () => <div data-testid="spinner" /> }))

const makeDetails = (overrides: Record<string, unknown> = {}) => ({
  id: 'ds-1',
  index_type: 'knowledge_base_sharepoint',
  is_queued: false,
  is_fetching: false,
  completed: false,
  error: false,
  text: 'state',
  ...overrides,
})

const queued = (text = 'queued') => makeDetails({ is_queued: true, text }) as any
const fetching = (text = 'fetching') => makeDetails({ is_fetching: true, text }) as any
const completed = () => makeDetails({ completed: true, text: 'completed' }) as any
const errored = () => makeDetails({ error: true, text: 'errored' }) as any

const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('DataSourceDetailsPage - live status polling', () => {
  let getDetails: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    mockRouterState.currentRoute.value.params = { id: 'ds-1' }
    getDetails = vi.spyOn(dataSourceStore, 'getIndexDetails')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('polls every REFRESH_TIMEOUT while Queued and Fetching and stops at Completed', async () => {
    getDetails
      .mockResolvedValueOnce(queued())
      .mockResolvedValueOnce(fetching())
      .mockResolvedValueOnce(fetching('still fetching'))
      .mockResolvedValue(completed())

    render(<DataSourceDetailsPage />)
    await flush()
    expect(getDetails).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('details')).toHaveTextContent('queued')

    await flush(REFRESH_TIMEOUT)
    expect(getDetails).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('details')).toHaveTextContent('fetching')

    await flush(REFRESH_TIMEOUT)
    expect(getDetails).toHaveBeenCalledTimes(3)

    await flush(REFRESH_TIMEOUT)
    expect(getDetails).toHaveBeenCalledTimes(4)
    expect(screen.getByTestId('details')).toHaveTextContent('completed')

    await flush(REFRESH_TIMEOUT * 3)
    expect(getDetails).toHaveBeenCalledTimes(4)
  })

  it('stops polling once the datasource reaches Error', async () => {
    getDetails.mockResolvedValueOnce(fetching()).mockResolvedValue(errored())

    render(<DataSourceDetailsPage />)
    await flush()
    await flush(REFRESH_TIMEOUT)
    expect(getDetails).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('details')).toHaveTextContent('errored')

    await flush(REFRESH_TIMEOUT * 3)
    expect(getDetails).toHaveBeenCalledTimes(2)
  })

  it('shows no spinner on a refresh', async () => {
    getDetails.mockResolvedValueOnce(fetching()).mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(completed()), 1000)
        })
    )

    render(<DataSourceDetailsPage />)
    await flush()
    expect(screen.queryByTestId('spinner')).not.toBeInTheDocument()

    await flush(REFRESH_TIMEOUT)
    expect(getDetails).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('spinner')).not.toBeInTheDocument()
    expect(screen.getByTestId('details')).toHaveTextContent('fetching')
  })

  it('keeps the previous data and keeps polling when a refresh fails', async () => {
    getDetails
      .mockResolvedValueOnce(fetching())
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(completed())

    render(<DataSourceDetailsPage />)
    await flush()
    await flush(REFRESH_TIMEOUT)
    expect(screen.getByTestId('details')).toHaveTextContent('fetching')

    await flush(REFRESH_TIMEOUT)
    expect(screen.getByTestId('details')).toHaveTextContent('completed')
  })

  it('stops polling after unmount', async () => {
    getDetails.mockResolvedValue(fetching())

    const { unmount } = render(<DataSourceDetailsPage />)
    await flush()
    unmount()

    await flush(REFRESH_TIMEOUT * 3)
    expect(getDetails).toHaveBeenCalledTimes(1)
  })

  it('sets no state and queues no call when a pending request resolves after unmount', async () => {
    let resolveSecond: (value: unknown) => void = () => {}
    getDetails
      .mockResolvedValueOnce(fetching())
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve
          })
      )
      .mockResolvedValue(fetching())

    const { unmount } = render(<DataSourceDetailsPage />)
    await flush()
    await flush(REFRESH_TIMEOUT)
    expect(getDetails).toHaveBeenCalledTimes(2)

    unmount()
    await act(async () => {
      resolveSecond(fetching('late'))
    })
    await flush(REFRESH_TIMEOUT * 3)
    expect(getDetails).toHaveBeenCalledTimes(2)
  })

  it('does not poll a non-SharePoint datasource that is in progress', async () => {
    getDetails.mockResolvedValue(
      makeDetails({ index_type: 'knowledge_base_confluence', is_fetching: true }) as any
    )

    render(<DataSourceDetailsPage />)
    await flush()
    await flush(REFRESH_TIMEOUT * 3)
    expect(getDetails).toHaveBeenCalledTimes(1)
  })
})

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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AddUserModal from '../AddUserModal'

const { mockSearchUsers } = vi.hoisted(() => ({ mockSearchUsers: vi.fn() }))
vi.mock('@/store/user', () => ({ userStore: { searchUsers: mockSearchUsers } }))

let capturedOnFilter: ((v: string) => void) | undefined
let capturedOnChange: ((e: any) => void) | undefined
let capturedPopupSubmit: (() => void) | undefined
let capturedPopupOnHide: (() => void) | undefined
let capturedOptions: any[] = []
let capturedLoading: boolean = false
let capturedValue: string[] = []
let capturedEmptyMessage: string | undefined
let capturedSubmitDisabled: boolean | undefined
let capturedClassName: string | undefined
let capturedDisabled: boolean | undefined
let capturedBusy: boolean | undefined

// Renders one chip with a remove button per selected id, like the real chip display does.
vi.mock('@/components/form/MultiSelect', () => ({
  default: ({
    onFilter,
    onChange,
    options,
    loading,
    value,
    emptyFilterMessage,
    selectedItemTemplate,
    className,
    disabled,
  }: any) => {
    capturedDisabled = disabled
    capturedOnFilter = onFilter
    capturedOnChange = onChange
    capturedOptions = options ?? []
    capturedLoading = loading ?? false
    capturedValue = value
    capturedEmptyMessage = emptyFilterMessage
    capturedClassName = className
    return (
      <div>
        {(value ?? []).map((id: string) => (
          <span key={id} data-testid="user-chip">
            {selectedItemTemplate ? selectedItemTemplate(id) : id}
            <button
              type="button"
              aria-label={`Remove ${id}`}
              onClick={() => onChange({ value: (value ?? []).filter((v: string) => v !== id) })}
            />
          </span>
        ))}
      </div>
    )
  },
}))
vi.mock('@/components/Popup', () => ({
  default: ({ children, onSubmit, onHide, submitDisabled, busy }: any) => {
    capturedBusy = busy
    capturedPopupSubmit = onSubmit
    capturedPopupOnHide = onHide
    capturedSubmitDisabled = submitDisabled
    return <div>{children}</div>
  },
}))

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const typeQuery = async (q: string) => {
  await act(async () => {
    capturedOnFilter?.(q)
  })
}

const select = async (ids: string[]) => {
  await act(async () => {
    capturedOnChange?.({ target: { value: ids }, value: ids })
  })
}

beforeEach(() => {
  mockSearchUsers.mockReset()
  mockSearchUsers.mockResolvedValue([])
  capturedOnFilter = undefined
  capturedOnChange = undefined
  capturedPopupSubmit = undefined
  capturedPopupOnHide = undefined
  capturedOptions = []
  capturedLoading = false
  capturedValue = []
  capturedEmptyMessage = undefined
  capturedSubmitDisabled = undefined
  capturedClassName = undefined
  capturedDisabled = undefined
  capturedBusy = undefined
})

describe('AddUserModal selected chips', () => {
  it.each([2, 5, 20])('renders every chip of %i selected users and removes one', async (count) => {
    const ids = Array.from({ length: count }, (_, i) => `user-${i}`)
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    await select(ids)

    expect(screen.getAllByTestId('user-chip')).toHaveLength(count)
    ids.forEach((id) => expect(screen.getByLabelText(`Remove ${id}`)).toBeInTheDocument())

    await userEvent.click(screen.getByLabelText('Remove user-1'))
    expect(capturedValue).toEqual(ids.filter((id) => id !== 'user-1'))
    expect(screen.getAllByTestId('user-chip')).toHaveLength(count - 1)
  })

  it('lets the field grow with its chips and scroll when they get tall', () => {
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    expect(capturedClassName).toContain('[&_.p-multiselect]:!h-auto')
    expect(capturedClassName).toContain('[&_.p-multiselect-label-container]:!max-h-40')
    expect(capturedClassName).toContain('[&_.p-multiselect-label-container]:!overflow-y-auto')
    expect(capturedClassName).toContain('[&_.p-multiselect-label]:!overflow-visible')
  })
})

describe('AddUserModal debounce', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('suppresses backend calls during rapid typing', async () => {
    vi.useFakeTimers()
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    await typeQuery('a')
    await advance(100)
    await typeQuery('ab')
    await advance(100)
    await typeQuery('abc')
    expect(mockSearchUsers).not.toHaveBeenCalled()
  })

  it('fires exactly once after the 300 ms window elapses', async () => {
    vi.useFakeTimers()
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    await typeQuery('a')
    await advance(100)
    await typeQuery('ab')
    await advance(100)
    await typeQuery('abc')
    await advance(300)
    expect(mockSearchUsers).toHaveBeenCalledTimes(1)
    expect(mockSearchUsers).toHaveBeenCalledWith('abc', 100, 0)
  })

  it('does not search for a single-character filter', async () => {
    vi.useFakeTimers()
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    await typeQuery('a')
    await advance(500)
    expect(mockSearchUsers).not.toHaveBeenCalled()
  })

  it('searches again when the text returns to the last searched value before the debounce ends', async () => {
    vi.useFakeTimers()
    mockSearchUsers.mockResolvedValue([{ id: 'u1', name: 'Alice', email: 'alice@example.com' }])
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)

    await typeQuery('Ali')
    await advance(300)
    expect(mockSearchUsers).toHaveBeenCalledTimes(1)

    await typeQuery('Alic')
    await advance(100)
    await typeQuery('Ali')
    expect(capturedLoading).toBe(true)
    await advance(300)

    expect(mockSearchUsers).toHaveBeenCalledTimes(2)
    expect(capturedLoading).toBe(false)
    expect(capturedOptions).toEqual([{ label: 'Alice (alice@example.com)', value: 'u1' }])
  })

  it('keeps paging past members until eligible users are found', async () => {
    vi.useFakeTimers()
    const members = Array.from({ length: 100 }, (_, i) => `m${i}`)
    mockSearchUsers
      .mockResolvedValueOnce(members.map((id) => ({ id, name: id, email: `${id}@example.com` })))
      .mockResolvedValueOnce([{ id: 'u1', name: 'Free', email: 'free@example.com' }])
    render(
      <AddUserModal visible onHide={vi.fn()} memberIds={new Set(members)} onSubmit={vi.fn()} />
    )
    await typeQuery('abc')
    await advance(300)
    expect(mockSearchUsers).toHaveBeenNthCalledWith(1, 'abc', 100, 0)
    expect(mockSearchUsers).toHaveBeenNthCalledWith(2, 'abc', 100, 1)
    expect(capturedOptions).toEqual([{ label: 'Free (free@example.com)', value: 'u1' }])
  })

  it('ignores stale responses when a newer request completes first', async () => {
    let resolveFirst!: (v: any[]) => void
    let resolveSecond!: (v: any[]) => void
    mockSearchUsers
      .mockReturnValueOnce(
        new Promise<any[]>((r) => {
          resolveFirst = r
        })
      )
      .mockReturnValueOnce(
        new Promise<any[]>((r) => {
          resolveSecond = r
        })
      )

    vi.useFakeTimers()
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)

    await typeQuery('ab')
    await advance(300)
    await typeQuery('abc')
    await advance(300)

    await act(async () => {
      resolveSecond([{ id: 'u2', name: 'Fresh User', email: 'fresh@example.com' }])
    })
    await act(async () => {
      resolveFirst([{ id: 'u1', name: 'Stale User', email: 'stale@example.com' }])
    })

    expect(capturedOptions).toEqual([{ label: 'Fresh User (fresh@example.com)', value: 'u2' }])
  })

  it('clears loading spinner when query is cleared while a request is in-flight', async () => {
    let resolveInFlight!: (v: any[]) => void
    mockSearchUsers.mockReturnValueOnce(
      new Promise<any[]>((r) => {
        resolveInFlight = r
      })
    )

    vi.useFakeTimers()
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)

    await typeQuery('ab')
    await advance(300)
    expect(capturedLoading).toBe(true)

    await typeQuery('')

    await act(async () => {
      resolveInFlight([{ id: 'u1', name: 'Someone', email: 'someone@example.com' }])
    })

    expect(capturedLoading).toBe(false)
  })

  it('clears loading spinner when the modal is closed while a request is in-flight', async () => {
    let resolveInFlight!: (v: any[]) => void
    mockSearchUsers.mockReturnValueOnce(
      new Promise<any[]>((r) => {
        resolveInFlight = r
      })
    )

    vi.useFakeTimers()
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)

    await typeQuery('ab')
    await advance(300)
    expect(capturedLoading).toBe(true)

    await act(async () => {
      capturedPopupOnHide?.()
    })

    await act(async () => {
      resolveInFlight([{ id: 'u1', name: 'Someone', email: 'someone@example.com' }])
    })

    expect(capturedLoading).toBe(false)
  })
})

describe('AddUserModal options', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('omits existing members and labels options as "Name (email)"', async () => {
    vi.useFakeTimers()
    mockSearchUsers.mockResolvedValue([
      { id: 'm1', name: 'Member', email: 'member@example.com' },
      { id: 'u2', name: 'Free User', email: 'free@example.com' },
    ])
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set(['m1'])} onSubmit={vi.fn()} />)
    await typeQuery('abc')
    await advance(300)
    expect(capturedOptions).toEqual([{ label: 'Free User (free@example.com)', value: 'u2' }])
  })

  it('drops the previous results as soon as the query changes', async () => {
    vi.useFakeTimers()
    mockSearchUsers.mockResolvedValue([{ id: 'u1', name: 'Alice', email: 'alice@example.com' }])
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    await typeQuery('ali')
    await advance(300)
    expect(capturedOptions).toHaveLength(1)

    await typeQuery('bob')
    expect(capturedOptions).toEqual([])
    expect(capturedLoading).toBe(true)
  })

  it('locks the picker until the project roster has loaded', () => {
    render(<AddUserModal visible onHide={vi.fn()} memberIds={null} onSubmit={vi.fn()} />)
    expect(capturedDisabled).toBe(true)
    expect(capturedSubmitDisabled).toBe(true)
  })

  it('shows the type-to-search message before any search', () => {
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    expect(capturedEmptyMessage).toBe('Type to search users')
  })

  it('shows "Refine your search" when a full-size response is entirely filtered out', async () => {
    vi.useFakeTimers()
    const ids = Array.from({ length: 100 }, (_, i) => `m${i}`)
    mockSearchUsers.mockResolvedValue(
      ids.map((id) => ({ id, name: id, email: `${id}@example.com` }))
    )
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set(ids)} onSubmit={vi.fn()} />)
    await typeQuery('abc')
    await advance(300)
    expect(capturedOptions).toEqual([])
    expect(capturedEmptyMessage).toBe('Refine your search')
  })
})

describe('AddUserModal submit path', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('disables Save while nothing is selected', () => {
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    expect(capturedSubmitDisabled).toBe(true)
  })

  it('does not call onSubmit with an empty selection', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={onSubmit} />)
    await act(async () => {
      capturedPopupSubmit?.()
    })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('enables Save once users are selected', async () => {
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={vi.fn()} />)
    await select(['a'])
    expect(capturedSubmitDisabled).toBe(false)
  })

  it('calls onSubmit with user ids, default role and labels of searched users', async () => {
    vi.useFakeTimers()
    mockSearchUsers.mockResolvedValue([
      { id: 'a', name: 'Alice', email: 'alice@example.com' },
      { id: 'b', name: 'Bob', email: 'bob@example.com' },
    ])
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={onSubmit} />)
    await typeQuery('abc')
    await advance(300)
    vi.useRealTimers()

    await select(['a', 'b'])
    await act(async () => {
      capturedPopupSubmit?.()
    })
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        userIds: ['a', 'b'],
        role: 'user',
        labelById: { a: 'Alice (alice@example.com)', b: 'Bob (bob@example.com)' },
      })
    )
  })

  it('clears the selection after a successful submit', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={onSubmit} />)
    await select(['a', 'b'])
    expect(capturedValue).toEqual(['a', 'b'])
    await act(async () => {
      capturedPopupSubmit?.()
    })
    await waitFor(() => expect(capturedValue).toEqual([]))
  })

  it('submits once when triggered twice in the same tick', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={onSubmit} />)
    await select(['a'])
    const submit = capturedPopupSubmit
    await act(async () => {
      submit?.()
      submit?.()
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('keeps the picker and Popup busy while the request is pending', async () => {
    let resolveSubmit!: () => void
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolveSubmit = r
        })
    )
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={onSubmit} />)
    await select(['a'])
    await act(async () => {
      capturedPopupSubmit?.()
    })
    await waitFor(() => expect(capturedBusy).toBe(true))
    expect(capturedDisabled).toBe(true)

    await act(async () => {
      resolveSubmit()
    })
    await waitFor(() => expect(capturedBusy).toBe(false))
  })

  it('keeps the selection when onSubmit rejects', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('boom'))
    render(<AddUserModal visible onHide={vi.fn()} memberIds={new Set()} onSubmit={onSubmit} />)
    await select(['a', 'b'])
    await act(async () => {
      capturedPopupSubmit?.()
    })
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(capturedValue).toEqual(['a', 'b'])
  })
})

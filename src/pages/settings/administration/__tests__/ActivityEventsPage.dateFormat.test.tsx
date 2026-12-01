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

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_DATE_FORMAT_ID } from '@/constants/dateFormats'
import { setDateFormat } from '@/utils/dateFormatPreference'

import ActivityEventsPage from '../ActivityEventsPage'

vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }))

vi.mock('@/store/user', async () => {
  const { proxy } = await import('valtio')
  return { userStore: proxy({ user: { isMaintainer: true } }) }
})

vi.mock('@/store/activityEvents', async () => {
  const { proxy } = await import('valtio')
  return {
    activityEventsStore: proxy({
      events: [
        {
          id: 'evt-1',
          created_at: '2026-06-17T18:25:00Z',
          domain: 'budget_management',
          event_type: 'budget.created',
          attributes: { changed_at: '2026-06-17T18:25:00Z' },
        },
      ],
      pagination: { page: 0, totalPages: 1, perPage: 50 },
      loading: false,
      filterOptions: null,
      loadFilterOptions: () => Promise.resolve(),
      listEvents: () => Promise.resolve(),
    }),
  }
})

vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ content }: { content: React.ReactNode }) => <div>{content}</div>,
}))

vi.mock('@/components/UserSelector/UserSelector', () => ({ default: () => null }))

const NON_DEFAULT_FORMATS = ['dmy-dot', 'mdy-slash-12h']

describe('Activity Events keeps its fixed format under a non-default preference', () => {
  afterEach(() => {
    cleanup()
    setDateFormat(DEFAULT_DATE_FORMAT_ID)
  })

  it.each(NON_DEFAULT_FORMATS)('keeps the createdAt cell as MM/DD/YYYY, HH:mm:ss for %s', (id) => {
    setDateFormat(id)
    render(<ActivityEventsPage />)

    expect(screen.getByText('06/17/2026, 18:25:00')).toBeInTheDocument()
  })

  it.each(NON_DEFAULT_FORMATS)(
    'keeps date attributes in the expanded row as MM/DD/YYYY, HH:mm:ss for %s',
    async (id) => {
      setDateFormat(id)
      render(<ActivityEventsPage />)

      await userEvent.click(await screen.findByRole('button', { name: /expand/i }))

      expect(screen.getByText('Changed at:').parentElement).toHaveTextContent(
        'Changed at: 06/17/2026, 18:25:00'
      )
    }
  )

  it.each(NON_DEFAULT_FORMATS)('keeps the From and To masks as MM/dd/yyyy HH:mm for %s', (id) => {
    setDateFormat(id)
    render(<ActivityEventsPage />)

    // A day-first or 12-hour mask cannot parse this text, so the picker would keep no selection
    // and show the raw text; the fixed mask parses it and the controlled value re-renders it.
    const inputs = ['From', 'To'].map((label) => screen.getByLabelText<HTMLInputElement>(label))
    inputs.forEach((input) => {
      fireEvent.change(input, { target: { value: '06/17/2026 18:25' } })
      fireEvent.blur(input)
      expect(input.value).toBe('06/17/2026 18:25')
    })
  })

  it.each(NON_DEFAULT_FORMATS)('keeps the From picker time list 24-hour for %s', (id) => {
    setDateFormat(id)
    render(<ActivityEventsPage />)

    fireEvent.focus(screen.getByLabelText('From'))

    expect(screen.getByText('18:30')).toBeInTheDocument()
    expect(screen.queryByText('6:30 PM')).not.toBeInTheDocument()
  })
})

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

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DATE_FORMAT_OPTIONS, getDateFormatExample } from '@/constants/dateFormats'
import { getDateFormat, setDateFormat } from '@/utils/dateFormatPreference'
import toaster from '@/utils/toaster'

import ProfilePage from '../../ProfilePage'
import DateTimeFormatCard from '../DateTimeFormatCard'

vi.mock('@/assets/icons/calendar.svg?react', () => ({
  default: () => <svg data-testid="calendar-icon" />,
}))

vi.mock('@/utils/toaster', () => ({ default: { warning: vi.fn() } }))

vi.mock('../../components/SettingsLayout', () => ({
  default: ({ content }: { content: React.ReactNode }) => <div>{content}</div>,
}))
vi.mock('../ProfileCard', () => ({ default: () => <section>Profile</section> }))
vi.mock('../ConversationCard', () => ({
  default: () => <section>Conversations Management</section>,
}))
vi.mock('../ThemeToggle', () => ({ default: () => <section>Appearance</section> }))
vi.mock('@/store/user', () => ({ userStore: { user: { userId: 'u1' } } }))
vi.mock('@/utils/enterpriseEdition', () => ({ isEnterpriseEdition: () => false }))

const expectedLabel = (option: (typeof DATE_FORMAT_OPTIONS)[number]) =>
  `${option.label} \u2013 ${getDateFormatExample(option)}`

const openOptions = () => {
  fireEvent.click(document.querySelector('.p-dropdown') as HTMLElement)
  return within(screen.getByRole('listbox', { hidden: true })).getAllByRole('option', {
    hidden: true,
  })
}

describe('DateTimeFormatCard', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    act(() => {
      setDateFormat('mdy-slash')
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    act(() => {
      setDateFormat('mdy-slash')
    })
  })

  it('renders the heading, description and calendar icon', () => {
    render(<DateTimeFormatCard />)

    expect(screen.getByRole('heading', { name: 'Date & Time' })).toBeInTheDocument()
    expect(
      screen.getByText('Choose how dates and times are displayed across CodeMie.')
    ).toBeInTheDocument()
    expect(screen.getByTestId('calendar-icon')).toBeInTheDocument()
  })

  it('lists the seven formats as "<label> – <example>"', () => {
    render(<DateTimeFormatCard />)

    const labels = openOptions().map((option) => option.textContent)

    expect(labels).toHaveLength(7)
    expect(labels).toEqual(DATE_FORMAT_OPTIONS.map(expectedLabel))
    expect(labels[0]).toBe('MM/DD/YYYY, HH:mm \u2013 06/17/2026, 18:25')
    expect(labels[6]).toBe('MM/DD/YYYY, h:mm A \u2013 06/17/2026, 6:25 PM')
  })

  it('lifts the list height cap so all seven options show without scrolling', () => {
    render(<DateTimeFormatCard />)

    openOptions()

    expect(document.querySelector('.p-dropdown-panel')?.className).toContain(
      '[&_.p-dropdown-items-wrapper]:!max-h-none'
    )
  })

  it('shows the default format as selected with empty storage', () => {
    render(<DateTimeFormatCard />)

    expect(screen.getByRole('textbox', { name: 'Date and time format' })).toHaveAttribute(
      'value',
      'MM/DD/YYYY, HH:mm \u2013 06/17/2026, 18:25'
    )
  })

  it('saves the chosen format and shows it as selected', () => {
    render(<DateTimeFormatCard />)

    const option = openOptions().find(
      (o) => o.textContent === 'DD.MM.YYYY, HH:mm \u2013 17.06.2026, 18:25'
    ) as HTMLElement
    fireEvent.click(option)

    expect(getDateFormat().id).toBe('dmy-dot')
    expect(localStorage.getItem('app-date-format')).toBe('dmy-dot')
    expect(screen.getByRole('textbox', { name: 'Date and time format' })).toHaveAttribute(
      'value',
      'DD.MM.YYYY, HH:mm \u2013 17.06.2026, 18:25'
    )
    expect(toaster.warning).not.toHaveBeenCalled()
  })

  it('warns and keeps the choice when storage is unavailable', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    render(<DateTimeFormatCard />)

    const option = openOptions().find(
      (o) => o.textContent === 'YYYY-MM-DD, HH:mm \u2013 2026-06-17, 18:25'
    ) as HTMLElement
    fireEvent.click(option)

    expect(toaster.warning).toHaveBeenCalledWith(expect.stringContaining('will not be remembered'))
    expect(getDateFormat().id).toBe('ymd-dash')
    expect(screen.getByRole('textbox', { name: 'Date and time format' })).toHaveAttribute(
      'value',
      'YYYY-MM-DD, HH:mm \u2013 2026-06-17, 18:25'
    )
  })

  it('re-renders when the preference changes elsewhere', () => {
    render(<DateTimeFormatCard />)

    act(() => {
      setDateFormat('dd-mon-yyyy')
    })

    expect(screen.getByRole('textbox', { name: 'Date and time format' })).toHaveAttribute(
      'value',
      'DD MMM YYYY, HH:mm \u2013 17 Jun 2026, 18:25'
    )
  })
})

describe('ProfilePage date & time card placement', () => {
  afterEach(cleanup)

  it('sits after Conversations Management and before Appearance', () => {
    const { container } = render(<ProfilePage />)

    const text = container.textContent as string
    const conversations = text.indexOf('Conversations Management')
    const dateTime = text.indexOf('Date & Time')
    const appearance = text.indexOf('Appearance')

    expect(within(container).getByRole('heading', { name: 'Date & Time' })).toBeInTheDocument()
    expect(conversations).toBeGreaterThanOrEqual(0)
    expect(dateTime).toBeGreaterThan(conversations)
    expect(appearance).toBeGreaterThan(dateTime)
  })
})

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
import { DateTime } from 'luxon'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DATE_FORMAT_OPTIONS, DEFAULT_DATE_FORMAT_ID } from '@/constants/dateFormats'
import { setDateFormat } from '@/utils/dateFormatPreference'

import DatePicker from '../DatePicker'

const ISO = '2026-06-17T18:25:00Z'

const getInput = () => screen.getByRole<HTMLInputElement>('textbox')

describe('DatePicker follows the date format preference', () => {
  afterEach(() => {
    cleanup()
    setDateFormat(DEFAULT_DATE_FORMAT_ID)
  })

  describe.each(DATE_FORMAT_OPTIONS)('option $id', (option) => {
    const expectedText = DateTime.fromISO(ISO).toFormat(
      `${option.datePattern} ${option.timePattern}`,
      { locale: 'en' }
    )

    it('shows the same text as luxon for the same instant', () => {
      setDateFormat(option.id)
      render(<DatePicker value={ISO} onChange={vi.fn()} showTime />)

      expect(getInput().value).toBe(expectedText)
    })

    it('parses that text back to the same instant', () => {
      setDateFormat(option.id)
      const onChange = vi.fn()
      render(<DatePicker value={null} onChange={onChange} showTime />)

      fireEvent.change(getInput(), { target: { value: expectedText } })

      expect(onChange).toHaveBeenLastCalledWith('2026-06-17T18:25:00Z')
    })

    it('ignores the preference when dateFormat and hourFormat are explicit', () => {
      setDateFormat(option.id)
      render(
        <DatePicker
          value={ISO}
          onChange={vi.fn()}
          showTime
          dateFormat="MM/dd/yyyy"
          hourFormat="24"
        />
      )

      expect(getInput().value).toBe('06/17/2026 18:25')
    })
  })

  it('renders a 12-hour time list for the 12h option', () => {
    setDateFormat('mdy-slash-12h')
    render(<DatePicker value={ISO} onChange={vi.fn()} showTime />)

    fireEvent.focus(getInput())

    expect(screen.getByText('6:30 PM')).toBeInTheDocument()
  })

  it('renders a 24-hour time list for a 24h option', () => {
    render(<DatePicker value={ISO} onChange={vi.fn()} showTime />)

    fireEvent.focus(getInput())

    expect(screen.getByText('18:30')).toBeInTheDocument()
  })
})

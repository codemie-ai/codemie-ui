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

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_DATE_FORMAT_ID } from '@/constants/dateFormats'
import { setDateFormat } from '@/utils/dateFormatPreference'

import CronInputField from '../CronInputField'

vi.mock('@/utils/cronValidator', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/cronValidator')>()
  return { ...actual, getNextCronRun: () => new Date('2026-06-17T18:25:00Z') }
})

function Wrapper({ timezone = '' }: Readonly<{ timezone?: string }>) {
  const { control, setValue } = useForm({ defaultValues: { schedule: '0 * * * *', timezone: '' } })
  // useWatch ignores defaultValues on the first render; the real form sets it after mount.
  useEffect(() => setValue('timezone', timezone), [setValue, timezone])

  return (
    <CronInputField
      name="schedule"
      value="0 * * * *"
      resolvedPlaceholder="Cron expression"
      resolvedLabel="Schedule"
      field={{ onChange: vi.fn(), onBlur: vi.fn() }}
      control={control as any}
    />
  )
}

const renderNextRun = async (timezone?: string) => {
  const user = userEvent.setup()
  render(<Wrapper timezone={timezone} />)
  await user.click(screen.getByRole('textbox'))
  await user.tab()

  return (await screen.findByRole('status')).textContent
}

describe('CronInputField next run preview', () => {
  afterEach(() => {
    setDateFormat(DEFAULT_DATE_FORMAT_ID)
  })

  it('shows the scheduler zone wall time in the preferred format', async () => {
    expect(await renderNextRun('Asia/Tokyo')).toContain('Next run: 06/18/2026, 03:25 (Asia/Tokyo)')
  })

  it('follows the chosen date format', async () => {
    setDateFormat('dmy-dot')

    expect(await renderNextRun('Asia/Tokyo')).toContain('Next run: 18.06.2026, 03:25 (Asia/Tokyo)')
  })

  it('renders in the browser zone without throwing for an unknown timezone', async () => {
    expect(await renderNextRun('Not/AZone')).toContain('Next run: 06/17/2026, 18:25 (Not/AZone)')
  })

  it('renders in the browser zone when no timezone is set', async () => {
    expect(await renderNextRun()).toContain('Next run: 06/17/2026, 18:25')
  })
})

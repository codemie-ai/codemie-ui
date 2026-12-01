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

import React from 'react'

import CalendarSvg from '@/assets/icons/calendar.svg?react'
import Select from '@/components/form/Select'
import { DATE_FORMAT_OPTIONS, getDateFormatExample } from '@/constants/dateFormats'
import { useDateFormat } from '@/hooks/useDateFormat'
import toaster from '@/utils/toaster'

import InfoCard from './InfoCard'

const OPTIONS = DATE_FORMAT_OPTIONS.map((option) => ({
  label: `${option.label} \u2013 ${getDateFormatExample(option)}`,
  value: option.id,
}))

const DateTimeFormatCard: React.FC = () => {
  const { format, setFormat } = useDateFormat()

  const handleChange = (id: string | number | null) => {
    if (typeof id !== 'string') return

    if (!setFormat(id)) {
      toaster.warning(
        'Date and time format will not be remembered after you close this browser tab'
      )
    }
  }

  return (
    <InfoCard
      heading="Date & Time"
      description="Choose how dates and times are displayed across CodeMie."
      icon={CalendarSvg}
      data-onboarding="date-time-format"
    >
      <Select
        value={format.id}
        options={OPTIONS}
        onChangeValue={handleChange}
        ariaLabel="Date and time format"
        rootClassName="w-full"
        className="w-full"
        panelClassName="[&_.p-dropdown-items-wrapper]:!max-h-none"
      />
    </InfoCard>
  )
}

export default DateTimeFormatCard

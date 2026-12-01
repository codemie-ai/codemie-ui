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

import { DateTime } from 'luxon'

export interface DateFormatOption {
  id: string
  label: string
  datePattern: string
  timePattern: string
  clock: '12' | '24'
}

export const DATE_FORMAT_OPTIONS: DateFormatOption[] = [
  {
    id: 'mdy-slash',
    label: 'MM/DD/YYYY, HH:mm',
    datePattern: 'MM/dd/yyyy',
    timePattern: 'HH:mm',
    clock: '24',
  },
  {
    id: 'dmy-slash',
    label: 'DD/MM/YYYY, HH:mm',
    datePattern: 'dd/MM/yyyy',
    timePattern: 'HH:mm',
    clock: '24',
  },
  {
    id: 'dmy-dot',
    label: 'DD.MM.YYYY, HH:mm',
    datePattern: 'dd.MM.yyyy',
    timePattern: 'HH:mm',
    clock: '24',
  },
  {
    id: 'ymd-dash',
    label: 'YYYY-MM-DD, HH:mm',
    datePattern: 'yyyy-MM-dd',
    timePattern: 'HH:mm',
    clock: '24',
  },
  {
    id: 'mon-dd-yyyy',
    label: 'MMM DD, YYYY, HH:mm',
    datePattern: 'MMM dd, yyyy',
    timePattern: 'HH:mm',
    clock: '24',
  },
  {
    id: 'dd-mon-yyyy',
    label: 'DD MMM YYYY, HH:mm',
    datePattern: 'dd MMM yyyy',
    timePattern: 'HH:mm',
    clock: '24',
  },
  {
    id: 'mdy-slash-12h',
    label: 'MM/DD/YYYY, h:mm A',
    datePattern: 'MM/dd/yyyy',
    timePattern: 'h:mm a',
    clock: '12',
  },
]

export const DEFAULT_DATE_FORMAT_ID = 'mdy-slash'

const EXAMPLE_MOMENT = DateTime.utc(2026, 6, 17, 18, 25)

export const getDateFormatExample = (option: DateFormatOption): string =>
  EXAMPLE_MOMENT.toFormat(`${option.datePattern}, ${option.timePattern}`, { locale: 'en' })

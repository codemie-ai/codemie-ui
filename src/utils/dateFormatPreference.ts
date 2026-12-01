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

import { DATE_FORMAT_KEY } from '@/constants'
import {
  DATE_FORMAT_OPTIONS,
  DEFAULT_DATE_FORMAT_ID,
  type DateFormatOption,
} from '@/constants/dateFormats'

const findOption = (id: string | null | undefined): DateFormatOption | undefined =>
  DATE_FORMAT_OPTIONS.find((option) => option.id === id)

const defaultOption = findOption(DEFAULT_DATE_FORMAT_ID) as DateFormatOption

const readStoredOption = (): DateFormatOption => {
  try {
    return findOption(localStorage.getItem(DATE_FORMAT_KEY)) ?? defaultOption
  } catch {
    // localStorage may be unavailable
    return defaultOption
  }
}

let current: DateFormatOption = readStoredOption()

const listeners = new Set<() => void>()

export const getDateFormat = (): DateFormatOption => current

/** Returns true when the choice was persisted; the in-memory value changes either way for a known id. */
export const setDateFormat = (id: string): boolean => {
  const option = findOption(id)
  if (!option) return false

  current = option
  let persisted = true
  try {
    localStorage.setItem(DATE_FORMAT_KEY, option.id)
  } catch {
    persisted = false
  }
  listeners.forEach((listener) => listener())

  return persisted
}

export const subscribeDateFormat = (callback: () => void): (() => void) => {
  listeners.add(callback)

  return () => {
    listeners.delete(callback)
  }
}

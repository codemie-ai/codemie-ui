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

import isEqual from 'lodash/isEqual'
import isPlainObject from 'lodash/isPlainObject'

export const INVALID_JSON_MESSAGE = 'Invalid JSON format'
export const SCALAR_JSON_MESSAGE =
  'Enter a JSON array or object; to use plain text or a number, change the mapping type or use the YAML editor'
export const STRUCTURED_TEXT_NOTE =
  'Text typed here is saved as a string. To enter a list or object, use the YAML editor.'

/** Form-state marker for text the user typed that is not a JSON array or object. */
export class InvalidJsonDraft {
  readonly raw: string

  readonly scalar: boolean

  constructor(raw: string, scalar = false) {
    this.raw = raw
    this.scalar = scalar
  }
}

export type StructuredValue = unknown[] | Record<string, unknown>

export const isStructuredValue = (v: unknown): v is StructuredValue =>
  Array.isArray(v) || isPlainObject(v)

export const parseStructuredJson = (text: string): StructuredValue | InvalidJsonDraft => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return new InvalidJsonDraft(text)
  }
  return isStructuredValue(parsed) ? parsed : new InvalidJsonDraft(text, true)
}

export const textMatchesValue = (text: string, value: unknown): boolean => {
  if (value instanceof InvalidJsonDraft) return value.raw === text
  if (!isStructuredValue(value)) return false
  try {
    return isEqual(JSON.parse(text), value)
  } catch {
    return false
  }
}

/** True when single-line text starts like a JSON array or object, which would be saved as a string. */
export const looksLikeStructuredText = (text: string): boolean => /^[[{]/.test(text.trimStart())

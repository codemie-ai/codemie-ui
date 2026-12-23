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
import { sanitizeFileName } from '@/utils/api'

const DEFAULT_EXPORT_NAME = 'users-export'
const ILLEGAL_CHARS = /[<>:"|?*]/g
const CSV_EXTENSION = /\.csv$/i

export const buildExportFileName = (input: string, now: Date = new Date()): string => {
  const name = sanitizeFileName(input.trim().replaceAll(ILLEGAL_CHARS, '_'))
  const base = name ?? `${DEFAULT_EXPORT_NAME}-${now.toISOString().slice(0, 10)}`
  return CSV_EXTENSION.test(base) ? base : `${base}.csv`
}

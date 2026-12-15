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

export const CREATOR_EMPTY_DISPLAY = '—'

/** Trimmed creator name, or null when the name is missing, empty or whitespace-only. */
export const resolveCreatorName = (name: string | null | undefined): string | null => {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  return trimmed || null
}

/** Text shown for a creator: the trimmed name, or CREATOR_EMPTY_DISPLAY when there is none. */
export const formatCreatorDisplay = (name?: string | null): string =>
  resolveCreatorName(name) ?? CREATOR_EMPTY_DISPLAY

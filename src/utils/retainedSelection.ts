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

/**
 * Appends selected entries that are missing from the loaded options, so a selection
 * made earlier stays visible (ticked) even when a search no longer returns it.
 */
export const mergeRetainedOptions = <T>(
  options: T[],
  value: T[],
  keyOf: (item: T) => string
): T[] => {
  const seen = new Set(options.map(keyOf))
  const retained: T[] = []
  value.forEach((item) => {
    const key = keyOf(item)
    if (!seen.has(key)) {
      seen.add(key)
      retained.push(item)
    }
  })
  return retained.length ? [...options, ...retained] : options
}

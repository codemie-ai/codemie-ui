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

const SAME_ORIGIN_BASE = 'https://same-origin.invalid'

export const isSafeInternalPath = (path: string): boolean => {
  if (!path.startsWith('/') || /^\/[/\\]/.test(path)) {
    return false
  }

  for (let i = 0; i < path.length; i += 1) {
    const code = path.codePointAt(i)
    if (code !== undefined && (code <= 0x1f || code === 0x7f)) {
      return false
    }
  }

  try {
    const parsed = new URL(path, SAME_ORIGIN_BASE)
    return parsed.origin === SAME_ORIGIN_BASE && parsed.pathname.startsWith('/')
  } catch {
    return false
  }
}

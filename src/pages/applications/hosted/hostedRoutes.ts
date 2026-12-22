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

import { APPS_ROOT, applicationsRoutes } from '../applicationsRoutes'

/** Paths of hosted applications inside the Applications area. */
export const hostedRoutes = {
  root: APPS_ROOT,
  collection: applicationsRoutes.collection,
  create: () => `${APPS_ROOT}/new`,
  share: {
    path: `${APPS_ROOT}/share/:token`,
    url: (token: string) => `${APPS_ROOT}/share/${encodeURIComponent(token)}`,
  },
  /** The application's details page: cover, overview, versions and actions. */
  details: (id: string) => `${APPS_ROOT}/${id}`,
  /** Runs the application's active version. */
  view: (id: string) => `${APPS_ROOT}/${id}/view`,
  edit: (id: string) => `${APPS_ROOT}/${id}/edit`,
  /** Runs one version of the application. */
  preview: (id: string, versionId: string) => `${APPS_ROOT}/${id}/preview/${versionId}`,
}

/** The router state that records the page an application was opened from, for the header back arrow. */
export const hostedOriginState = (from: string): { from: string } => ({ from })

// A backslash, or a control character (NUL to US, DEL): browsers treat them as part of the address.
const hasUnsafeCharacter = (value: string) =>
  [...value].some((char) => {
    const code = char.codePointAt(0) ?? 0
    return char === '\\' || code <= 0x1f || code === 0x7f
  })

/**
 * The page recorded by `hostedOriginState`, or null. Only an in-app path counts ("/…", never "//host"
 * or a backslash), because the value comes from history state that the page that wrote it controls.
 */
export const hostedOriginOf = (state: unknown): string | null => {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !hasUnsafeCharacter(from)
    ? from
    : null
}

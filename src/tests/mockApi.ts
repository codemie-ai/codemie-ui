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

import { vi } from 'vitest'

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

interface MockedRequest {
  factory: () => Response
  params?: Record<string, unknown>
}

/** Responses by `METHOD:path`. The fetch mock in setup/network.ts reads them and clears them after each test. */
export const requestRegistry = new Map<string, MockedRequest>()

/** What `useNavigate()` returns in every test. It records the call but does not change the route. */
export const navigate = vi.fn()

export function mockAPI(method: Method, url: string, data: unknown, status?: number): void
export function mockAPI(
  method: Method,
  url: string,
  data: unknown,
  params?: Record<string, unknown>
): void
export function mockAPI(
  method: Method,
  url: string,
  data: unknown,
  paramsOrStatus: Record<string, unknown> | number = 200
): void {
  const status = typeof paramsOrStatus === 'number' ? paramsOrStatus : 200
  const params = typeof paramsOrStatus === 'object' ? paramsOrStatus : undefined

  const factory = () =>
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

  requestRegistry.set(`${method}:${url}`, { factory, params })
}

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

import { configure } from '@testing-library/react'
import { type ReactNode } from 'react'
import { afterEach, vi } from 'vitest'

// Integration tests exercise page behavior, not feature-flag enforcement.
// FeatureGuard is tested in its own unit tests; bypass it here so guarded
// routes render their content regardless of appInfoStore.configs state.
vi.mock('@/components/FeatureGuard', () => ({
  FeatureGuard: ({ children }: { children: ReactNode }) => children,
}))

// Integration tests run with --coverage in CI, which adds ~3x per-test overhead.
// Raise the waitFor/findBy timeout to match the overall testTimeout so async assertions
// do not time out before the component has finished fetching and re-rendering.
configure({
  asyncUtilTimeout: 15000,
  // Accessibility labels are rendered as visually-hidden `.sr-only` spans that duplicate
  // visible text (e.g. a card title also exposed via aria-labelledby). Text queries must
  // target the visible node, so exclude them. 'script, style' is the library default and
  // must be preserved.
  defaultIgnore: 'script, style, .sr-only',
})

// Fix: React Router v7 calls new Request(url, { signal: AbortController.signal }) during
// router.navigate(). In jsdom + Node.js 26, jsdom replaces globalThis.AbortController
// with its own class, but globalThis.Request remains Node's native implementation (jsdom
// does not polyfill Request). Node's native Request validates that the signal is
// instanceof the original native AbortSignal (captured by undici at module load time),
// but jsdom's AbortController produces a different AbortSignal subclass that fails the
// check, producing:
//   TypeError: RequestInit: Expected signal ("AbortSignal {}") to be an instance of AbortSignal.
//
// Since globalThis.fetch is fully mocked in integration tests, AbortSignal-based request
// cancellation has no effect on test outcomes. Stripping the signal from Request init
// bypasses the cross-realm instanceof failure without changing any observable test behaviour.
const _OriginalRequest = globalThis.Request as typeof Request | undefined
if (_OriginalRequest) {
  vi.stubGlobal(
    'Request',
    class extends _OriginalRequest {
      constructor(input: RequestInfo | URL, init?: RequestInit) {
        const { signal: _signal, ...cleanInit } = (init ?? {}) as RequestInit
        super(input, cleanInit)
      }
    }
  )
}

afterEach(async () => {
  // Reset appInfoStore to prevent config cache pollution between tests
  // Only reset for real stores, not mocked ones (which may have test-specific configs)
  try {
    const { appInfoStore } = await import('./store/appInfo')
    // Check if this is a real valtio proxy, not a mock object
    if (
      appInfoStore &&
      typeof appInfoStore === 'object' &&
      typeof appInfoStore.fetchCustomerConfig === 'function'
    ) {
      appInfoStore.configs = []
      appInfoStore.isConfigFetched = false
    }
  } catch {
    // Store or dependencies are mocked, skip reset
  }
})

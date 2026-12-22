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

import './shared'

import { configure } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, vi } from 'vitest'

vi.mock('@/components/FeatureGuard', () => ({
  FeatureGuard: ({ children }: { children: ReactNode }) => children,
}))

configure({
  asyncUtilTimeout: 15000,
  // Screen reader labels repeat the visible text, so text queries would find it twice.
  defaultIgnore: 'script, style, .sr-only',
})

afterEach(async () => {
  try {
    const { appInfoStore } = await import('@/store/appInfo')
    const isRealStore = typeof appInfoStore?.fetchCustomerConfig === 'function'
    if (!isRealStore) return
    appInfoStore.configs = []
    appInfoStore.isConfigFetched = false
  } catch {
    // The test mocks the store without the members used here.
  }
})

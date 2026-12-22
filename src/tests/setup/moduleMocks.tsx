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

import type { ReactNode } from 'react'
import { vi } from 'vitest'

vi.mock('file-saver', () => ({ saveAs: vi.fn() }))

vi.mock('react-router', async (importOriginal) => {
  const { navigate } = await import('../mockApi')
  return {
    ...(await importOriginal<typeof import('react-router')>()),
    useNavigate: () => navigate,
  }
})

vi.mock('@/hooks/useVueRouter', () => import('@/hooks/__mocks__/useVueRouter'))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
  setToasterAnnouncer: vi.fn(),
}))

vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({
    contentTitle,
    content,
    rightContent,
  }: {
    contentTitle?: string
    content?: ReactNode
    rightContent?: ReactNode
  }) => (
    <div>
      <h1>{contentTitle}</h1>
      <div>{rightContent}</div>
      <div>{content}</div>
    </div>
  ),
}))

vi.mock('@/components/Navigation/NavigationPinnedSection/NavigationPinnedSection', () => ({
  default: () => null,
}))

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
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PlatformAdminGuard } from '../PlatformAdminGuard'

const mockUserStore = vi.hoisted(() => ({ user: null as any }))

vi.mock('@/store/user', () => ({ userStore: mockUserStore }))

vi.mock('valtio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('valtio')>()),
  useSnapshot: (store: any) => store,
}))

const renderGuard = () =>
  render(
    <PlatformAdminGuard>
      <div>Admin content</div>
    </PlatformAdminGuard>
  )

describe('PlatformAdminGuard', () => {
  beforeEach(() => {
    mockUserStore.user = null
  })

  it('renders children for a platform admin', () => {
    mockUserStore.user = { isAdmin: true, isMaintainer: false }
    renderGuard()
    expect(screen.getByText('Admin content')).toBeInTheDocument()
  })

  it.each([
    ['a maintainer', { isAdmin: false, isMaintainer: true }],
    ['a regular user', { isAdmin: false, isMaintainer: false }],
  ])('throws a 404 for %s', (_label, user) => {
    mockUserStore.user = user
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(renderGuard).toThrow(expect.objectContaining({ status: 404 }))
  })

  it('renders nothing until the user is known', () => {
    renderGuard()
    expect(screen.queryByText('Admin content')).toBeNull()
  })
})

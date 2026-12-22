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
import { describe, expect, it } from 'vitest'

import { User } from '@/types/entity/user'

import { canManageSchedulerRow } from '../schedulerPermissions'

const project = { id: 'p1', name: 'proj-a' }
const member = { isAdmin: false, applicationsAdmin: [] } as unknown as User
const projectAdmin = { isAdmin: false, applicationsAdmin: ['proj-a'] } as unknown as User
const otherProjectAdmin = { isAdmin: false, applicationsAdmin: ['proj-b'] } as unknown as User
const maintainer = { isAdmin: false, isMaintainer: true, applicationsAdmin: [] } as unknown as User
const admin = { isAdmin: true, applicationsAdmin: [] } as unknown as User

describe('canManageSchedulerRow', () => {
  it('allows a user-scope row for a plain member', () => {
    expect(canManageSchedulerRow({ scope: 'user', project }, member)).toBe(true)
  })

  it('denies a project row for a member', () => {
    expect(canManageSchedulerRow({ scope: 'project', project }, member)).toBe(false)
  })

  it('denies a project row for an admin of another project', () => {
    expect(canManageSchedulerRow({ scope: 'project', project }, otherProjectAdmin)).toBe(false)
  })

  it('allows a project row for admin of that project', () => {
    expect(canManageSchedulerRow({ scope: 'project', project }, projectAdmin)).toBe(true)
  })

  it('allows a project row for a platform admin', () => {
    expect(canManageSchedulerRow({ scope: 'project', project }, admin)).toBe(true)
  })

  it('allows a project row for a maintainer who does not administer that project', () => {
    expect(canManageSchedulerRow({ scope: 'project', project }, maintainer)).toBe(true)
  })
})

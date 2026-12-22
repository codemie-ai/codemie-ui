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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { forwardRef, useImperativeHandle } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SCHEDULERS } from '@/constants/routes'
import { projectSettingsStore } from '@/store/projectSettings'
import { userStore } from '@/store/user'
import { userSettingsStore } from '@/store/userSettings'
import { navigateBack } from '@/utils/helpers'
import { IntegrationScope } from '@/utils/integrationScope'

import NewSchedulerPage from '../NewSchedulerPage'

vi.mock('@/utils/helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/helpers')>()),
  navigateBack: vi.fn(),
}))

const submitScope = vi.hoisted(() => ({ value: 'user' }))

vi.mock('../../integrations/components/SettingsForm/SettingsForm', () => ({
  default: forwardRef<
    { submit: () => void },
    { onSubmit: (v: Record<string, unknown>, scope: string) => void }
  >(({ onSubmit }, ref) => {
    useImperativeHandle(ref, () => ({ submit: () => onSubmit({ alias: 'x' }, submitScope.value) }))
    return null
  }),
}))

describe.each([
  [IntegrationScope.USER, userSettingsStore, 'createUserSetting'],
  [IntegrationScope.PROJECT, projectSettingsStore, 'createProjectSetting'],
] as const)('New scheduler save at %s scope', (scope, store, method) => {
  beforeEach(() => {
    userStore.user = { userId: 'u1', isAdmin: true } as any
    submitScope.value = scope
    vi.mocked(navigateBack).mockClear()
    vi.spyOn(store, method).mockResolvedValue({})
  })

  it('creates through the scope store and returns to the schedulers list', async () => {
    render(
      <MemoryRouter>
        <NewSchedulerPage />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(navigateBack).toHaveBeenCalledWith(SCHEDULERS))
    expect(store[method]).toHaveBeenCalledWith({ alias: 'x' })
  })
})

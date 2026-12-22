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

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect } from 'vitest'

import type { InteractionOptions } from './types'

export async function clickMenuOption(
  buttonName: string | RegExp,
  menuItemName: string,
  user?: ReturnType<typeof userEvent.setup>,
  options?: InteractionOptions
): Promise<void> {
  const userInstance = user ?? userEvent.setup()

  const menuButton = screen.getByRole('button', { name: buttonName })
  await userInstance.click(menuButton)

  await waitFor(() => {
    expect(screen.getByRole('menuitem', { name: menuItemName })).toBeInTheDocument()
  }, options)

  await userInstance.click(screen.getByRole('menuitem', { name: menuItemName }))
}

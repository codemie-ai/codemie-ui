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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import LoginSuccessPage from '../LoginSuccessPage'

vi.mock('@/components/Layouts/StandaloneLayout', () => ({
  default: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}))

describe('LoginSuccessPage', () => {
  beforeEach(() => {
    vi.spyOn(window, 'close').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ;(window as unknown as { _env_?: unknown })._env_ = undefined
  })

  it('shows CodeMie when no brand is set', () => {
    render(<LoginSuccessPage />)

    expect(screen.getByText(/return to CodeMie\./)).toBeInTheDocument()
  })

  it('shows the brand product name when BRAND is set', () => {
    ;(window as unknown as { _env_?: unknown })._env_ = {
      BRAND: { product: { name: 'Acme', shortName: 'A' }, assets: {} },
    }

    render(<LoginSuccessPage />)

    expect(screen.getByText(/return to Acme\./)).toBeInTheDocument()
  })
})

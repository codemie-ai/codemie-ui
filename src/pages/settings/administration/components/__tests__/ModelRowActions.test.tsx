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

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AdminModel } from '@/types/entity/adminModel'

import ModelRowActions from '../ModelRowActions'

afterEach(cleanup)

const model = (over: Partial<AdminModel> = {}): AdminModel => ({
  modelType: 'chat',
  base_name: 'old',
  label: 'Old',
  enabled: true,
  status: 'deprecated',
  ...over,
})

const openMenu = () => fireEvent.click(screen.getByRole('button'))

describe('ModelRowActions', () => {
  it.each([
    ['enabled', { status: 'enabled' as const }],
    ['disabled', { status: 'disabled' as const }],
    ['retired', { status: 'retired' as const }],
    ['embedding', { modelType: 'embedding' as const }],
    ['router', { routerType: 'litellm_auto' as const }],
  ])('renders no menu for a %s row', (_name, over) => {
    const { container } = render(
      <ModelRowActions model={model(over)} disabled={false} onRetire={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('offers an enabled Retire model item for a deprecated chat row', () => {
    const onRetire = vi.fn()
    const row = model()
    render(<ModelRowActions model={row} disabled={false} onRetire={onRetire} />)
    openMenu()
    const item = screen.getByRole('menuitem', { name: 'Retire model', hidden: true })
    fireEvent.click(item.querySelector('button, a') ?? item)
    expect(onRetire).toHaveBeenCalledWith(row)
  })

  it('disables the item when disabled', () => {
    const onRetire = vi.fn()
    render(<ModelRowActions model={model()} disabled onRetire={onRetire} />)
    openMenu()
    const item = screen.getByRole('menuitem', {
      name: 'Retire model (apply or discard changes first)',
      hidden: true,
    })
    fireEvent.click(item.querySelector('button, a') ?? item)
    expect(onRetire).not.toHaveBeenCalled()
  })
})

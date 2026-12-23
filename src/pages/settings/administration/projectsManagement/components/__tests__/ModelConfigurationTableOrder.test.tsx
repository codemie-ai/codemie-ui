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
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelOption } from '@/types/entity/configuration'

import ModelConfigurationTable, { ModelSelectionState } from '../ModelConfigurationTable'
import { routersFirst } from '../projectModelConfiguration'

const model = (value: string, extra: Partial<ModelOption> = {}): ModelOption => ({
  value,
  label: `Label ${value}`,
  isDefault: false,
  ...extra,
})

const MODELS = routersFirst([
  model('m-one', { isPremium: true, provider: 'aws_bedrock' }),
  model('r-one', { isRouter: true, isPremium: true, provider: 'aws_bedrock' }),
  model('m-two', { provider: 'azure_openai' }),
  model('r-two', { isRouter: true, provider: 'aws_bedrock' }),
])

const UNSELECTED = new Set(['m-two'])

const renderTable = () =>
  render(
    <ModelConfigurationTable
      models={MODELS}
      getSelectionState={(m) =>
        UNSELECTED.has(m.value) ? ModelSelectionState.Unchecked : ModelSelectionState.Checked
      }
      onSelectionChange={vi.fn()}
    />
  )

const visibleLabels = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => /Label [mr]-(one|two)/.exec(row.textContent ?? '')?.[0])

describe('ModelConfigurationTable with routers first', () => {
  afterEach(cleanup)

  it('shows routers before models without filters', () => {
    renderTable()

    expect(visibleLabels()).toEqual(['Label r-one', 'Label r-two', 'Label m-one', 'Label m-two'])
  })

  it('keeps routers first when searching', () => {
    renderTable()

    fireEvent.change(screen.getByLabelText('Search models'), { target: { value: 'one' } })

    expect(visibleLabels()).toEqual(['Label r-one', 'Label m-one'])
  })

  it('keeps routers first with the provider filter', async () => {
    const { container } = renderTable()

    await userEvent.click(container.querySelector('.p-dropdown')!)
    fireEvent.click(await screen.findByRole('option', { name: /bedrock/i, hidden: true }))

    expect(visibleLabels()).toEqual(['Label r-one', 'Label r-two', 'Label m-one'])
  })

  it('keeps routers first with the premium filter', () => {
    renderTable()

    fireEvent.click(screen.getByLabelText('Premium only'))

    expect(visibleLabels()).toEqual(['Label r-one', 'Label m-one'])
  })

  it('keeps routers first with the selected-only filter', () => {
    renderTable()

    fireEvent.click(screen.getByLabelText('Selected only'))

    expect(visibleLabels()).toEqual(['Label r-one', 'Label r-two', 'Label m-one'])
  })

  describe('Premium only without premium models', () => {
    const standard = [model('m-two', { provider: 'azure_openai' })]
    const renderStandard = (alwaysShowPremiumFilter?: boolean) =>
      render(
        <ModelConfigurationTable
          models={standard}
          getSelectionState={() => ModelSelectionState.Unchecked}
          onSelectionChange={vi.fn()}
          alwaysShowPremiumFilter={alwaysShowPremiumFilter}
        />
      )

    it('is hidden by default', () => {
      renderStandard()
      expect(screen.queryByLabelText('Premium only')).toBeNull()
    })

    it('shows disabled with the reason when asked, so it cannot empty the list', () => {
      renderStandard(true)
      const premiumOnly = screen.getByLabelText('Premium only')
      expect(premiumOnly).toBeDisabled()
      expect(screen.getByTitle('No premium models on this platform')).toContainElement(premiumOnly)
      fireEvent.click(premiumOnly)
      expect(screen.getByText('Label m-two')).toBeInTheDocument()
    })
  })
})

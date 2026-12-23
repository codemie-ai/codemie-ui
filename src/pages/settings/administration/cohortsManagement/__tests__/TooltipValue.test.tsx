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
import { describe, expect, it } from 'vitest'

import { ModelsSummary, tooltipList } from '../components/TooltipValue'

describe('tooltipList', () => {
  it('joins a short list', () => {
    expect(tooltipList(['a', 'b'])).toBe('a, b')
  })

  it('lists the first 20 and counts the rest', () => {
    const values = Array.from({ length: 23 }, (_, i) => `v${i}`)
    expect(tooltipList(values)).toBe(`${values.slice(0, 20).join(', ')} and 3 more`)
  })
})

describe('ModelsSummary', () => {
  it('lists every model on hover, past the 20 other tooltips stop at', () => {
    const models = Array.from({ length: 25 }, (_, i) => `m${i}`)
    render(<ModelsSummary models={models} />)
    expect(screen.getByText('25 models')).toHaveAttribute('data-tooltip-content', models.join(', '))
  })

  it('gives keyboard and screen-reader users the model names', () => {
    render(<ModelsSummary models={['gpt-4', 'claude']} />)
    const summary = screen.getByRole('button', { name: '2 models' })
    expect(summary).toHaveAccessibleDescription('gpt-4, claude')
    summary.focus()
    expect(summary).toHaveFocus()
  })

  it('reads No restriction without models', () => {
    render(<ModelsSummary models={null} />)
    expect(screen.getByText('No restriction')).toBeInTheDocument()
  })
})

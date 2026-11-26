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
import { describe, expect, it, vi } from 'vitest'

import { DataSourceStatusItem } from '../../utils/dataSourceStatus'
import DataSourceStatus from '../DataSourceStatus'

vi.mock('@/assets/icons/info.svg?react', () => ({ default: () => null }))

const ERROR_TEXT = 'Site not found. Check the URL, then use Save & Reindex.'

const makeItem = (overrides: Partial<DataSourceStatusItem> = {}): DataSourceStatusItem => ({
  index_type: 'knowledge_base_sharepoint',
  is_fetching: false,
  is_queued: false,
  completed: false,
  error: true,
  text: ERROR_TEXT,
  current_state: 0,
  complete_state: 0,
  ...overrides,
})

describe('DataSourceStatus - inline error text', () => {
  it('shows only the tooltip in the list, without inline text', () => {
    const { container } = render(<DataSourceStatus item={makeItem()} />)

    expect(screen.queryByTestId('datasource-status-error-text')).not.toBeInTheDocument()
    expect(container.querySelector('[data-pr-tooltip]')).toHaveAttribute(
      'data-pr-tooltip',
      ERROR_TEXT
    )
  })

  it('renders the full error text inline when inlineError is set', () => {
    const { container } = render(<DataSourceStatus item={makeItem()} inlineError />)

    const text = screen.getByTestId('datasource-status-error-text')
    expect(text).toHaveTextContent(ERROR_TEXT)
    expect(text).toHaveClass('text-failed-secondary', '[overflow-wrap:anywhere]')
    expect(text).not.toHaveClass('line-clamp-2')
    expect(container.querySelector('[data-pr-tooltip]')).toHaveAttribute(
      'data-pr-tooltip',
      ERROR_TEXT
    )
  })

  it('renders no inline text when there is no error', () => {
    render(<DataSourceStatus item={makeItem({ error: false, completed: true })} inlineError />)

    expect(screen.queryByTestId('datasource-status-error-text')).not.toBeInTheDocument()
  })

  it('renders no inline text for a non-SharePoint datasource', () => {
    render(
      <DataSourceStatus item={makeItem({ index_type: 'knowledge_base_confluence' })} inlineError />
    )

    expect(screen.queryByTestId('datasource-status-error-text')).not.toBeInTheDocument()
  })
})

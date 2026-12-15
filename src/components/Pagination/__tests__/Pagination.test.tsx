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

import { render, screen, fireEvent, within } from '@testing-library/react'
import { vi, expect, describe, it, beforeEach } from 'vitest'

import Pagination from '../Pagination'

vi.mock('@/assets/icons/chevron-down.svg?react', () => ({
  __esModule: true,
  default: () => <div data-testid="chevron-down-icon">ChevronDown</div>,
}))

describe('Pagination', () => {
  const mockSetPage = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls setPage with correct parameters when page number is clicked', () => {
    render(<Pagination currentPage={0} totalPages={10} setPage={mockSetPage} />)

    fireEvent.click(screen.getByText('2'))

    expect(mockSetPage).toHaveBeenCalledWith(1, undefined)
  })

  it('renders perPage selector when perPage prop is provided', () => {
    render(<Pagination currentPage={0} totalPages={10} setPage={mockSetPage} perPage={9} />)
    fireEvent.click(document.querySelector('#per-page') as HTMLElement)

    expect(screen.getAllByText('Per Page')[0]).toBeInTheDocument()
    expect(screen.getByText(/12/i)).toBeInTheDocument()
    expect(screen.getByText(/24/i)).toBeInTheDocument()
    expect(screen.getByText(/45/i)).toBeInTheDocument()
    expect(screen.getByText(/90/i)).toBeInTheDocument()
  })

  it('calls setPage with correct parameters when perPage is changed', () => {
    render(<Pagination currentPage={0} totalPages={10} setPage={mockSetPage} perPage={12} />)

    fireEvent.click(document.querySelector('#per-page') as HTMLElement)

    const option = screen.getByLabelText('24 items')
    fireEvent.click(option)

    expect(mockSetPage).toHaveBeenCalledWith(0, 24)
  })

  it('uses custom perPageOptions when provided', () => {
    const customOptions = [
      { value: '5', label: '5 items' },
      { value: '10', label: '10 items' },
    ]

    render(
      <Pagination
        currentPage={0}
        totalPages={10}
        setPage={mockSetPage}
        perPage={5}
        perPageOptions={customOptions}
      />
    )

    fireEvent.click(document.querySelector('#per-page') as HTMLElement)

    expect(screen.getAllByLabelText('5 items')[0]).toBeInTheDocument()
    expect(screen.getByLabelText('10 items')).toBeInTheDocument()
  })

  it('renders ellipsis when there are many pages', () => {
    render(<Pagination currentPage={10} totalPages={30} setPage={mockSetPage} />)

    const ellipsis = screen.getAllByText('...')
    expect(ellipsis.length).toBeGreaterThan(0)
  })

  it('applies custom className when provided', () => {
    const customClassName = 'custom-pagination-class'

    render(
      <Pagination
        currentPage={0}
        totalPages={10}
        setPage={mockSetPage}
        className={customClassName}
      />
    )

    const paginationContainer = screen.getByRole('navigation').parentElement
    expect(paginationContainer).toHaveClass(customClassName)
  })

  it('handles invalid perPage value gracefully', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(<Pagination currentPage={0} totalPages={10} setPage={mockSetPage} perPage={9} />)

    const perPageSelect = screen.getByRole('combobox', { name: /Show.*per page/i })

    expect(() => {
      fireEvent.change(perPageSelect, { target: { value: 'invalid' } })
    }).not.toThrow()

    consoleErrorSpy.mockRestore()
  })

  it('handles navigation to first page when on a middle page', () => {
    render(<Pagination currentPage={15} totalPages={30} setPage={mockSetPage} />)

    fireEvent.click(screen.getByText('1'))

    expect(mockSetPage).toHaveBeenCalledWith(0, undefined)
  })

  it('handles navigation to last page when on a middle page', () => {
    render(<Pagination currentPage={15} totalPages={30} setPage={mockSetPage} />)

    fireEvent.click(screen.getByText('30'))

    expect(mockSetPage).toHaveBeenCalledWith(29, undefined)
  })

  it('exposes the per page selector as a named combobox with a named listbox', () => {
    render(<Pagination currentPage={0} totalPages={10} setPage={mockSetPage} perPage={24} />)

    const combobox = screen.getByRole('combobox', { name: /Show.*per page/i })
    expect(combobox).toHaveAttribute('aria-expanded', 'false')
    expect(combobox).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Per Page' })).toBeNull()
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('')

    fireEvent.click(document.querySelector('#per-page') as HTMLElement)

    const labelled = screen.getByRole('combobox', { name: /Show.*per page/i })
    expect(labelled).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('listbox', { name: 'Option List', hidden: true })).toBeNull()
    const listbox = screen.getByRole('listbox', { name: 'Items per page', hidden: true })
    expect(labelled).toHaveAttribute('aria-controls', listbox.id)

    const options = within(listbox).getAllByRole('option', { hidden: true })
    expect(options).toHaveLength(4)
    options.forEach((o) =>
      expect(o).toHaveAttribute(
        'aria-selected',
        o.getAttribute('aria-label') === '24 items' ? 'true' : 'false'
      )
    )
    expect(options[1]).toHaveAttribute('aria-posinset', '2')
    expect(options[1]).toHaveAttribute('aria-setsize', '4')

    const label = options[2].getAttribute('aria-label')
    fireEvent.click(options[2])
    expect(status).toHaveTextContent(`${label} selected`)
  })

  describe('totalCount', () => {
    it('shows "of N items" next to the per-page selector when totalCount is provided', () => {
      render(
        <Pagination
          currentPage={0}
          totalPages={10}
          setPage={mockSetPage}
          perPage={12}
          totalCount={120}
        />
      )

      expect(screen.getByText('of 120 items')).toBeInTheDocument()
    })

    it('does not show the total when totalCount is omitted', () => {
      render(<Pagination currentPage={0} totalPages={10} setPage={mockSetPage} perPage={12} />)

      expect(screen.queryByText(/of \d+ items?/)).not.toBeInTheDocument()
    })
  })
})

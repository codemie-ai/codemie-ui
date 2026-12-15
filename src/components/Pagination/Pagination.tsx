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

import { DropdownChangeEvent } from 'primereact/dropdown'
import React, { useState, useEffect, useMemo, useCallback, useId } from 'react'

import ChevronLeftSvg from '@/assets/icons/chevron-left.svg?react'
import ChevronRightSvg from '@/assets/icons/chevron-right.svg?react'
import { useContentGradient } from '@/components/ContentGradient/ContentGradient'
import Select from '@/components/form/Select/Select'
import { DEFAULT_PAGINATION_OPTIONS } from '@/constants'
import { useGradientsEnabled } from '@/hooks/useGradientsEnabled'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/utils/utils'

export interface PaginationProps {
  className?: string
  totalCount?: number
  variant?: 'default' | 'neutral'
  currentPage: number
  totalPages: number
  setPage: (_page: number, _perPage?: number) => void
  perPage?: number
  perPageOptions?: Array<{ value: string; label: string }>
  responsive?: boolean
  alwaysShowPerPage?: boolean
  /** Selector hook, so a spec can address the control instead of its copy. */
  'data-testid'?: string
}

const Pagination: React.FC<PaginationProps> = ({
  className = '',
  totalCount,
  variant = 'default',
  currentPage,
  totalPages,
  setPage,
  perPage,
  perPageOptions,
  responsive = false,
  alwaysShowPerPage = false,
  'data-testid': dataTestId,
}) => {
  const { isDark } = useTheme()
  const isMobileLayout = useIsMobileLayout()
  const isContentGradientEnabled = useGradientsEnabled()
  const isNeutral = variant === 'neutral'
  const backdrop = useContentGradient(!isNeutral && !isDark && isContentGradientEnabled, {
    size: 'auto',
    position: 'right bottom',
  })
  const labelId = useId()
  const perPageLabelId = useId()
  const [currentPerPage, setCurrentPerPage] = useState<number | undefined>(perPage)
  const [span, setSpan] = useState<number>(7)

  useEffect(() => {
    setCurrentPerPage(perPage)
  }, [perPage])

  useEffect(() => {
    if (!responsive) return

    // For responsive mode, use a smaller default span
    setSpan(2)
  }, [responsive])

  // Small screens show the responsive span, so the page buttons fit a phone-width footer.
  const pageSpan = isMobileLayout ? 2 : span

  const pageNumbers = useMemo(() => {
    const numbers = Array.from({ length: totalPages }, (_, i) => i)
    const minPage = Math.max(0, currentPage - pageSpan)
    const maxPage = Math.min(totalPages, currentPage + pageSpan)
    return numbers.slice(minPage, maxPage)
  }, [currentPage, totalPages, pageSpan])

  const hasFirstPage = pageNumbers.includes(0)
  const hasLastPage = pageNumbers.includes(totalPages - 1)
  const showFirstPageSpread = !hasFirstPage && !pageNumbers.includes(1)
  const showLastPageSpread = !hasLastPage && !pageNumbers.includes(totalPages - 2)
  const isActivePage = (page: number) => page === currentPage

  const options = perPageOptions || DEFAULT_PAGINATION_OPTIONS

  const handlePerPageChange = (e: DropdownChangeEvent) => {
    const newPerPage = parseInt(e.value, 10)
    setCurrentPerPage(newPerPage)
    setPage(0, newPerPage)
  }

  const buttonClasses = useCallback(
    (isActive: boolean = false) =>
      cn(
        'px-2 flex justify-center items-center',
        'text-h5',
        isNeutral
          ? 'text-text-primary bg-surface-base-content'
          : 'text-text-accent bg-surface-base-secondary',
        'rounded-lg border transition-colors select-none',
        isNeutral
          ? 'hover:!border-border-secondary hover:text-text-accent'
          : 'hover:!border-border-accent',
        {
          'text-text-accent border-border-secondary !bg-surface-base-tertiary':
            isNeutral && isActive,
          'border-border-primary cursor-pointer': isNeutral && !isActive,
          'border-border-accent !bg-surface-specific-pagination-active': !isNeutral && isActive,
          'border-border-structural cursor-pointer': !isNeutral && !isActive,
        }
      ),
    [isNeutral]
  )

  if (totalPages <= 1 && !(alwaysShowPerPage && perPage)) {
    return null
  }

  return (
    <div
      data-testid={dataTestId}
      className={cn(
        'flex items-center text-sm gap-2 border-t-1 border-border-structural',
        !isNeutral && 'bg-surface-base-primary bg-no-repeat bg-right-bottom',
        !isNeutral && backdrop.className,
        // On small screens the page size moves to its own line rather than past the screen edge.
        'max-lg:flex-wrap',
        responsive && 'flex-wrap',
        className
      )}
      style={isNeutral ? undefined : backdrop.style}
    >
      {backdrop.layer}
      {pageNumbers.length > 1 && (
        <nav
          aria-labelledby={labelId}
          className="flex items-center gap-2 flex-shrink-0 max-lg:shrink max-lg:min-w-0"
        >
          <div id={labelId} className="text-text-quaternary text-h5 flex-shrink-0 max-sm:sr-only">
            Page:
          </div>
          <ul className="flex list-none gap-[4px] items-stretch h-[32px] max-lg:overflow-x-auto">
            {currentPage !== 0 && (
              <li className="flex">
                <button
                  type="button"
                  aria-label="Previous page"
                  className={buttonClasses()}
                  onClick={() => setPage(currentPage - 1, currentPerPage)}
                >
                  <ChevronLeftSvg aria-hidden="true" />
                </button>
              </li>
            )}

            {!hasFirstPage && (
              <li className="flex">
                <button
                  type="button"
                  aria-label="Page 1"
                  className={buttonClasses()}
                  onClick={() => setPage(0, currentPerPage)}
                >
                  1
                </button>
              </li>
            )}

            {showFirstPageSpread && (
              <li aria-hidden="true">
                <span className="text-text-primary text-h5 select-none leading-[32px]">...</span>
              </li>
            )}

            {pageNumbers.map((page) => (
              <li key={page} className="flex">
                <button
                  type="button"
                  aria-label={`Page ${page + 1}`}
                  aria-current={isActivePage(page) ? 'page' : undefined}
                  className={buttonClasses(isActivePage(page))}
                  onClick={() => setPage(page, currentPerPage)}
                >
                  {page + 1}
                </button>
              </li>
            ))}

            {showLastPageSpread && (
              <li aria-hidden="true">
                <span className="text-text-primary text-h5 select-none leading-[32px]">...</span>
              </li>
            )}

            {!hasLastPage && (
              <li className="flex">
                <button
                  type="button"
                  aria-label={`Page ${totalPages}`}
                  className={buttonClasses()}
                  onClick={() => setPage(totalPages - 1, currentPerPage)}
                >
                  {totalPages}
                </button>
              </li>
            )}

            {currentPage !== totalPages - 1 && (
              <li className="flex">
                <button
                  type="button"
                  aria-label="Next page"
                  className={buttonClasses()}
                  onClick={() => setPage(currentPage + 1, currentPerPage)}
                >
                  <ChevronRightSvg aria-hidden="true" />
                </button>
              </li>
            )}
          </ul>
        </nav>
      )}

      {perPage && (
        <div className={cn('flex items-center justify-center ml-auto flex-shrink-0')}>
          <div
            id={perPageLabelId}
            className="text-text-quaternary text-h5 mr-3.5 flex-shrink-0 max-sm:sr-only"
          >
            <span>Show:</span>
            <span className="sr-only"> items per page</span>
          </div>
          <Select
            id="per-page"
            name="perPage"
            options={options}
            placeholder="Per Page"
            value={currentPerPage?.toString()}
            className={cn('!w-33', !isNeutral && '!border-border-tertiary')}
            classNameValue={isNeutral ? undefined : '!text-text-accent'}
            onChange={handlePerPageChange}
            a11yCombobox
            ariaLabelledBy={perPageLabelId}
            listboxLabel="Items per page"
          />
          {totalCount !== undefined && (
            <span className="ml-2 text-text-quaternary text-h5 whitespace-nowrap">
              of {totalCount} {totalCount === 1 ? 'item' : 'items'}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export default Pagination

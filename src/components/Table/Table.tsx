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

import { classNames as cn } from 'primereact/utils'
import React, { KeyboardEvent, memo, MouseEvent, useCallback, useMemo } from 'react'

import Spinner from '@/components/Spinner'
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout'
import { useSidebarOffsetClass } from '@/hooks/useSidebarOffsetClass'
import {
  ColumnDefinition,
  DefinitionTypes,
  SortState,
  TableItem,
  TableVariant,
} from '@/types/table'

import EmptyList from './EmptyList'
import TableCardList from './TableCardList'
import TableCell from './TableCell'
import TableColHeader, { SelectionProps, SortProps } from './TableColHeader'
import { propsAreEqual } from './utils'
import Pagination, { PaginationProps } from '../Pagination/Pagination'

const NESTED_CLASSES = [
  '!mt-0 !mb-0 table-fixed',
  // Header: same colour as a row, knocked back, and stripped of the card's outer edges.
  '[&_thead]:bg-transparent [&_th]:bg-surface-base-secondary/70 [&_th]:rounded-none',
  '[&_th]:border-t-0 [&_th]:border-l-0 [&_th]:border-r-0 [&_th]:!py-3',
  '[&_th]:border-b-border-structural/60',
  // Body: transparent so the expansion panel's own background shows through uniformly.
  '[&_td]:bg-transparent [&_td]:border-l-0 [&_td]:border-r-0 [&_td]:!py-3',
  '[&_td]:border-b-border-structural/50 [&_tr:last-child_td]:border-b-0',
].join(' ')

const TABLE_VARIANT_CLASSES: Record<TableVariant, string> = {
  default: '',
  nested: NESTED_CLASSES,
}

interface TableBodyRowProps<T> {
  value: T
  rowIndex: number
  idField: keyof T
  totalRows: number
  hasFooter: boolean
  isExpandable: boolean
  expandedRowIds?: ReadonlyArray<string>
  rowTestIdPrefix?: string
  onRowClick?: (item: T) => void
  isRowHighlighted?: (item: T) => boolean
  onSelectRow?: (value: T[]) => void
  rowClassName?: (item: T, index: number) => string | undefined
  isRowSelectable?: (item: T) => boolean
  renderedColumns: Array<ColumnDefinition>
  customRenderColumns: Record<string, (item: T, i: number) => React.ReactNode>
  noWrap: boolean
  selected?: T[] | null
  handleRowClick: (item: T, event: MouseEvent<HTMLTableRowElement>) => void
  handleRowKeyDown: (item: T, event: KeyboardEvent<HTMLTableRowElement>) => void
  handleRowSelect: (item: T) => void
  onToggleExpand?: (id: string) => void
  renderExpandedRow?: (item: T) => React.ReactNode
}

const getRowStateClasses = ({
  isSelected,
  isHighlighted,
  isClickable,
  isSelectable,
}: {
  isSelected: boolean
  isHighlighted: boolean
  isClickable: boolean
  isSelectable: boolean
}) =>
  cn(
    isClickable && !isSelected && '[&_td]:hover:bg-surface-base-tertiary cursor-pointer',
    isSelected && '[&_td]:bg-surface-specific-input-prefix cursor-pointer',
    isHighlighted && !isSelected && '[&_td]:bg-surface-specific-input-prefix',
    isSelectable && 'focus-visible:outline-none focus-visible:[&_td]:bg-surface-base-tertiary'
  )

const TableBodyRow = <T,>({
  value,
  rowIndex,
  idField,
  totalRows,
  hasFooter,
  isExpandable,
  expandedRowIds,
  rowTestIdPrefix,
  onRowClick,
  isRowHighlighted,
  onSelectRow,
  rowClassName,
  isRowSelectable,
  renderedColumns,
  customRenderColumns,
  noWrap,
  selected,
  handleRowClick,
  handleRowKeyDown,
  handleRowSelect,
  onToggleExpand,
  renderExpandedRow,
}: TableBodyRowProps<T>): React.ReactNode => {
  const idValue = value[idField]
  const isSelected = !!selected?.find((s) => s[idField] === value[idField])

  const customRender = (value as { _meta?: { customRender?: (item: T) => React.ReactNode } })._meta
    ?.customRender
  if (customRender) return customRender(value)

  const isHighlighted = !!isRowHighlighted?.(value)
  const isClickable = !!onRowClick || (!!onSelectRow && (isRowSelectable?.(value) ?? true))
  const isExpanded = isExpandable && !!expandedRowIds?.includes(String(idValue))
  const isLastRow = totalRows - 1 === rowIndex
  const isExpansionLast = isLastRow && isExpanded && !hasFooter

  return (
    <>
      <tr
        data-testid={
          rowTestIdPrefix && idValue ? `${rowTestIdPrefix}-${String(idValue)}` : undefined
        }
        data-highlighted={isHighlighted ? 'true' : undefined}
        onClick={(e) => handleRowClick(value, e)}
        onKeyDown={onSelectRow ? (e) => handleRowKeyDown(value, e) : undefined}
        tabIndex={onSelectRow ? 0 : undefined}
        // F-65: this row used to declare role="button", which
        // replaces the implicit `row` role and detaches it from
        // its table — so the table stopped being a table to
        // assistive technology, app-wide, and `getByRole('row')`
        // stopped finding anything. A selectable row is a row
        // whose selection state is `aria-selected`; the keyboard
        // handler above keeps Enter/Space working without
        // lying about what the element is.
        aria-selected={onSelectRow ? isSelected : undefined}
        className={cn(
          rowClassName?.(value, rowIndex),
          getRowStateClasses({
            isSelected,
            isHighlighted,
            isClickable,
            isSelectable: !!onSelectRow,
          })
        )}
      >
        {renderedColumns.map((definition, colIndex) => (
          <TableCell
            value={value}
            index={isExpandable ? colIndex - 1 : colIndex}
            key={definition.key}
            definition={definition}
            colIndex={colIndex}
            isLastRow={isLastRow && !isExpanded}
            hasFooter={hasFooter}
            columnsLength={renderedColumns.length}
            customRender={customRenderColumns[definition.key]}
            shrink={definition.shrink}
            noWrap={noWrap}
            isSelected={isSelected}
            isSelectable={isRowSelectable?.(value) ?? true}
            onSelect={() => handleRowSelect(value)}
            isExpanded={isExpanded}
            onToggleExpand={() => onToggleExpand?.(String(idValue))}
          />
        ))}
      </tr>
      {isExpanded && (
        <tr>
          <td
            colSpan={renderedColumns.length}
            className={cn(
              'bg-surface-base-secondary/40 border-b border-l border-r border-border-structural p-0',
              isExpansionLast && 'rounded-b-lg overflow-hidden'
            )}
          >
            {renderExpandedRow?.(value)}
          </td>
        </tr>
      )}
    </>
  )
}

export interface TableProps<T = TableItem> {
  items: Array<T> | ReadonlyArray<T>
  columnDefinitions: Array<ColumnDefinition>
  customRenderColumns?: Record<string, (item: T, i: number) => React.ReactNode>
  idPath?: keyof T
  sort?: SortState
  loading?: boolean
  onSort?: (key: string) => void
  innerPagination?: boolean
  onPaginationChange?: PaginationProps['setPage']
  perPageOptions?: PaginationProps['perPageOptions']
  alwaysShowPerPage?: PaginationProps['alwaysShowPerPage']
  paginationVariant?: PaginationProps['variant']
  pagination?: { page: number; totalPages: number; perPage: number; totalCount?: number }
  /** Shows "of N items" in the pager using `pagination.totalCount`. Off by default. */
  showTotalCount?: boolean
  embedded?: boolean
  noWrap?: boolean
  footer?: React.ReactNode
  className?: string
  tableClassName?: string
  variant?: TableVariant
  /**
   * Extra classes for a body row, keyed off the item. Applied beneath the
   * selection and hover states so those still win. Memoize it — the table
   * compares this prop by reference.
   */
  rowClassName?: (item: T, index: number) => string | undefined

  selected?: T[] | null
  onSelectRow?: (value: T[]) => void
  isAllSelected?: boolean
  onSelectAllChange?: (checked: boolean) => void
  isRowSelectable?: (item: T) => boolean

  expandedRowIds?: ReadonlyArray<string>
  onToggleExpand?: (id: string) => void
  renderExpandedRow?: (item: T) => React.ReactNode

  onRowClick?: (item: T) => void
  /** Rows for which this returns true get `data-highlighted="true"` and a highlight background. */
  isRowHighlighted?: (item: T) => boolean

  ariaLabel?: string
  emptyState?: React.ReactNode
  rowTestIdPrefix?: string
  paginationTestId?: string
  isModalFooter?: boolean
}

const pickTotalCount = (show: boolean, totalCount?: number) => (show ? totalCount : undefined)

const Table = <T,>({
  columnDefinitions,
  items,
  sort,
  idPath,
  innerPagination,
  loading = false,
  pagination,
  showTotalCount = false,
  perPageOptions,
  alwaysShowPerPage,
  paginationVariant,
  customRenderColumns = {},
  onSort,
  onPaginationChange,
  embedded = false,
  noWrap = false,
  footer,
  className,
  tableClassName,
  variant = 'default',
  rowClassName,

  selected,
  onSelectRow,
  isAllSelected = false,
  onSelectAllChange,
  isRowSelectable,

  expandedRowIds,
  onToggleExpand,
  renderExpandedRow,

  onRowClick,
  isRowHighlighted,

  ariaLabel,
  emptyState,
  rowTestIdPrefix,
  paginationTestId,
  isModalFooter = false,
}: TableProps<T>): React.ReactNode => {
  const isLazyMode = !!pagination?.totalCount && !!onSelectAllChange

  const selectionProps: SelectionProps<T> | undefined = useMemo(
    () =>
      onSelectRow
        ? {
            selected,
            isAllSelected,
            isLazyMode,
            items: isRowSelectable ? items.filter(isRowSelectable) : items,
            onSelectRow,
            onSelectAllChange,
          }
        : undefined,
    [selected, isAllSelected, isLazyMode, items, onSelectRow, onSelectAllChange, isRowSelectable]
  )

  const sortProps: SortProps | undefined = useMemo(
    () => (sort ? { sort, onSort } : undefined),
    [sort, onSort]
  )

  const isExpandable = !!onToggleExpand && !!renderExpandedRow

  const renderedColumns: Array<ColumnDefinition> = useMemo(
    () =>
      isExpandable
        ? [
            { key: 'expand', type: DefinitionTypes.Expand, headClassNames: 'w-[40px]' },
            ...columnDefinitions,
          ]
        : columnDefinitions,
    [isExpandable, columnDefinitions]
  )

  const paginationProps = {
    perPageOptions,
    alwaysShowPerPage,
    totalCount: pickTotalCount(showTotalCount, pagination?.totalCount),
    setPage: onPaginationChange!,
    currentPage: pagination?.page ?? 0,
    totalPages: pagination?.totalPages ?? 0,
    perPage: !innerPagination && pagination?.perPage ? pagination.perPage : undefined,
  }
  const paginationOffset = useSidebarOffsetClass()

  const handleRowSelect = useCallback(
    (item: T) => {
      if (isRowSelectable && !isRowSelectable(item)) return
      const isSelected = !!selected?.find((s) => s[idPath!] === item[idPath!])
      if (isSelected) onSelectRow?.(selected?.filter((s) => s[idPath!] !== item[idPath!]) ?? [])
      else onSelectRow?.([...(selected ?? []), item])
    },
    [selected, idPath, onSelectRow, isRowSelectable]
  )

  const handleRowClick = useCallback(
    (item: T, event: MouseEvent<HTMLTableRowElement>) => {
      const target = event.target as HTMLElement

      // The row itself carries role="button" whenever onSelectRow is set, so
      // an unscoped closest() always matched the <tr> and every row click was
      // swallowed — clickable rows navigated nowhere (F-90). Only a genuinely
      // interactive DESCENDANT of the row should suppress row selection.
      const interactiveElement = target.closest('button, a, input, [role="button"], [role="link"]')
      const isSelectionCheckbox = target.closest('[data-selection-checkbox]')

      if (interactiveElement && interactiveElement !== event.currentTarget && !isSelectionCheckbox)
        return

      if (onRowClick && !isSelectionCheckbox) {
        // Selecting text in the row (to copy a name, say) is not a click on it.
        if (!window.getSelection()?.toString()) onRowClick(item)
        return
      }

      handleRowSelect(item)
    },
    [handleRowSelect, onRowClick]
  )

  /**
   * Keyboard equivalent of a row click. Rows that act on selection are real
   * controls, so they must be reachable by Tab and activatable with Enter or
   * Space — previously they were a bare `<tr onClick>`, silent to screen
   * readers and unreachable without a mouse. Key presses originating inside a
   * nested control (a menu button, a link, the selection checkbox) are left to
   * that control.
   */
  const handleRowKeyDown = useCallback(
    (item: T, event: KeyboardEvent<HTMLTableRowElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return

      const target = event.target as HTMLElement
      if (target !== event.currentTarget) return

      event.preventDefault()
      handleRowSelect(item)
    },
    [handleRowSelect]
  )

  const isMobileLayout = useIsMobileLayout()
  // Narrow screens get one card per row. Totals footers, nested tables and custom row renders
  // are laid out as table rows, so those keep the table.
  const showCards =
    isMobileLayout &&
    variant === 'default' &&
    !footer &&
    !items.some((item) => (item as { _meta?: { customRender?: unknown } })._meta?.customRender)

  const idField = (idPath ?? 'id') as keyof T
  const getRowId = (item: T, rowIndex: number) => {
    const idValue = item[idField]
    return idValue ? String(idValue) : `fallback-row-${rowIndex}`
  }

  return (
    <div
      className={cn('w-full relative flex flex-col', {
        // Modal mode: fill the parent's bounded height; let only the table body scroll.
        // Normal mode: reserve bottom padding for the fixed-position footer.
        'flex-1 min-h-0': isModalFooter,
        'pb-20': !embedded && !!pagination && !isModalFooter,
      })}
    >
      {loading && (
        <div className="absolute inset-0 bg-surface-base-primary flex items-center justify-center z-30">
          <Spinner />
        </div>
      )}
      <div
        className={cn({
          // Modal mode: flex-1 min-h-0 lets this region shrink to fit the parent; pagination
          // sits below in normal flow as a shrink-0 sibling.
          'w-full flex-1 min-h-0 overflow-auto show-scroll': !embedded && isModalFooter,
          // Normal mode: grow fills remaining height; a min-h prevents collapse on short lists.
          'w-full grow overflow-auto min-h-[300px] show-scroll': !embedded && !isModalFooter,
        })}
      >
        {showCards ? (
          <TableCardList
            items={items}
            columnDefinitions={columnDefinitions}
            customRenderColumns={customRenderColumns}
            getRowId={getRowId}
            isRowSelected={(item) => !!selected?.find((s) => s[idField] === item[idField])}
            onRowSelect={handleRowSelect}
            isRowSelectable={isRowSelectable}
            onCardSelect={onSelectRow ? handleRowSelect : undefined}
            onCardOpen={onRowClick}
            selectionProps={selectionProps}
            sortProps={sortProps}
            expandedRowIds={expandedRowIds}
            onToggleExpand={onToggleExpand}
            renderExpandedRow={renderExpandedRow}
          />
        ) : (
          <table
            aria-label={ariaLabel}
            className={cn(
              'mt-4 border-separate border-spacing-0 w-full text-[12px] leading-tight',
              TABLE_VARIANT_CLASSES[variant],
              tableClassName,
              className
            )}
          >
            <thead className="bg-surface-base-tertiary text-text-primary sticky top-0 z-20">
              <tr className="font-semibold border-y">
                {renderedColumns.map((column, i) => (
                  <TableColHeader
                    key={column.key}
                    column={column}
                    isFirst={i === 0}
                    isLast={i === renderedColumns.length - 1}
                    selectionProps={selectionProps}
                    sortProps={sortProps}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {!items.length ? (
                // An embedded table has no horizontal scrollport of its own,
                // so viewport-sticky centering would push the message out of
                // the card it belongs to.
                <EmptyList
                  colSpan={renderedColumns.length}
                  content={emptyState}
                  stickyCenter={!embedded}
                />
              ) : (
                items.map((value, rowIndex) => {
                  const idValue = value[idField]
                  const rowKey = idValue ? String(idValue) : `fallback-row-${rowIndex}`

                  return (
                    <TableBodyRow
                      key={rowKey}
                      value={value}
                      rowIndex={rowIndex}
                      idField={idField}
                      totalRows={items.length}
                      hasFooter={!!footer}
                      isExpandable={isExpandable}
                      expandedRowIds={expandedRowIds}
                      rowTestIdPrefix={rowTestIdPrefix}
                      onRowClick={onRowClick}
                      isRowHighlighted={isRowHighlighted}
                      onSelectRow={onSelectRow}
                      rowClassName={rowClassName}
                      isRowSelectable={isRowSelectable}
                      renderedColumns={renderedColumns}
                      customRenderColumns={customRenderColumns}
                      noWrap={noWrap}
                      selected={selected}
                      handleRowClick={handleRowClick}
                      handleRowKeyDown={handleRowKeyDown}
                      handleRowSelect={handleRowSelect}
                      onToggleExpand={onToggleExpand}
                      renderExpandedRow={renderExpandedRow}
                    />
                  )
                })
              )}
            </tbody>
            {footer && <tfoot>{footer}</tfoot>}
          </table>
        )}
      </div>

      {pagination && !embedded && (
        <Pagination
          {...paginationProps}
          data-testid={paginationTestId}
          variant={paginationVariant}
          className={cn(
            isModalFooter
              ? // Normal-flow footer stays outside the scrolling rows and never shrinks.
                'shrink-0 max-w-full px-6 pt-[20px] pb-[14px] transition-all duration-150 z-40 border-t border-border-structural'
              : 'fixed bottom-0 right-0 bg-surface-base-primary max-w-full px-6 pt-[20px] pb-[14px] transition-all duration-150 z-40',
            !isModalFooter && paginationOffset
          )}
        />
      )}
    </div>
  )
}

const MemoizedTable = memo(Table, propsAreEqual) as typeof Table

export default MemoizedTable

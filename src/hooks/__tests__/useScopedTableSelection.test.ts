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

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { getSelectAllState } from '@/components/Table/TableColHeader'
import { useScopedTableSelection } from '../useScopedTableSelection'

interface RowItem {
  id: string
  canWrite: boolean
}

const page1: RowItem[] = [
  { id: 's-1', canWrite: true },
  { id: 's-2', canWrite: false },
  { id: 's-3', canWrite: true },
]

const page2: RowItem[] = [
  { id: 's-4', canWrite: true },
  { id: 's-5', canWrite: true },
]

const isWritable = (row: RowItem) => row.canWrite

describe('useScopedTableSelection', () => {
  it('starts with an empty selection in explicit selected scope', () => {
    const { result } = renderHook(() =>
      useScopedTableSelection({
        items: page1,
        getId: (row) => row.id,
        isRowSelectable: isWritable,
        totalCount: 5,
        filterKey: 'status=working',
      })
    )

    expect(result.current.scope).toBe('selected')
    expect(result.current.isAllMatching).toBe(false)
    expect(result.current.selectedCount).toBe(0)
    expect(result.current.selected).toEqual([])
    expect(result.current.selectedIdList).toEqual([])
    expect(result.current.isAllSelected).toBe(false)
    expect(result.current.isAllPageSelected).toBe(false)
    expect(result.current.canSelectAllMatching).toBe(false)
    expect(result.current.eligiblePageItems).toEqual([page1[0], page1[2]])
  })

  it('toggles only eligible rows on the current page via onSelectRow and toggleRow', () => {
    const { result } = renderHook(() =>
      useScopedTableSelection({
        items: page1,
        getId: (row) => row.id,
        isRowSelectable: isWritable,
        totalCount: 5,
        filterKey: 'status=working',
      })
    )

    act(() => {
      result.current.onSelectRow([page1[0], page1[1]])
    })

    expect(result.current.selectedIdList).toEqual(['s-1'])
    expect(result.current.selected).toEqual([page1[0]])
    expect(result.current.selectedCount).toBe(1)
    expect(result.current.isAllSelected).toBe(false)

    act(() => {
      result.current.toggleRow(page1[1])
    })

    expect(result.current.selectedIdList).toEqual(['s-1'])

    act(() => {
      result.current.toggleRow(page1[2])
    })

    expect(result.current.selectedIdList).toEqual(['s-1', 's-3'])
    expect(result.current.selected).toEqual([page1[0], page1[2]])
    expect(result.current.isAllSelected).toBe(true)
    expect(result.current.canSelectAllMatching).toBe(true)
  })

  it('selects and clears ONLY current-page eligible rows without wiping selections on other pages', () => {
    const { result, rerender } = renderHook(
      ({ items, filterKey }) =>
        useScopedTableSelection({
          items,
          getId: (row) => row.id,
          isRowSelectable: isWritable,
          totalCount: 5,
          filterKey,
        }),
      { initialProps: { items: page1, filterKey: 'all' } }
    )

    // Select all eligible on page 1 -> s-1, s-3 (s-2 is ineligible)
    act(() => {
      result.current.onSelectAllChange(true)
    })

    expect(result.current.selectedIdList).toEqual(['s-1', 's-3'])
    expect(result.current.selectedCount).toBe(2)
    expect(result.current.isAllSelected).toBe(true)

    // Navigate to page 2 (same filterKey)
    rerender({ items: page2, filterKey: 'all' })

    expect(result.current.selectedIdList).toEqual(['s-1', 's-3'])
    expect(result.current.selected).toEqual([])
    expect(result.current.selectedCount).toBe(2)
    expect(result.current.isAllSelected).toBe(false)

    // Select a single row on page 2 -> preserves page 1 selection
    act(() => {
      result.current.onSelectRow([page2[0]])
    })

    expect(result.current.selectedIdList).toEqual(['s-1', 's-3', 's-4'])
    expect(result.current.selected).toEqual([page2[0]])
    expect(result.current.selectedCount).toBe(3)

    // Select all on page 2 -> adds s-5, preserves s-1, s-3
    act(() => {
      result.current.onSelectAllChange(true)
    })

    expect(result.current.selectedIdList).toEqual(['s-1', 's-3', 's-4', 's-5'])
    expect(result.current.selected).toEqual(page2)
    expect(result.current.isAllSelected).toBe(true)

    // Unselect all on page 2 -> removes ONLY s-4, s-5; page 1 stays selected
    act(() => {
      result.current.onSelectAllChange(false)
    })

    expect(result.current.selectedIdList).toEqual(['s-1', 's-3'])
    expect(result.current.selected).toEqual([])
    expect(result.current.selectedCount).toBe(2)
    expect(result.current.isAllSelected).toBe(false)

    // clearSelection clears all pages
    act(() => {
      result.current.clearSelection()
    })

    expect(result.current.selectedIdList).toEqual([])
    expect(result.current.selectedCount).toBe(0)
  })

  it('supports all_matching mode (scope: filtered) with excludedIds so unchecking a row preserves other pages', () => {
    const { result, rerender } = renderHook(
      ({ items }) =>
        useScopedTableSelection({
          items,
          getId: (row) => row.id,
          isRowSelectable: isWritable,
          totalCount: 42,
          filterKey: 'project=alpha',
        }),
      { initialProps: { items: page1 } }
    )

    act(() => {
      result.current.onSelectAllChange(true)
    })
    expect(result.current.canSelectAllMatching).toBe(true)

    act(() => {
      result.current.selectAllMatching()
    })

    expect(result.current.scope).toBe('filtered')
    expect(result.current.isAllMatching).toBe(true)
    expect(result.current.selectedCount).toBe(42)
    expect(result.current.selected).toEqual([page1[0], page1[2]])
    expect(result.current.isAllSelected).toBe(true)
    expect(result.current.canSelectAllMatching).toBe(false)
    expect(result.current.excludedIdList).toEqual([])

    // Navigating to page 2 while in all_matching marks page 2 eligible rows selected
    rerender({ items: page2 })
    expect(result.current.isAllMatching).toBe(true)
    expect(result.current.selected).toEqual(page2)
    expect(result.current.selectedCount).toBe(42)

    // Unchecking a row stays in all_matching mode and records it in excludedIds (preserving other pages)
    act(() => {
      result.current.onSelectRow([page2[1]])
    })

    expect(result.current.isAllMatching).toBe(true)
    expect(result.current.scope).toBe('filtered')
    expect(result.current.excludedIdList).toEqual(['s-4'])
    expect(result.current.selected).toEqual([page2[1]])
    expect(result.current.selectedCount).toBe(41)
    expect(result.current.isAllSelected).toBe(false)

    // Re-checking via toggleRow removes from excludedIds
    act(() => {
      result.current.toggleRow(page2[0])
    })

    expect(result.current.isAllMatching).toBe(true)
    expect(result.current.excludedIdList).toEqual([])
    expect(result.current.selectedCount).toBe(42)

    // Unchecking via toggleRow adds to excludedIds
    act(() => {
      result.current.toggleRow(page2[0])
    })
    expect(result.current.isAllMatching).toBe(true)
    expect(result.current.excludedIdList).toEqual(['s-4'])
    expect(result.current.selectedCount).toBe(41)

    // onSelectAllChange(false) in all_matching clears all
    act(() => {
      result.current.onSelectAllChange(false)
    })

    expect(result.current.isAllMatching).toBe(false)
    expect(result.current.scope).toBe('selected')
    expect(result.current.selectedCount).toBe(0)
    expect(result.current.excludedIdList).toEqual([])
  })

  it('prunes IDs from selectedIds when rows become ineligible after items refresh (CR-003)', () => {
    const { result, rerender } = renderHook(
      ({ items }) =>
        useScopedTableSelection({
          items,
          getId: (row) => row.id,
          isRowSelectable: isWritable,
          totalCount: 3,
          filterKey: 'all',
        }),
      { initialProps: { items: page1 } }
    )

    act(() => {
      result.current.onSelectAllChange(true)
    })
    expect(result.current.selectedIdList).toEqual(['s-1', 's-3'])
    expect(result.current.selectedCount).toBe(2)

    // Refresh where s-1 became ineligible (e.g. stopped/revoked)
    rerender({
      items: [
        { id: 's-1', canWrite: false },
        { id: 's-2', canWrite: false },
        { id: 's-3', canWrite: true },
      ],
    })

    expect(result.current.selectedIdList).toEqual(['s-3'])
    expect(result.current.selectedCount).toBe(1)
  })

  it('does not enable canSelectAllMatching on a single page with ineligible rows (CR-004)', () => {
    const { result } = renderHook(() =>
      useScopedTableSelection({
        items: page1, // 3 items total, 2 eligible, 1 ineligible
        getId: (row) => row.id,
        isRowSelectable: isWritable,
        totalCount: 3,
        filterKey: 'single-page',
      })
    )

    act(() => {
      result.current.onSelectAllChange(true)
    })

    expect(result.current.isAllPageSelected).toBe(true)
    expect(result.current.selectedCount).toBe(2)
    expect(result.current.canSelectAllMatching).toBe(false)
  })

  it('resets selection and all_matching mode when filterKey changes', () => {
    const { result, rerender } = renderHook(
      ({ filterKey }) =>
        useScopedTableSelection({
          items: page1,
          getId: (row) => row.id,
          isRowSelectable: isWritable,
          totalCount: 10,
          filterKey,
        }),
      { initialProps: { filterKey: 'status=working' } }
    )

    act(() => {
      result.current.selectAllMatching()
    })
    expect(result.current.isAllMatching).toBe(true)
    expect(result.current.selectedCount).toBe(10)

    rerender({ filterKey: 'status=sleeping' })

    expect(result.current.isAllMatching).toBe(false)
    expect(result.current.scope).toBe('selected')
    expect(result.current.selectedCount).toBe(0)
    expect(result.current.selectedIdList).toEqual([])
    expect(result.current.selected).toEqual([])
    expect(result.current.isAllSelected).toBe(false)
  })

  it('provides props directly compatible with Table, TableColHeader getSelectAllState, and BulkActions', () => {
    const { result } = renderHook(() =>
      useScopedTableSelection({
        items: page1,
        getId: (row) => row.id,
        isRowSelectable: isWritable,
        totalCount: 10,
        filterKey: 'all',
      })
    )

    // Initially unchecked and not indeterminate
    const initialHeader = getSelectAllState({
      ...result.current.tableProps,
      isLazyMode: true,
      items: result.current.eligiblePageItems,
    })
    expect(initialHeader.isAllPageSelected).toBe(false)
    expect(initialHeader.isIndeterminate).toBe(false)

    // Select 1 of 2 eligible -> indeterminate
    act(() => {
      result.current.tableProps.onSelectRow([page1[0]])
    })

    const partialHeader = getSelectAllState({
      ...result.current.tableProps,
      isLazyMode: true,
      items: result.current.eligiblePageItems,
    })
    expect(partialHeader.isAllPageSelected).toBe(false)
    expect(partialHeader.isIndeterminate).toBe(true)
    expect(result.current.bulkActionsProps.selected).toBe(1)

    // Header toggleAll selects all eligible on page
    act(() => {
      partialHeader.toggleAll()
    })

    const allHeader = getSelectAllState({
      ...result.current.tableProps,
      isLazyMode: true,
      items: result.current.eligiblePageItems,
    })
    expect(allHeader.isAllPageSelected).toBe(true)
    expect(allHeader.isIndeterminate).toBe(false)
    expect(result.current.bulkActionsProps.selected).toBe(2)

    // BulkActions onUnselect clears selection
    act(() => {
      result.current.bulkActionsProps.onUnselect()
    })
    expect(result.current.bulkActionsProps.selected).toBe(0)
    expect(result.current.selected).toEqual([])
  })

  it('handles pages with zero eligible rows safely', () => {
    const ineligibleOnly: RowItem[] = [{ id: 's-x', canWrite: false }]
    const { result } = renderHook(() =>
      useScopedTableSelection({
        items: ineligibleOnly,
        getId: (row) => row.id,
        isRowSelectable: isWritable,
        totalCount: 0,
        filterKey: 'empty',
      })
    )

    expect(result.current.isAllSelected).toBe(false)
    expect(result.current.canSelectAllMatching).toBe(false)

    act(() => {
      result.current.onSelectAllChange(true)
      result.current.selectAllMatching()
    })

    expect(result.current.selectedCount).toBe(0)
    expect(result.current.isAllMatching).toBe(false)
  })
})

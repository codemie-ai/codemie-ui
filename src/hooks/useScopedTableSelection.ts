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

import { useCallback, useEffect, useMemo, useState } from 'react'

export type ScopedSelectionMode = 'selected' | 'filtered'

export interface UseScopedTableSelectionOptions<TItem, TId extends string | number = string> {
  items: readonly TItem[]
  getId: (item: TItem) => TId
  isRowSelectable?: (item: TItem) => boolean
  totalCount: number
  filterKey: string
}

export interface ScopedTableProps<TItem> {
  selected: TItem[]
  isAllSelected: boolean
  onSelectRow: (nextPageSelection: TItem[]) => void
  onSelectAllChange: (checked: boolean) => void
  isRowSelectable: (item: TItem) => boolean
}

export interface ScopedBulkActionsProps {
  selected: number
  onUnselect: () => void
}

export interface UseScopedTableSelectionReturn<TItem, TId extends string | number = string> {
  selectedIds: ReadonlySet<TId>
  selectedIdList: TId[]
  excludedIds: ReadonlySet<TId>
  excludedIdList: TId[]
  scope: ScopedSelectionMode
  isAllMatching: boolean
  selectedCount: number
  matchingCount: number
  eligiblePageItems: TItem[]
  isAllPageSelected: boolean
  canSelectAllMatching: boolean

  selected: TItem[]
  isAllSelected: boolean
  onSelectRow: (nextPageSelection: TItem[]) => void
  onSelectAllChange: (checked: boolean) => void
  isRowSelectable: (item: TItem) => boolean
  clearSelection: () => void

  toggleRow: (item: TItem) => void
  selectAllMatching: () => void
  tableProps: ScopedTableProps<TItem>
  bulkActionsProps: ScopedBulkActionsProps
}

const defaultIsRowSelectable = (): boolean => true

export function useScopedTableSelection<TItem, TId extends string | number = string>({
  items,
  getId,
  isRowSelectable: isRowSelectableProp,
  totalCount,
  filterKey,
}: UseScopedTableSelectionOptions<TItem, TId>): UseScopedTableSelectionReturn<TItem, TId> {
  const [selectedIds, setSelectedIds] = useState<Set<TId>>(() => new Set())
  const [excludedIds, setExcludedIds] = useState<Set<TId>>(() => new Set())
  const [isAllMatching, setIsAllMatching] = useState(false)
  const [trackedFilterKey, setTrackedFilterKey] = useState(filterKey)

  if (trackedFilterKey !== filterKey) {
    setTrackedFilterKey(filterKey)
    if (selectedIds.size > 0) {
      setSelectedIds(new Set())
    }
    if (excludedIds.size > 0) {
      setExcludedIds(new Set())
    }
    if (isAllMatching) {
      setIsAllMatching(false)
    }
  }

  const isRowSelectable = useCallback(
    (item: TItem): boolean =>
      isRowSelectableProp ? isRowSelectableProp(item) : defaultIsRowSelectable(),
    [isRowSelectableProp]
  )

  const eligiblePageItems = useMemo(
    () => items.filter((item) => isRowSelectable(item)),
    [items, isRowSelectable]
  )

  const eligiblePageIds = useMemo(
    () => new Set(eligiblePageItems.map((item) => getId(item))),
    [eligiblePageItems, getId]
  )

  const ineligiblePageIds = useMemo(() => {
    const set = new Set<TId>()
    for (const item of items) {
      if (!isRowSelectable(item)) {
        set.add(getId(item))
      }
    }
    return set
  }, [items, isRowSelectable, getId])

  useEffect(() => {
    if (ineligiblePageIds.size === 0) return
    setSelectedIds((prev) => {
      let changed = false
      for (const id of ineligiblePageIds) {
        if (prev.has(id)) {
          changed = true
          break
        }
      }
      if (!changed) return prev
      const next = new Set(prev)
      for (const id of ineligiblePageIds) {
        next.delete(id)
      }
      return next
    })
    setExcludedIds((prev) => {
      let changed = false
      for (const id of ineligiblePageIds) {
        if (prev.has(id)) {
          changed = true
          break
        }
      }
      if (!changed) return prev
      const next = new Set(prev)
      for (const id of ineligiblePageIds) {
        next.delete(id)
      }
      return next
    })
  }, [ineligiblePageIds])

  const selected = useMemo(() => {
    if (isAllMatching) {
      return eligiblePageItems.filter((item) => !excludedIds.has(getId(item)))
    }
    return eligiblePageItems.filter((item) => selectedIds.has(getId(item)))
  }, [isAllMatching, eligiblePageItems, selectedIds, excludedIds, getId])

  const isAllPageSelected = useMemo(() => {
    if (eligiblePageItems.length === 0) return false
    if (isAllMatching) {
      return eligiblePageItems.every((item) => !excludedIds.has(getId(item)))
    }
    return eligiblePageItems.every((item) => selectedIds.has(getId(item)))
  }, [eligiblePageItems, isAllMatching, selectedIds, excludedIds, getId])

  const selectedCount = isAllMatching
    ? Math.max(0, totalCount - excludedIds.size)
    : selectedIds.size
  const matchingCount = isAllMatching ? totalCount : 0
  const scope: ScopedSelectionMode = isAllMatching ? 'filtered' : 'selected'
  const canSelectAllMatching = !isAllMatching && isAllPageSelected && totalCount > items.length

  const selectedIdList = useMemo(() => Array.from(selectedIds), [selectedIds])
  const excludedIdList = useMemo(() => Array.from(excludedIds), [excludedIds])

  const onSelectRow = useCallback(
    (nextPageSelection: TItem[]) => {
      const nextEligibleIds = new Set<TId>()
      for (const item of nextPageSelection) {
        const id = getId(item)
        if (eligiblePageIds.has(id)) {
          nextEligibleIds.add(id)
        }
      }

      if (isAllMatching) {
        setExcludedIds((prev) => {
          const next = new Set(prev)
          for (const pageId of eligiblePageIds) {
            if (nextEligibleIds.has(pageId)) {
              next.delete(pageId)
            } else {
              next.add(pageId)
            }
          }
          return next
        })
        return
      }

      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const pageId of eligiblePageIds) {
          next.delete(pageId)
        }
        for (const id of nextEligibleIds) {
          next.add(id)
        }
        return next
      })
    },
    [eligiblePageIds, getId, isAllMatching]
  )

  const toggleRow = useCallback(
    (item: TItem) => {
      if (!isRowSelectable(item)) return
      const targetId = getId(item)

      if (isAllMatching) {
        setExcludedIds((prev) => {
          const next = new Set(prev)
          if (next.has(targetId)) {
            next.delete(targetId)
          } else {
            next.add(targetId)
          }
          return next
        })
        return
      }

      setSelectedIds((prev) => {
        const next = new Set(prev)
        if (next.has(targetId)) {
          next.delete(targetId)
        } else {
          next.add(targetId)
        }
        return next
      })
    },
    [getId, isAllMatching, isRowSelectable]
  )

  const onSelectAllChange = useCallback(
    (checked: boolean) => {
      if (!checked) {
        if (isAllMatching) {
          setIsAllMatching(false)
          setSelectedIds(new Set())
          setExcludedIds(new Set())
          return
        }
        setSelectedIds((prev) => {
          const next = new Set(prev)
          for (const pageId of eligiblePageIds) {
            next.delete(pageId)
          }
          return next
        })
        return
      }

      if (eligiblePageIds.size === 0) return
      if (isAllMatching) {
        setExcludedIds((prev) => {
          const next = new Set(prev)
          for (const pageId of eligiblePageIds) {
            next.delete(pageId)
          }
          return next
        })
        return
      }

      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const pageId of eligiblePageIds) {
          next.add(pageId)
        }
        return next
      })
    },
    [eligiblePageIds, isAllMatching]
  )

  const selectAllMatching = useCallback(() => {
    if (totalCount <= 0) return
    setExcludedIds(new Set())
    setIsAllMatching(true)
  }, [totalCount])

  const clearSelection = useCallback(() => {
    setIsAllMatching(false)
    setSelectedIds(new Set())
    setExcludedIds(new Set())
  }, [])

  const tableProps = useMemo<ScopedTableProps<TItem>>(
    () => ({
      selected,
      isAllSelected: isAllPageSelected,
      onSelectRow,
      onSelectAllChange,
      isRowSelectable,
    }),
    [selected, isAllPageSelected, onSelectRow, onSelectAllChange, isRowSelectable]
  )

  const bulkActionsProps = useMemo<ScopedBulkActionsProps>(
    () => ({
      selected: selectedCount,
      onUnselect: clearSelection,
    }),
    [selectedCount, clearSelection]
  )

  return {
    selectedIds,
    selectedIdList,
    excludedIds,
    excludedIdList,
    scope,
    isAllMatching,
    selectedCount,
    matchingCount,
    eligiblePageItems,
    isAllPageSelected,
    canSelectAllMatching,

    selected,
    isAllSelected: isAllPageSelected,
    onSelectRow,
    onSelectAllChange,
    isRowSelectable,
    clearSelection,

    toggleRow,
    selectAllMatching,
    tableProps,
    bulkActionsProps,
  }
}

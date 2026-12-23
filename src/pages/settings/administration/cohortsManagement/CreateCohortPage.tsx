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

import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import Cross18Svg from '@/assets/icons/cross.svg?react'
import SearchIcon from '@/assets/icons/search.svg?react'
import Button from '@/components/Button'
import Input from '@/components/form/Input/Input'
import InfoWarning from '@/components/InfoWarning'
import Table from '@/components/Table'
import { ButtonSize, DECIMAL_PAGINATION_OPTIONS, InfoWarningType } from '@/constants'
import { COHORTS_PATH } from '@/constants/routes'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useVueRouter } from '@/hooks/useVueRouter'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import NavigationGuardPopup, {
  useNavigationGuard,
} from '@/pages/settings/administration/projectsManagement/components/NavigationGuardPopup'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { cohortsStore } from '@/store/cohorts'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { cohortErrorMessage } from '@/utils/cohortErrorMessage'
import { COHORT_ATTRIBUTES, CohortAttribute, CohortFilters } from './cohortAttributes'
import AttributeFilterSelect from './components/AttributeFilterSelect'
import {
  EnrichmentUserRow,
  enrichmentUserColumns,
  toEnrichmentUserRow,
} from './components/enrichmentUserColumns'
import { useCohortSelection } from './hooks/useCohortSelection'
import { useCohortStatusWatch } from './hooks/useCohortStatusWatch'

const SEARCH_DEBOUNCE_MS = 500

const CREATE_PAGE_ATTRIBUTES = COHORT_ATTRIBUTES.filter((attribute) => attribute.onCreatePage)

const columnDefinitions: ColumnDefinition[] = [
  { key: 'select', type: DefinitionTypes.Selection, headClassNames: '!w-[4%]' },
  ...enrichmentUserColumns,
]

const CreateCohortPage: FC = () => {
  const router = useVueRouter()
  const { users, usersTotal, usersLoading: loading, usersError } = useSnapshot(cohortsStore)
  const [name, setName] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<CohortFilters>({})
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(20)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  useCohortStatusWatch()

  const selection = useCohortSelection({ filters, search, total: usersTotal })

  const params = useMemo(() => {
    const query: Record<string, string | number | string[]> = { page, per_page: perPage }
    if (search) query.q = search
    Object.entries(filters).forEach(([key, values]) => {
      if (values.length) query[key] = values
    })
    return query
  }, [filters, page, perPage, search])
  const paramsRef = useRef(params)
  paramsRef.current = params

  // The store clears usersLoading only for the newest load: Select all reads usersTotal as settled
  // once it is false.
  const reload = useCallback(() => cohortsStore.loadEnrichmentUsers(paramsRef.current), [])

  useEffect(() => {
    reload()
  }, [reload, params])

  const applySearch = useCallback(() => {
    setPage(0)
    setSearch(searchInput.trim())
  }, [searchInput])

  useDebouncedApply(searchInput, SEARCH_DEBOUNCE_MS, applySearch)

  const setFilter = (key: CohortAttribute, values: string[]) => {
    setPage(0)
    setFilters((prev) => {
      const next = { ...prev }
      if (values.length) next[key] = values
      else delete next[key]
      return next
    })
  }

  const clearAll = () => {
    setPage(0)
    setFilters({})
  }

  const hasActiveFilters = Object.keys(filters).length > 0

  const rows = useMemo(() => users.map(toEnrichmentUserRow), [users])
  const selectedRows = rows.filter(selection.isSelected)

  // The table reports the new page selection: one changed row is a row tick, more is the header.
  const handleSelectRow = (next: EnrichmentUserRow[]) => {
    const nextEmails = new Set(next.map((row) => row.email))
    const changed = rows.filter((row) => selection.isSelected(row) !== nextEmails.has(row.email))
    if (changed.length === 1) selection.toggle(changed[0])
    else if (changed.length > 1) selection.togglePage(rows)
  }

  const handlePaginationChange = useCallback((nextPage: number, nextPerPage?: number) => {
    setPage(nextPage)
    if (nextPerPage) setPerPage(nextPerPage)
  }, [])

  // N is the total of the shown rows only once the newest load has succeeded and the typed search
  // has been applied: a failed load leaves the rows and total of the previous filters.
  const showSelectAll =
    selection.canSelectAll(rows) && searchInput.trim() === search && !loading && !usersError

  const trimmedName = name.trim()
  const navigationGuard = useNavigationGuard(trimmedName !== '' || selection.count > 0)
  const canCreate = trimmedName !== '' && selection.count > 0 && !creating

  const handleCreate = async () => {
    if (!canCreate) return
    setCreating(true)
    setCreateError(null)
    try {
      await cohortsStore.createCohort({ name: trimmedName, ...selection.buildRequest() })
      navigationGuard.allowNavigation()
      router.push(COHORTS_PATH)
    } catch (error) {
      setCreateError(cohortErrorMessage(error, 'Failed to create cohort'))
      setCreating(false)
    }
  }

  const content = (
    <div className="flex flex-col h-full pt-4 gap-4">
      <div className="w-96 max-sm:w-full">
        <Input
          label="Cohort name"
          placeholder="Enter cohort name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-48 max-sm:w-full">
          <Input
            label="Search"
            placeholder="Search users"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
          />
        </div>
        {CREATE_PAGE_ATTRIBUTES.map(({ key }) => (
          <div key={key} className="w-48 max-sm:w-full">
            <AttributeFilterSelect
              attribute={key}
              value={filters[key] ?? []}
              onChange={(values) => setFilter(key, values)}
            />
          </div>
        ))}
        {hasActiveFilters && (
          <Button onClick={clearAll} variant="tertiary" className="gap-[5px] h-9">
            <Cross18Svg className="w-3.5 h-3.5" /> Clear All
          </Button>
        )}
      </div>
      <div className="flex items-center gap-4 min-h-9">
        <span className="text-text-primary font-semibold">{selection.count} selected</span>
        {showSelectAll && (
          <Button onClick={() => selection.selectAll(rows)} variant="tertiary">
            Select all {usersTotal} users
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => router.push(COHORTS_PATH)} variant="secondary">
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!canCreate} size={ButtonSize.MEDIUM}>
            Create ({selection.count})
          </Button>
        </div>
      </div>
      {createError && <InfoWarning type={InfoWarningType.ERROR} message={createError} />}
      {usersError && (
        <TableLoadErrorBanner title="Failed to load users." detail={usersError} onRetry={reload} />
      )}
      <Table<EnrichmentUserRow>
        items={rows}
        columnDefinitions={columnDefinitions}
        idPath="email"
        loading={loading}
        selected={selectedRows}
        onSelectRow={handleSelectRow}
        pagination={{
          page,
          perPage,
          totalPages: Math.max(Math.ceil(usersTotal / perPage), 1),
          totalCount: usersTotal,
        }}
        showTotalCount
        perPageOptions={DECIMAL_PAGINATION_OPTIONS}
        onPaginationChange={handlePaginationChange}
        emptyState={<p className="text-text-quaternary">No users found</p>}
        tableClassName="table-fixed"
      />
    </div>
  )

  return (
    <>
      <SettingsLayout
        contentTitle="New cohort"
        content={content}
        onBack={() => router.push(COHORTS_PATH)}
      />
      <NavigationGuardPopup
        guard={navigationGuard}
        message="You have not created this cohort yet. Discard it before leaving?"
      />
    </>
  )
}

export default CreateCohortPage

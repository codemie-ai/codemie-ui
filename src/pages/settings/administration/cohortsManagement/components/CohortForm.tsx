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

import { FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import Cross18Svg from '@/assets/icons/cross.svg?react'
import SearchIcon from '@/assets/icons/search.svg?react'
import Button from '@/components/Button'
import Input from '@/components/form/Input/Input'
import InfoWarning from '@/components/InfoWarning'
import Table from '@/components/Table'
import { ButtonSize, DECIMAL_PAGINATION_OPTIONS, InfoWarningType } from '@/constants'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import NavigationGuardPopup, {
  useNavigationGuard,
} from '@/pages/settings/administration/projectsManagement/components/NavigationGuardPopup'
import { Cohort, cohortsStore } from '@/store/cohorts'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { cohortErrorMessage } from '@/utils/cohortErrorMessage'
import { formatExactCount } from '@/utils/helpers'
import { COHORT_ATTRIBUTES, CohortAttribute, CohortFilters } from '../cohortAttributes'
import { SelectionRequest, useCohortSelection } from '../hooks/useCohortSelection'
import AttributeFilterSelect from './AttributeFilterSelect'
import {
  EnrichmentUserRow,
  enrichmentUserColumns,
  toEnrichmentUserRow,
} from './enrichmentUserColumns'

const SEARCH_DEBOUNCE_MS = 500

const FORM_ATTRIBUTES = COHORT_ATTRIBUTES.filter((attribute) => attribute.onCreatePage)

const columnDefinitions: ColumnDefinition[] = [
  { key: 'select', type: DefinitionTypes.Selection, headClassNames: '!w-[4%]' },
  ...enrichmentUserColumns,
]

const changeSummary = (added: number, removed: number): string => {
  const parts: string[] = []
  if (added) parts.push(`${formatExactCount(added)} added`)
  if (removed) parts.push(`${formatExactCount(removed)} removed`)
  return parts.length ? ` (${parts.join(', ')})` : ''
}

interface CohortFormProps {
  /** The cohort to edit, whose members start ticked; without it the form describes a new one. */
  cohort?: Cohort
  submitLabel: (count: number) => string
  /** Shown when a failed submit gives no reason. */
  submitErrorFallback: string
  leaveMessage: string
  submitting: boolean
  onSubmittingChange: (submitting: boolean) => void
  onSubmit: (name: string, selection: SelectionRequest) => Promise<void>
  /** Cancel and a successful submit. */
  onLeave: () => void
}

const CohortForm: FC<CohortFormProps> = ({
  cohort,
  submitLabel,
  submitErrorFallback,
  leaveMessage,
  submitting,
  onSubmittingChange,
  onSubmit,
  onLeave,
}) => {
  const {
    users,
    usersTotal,
    usersInCohortTotal,
    usersLoading: loading,
    usersError,
  } = useSnapshot(cohortsStore)
  const cohortId = cohort?.id
  const initialName = cohort?.name ?? ''
  const [name, setName] = useState(initialName)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<CohortFilters>({})
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(20)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const selection = useCohortSelection({
    filters,
    search,
    total: usersTotal,
    memberCount: cohort?.member_count ?? 0,
    memberTotal: usersInCohortTotal,
  })

  const params = useMemo(() => {
    const query: Record<string, string | number | string[]> = { page, per_page: perPage }
    if (cohortId) query.cohort_id = cohortId
    if (search) query.q = search
    Object.entries(filters).forEach(([key, values]) => {
      if (values.length) query[key] = values
    })
    return query
  }, [cohortId, filters, page, perPage, search])
  const paramsRef = useRef(params)
  paramsRef.current = params

  // The stored rows are ticked for the cohort they were loaded for, so an earlier form's must not show.
  useLayoutEffect(() => {
    Object.assign(cohortsStore, { users: [], usersTotal: 0, usersInCohortTotal: 0 })
  }, [])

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
    if (submitting) return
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
  const hasChanges = trimmedName !== initialName || selection.hasChanges
  const navigationGuard = useNavigationGuard(hasChanges)
  const canSubmit = hasChanges && trimmedName !== '' && selection.count > 0 && !submitting

  const handleSubmit = async () => {
    if (!canSubmit) return
    onSubmittingChange(true)
    setSubmitError(null)
    try {
      await onSubmit(trimmedName, selection.buildRequest())
      // The admin may have left for another page while the request ran.
      if (!mountedRef.current) return
      navigationGuard.allowNavigation()
      onLeave()
    } catch (error) {
      setSubmitError(cohortErrorMessage(error, submitErrorFallback))
      onSubmittingChange(false)
    }
  }

  return (
    <div className="flex flex-col h-full pt-4 gap-4">
      <div className="w-96 max-sm:w-full">
        <Input
          label="Cohort name"
          placeholder="Enter cohort name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={submitting}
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
        {FORM_ATTRIBUTES.map(({ key }) => (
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
        <span className="text-text-primary font-semibold">
          {`${formatExactCount(selection.count)} selected`}
          {cohort && changeSummary(selection.added, selection.removed)}
        </span>
        {cohort && selection.count === 0 && (
          <span className="text-xs text-text-quaternary">A cohort needs at least one member.</span>
        )}
        {showSelectAll && (
          <Button
            onClick={() => selection.selectAll(rows)}
            disabled={submitting}
            variant="tertiary"
          >
            Select all {usersTotal} users
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button onClick={onLeave} disabled={submitting} variant="secondary">
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit} size={ButtonSize.MEDIUM}>
            {submitLabel(selection.count)}
          </Button>
        </div>
      </div>
      {submitError && <InfoWarning type={InfoWarningType.ERROR} message={submitError} />}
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
      <NavigationGuardPopup guard={navigationGuard} message={leaveMessage} />
    </div>
  )
}

export default CohortForm

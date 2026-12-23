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
import { FC, useCallback, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import SearchIcon from '@/assets/icons/search.svg?react'
import UserAvatar from '@/components/Avatar/UserAvatar'
import Input from '@/components/form/Input/Input'
import Table from '@/components/Table'
import { DECIMAL_PAGINATION_OPTIONS } from '@/constants'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import { Cohort, cohortsStore } from '@/store/cohorts'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'

import { EnrichmentUserRow, toEnrichmentUserRow } from './components/enrichmentUserColumns'

const SEARCH_DEBOUNCE_MS = 500

const MEMBER_COLUMNS: ColumnDefinition[] = [
  { label: 'User', key: 'user', type: DefinitionTypes.Custom, headClassNames: 'w-[44%]' },
  { label: 'Country', key: 'country', type: DefinitionTypes.String, headClassNames: 'w-[20%]' },
  { label: 'Job title', key: 'job_title', type: DefinitionTypes.String },
]

const renderUser = (member: EnrichmentUserRow) => (
  <div className="flex items-center gap-3 min-w-0">
    <UserAvatar name={member.name || member.email} size="md" />
    <div className="flex flex-col gap-0.5 min-w-0">
      {member.name && (
        <span className="text-sm font-medium text-text-primary truncate">{member.name}</span>
      )}
      <span className="text-xs text-text-primary truncate">{member.email}</span>
    </div>
  </div>
)

const CUSTOM_COLUMNS = { user: renderUser }

const plural = (count: number) => `${count.toLocaleString()} cohort member${count === 1 ? '' : 's'}`

const memberCountText = (cohort: Cohort, total: number, searching: boolean): string => {
  const count = cohort.member_count ?? total
  return searching && total !== count
    ? `${plural(count)} · ${total.toLocaleString()} match`
    : plural(count)
}

interface CohortMembersSectionProps {
  cohortId: string
  /** Null until it loads, or when its load failed; the members load separately. */
  cohort: Cohort | null
}

const CohortMembersSection: FC<CohortMembersSectionProps> = ({ cohortId, cohort }) => {
  const { members, membersTotal, membersError, membersLoaded } = useSnapshot(cohortsStore)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(50)

  useEffect(() => {
    cohortsStore.membersError = null
  }, [cohortId])

  const params = useMemo(() => {
    const query: Record<string, string | number> = { page, per_page: perPage }
    if (search) query.q = search
    return query
  }, [page, perPage, search])
  const settling = cohort?.status === 'Creating' || cohort?.status === 'Failed'

  const reload = useCallback(async () => {
    if (cohortId) await cohortsStore.loadMembers(cohortId, params)
  }, [cohortId, params])

  useEffect(() => {
    if (!settling) reload()
  }, [reload, settling])

  const applySearch = useCallback(() => {
    setPage(0)
    setSearch(searchInput.trim())
  }, [searchInput])

  useDebouncedApply(searchInput, SEARCH_DEBOUNCE_MS, applySearch)

  const handlePaginationChange = useCallback((nextPage: number, nextPerPage?: number) => {
    setPage(nextPage)
    if (nextPerPage) setPerPage(nextPerPage)
  }, [])

  // The store keeps the last loaded list: reopening the tab shows it at once and refreshes it silently,
  // and only a query it does not answer yet shows the loading state.
  const isSameCohort = membersLoaded?.cohortId === cohortId
  const loading = !(isSameCohort && membersLoaded.query === JSON.stringify(params)) && !membersError
  const total = isSameCohort ? membersTotal : 0
  const rows = useMemo(
    () => (isSameCohort ? members.map(toEnrichmentUserRow) : []),
    [members, isSameCohort]
  )

  if (settling) {
    return (
      <div className="mx-auto my-6 flex max-w-lg flex-col items-center gap-1 text-center text-sm">
        <p className="font-semibold text-text-primary">
          {cohort.status === 'Creating'
            ? 'Members are being resolved'
            : 'Members could not be resolved'}
        </p>
        <p className="text-text-quaternary">
          {cohort.status === 'Creating'
            ? 'The list appears here when the cohort is ready.'
            : cohort.failure_reason ?? 'The cohort failed to be created.'}
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full pt-4 gap-4">
      <div>
        <h2 className="text-sm font-semibold text-text-primary">Cohort members</h2>
        {cohort && (
          <p className="mt-1 text-xs text-text-quaternary">
            {memberCountText(cohort, total, !!search)}
          </p>
        )}
      </div>
      <div className="w-64 max-sm:w-full">
        <Input
          label="Search"
          placeholder="Search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          leftIcon={<SearchIcon className="w-4 h-4 text-text-tertiary" />}
        />
      </div>
      {membersError && (
        <TableLoadErrorBanner
          title="Failed to load members."
          detail={membersError}
          onRetry={reload}
        />
      )}
      <Table<EnrichmentUserRow>
        items={rows}
        columnDefinitions={MEMBER_COLUMNS}
        customRenderColumns={CUSTOM_COLUMNS}
        idPath="email"
        loading={loading}
        pagination={{
          page,
          perPage,
          totalPages: Math.max(Math.ceil(total / perPage), 1),
          totalCount: total,
        }}
        showTotalCount
        perPageOptions={DECIMAL_PAGINATION_OPTIONS}
        onPaginationChange={handlePaginationChange}
        emptyState={
          <p className="text-text-quaternary">
            {search ? 'No members match the search.' : 'No members found'}
          </p>
        }
        tableClassName="table-fixed"
      />
    </div>
  )
}

export default CohortMembersSection

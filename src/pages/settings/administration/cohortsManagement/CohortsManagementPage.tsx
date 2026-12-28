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
import { Link } from 'react-router'
import { useSnapshot } from 'valtio'

import Cross18Svg from '@/assets/icons/cross.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import EditSvg from '@/assets/icons/edit.svg?react'
import LightningSvg from '@/assets/icons/lightning.svg?react'
import PlusFilledSvg from '@/assets/icons/plus-filled.svg?react'
import SearchSvg from '@/assets/icons/search.svg?react'
import UserSvg from '@/assets/icons/user-outline.svg?react'
import ViewSvg from '@/assets/icons/view.svg?react'
import Button from '@/components/Button'
import ConfirmationModal from '@/components/ConfirmationModal'
import Input from '@/components/form/Input/Input'
import MultiSelect from '@/components/form/MultiSelect/MultiSelect'
import InfoWarning from '@/components/InfoWarning'
import NavigationMore, { NavigationItem } from '@/components/NavigationMore/NavigationMore'
import Table from '@/components/Table'
import { ButtonSize, ButtonType, DECIMAL_PAGINATION_OPTIONS, InfoWarningType } from '@/constants'
import { COHORTS_PATH } from '@/constants/routes'
import { useDebouncedApply } from '@/hooks/useDebounceApply'
import { useVueRouter } from '@/hooks/useVueRouter'
import TableLoadErrorBanner from '@/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner'
import ResourceCounterBadge from '@/pages/settings/administration/projectsManagement/ResourceCounterBadge'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { Cohort, cohortsStore } from '@/store/cohorts'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'
import { COHORT_ATTRIBUTES, CohortAttribute } from './cohortAttributes'
import AssignCohortModelsPopup from './components/AssignCohortModelsPopup'
import AttributeFilterSelect from './components/AttributeFilterSelect'
import CohortStatusCell from './components/CohortStatusCell'
import OrphanedAssignmentsNotice from './components/OrphanedAssignmentsNotice'
import { AttributeValue, ModelsSummary } from './components/TooltipValue'
import { useCohortStatusWatch } from './hooks/useCohortStatusWatch'
import { CohortTypeFilter, useCohortsFilters } from './hooks/useCohortsFilters'

const PENDING = 'Pending'
const NOT_AVAILABLE = '-'
const SEARCH_DEBOUNCE_MS = 500

const TYPE_OPTIONS: { label: string; value: CohortTypeFilter }[] = [
  { label: 'Predefined', value: 'predefined' },
  { label: 'Custom', value: 'custom' },
]

const columnDefinitions: ColumnDefinition[] = [
  { key: 'name', label: 'Name', type: DefinitionTypes.Custom, headClassNames: 'w-[16%]' },
  { key: 'status', label: 'Status', type: DefinitionTypes.Custom, headClassNames: 'w-[10%]' },
  { key: 'type', label: 'Type', type: DefinitionTypes.Custom, headClassNames: 'w-[8%]' },
  ...COHORT_ATTRIBUTES.map(({ key, label }) => ({
    key,
    label,
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[10%]',
  })),
  { key: 'member_count', label: 'Members', type: DefinitionTypes.Custom, headClassNames: 'w-24' },
  { key: 'models', label: 'Models', type: DefinitionTypes.Custom, headClassNames: 'w-[14%]' },
  { key: 'actions', label: 'Actions', type: DefinitionTypes.Custom, headClassNames: 'w-[6%]' },
]

const renderAttribute = (cohort: Cohort, attribute: CohortAttribute) => {
  if (cohort.status === 'Creating') return PENDING
  if (cohort.status === 'Failed') return NOT_AVAILABLE
  // The backend sends "Mixed" itself; null means no member has a value.
  const text = cohort.attributes[attribute] || NOT_AVAILABLE
  return <AttributeValue cohort={cohort} attribute={attribute} text={text} />
}

// A predefined cohort has no status: only a Creating or Failed cohort is not settled.
const isSettled = (cohort: Cohort) => cohort.status !== 'Creating' && cohort.status !== 'Failed'

const renderMembers = (cohort: Cohort) => {
  if (cohort.status === 'Creating') return <span className="text-text-quaternary">{PENDING}</span>
  if (cohort.status === 'Failed') return null
  return <ResourceCounterBadge icon={UserSvg} count={cohort.member_count} tooltip="Members" />
}

const renderModels = (cohort: Cohort) => {
  if (!isSettled(cohort)) return NOT_AVAILABLE
  return <ModelsSummary models={cohort.models} />
}

const cohortPath = (cohort: Cohort) => `${COHORTS_PATH}/${encodeURIComponent(cohort.id)}`

interface RowHandlers {
  onOpen: (cohort: Cohort) => void
  onEdit: (cohort: Cohort) => void
  onAssign: (cohort: Cohort) => void
  onDelete: (cohort: Cohort) => void
}

const rowActions = (cohort: Cohort, { onOpen, onEdit, onAssign, onDelete }: RowHandlers) => {
  // View works in every state: Overview explains a Creating or Failed cohort.
  const items: NavigationItem[] = [
    {
      title: 'View',
      icon: <ViewSvg className="w-[18px] h-[18px]" />,
      onClick: () => onOpen(cohort),
    },
  ]
  if (cohort.type === 'custom' && cohort.status !== 'Failed') {
    items.push({
      title: 'Edit Cohort',
      icon: <EditSvg className="w-[18px] h-[18px]" />,
      onClick: () => onEdit(cohort),
      disabled: !isSettled(cohort),
    })
  }
  if (cohort.status !== 'Failed') {
    items.push({
      title: 'Assign models',
      icon: <LightningSvg className="w-[18px] h-[18px]" />,
      onClick: () => onAssign(cohort),
      disabled: !isSettled(cohort),
    })
  }
  if (cohort.type === 'custom') {
    items.push({
      title: 'Delete cohort',
      icon: <DeleteSvg className="w-[18px] h-[18px]" />,
      onClick: () => onDelete(cohort),
    })
  }
  return (
    <div className="flex justify-end">
      <NavigationMore hideOnClickInside items={items} contextId={`cohort-name-${cohort.id}`} />
    </div>
  )
}

const buildCustomRenderColumns = (handlers: RowHandlers) => ({
  name: (cohort: Cohort) => (
    <span id={`cohort-name-${cohort.id}`}>
      {/* A router Link: its href carries the deployment's base path for new-tab opens. */}
      <Link to={cohortPath(cohort)} className="text-left font-bold hover:underline break-all">
        {cohort.name}
      </Link>
    </span>
  ),
  status: (cohort: Cohort) => <CohortStatusCell cohort={cohort} />,
  type: (cohort: Cohort) => (cohort.type === 'custom' ? 'Custom' : 'Predefined'),
  ...Object.fromEntries(
    COHORT_ATTRIBUTES.map(({ key }) => [key, (cohort: Cohort) => renderAttribute(cohort, key)])
  ),
  member_count: renderMembers,
  models: renderModels,
  actions: (cohort: Cohort) => rowActions(cohort, handlers),
})

const CohortsManagementPage: FC = () => {
  const router = useVueRouter()
  const { list, listTotal, listLoading: loading, listError, orphaned } = useSnapshot(cohortsStore)
  const {
    filters,
    setFilter: applyFilter,
    clearAll: clearFilters,
    hasActiveFilters,
  } = useCohortsFilters()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [perPage, setPerPage] = useState(20)
  const [deleting, setDeleting] = useState<Cohort | null>(null)
  const [deleteInFlight, setDeleteInFlight] = useState(false)
  // The modal keeps its message while it closes after deleting is cleared.
  const lastDeletingRef = useRef<Cohort | null>(null)
  if (deleting) lastDeletingRef.current = deleting
  const deleteTarget = deleting ?? lastDeletingRef.current
  const [assignTarget, setAssignTarget] = useState<Cohort | null>(null)

  const params = useMemo(() => {
    const next: Record<string, string | number | string[]> = { page, per_page: perPage }
    Object.entries(filters).forEach(([key, value]) => {
      if (value.length) next[key] = value
    })
    if (query) next.q = query
    return next
  }, [filters, query, page, perPage])
  const paramsRef = useRef(params)
  paramsRef.current = params

  // The store keeps only the newest response and clears listLoading only for it.
  const reload = useCallback(() => cohortsStore.loadCohorts(paramsRef.current), [])

  useCohortStatusWatch(reload)

  useEffect(() => {
    reload()
  }, [reload, params])

  // A changed filter returns the list to the first page.
  const setFilter = useCallback<typeof applyFilter>(
    (key, value) => {
      setPage(0)
      applyFilter(key, value)
    },
    [applyFilter]
  )
  const clearAll = useCallback(() => {
    setPage(0)
    setSearch('')
    setQuery('')
    clearFilters()
  }, [clearFilters])

  const applySearch = useCallback(() => {
    setPage(0)
    setQuery(search.trim())
  }, [search])
  useDebouncedApply(search, SEARCH_DEBOUNCE_MS, applySearch)

  const handleOpen = useCallback((cohort: Cohort) => router.push(cohortPath(cohort)), [router])

  const handleEdit = useCallback(
    (cohort: Cohort) => router.push(`${cohortPath(cohort)}/edit`),
    [router]
  )

  const handleNew = useCallback(() => router.push(`${COHORTS_PATH}/new`), [router])

  const confirmDelete = useCallback(async () => {
    if (!deleting || deleteInFlight) return
    setDeleteInFlight(true)
    try {
      await cohortsStore.deleteCohort(deleting)
      setDeleting(null)
      // Deleting the only row of a later page would leave an empty page past the end.
      if (list.length === 1 && page > 0) setPage(page - 1)
      else await reload()
    } catch {
      // The store reports the failure.
      setDeleting(null)
    } finally {
      setDeleteInFlight(false)
    }
  }, [deleting, deleteInFlight, list.length, page, reload])

  const handlePaginationChange = useCallback((nextPage: number, nextPerPage?: number) => {
    setPage(nextPage)
    if (nextPerPage) setPerPage(nextPerPage)
  }, [])

  const customRenderColumns = useMemo(
    () =>
      buildCustomRenderColumns({
        onOpen: handleOpen,
        onEdit: handleEdit,
        onAssign: setAssignTarget,
        onDelete: setDeleting,
      }),
    [handleOpen, handleEdit]
  )

  const emptyState = (
    <div className="flex flex-col items-center gap-3 py-8">
      <p className="text-text-quaternary">No cohorts found</p>
      <Button onClick={handleNew} size={ButtonSize.MEDIUM}>
        <PlusFilledSvg />
        New cohort
      </Button>
    </div>
  )

  const content = (
    <div className="flex flex-col h-full pt-4">
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-60 max-sm:w-full">
          <Input
            label="Search"
            placeholder="Search by name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<SearchSvg className="w-4 h-4 text-text-tertiary" />}
          />
        </div>
        <div className="w-48 max-sm:w-full">
          <MultiSelect
            label="Type"
            placeholder="All types"
            value={filters.type}
            options={TYPE_OPTIONS}
            onChange={(e) => setFilter('type', (e.value as CohortTypeFilter[] | undefined) ?? [])}
            // A function onFilter turns on the search box; the options are filtered locally.
            onFilter={() => {}}
            filterPlaceholder="Search type"
            showCheckbox
            fullWidth
          />
        </div>
        {COHORT_ATTRIBUTES.map(({ key }) => (
          <div key={key} className="w-48 max-sm:w-full">
            <AttributeFilterSelect
              attribute={key}
              value={filters[key]}
              onChange={(values) => setFilter(key, values)}
            />
          </div>
        ))}
        {(hasActiveFilters || search) && (
          <Button onClick={clearAll} variant="tertiary" className="gap-[5px] h-9">
            <Cross18Svg className="w-3.5 h-3.5" /> Clear All
          </Button>
        )}
      </div>
      {listError && (
        <TableLoadErrorBanner title="Failed to load cohorts." detail={listError} onRetry={reload} />
      )}
      {orphaned.length > 0 && <OrphanedAssignmentsNotice orphaned={orphaned} onCleared={reload} />}
      <Table
        items={[...list]}
        columnDefinitions={columnDefinitions}
        customRenderColumns={customRenderColumns}
        loading={loading}
        pagination={{
          page,
          perPage,
          totalPages: Math.max(Math.ceil(listTotal / perPage), 1),
          totalCount: listTotal,
        }}
        showTotalCount
        perPageOptions={DECIMAL_PAGINATION_OPTIONS}
        onPaginationChange={handlePaginationChange}
        emptyState={emptyState}
        tableClassName="table-fixed"
      />
      {assignTarget && (
        <AssignCohortModelsPopup
          cohort={assignTarget}
          onClose={() => setAssignTarget(null)}
          onSaved={() => {
            setAssignTarget(null)
            reload()
          }}
        />
      )}
      <ConfirmationModal
        visible={!!deleting}
        onCancel={() => setDeleting(null)}
        header="Delete cohort?"
        message={deleteTarget ? `Are you sure you want to delete "${deleteTarget.name}"?` : ''}
        confirmText="Delete"
        confirmDisabled={deleteInFlight}
        confirmButtonType={ButtonType.DELETE}
        confirmButtonIcon={<Cross18Svg className="w-4 mr-px" />}
        onConfirm={confirmDelete}
      >
        <InfoWarning
          type={InfoWarningType.INFO}
          message="This action cannot be undone."
          className="mt-4"
        />
      </ConfirmationModal>
    </div>
  )

  return (
    <SettingsLayout
      contentTitle="Cohorts management"
      content={content}
      rightContent={
        <Button onClick={handleNew} size={ButtonSize.MEDIUM}>
          <PlusFilledSvg />
          New cohort
        </Button>
      }
    />
  )
}

export default CohortsManagementPage

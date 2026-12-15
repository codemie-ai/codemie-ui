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

import { FC, ReactNode, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useSnapshot } from 'valtio'

import ArrowLeftIcon from '@/assets/icons/arrow-left.svg?react'
import CalendarIcon from '@/assets/icons/calendar.svg?react'
import CurrencyIcon from '@/assets/icons/currency.svg?react'
import ProjectManagementIcon from '@/assets/icons/project_management.svg?react'
import UserIcon from '@/assets/icons/user-outline.svg?react'
import ActorSelector from '@/components/ActorSelector/ActorSelector'
import Button from '@/components/Button'
import DatePicker from '@/components/form/DatePicker/DatePicker'
import MultiSelect from '@/components/form/MultiSelect/MultiSelect'
import StatusBadge from '@/components/StatusBadge'
import Table from '@/components/Table'
import { ButtonSize, ButtonType, DECIMAL_PAGINATION_OPTIONS } from '@/constants'
import { createProjectActivityEventsStore } from '@/store/projectActivityEvents'
import {
  ActivityEventListItem,
  ProjectActivityEventsParams,
} from '@/types/entity/projectActivityEvent'
import { ColumnDefinition, DefinitionTypes, SortState } from '@/types/table'
import {
  DATETIME_FORMAT,
  getActionStatus,
  getAdditionalAttributeRows,
  getBudgetCategoryRow,
  getConciseAction,
  getEventChangeRows,
  getEventTargetLabel,
} from '@/utils/activityEventPresentation'
import { formatLabel } from '@/utils/formatLabel'
import { formatDateWithPattern } from '@/utils/helpers'
import { cn } from '@/utils/utils'

interface Props {
  projectInstanceId: string
  /** Changing this value reloads the first page (e.g. after the project is saved). */
  refreshKey?: number | string
}

const columns: ColumnDefinition[] = [
  {
    key: 'created_at',
    label: 'When',
    type: DefinitionTypes.Custom,
    sortable: true,
    headClassNames: 'w-[11%]',
  },
  {
    key: 'actor',
    label: 'Who',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[21%]',
  },
  {
    key: 'category',
    label: 'Area',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[8%]',
  },
  {
    key: 'subject',
    label: 'Subject',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[18%]',
  },
  {
    key: 'action',
    label: 'Action',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[14%]',
  },
  {
    key: 'values',
    label: 'Values',
    type: DefinitionTypes.Custom,
    headClassNames: 'w-[28%]',
  },
]

const renderDateTime = (createdAt: string) => {
  const formatted = formatDateWithPattern(createdAt, DATETIME_FORMAT)
  const [date, time] = formatted.split(', ')
  return (
    <span className="flex flex-col whitespace-nowrap text-text-primary">
      <span>{date}</span>
      {time && <span className="text-text-quaternary">{time}</span>}
    </span>
  )
}

const renderActor = (event: ActivityEventListItem) => {
  const primary = event.actor_name || event.actor_email || 'system'
  const secondary = event.actor_name && event.actor_email ? event.actor_email : null
  return (
    <span className="flex min-w-0 flex-col">
      <span className="min-w-0 break-words text-text-primary">{primary}</span>
      {secondary && <span className="min-w-0 break-words text-text-quaternary">{secondary}</span>}
    </span>
  )
}

const getSubjectIcon = (entityType?: string) => {
  if (entityType?.includes('budget')) return CurrencyIcon
  if (entityType === 'user') return UserIcon
  return ProjectManagementIcon
}

/**
 * The backend sets entity_type=project_budget_group for plain project_budget events too,
 * so for them the type label comes from the event type (as getBudgetCategoryRow does).
 */
const getSubjectTypeLabel = (event: ActivityEventListItem) => {
  if (event.event_type.startsWith('budget.project_budget.')) return formatLabel('project_budget')
  return event.entity_type ? formatLabel(event.entity_type) : null
}

const renderSubject = (event: ActivityEventListItem) => {
  const target = getEventTargetLabel(event)
  if (target === '—') return <span className="text-text-quaternary">—</span>
  const Icon = getSubjectIcon(event.entity_type)
  const typeLabel = getSubjectTypeLabel(event)
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-quaternary" />
      <span className="flex min-w-0 flex-col">
        {typeLabel && <span className="min-w-0 break-words text-text-quaternary">{typeLabel}</span>}
        <span className="min-w-0 break-words text-text-primary">{target}</span>
      </span>
    </span>
  )
}

const valueClass = (available: boolean, kind: 'from' | 'to') => {
  if (!available) return 'text-text-quaternary'
  return kind === 'from' ? 'text-failed-primary' : 'text-success-primary'
}

const formatAuditFieldLabel = (label: string) => label.replaceAll(/\bId\b/g, 'ID')

/** Areas (backend taxonomy categories) that events of each backend domain are filed under. */
const DOMAIN_AREAS: Record<string, string[]> = {
  user_management: ['Account', 'Members'],
  budget_management: ['Budget'],
  project_management: ['Settings', 'Budget'],
  customer_config: ['Settings'],
  marketplace: ['Settings'],
  assistant: ['Settings'],
  hosted_application: ['Settings'],
  internal_integrations: ['Settings'],
}

const getAuditAttributeRows = (event: ActivityEventListItem) => {
  const attributeRows = getAdditionalAttributeRows(event).map((row) => ({
    ...row,
    label: formatAuditFieldLabel(row.label),
  }))
  const area = event.category?.trim()
  const domainAreas = event.domain ? DOMAIN_AREAS[event.domain] : undefined
  const domainRedundant = !!area && !!domainAreas?.includes(area)
  if (event.domain && !domainRedundant) {
    return [{ label: 'Domain', value: formatLabel(event.domain) }, ...attributeRows]
  }
  return attributeRows
}

const renderAction = (event: ActivityEventListItem) => {
  const changeCount = getEventChangeRows(event).length
  const action = getConciseAction(event.event_type, event.label)
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <StatusBadge status={getActionStatus(event.event_type)} text={action} showDot={false} />
      {changeCount > 0 && (
        <span className="text-xs leading-4 text-text-quaternary">
          {changeCount} {changeCount === 1 ? 'change' : 'changes'}
        </span>
      )}
    </span>
  )
}

interface ValuesCellProps {
  event: ActivityEventListItem
}

const ValuesCell: FC<ValuesCellProps> = ({ event }) => {
  const [expanded, setExpanded] = useState(false)
  const changes = getEventChangeRows(event).map((change) => ({
    ...change,
    field: formatAuditFieldLabel(change.field),
  }))
  const additionalRows = getAuditAttributeRows(event)
  const categoryRow = getBudgetCategoryRow(event)
  // The leading Category row is always shown and does not count toward the 3-row limit.
  const leadingRows = categoryRow ? [{ kind: 'attribute' as const, row: categoryRow }] : []
  const rows = [
    ...changes.map((change) => ({ kind: 'change' as const, change })),
    ...additionalRows.map((row) => ({ kind: 'attribute' as const, row })),
  ]
  if (!leadingRows.length && !rows.length) return <span className="text-text-quaternary">—</span>
  const limitedRows = expanded ? rows : rows.slice(0, 3)
  const hiddenCount = rows.length - limitedRows.length
  const visibleRows = [...leadingRows, ...limitedRows]
  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs leading-4">
      {visibleRows.map((item, index) => {
        if (item.kind === 'attribute') {
          return (
            <span key={`${item.row.label}-${index}`} className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium text-text-quaternary">{item.row.label}</span>
              <span className="min-w-0 break-words text-text-primary">{item.row.value}</span>
            </span>
          )
        }
        const { change } = item
        if (change.changedText) {
          return (
            <span
              key={`${change.field}-${index}`}
              className="min-w-0 break-words font-semibold text-text-secondary"
            >
              {change.changedText}
            </span>
          )
        }
        return (
          <span key={`${change.field}-${index}`} className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold text-text-secondary">{change.field}</span>
            <span className="flex min-w-0 flex-wrap items-center gap-1">
              <span
                className={cn(
                  'min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]',
                  valueClass(change.fromAvailable, 'from')
                )}
              >
                <span className="sr-only">previous value: </span>
                {change.from}
              </span>
              <ArrowLeftIcon
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rotate-180 text-text-tertiary"
              />
              <span
                className={cn(
                  'min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]',
                  valueClass(change.toAvailable, 'to')
                )}
              >
                <span className="sr-only">new value: </span>
                {change.to}
              </span>
            </span>
          </span>
        )
      })}
      {(hiddenCount > 0 || expanded) && (
        <Button
          variant={ButtonType.TERTIARY}
          size={ButtonSize.SMALL}
          className="h-5 min-h-0 w-fit px-1 text-xs"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show less' : `+${hiddenCount} more`}
        </Button>
      )}
    </div>
  )
}

const renderValues = (event: ActivityEventListItem) => <ValuesCell event={event} />

const customRenderColumns = {
  created_at: (event: ActivityEventListItem) => renderDateTime(event.created_at),
  actor: renderActor,
  category: (event: ActivityEventListItem) => event.category || '—',
  subject: renderSubject,
  action: renderAction,
  values: renderValues,
}

interface AuditDateFilterProps {
  label: string
  value: string | null
  placeholder: string
  onChange: (value: string | null) => void
}

const AuditDateFilter: FC<AuditDateFilterProps> = ({ label, value, placeholder, onChange }) => (
  <div className="relative w-52 min-w-[11rem]">
    <DatePicker
      label={label}
      value={value}
      onChange={onChange}
      showTime
      hourFormat="24"
      placeholder={placeholder}
      className="pr-9"
    />
    <CalendarIcon
      aria-hidden="true"
      className="pointer-events-none absolute right-2 bottom-2 h-4 w-4 text-text-quaternary"
    />
  </div>
)

// eslint-disable-next-line sonarjs/cognitive-complexity
const ProjectAuditSection: FC<Props> = ({ projectInstanceId, refreshKey }) => {
  const [store] = useState(() => createProjectActivityEventsStore())
  const snapshot = useSnapshot(store)
  const [, forceRerender] = useReducer((tick: number) => tick + 1, 0)
  const [category, setCategory] = useState<string[]>([])
  const [eventType, setEventType] = useState<string[]>([])
  const [actorId, setActorId] = useState('')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [perPage, setPerPage] = useState(50)
  const [page, setPage] = useState(0)
  const [hasLoadedEvents, setHasLoadedEvents] = useState(false)

  const buildParams = useCallback(
    (nextPage: number, limit: number): ProjectActivityEventsParams => ({
      category: category.length ? category : null,
      domain: null,
      event_type: eventType.length ? eventType : null,
      actor_id: actorId || null,
      sort_dir: sortDir,
      from: from || null,
      to: to || null,
      limit,
      offset: nextPage * limit,
    }),
    [category, eventType, actorId, sortDir, from, to]
  )

  const loadLive = useCallback(
    (nextPage = 0, limit = perPage) => {
      store.listEvents(projectInstanceId, buildParams(nextPage, limit)).finally(() => {
        setHasLoadedEvents(true)
        forceRerender()
      })
    },
    [buildParams, perPage, projectInstanceId, store]
  )

  useEffect(() => {
    store.loadMetadata(projectInstanceId).finally(forceRerender)
  }, [projectInstanceId, store, refreshKey])

  useEffect(() => {
    setPage(0)
    loadLive(0, perPage)
  }, [
    category.join(','),
    eventType.join(','),
    actorId,
    sortDir,
    from,
    to,
    loadLive,
    perPage,
    refreshKey,
  ])

  const {
    events,
    pagination,
    metadata: snapshotMetadata,
    loading,
    error,
    metadataError,
    metadataLoading,
  } = snapshot
  const metadata = snapshotMetadata
  const recordingDisabled = metadata?.recording_enabled === false
  const categoryOptions = useMemo(
    () => (metadata?.categories ?? []).map((value) => ({ label: value, value })),
    [metadata?.categories]
  )
  const eventTypeOptions = useMemo(() => {
    const groups = new Map<string, string[]>()
    for (const type of metadata?.event_types ?? []) {
      const label = getConciseAction(type.event_type, type.label)
      groups.set(label, [...(groups.get(label) ?? []), type.event_type])
    }
    return [...groups].map(([label, types]) => ({ label, value: types.join('|') }))
  }, [metadata?.event_types])
  const selectedActions = eventTypeOptions.filter((option) =>
    option.value.split('|').some((type) => eventType.includes(type))
  )
  const changeActions = (values: string[]) =>
    setEventType(values.flatMap((value) => value.split('|')))
  const hasActiveFilters =
    category.length > 0 || eventType.length > 0 || !!actorId || !!from || !!to || sortDir !== 'desc'
  const clearFilters = () => {
    setCategory([])
    setEventType([])
    setActorId('')
    setFrom(null)
    setTo(null)
    setSortDir('desc')
  }
  const retry = () => {
    store.loadMetadata(projectInstanceId).finally(forceRerender)
    loadLive(page, perPage)
  }
  const sort: SortState = { sortKey: 'created_at', sortOrder: sortDir }
  let body: ReactNode
  if (error || metadataError) {
    body = (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border-structural p-4 text-sm text-text-primary">
        <span>{error || metadataError}</span>
        <Button variant={ButtonType.SECONDARY} onClick={retry}>
          Retry
        </Button>
      </div>
    )
  } else if (recordingDisabled) {
    body = (
      <div className="rounded-lg border border-border-structural p-5 text-sm text-text-quaternary">
        Activity recording is disabled for this project.
      </div>
    )
  } else {
    body = (
      <Table
        items={events}
        columnDefinitions={columns}
        customRenderColumns={customRenderColumns}
        loading={loading}
        sort={sort}
        onSort={(key) => {
          if (key === 'created_at') setSortDir((current) => (current === 'desc' ? 'asc' : 'desc'))
        }}
        ariaLabel="Project audit events"
        tableClassName="table-fixed min-w-full"
        emptyState={
          hasLoadedEvents && !loading ? (
            <div className="p-6 text-sm text-text-quaternary">
              {hasActiveFilters
                ? 'No audit events match the selected filters.'
                : 'No audit events have been recorded for this project generation.'}
            </div>
          ) : null
        }
        showTotalCount={hasLoadedEvents && !loading}
        pagination={{
          page: pagination.page,
          totalPages: pagination.totalPages,
          perPage: pagination.perPage,
          totalCount: pagination.totalCount,
        }}
        onPaginationChange={(nextPage, nextPerPage) => {
          const limit = nextPerPage ?? perPage
          if (limit !== perPage) {
            setPerPage(limit)
            return
          }
          setPage(nextPage)
          loadLive(nextPage, limit)
        }}
        perPageOptions={DECIMAL_PAGINATION_OPTIONS}
        alwaysShowPerPage
        paginationVariant="neutral"
        // Bounded-height mode: only the rows scroll, header stays sticky, pager stays below.
        isModalFooter
      />
    )
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 px-0 pt-3 pb-6">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-40 min-w-[9rem]">
          <MultiSelect
            label="Area"
            value={category}
            options={categoryOptions}
            onChange={(event) => setCategory(event.value ?? [])}
            placeholder="Any area"
            showCheckbox
            loading={metadataLoading}
            disabled={metadataLoading}
          />
        </div>
        <div className="w-40 min-w-[9rem]">
          <MultiSelect
            label="Action"
            value={selectedActions.map((option) => option.value)}
            options={eventTypeOptions}
            onChange={(event) => changeActions(event.value ?? [])}
            placeholder="Any action"
            showCheckbox
            panelSize="md"
            loading={metadataLoading}
            disabled={metadataLoading}
          />
        </div>
        <div className="w-44 min-w-[9rem]">
          <ActorSelector
            value={actorId || null}
            onChange={(id) => setActorId(id ?? '')}
            placeholder="Anyone"
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <AuditDateFilter
            label="From"
            value={from}
            onChange={setFrom}
            placeholder="Start date and time"
          />
          <AuditDateFilter label="To" value={to} onChange={setTo} placeholder="End date and time" />
        </div>
        {hasActiveFilters && (
          <Button variant="tertiary" className="h-8 px-3 text-sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
      {body}
    </section>
  )
}

export default ProjectAuditSection

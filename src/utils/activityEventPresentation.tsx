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

import { StatusEnum, StatusType } from '@/components/StatusBadge'
import { formatCurrency } from '@/utils/currency'
import { formatDateWithPattern } from '@/utils/helpers'

// Activity events are exempt from the user's date-format preference.
export const DATETIME_FORMAT = 'MM/dd/yyyy, HH:mm:ss'

/**
 * Structural shape shared by both the project-activity-events store's `ActivityEventListItem`
 * and the older `ActivityEvent` type. Presentation helpers depend only on this shape so they
 * work with either type without either one needing to change.
 */
export interface PresentableActivityEvent {
  event_type: string
  label?: string
  category?: string
  entity_type?: string
  entity_id?: string
  entity_label?: string
  actor_name?: string
  actor_email?: string
  actor_id?: string
  attributes?: Record<string, unknown> | null
  created_at: string
}

const AMOUNT_KEY_HINT = /(^|_)(amount|budget|spend)($|_)/i
const DATE_KEY_HINT = /(_at$|date|timestamp)/i
const ID_KEY_SUFFIX = /_id$/i

function humanizeKey(key: string): string {
  const words = key.replace(/_/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function getEventTargetLabel(event: PresentableActivityEvent): string {
  if (event.entity_label) return event.entity_label
  if (event.entity_type && event.entity_id) return `${event.entity_type} ${event.entity_id}`
  if (event.entity_id) return event.entity_id
  if (event.entity_type) return event.entity_type
  return '—'
}

export function getEventActorLabel(event: PresentableActivityEvent): string {
  if (event.actor_name && event.actor_email) return `${event.actor_name} (${event.actor_email})`
  return event.actor_name || event.actor_email || 'system'
}

function formatDateHintValue(value: string | number): string {
  const dateValue = typeof value === 'number' ? new Date(value).toISOString() : value
  const formatted = formatDateWithPattern(dateValue, DATETIME_FORMAT)
  return formatted === '-' ? String(value) : formatted
}

function formatAttributeValue(key: string, value: unknown): string {
  if (typeof value === 'number' && AMOUNT_KEY_HINT.test(key) && !ID_KEY_SUFFIX.test(key)) {
    return formatCurrency(value)
  }
  if ((typeof value === 'string' || typeof value === 'number') && DATE_KEY_HINT.test(key)) {
    return formatDateHintValue(value)
  }
  if (value === null || value === undefined) return '—'
  if (Array.isArray(value)) {
    return value.length ? value.map((item) => formatAttributeValue(key, item)).join(', ') : '—'
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (!entries.length) return '—'
    return entries
      .map(
        ([nestedKey, nestedValue]) =>
          `${humanizeKey(nestedKey)}: ${formatAttributeValue(nestedKey, nestedValue)}`
      )
      .join(', ')
  }
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return value.toString()
  return '—'
}

/** `updated_fields` is the backend's allow-list of changed field names. */
type UpdatedFields = string[]

/** Attributes that are plumbing, not audit content; hidden from the Audit output only. */
export const SERVICE_ATTRIBUTE_KEYS = ['correlation_id', 'currency']

/** Single source for the Audit Action labels, filter options and badge status. */
const EVENT_TYPE_ACTIONS: Record<string, { label: string; status: StatusType }> = {
  'budget.project_budget.updated': { label: 'Budget updated', status: StatusEnum.InProgress },
  'user.project.role_updated': { label: 'Role updated', status: StatusEnum.InProgress },
  'project.updated': { label: 'Project updated', status: StatusEnum.InProgress },
  'user.login': { label: 'Login', status: StatusEnum.NotStarted },
}

export function getConciseAction(eventType: string, fallback: string): string {
  return EVENT_TYPE_ACTIONS[eventType]?.label ?? fallback
}

/** Suffix fallback for event types without an explicit EVENT_TYPE_ACTIONS entry (UX handoff). */
const ACTION_STATUS_BY_SUFFIX: Array<[RegExp, StatusType]> = [
  [/\.(created|added)$/, StatusEnum.Success],
  [/\.(deleted|removed)$/, StatusEnum.Error],
  [/\.(updated|edited|renamed|role_updated)$/, StatusEnum.InProgress],
]

export function getActionStatus(eventType: string): StatusType {
  const mapped = EVENT_TYPE_ACTIONS[eventType]?.status
  if (mapped) return mapped
  const match = ACTION_STATUS_BY_SUFFIX.find(([pattern]) => pattern.test(eventType))
  return match ? match[1] : StatusEnum.NotStarted
}

const getUpdatedFields = (event: PresentableActivityEvent): UpdatedFields => {
  const raw = event.attributes?.updated_fields
  return Array.isArray(raw) ? raw.filter((field): field is string => typeof field === 'string') : []
}

export interface EventChangeRow {
  field: string
  from: string
  to: string
  fromAvailable: boolean
  toAvailable: boolean
  /** Set when the backend reported only the field name, with no previous/new value recorded. */
  changedText?: string
}

/**
 * Fields the backend currently reports by name only, mapped to the text shown instead of from/to.
 * `eventTypePrefix` limits the text to events of that family; other events keep Unavailable.
 */
const NAME_ONLY_FIELDS: Record<string, { text: string; eventTypePrefix?: string }> = {
  description: { text: 'Description changed' },
  notification_owner_email: { text: 'Notification owner email changed' },
  categories: {
    text: 'Category allocation changed',
    eventTypePrefix: 'budget.project_budget_group.',
  },
}

const hasOwn = (value: Record<string, unknown>, key: string): boolean => Object.hasOwn(value, key)

/**
 * Converts the backend's allow-listed `updated_fields` attributes into aligned audit rows.
 * Missing previous/new keys are intentionally rendered as Unavailable: the backend does not
 * record historical values for every event type (for example, name-only legacy events).
 */
export function getEventChangeRows(event: PresentableActivityEvent): EventChangeRow[] {
  const attributes = event.attributes ?? {}
  const updatedFields = getUpdatedFields(event)
  if (!updatedFields.length) {
    // Some legacy/system events carry no field-level diff. Keep the event header
    // descriptive without inventing a duplicate field row for it.
    return []
  }
  return updatedFields.map((field) => ({
    changedText:
      hasOwn(NAME_ONLY_FIELDS, field) &&
      event.event_type.startsWith(NAME_ONLY_FIELDS[field].eventTypePrefix ?? '') &&
      !hasOwn(attributes, `previous_${field}`) &&
      !hasOwn(attributes, `new_${field}`)
        ? NAME_ONLY_FIELDS[field].text
        : undefined,
    field: humanizeKey(field),
    from: hasOwn(attributes, `previous_${field}`)
      ? formatAttributeValue(field, attributes[`previous_${field}`])
      : 'Unavailable',
    to: hasOwn(attributes, `new_${field}`)
      ? formatAttributeValue(field, attributes[`new_${field}`])
      : 'Unavailable',
    fromAvailable: hasOwn(attributes, `previous_${field}`),
    toAvailable: hasOwn(attributes, `new_${field}`),
  }))
}

/**
 * Temporary workaround: the backend must send `budget_category` for all project_budget events;
 * once it does, remove the entity_label parsing below (keep only the attribute).
 * Group events (`budget.project_budget_group.*`) share entity_type, so match on event_type.
 */
export function getBudgetCategoryRow(
  event: PresentableActivityEvent
): { label: string; value: string } | null {
  if (!event.event_type.startsWith('budget.project_budget.')) return null
  const fromAttributes = event.attributes?.budget_category
  if (typeof fromAttributes === 'string' && fromAttributes.trim()) {
    return { label: 'Category', value: fromAttributes.trim() }
  }
  const label = event.entity_label ?? ''
  const value = label.includes('/') ? label.slice(label.lastIndexOf('/') + 1).trim() : ''
  return value ? { label: 'Category', value } : null
}

/** Attribute rows not already shown as change rows; service keys are excluded. */
export function getAdditionalAttributeRows(
  event: PresentableActivityEvent
): Array<{ label: string; value: string }> {
  const consumed = new Set<string>(['updated_fields', ...SERVICE_ATTRIBUTE_KEYS])
  // Shown as the leading "Category" row instead.
  if (getBudgetCategoryRow(event)) consumed.add('budget_category')
  for (const field of getUpdatedFields(event)) {
    consumed.add(`previous_${field}`)
    consumed.add(`new_${field}`)
  }
  const kept = new Set(Object.keys(event.attributes ?? {}).filter((key) => !consumed.has(key)))
  const rows = Object.entries(event.attributes ?? {})
    .filter(([key]) => kept.has(key))
    .map(([key, value]) => ({ label: humanizeKey(key), value: formatAttributeValue(key, value) }))
  if (event.actor_id) rows.push({ label: 'Actor ID', value: event.actor_id })
  return rows
}

export function getEventAttributeRows(
  event: PresentableActivityEvent
): Array<{ label: string; value: string }> {
  const rows = Object.entries(event.attributes ?? {}).map(([key, value]) => ({
    label: humanizeKey(key),
    value: formatAttributeValue(key, value),
  }))
  if (event.actor_id) rows.push({ label: 'Actor ID', value: event.actor_id })
  return rows
}

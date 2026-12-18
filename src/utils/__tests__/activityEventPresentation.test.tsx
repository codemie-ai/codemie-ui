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

import { describe, it, expect } from 'vitest'

import { StatusEnum } from '@/components/StatusBadge'

import {
  getBudgetCategoryRow,
  getEventTargetLabel,
  getEventActorLabel,
  getEventAttributeRows,
  getEventChangeRows,
  getAdditionalAttributeRows,
  getConciseAction,
  getActionStatus,
  SERVICE_ATTRIBUTE_KEYS,
} from '../activityEventPresentation'

describe('activityEventPresentation', () => {
  it('prefers entity_label, falls back to entity_type/entity_id, then em dash', () => {
    expect(
      getEventTargetLabel({ event_type: 'x', entity_label: 'Budget A', created_at: '2026-01-01' })
    ).toBe('Budget A')
    expect(
      getEventTargetLabel({
        event_type: 'x',
        entity_type: 'budget',
        entity_id: 'b-1',
        created_at: '2026-01-01',
      })
    ).toBe('budget b-1')
    expect(getEventTargetLabel({ event_type: 'x', created_at: '2026-01-01' })).toBe('—')
  })

  it('renders actor_name/actor_email from the event itself, never a lookup, falling back to "system"', () => {
    expect(
      getEventActorLabel({
        event_type: 'x',
        actor_name: 'Jane',
        actor_email: 'jane@x.com',
        created_at: '2026-01-01',
      })
    ).toBe('Jane (jane@x.com)')
    expect(getEventActorLabel({ event_type: 'x', created_at: '2026-01-01' })).toBe('system')
  })

  it('formats currency-shaped attribute keys with formatCurrency and never dumps raw JSON', () => {
    const rows = getEventAttributeRows({
      event_type: 'unknown_future_event',
      attributes: { max_budget: 120.5, changed_at: '2026-01-01T00:00:00Z', note: 'ok' },
      created_at: '2026-01-01',
    })
    expect(rows).toEqual([
      { label: 'Max budget', value: '$120.50' },
      { label: 'Changed at', value: expect.any(String) },
      { label: 'Note', value: 'ok' },
    ])
  })

  it('returns an empty array, not a placeholder, when there are no attributes', () => {
    expect(getEventAttributeRows({ event_type: 'x', created_at: '2026-01-01' })).toEqual([])
  })

  it('falls back to entity_type alone when entity_id/entity_label are absent', () => {
    expect(
      getEventTargetLabel({ event_type: 'x', entity_type: 'budget', created_at: '2026-01-01' })
    ).toBe('budget')
  })

  it('does not format non-monetary keys containing "limit" or "cost" substrings as currency', () => {
    const rows = getEventAttributeRows({
      event_type: 'x',
      attributes: { retry_limit: 3, cost_center_id: 42 },
      created_at: '2026-01-01',
    })
    expect(rows).toEqual([
      { label: 'Retry limit', value: '3' },
      { label: 'Cost center id', value: '42' },
    ])
  })

  it('renders a nested object attribute as readable key/value pairs, never raw JSON', () => {
    const rows = getEventAttributeRows({
      event_type: 'x',
      attributes: { budget_change: { old_limit: 100, new_limit: 200 } },
      created_at: '2026-01-01',
    })
    expect(rows).toEqual([{ label: 'Budget change', value: 'Old limit: 100, New limit: 200' }])
    expect(rows[0].value).not.toMatch(/^\{/)
  })

  it('appends an actor_id row when present and no entity_label', () => {
    const rows = getEventAttributeRows({
      event_type: 'x',
      actor_id: 'user-42',
      created_at: '2026-01-01',
    })
    expect(rows).toEqual([{ label: 'Actor ID', value: 'user-42' }])
  })

  it('does not format an _id-suffixed key as currency even when it contains amount/budget/spend', () => {
    const rows = getEventAttributeRows({
      event_type: 'x',
      attributes: { budget_id: 42 },
      created_at: '2026-01-01',
    })
    expect(rows).toEqual([{ label: 'Budget id', value: '42' }])
  })

  it('falls back to the raw value when a date-hinted key holds an unparseable string', () => {
    const rows = getEventAttributeRows({
      event_type: 'x',
      attributes: { changed_at: 'not-a-date' },
      created_at: '2026-01-01',
    })
    expect(rows).toEqual([{ label: 'Changed at', value: 'not-a-date' }])
  })

  it('formats a numeric epoch value for a date-hinted key instead of printing the raw number', () => {
    const rows = getEventAttributeRows({
      event_type: 'x',
      attributes: { changed_at: 1700000000000 },
      created_at: '2026-01-01',
    })
    expect(rows[0].value).not.toBe('1700000000000')
    expect(rows[0].value).not.toBe('Invalid DateTime')
  })
})

describe('audit change presentation (EPMCDME-17817)', () => {
  const base = { event_type: 'budget.project_budget.updated', created_at: '2026-01-01' }

  describe('getEventChangeRows', () => {
    it('builds one row per updated field from previous_/new_ attributes', () => {
      const rows = getEventChangeRows({
        ...base,
        attributes: {
          updated_fields: ['name', 'description'],
          previous_name: 'A',
          new_name: 'B',
          previous_description: 'x',
          new_description: 'y',
        },
      })
      expect(rows.map((r) => [r.field, r.from, r.to])).toEqual([
        ['Name', 'A', 'B'],
        ['Description', 'x', 'y'],
      ])
    })

    it('renders Unavailable when only one side is recorded', () => {
      const rows = getEventChangeRows({
        ...base,
        attributes: {
          updated_fields: ['name', 'description'],
          new_name: 'B',
          previous_description: 'x',
          correlation_id: 'c-1',
          currency: 'USD',
        },
      })
      expect(rows[0]).toMatchObject({ from: 'Unavailable', to: 'B', fromAvailable: false })
      expect(rows[1]).toMatchObject({ from: 'x', to: 'Unavailable', toAvailable: false })
    })

    it.each([
      ['description', 'budget.project_budget.updated', 'Description changed'],
      ['description', 'project.updated', 'Description changed'],
      ['categories', 'budget.project_budget_group.updated', 'Category allocation changed'],
      ['notification_owner_email', 'budget.updated', 'Notification owner email changed'],
      [
        'notification_owner_email',
        'budget.project_budget_group.updated',
        'Notification owner email changed',
      ],
    ])('gives name-only %s on %s the text "%s"', (field, eventType, text) => {
      const rows = getEventChangeRows({
        ...base,
        event_type: eventType,
        attributes: { updated_fields: [field] },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0].changedText).toBe(text)
    })

    it('keeps Unavailable → Unavailable for categories outside budget groups', () => {
      const rows = getEventChangeRows({
        ...base,
        event_type: 'project.updated',
        attributes: { updated_fields: ['categories'] },
      })
      expect(rows[0]).toMatchObject({ from: 'Unavailable', to: 'Unavailable' })
      expect(rows[0].changedText).toBeUndefined()
    })

    it.each(['description', 'categories', 'notification_owner_email'])(
      'keeps from/to for %s when either value is recorded',
      (field) => {
        const onlyPrev = getEventChangeRows({
          ...base,
          attributes: { updated_fields: [field], [`previous_${field}`]: 'x' },
        })
        const onlyNew = getEventChangeRows({
          ...base,
          attributes: { updated_fields: [field], [`new_${field}`]: 'y' },
        })
        expect(onlyPrev[0]).toMatchObject({ from: 'x', to: 'Unavailable' })
        expect(onlyNew[0]).toMatchObject({ from: 'Unavailable', to: 'y' })
        expect(onlyPrev[0].changedText).toBeUndefined()
        expect(onlyNew[0].changedText).toBeUndefined()
      }
    )

    it('keeps Unavailable → Unavailable for name without values', () => {
      const rows = getEventChangeRows({ ...base, attributes: { updated_fields: ['name'] } })
      expect(rows[0]).toMatchObject({ from: 'Unavailable', to: 'Unavailable' })
      expect(rows[0].changedText).toBeUndefined()
    })

    it('returns [] without updated_fields and never emits service keys', () => {
      expect(
        getEventChangeRows({ ...base, attributes: { correlation_id: 'c', currency: 'USD' } })
      ).toEqual([])
      expect(getEventChangeRows({ ...base })).toEqual([])
      const rows = getEventChangeRows({
        ...base,
        attributes: { updated_fields: ['name'], correlation_id: 'c', currency: 'USD' },
      })
      expect(JSON.stringify(rows)).not.toMatch(/correlation|currency/i)
    })
  })

  describe('getAdditionalAttributeRows', () => {
    const event = {
      ...base,
      attributes: {
        updated_fields: ['name'],
        previous_name: 'A',
        new_name: 'B',
        correlation_id: 'c-1',
        currency: 'USD',
        note: 'hello',
      },
    }

    it('excludes service keys, updated_fields and consumed change keys', () => {
      expect(SERVICE_ATTRIBUTE_KEYS).toEqual(['correlation_id', 'currency'])
      expect(getAdditionalAttributeRows(event)).toEqual([{ label: 'Note', value: 'hello' }])
    })

    it('does not add an Actor ID row (the Who column already shows the actor)', () => {
      const rows = getAdditionalAttributeRows({ ...event, actor_id: 'user-42' })
      expect(rows).toEqual([{ label: 'Note', value: 'hello' }])
    })

    it('leaves getEventAttributeRows unchanged (still returns service keys)', () => {
      const labels = getEventAttributeRows(event).map((r) => r.label)
      expect(labels).toEqual(expect.arrayContaining(['Correlation id', 'Currency']))
    })
  })

  describe('getBudgetCategoryRow', () => {
    it('derives the category from entity_label when attributes lack budget_category', () => {
      expect(
        getBudgetCategoryRow({ ...base, entity_label: 'audit-verify/premium_models' })
      ).toEqual({ label: 'Category', value: 'premium_models' })
    })

    it('prefers attributes.budget_category and drops the duplicate "Budget category" row', () => {
      const event = {
        ...base,
        event_type: 'budget.project_budget.rebalanced',
        entity_label: 'audit-verify/other',
        attributes: { budget_category: 'cli', note: 'n' },
      }
      expect(getBudgetCategoryRow(event)).toEqual({ label: 'Category', value: 'cli' })
      expect(getAdditionalAttributeRows(event)).toEqual([{ label: 'Note', value: 'n' }])
    })

    it('returns null for budget group events', () => {
      expect(
        getBudgetCategoryRow({
          ...base,
          event_type: 'budget.project_budget_group.updated',
          entity_label: 'audit-test-budget',
        })
      ).toBeNull()
      expect(
        getBudgetCategoryRow({
          ...base,
          event_type: 'budget.project_budget_group.updated',
          entity_label: 'a/b',
        })
      ).toBeNull()
    })

    it('trims whitespace around attributes.budget_category', () => {
      expect(getBudgetCategoryRow({ ...base, attributes: { budget_category: ' cli ' } })).toEqual({
        label: 'Category',
        value: 'cli',
      })
    })

    it('returns null when there is no category source', () => {
      expect(getBudgetCategoryRow({ ...base, entity_label: 'audit-verify' })).toBeNull()
      expect(getBudgetCategoryRow({ ...base, attributes: { budget_category: '' } })).toBeNull()
    })
  })

  describe('getConciseAction', () => {
    it('maps known event types and falls back for unknown ones', () => {
      expect(getConciseAction('user.login', 'x')).toBe('Login')
      expect(getConciseAction('something.else', 'Fallback')).toBe('Fallback')
    })
  })

  describe('getActionStatus', () => {
    it.each(['project.created', 'budget.project_budget_group.created'])(
      'colors %s as Success',
      (type) => expect(getActionStatus(type)).toBe(StatusEnum.Success)
    )

    it.each(['project.deleted', 'user.project.removed'])('colors %s as Error', (type) =>
      expect(getActionStatus(type)).toBe(StatusEnum.Error)
    )

    it.each(['project.updated', 'budget.project_budget.updated', 'user.project.role_updated'])(
      'keeps mapped %s as InProgress',
      (type) => expect(getActionStatus(type)).toBe(StatusEnum.InProgress)
    )

    it.each(['user.login', 'user.project.assigned', 'something.unknown'])(
      'leaves %s gray (NotStarted)',
      (type) => expect(getActionStatus(type)).toBe(StatusEnum.NotStarted)
    )
  })
})

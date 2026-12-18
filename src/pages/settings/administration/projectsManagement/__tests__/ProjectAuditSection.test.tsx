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

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import api from '@/utils/api'

import ProjectAuditSection from '../ProjectAuditSection'

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }))

vi.mock('@/components/ActorSelector/ActorSelector', () => ({
  default: ({ onChange }: { onChange: (id: string | null) => void }) => (
    <button type="button" onClick={() => onChange('actor-1')}>
      pick-actor
    </button>
  ),
}))

vi.mock('@/components/form/DatePicker/DatePicker', () => ({
  default: ({ label, onChange }: { label: string; onChange: (v: string | null) => void }) => (
    <button type="button" onClick={() => onChange('2026-01-02T03:04:00.000Z')}>
      pick-{label}
    </button>
  ),
}))

vi.mock('@/components/form/MultiSelect/MultiSelect', () => ({
  default: ({
    label,
    options,
    onChange,
  }: {
    label: string
    options: Array<{ label: string; value: string }>
    onChange: (e: { value: string[] }) => void
  }) => (
    <div>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange({ value: [option.value] })}
        >
          {label}:{option.label}
        </button>
      ))}
    </div>
  ),
}))

const apiGet = api.get as unknown as ReturnType<typeof vi.fn>

const metadata = {
  recording_enabled: true,
  domains: [],
  categories: ['Budget', 'brand-new-area'],
  event_types: [
    { event_type: 'budget.project_budget.updated', label: 'Budget', category: 'Budget' },
    { event_type: 'mystery.thing_happened', label: 'Mystery thing', category: 'brand-new-area' },
  ],
}

const makeEvent = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  domain: 'budget_management',
  event_type: 'budget.project_budget.updated',
  label: 'Budget updated',
  category: 'Budget',
  entity_type: 'project',
  entity_label: `Subject ${id}`,
  actor_name: 'Ann',
  actor_email: 'ann@example.com',
  created_at: '2026-01-01T10:00:00Z',
  attributes: {},
  ...overrides,
})

const page = (events: unknown[], total = events.length, pages = 1, pageNo = 0, per = 50) => ({
  data: events,
  recording_enabled: true,
  pagination: { page: pageNo, per_page: per, total, pages },
})

const response = (body: unknown) => Promise.resolve({ json: async () => body })

interface Deferred {
  resolve: (body: unknown) => void
  reject: (e: Error) => void
  promise: Promise<unknown>
}
const deferred = (): Deferred => {
  let resolve!: Deferred['resolve']
  let reject!: Deferred['reject']
  const promise = new Promise((res, rej) => {
    resolve = (body) => res({ json: async () => body })
    reject = rej
  })
  return { resolve, reject, promise }
}

let eventsHandler: (params: Record<string, unknown>) => Promise<unknown>
let metadataHandler: () => Promise<unknown>

const eventCalls = () =>
  apiGet.mock.calls.filter(([url]) => !String(url).endsWith('/metadata')) as Array<
    [string, { params: Record<string, unknown> }]
  >
const lastParams = () => eventCalls().at(-1)![1].params

const renderSection = () => render(<ProjectAuditSection projectInstanceId="inst-1" />)

describe('ProjectAuditSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    eventsHandler = () => response(page([makeEvent('e1')]))
    metadataHandler = () => response(metadata)
    apiGet.mockImplementation((url: string, options: { params: Record<string, unknown> }) =>
      String(url).endsWith('/metadata') ? metadataHandler() : eventsHandler(options.params)
    )
  })

  describe('states', () => {
    it('shows loading while the first request is pending', async () => {
      const d = deferred()
      eventsHandler = () => d.promise
      renderSection()
      await waitFor(() => expect(eventCalls()).toHaveLength(1))
      expect(screen.queryByText('Subject e1')).not.toBeInTheDocument()
      await act(async () => d.resolve(page([makeEvent('e1')])))
      expect(await screen.findByText('Subject e1')).toBeInTheDocument()
    })

    it('shows neither the empty state nor "of 0 items" on the very first render', () => {
      eventsHandler = () => deferred().promise
      renderSection()
      expect(screen.queryByText(/No audit events/)).not.toBeInTheDocument()
      expect(screen.queryByText(/of 0 items/)).not.toBeInTheDocument()
    })

    it('shows the error with Retry that reloads', async () => {
      eventsHandler = () => Promise.reject(new Error('boom'))
      renderSection()
      expect(await screen.findByText('boom')).toBeInTheDocument()
      eventsHandler = () => response(page([makeEvent('e1')]))
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(await screen.findByText('Subject e1')).toBeInTheDocument()
    })

    it('shows the recording-disabled message', async () => {
      metadataHandler = () => response({ ...metadata, recording_enabled: false })
      renderSection()
      expect(
        await screen.findByText('Activity recording is disabled for this project.')
      ).toBeInTheDocument()
    })

    it('shows the unfiltered empty state without Clear filters', async () => {
      eventsHandler = () => response(page([], 0, 0))
      renderSection()
      expect(
        await screen.findByText('No audit events have been recorded for this project generation.')
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    })

    it('shows the filtered empty state and Clear filters resets the filters', async () => {
      eventsHandler = () => response(page([], 0, 0))
      renderSection()
      await screen.findByText('pick-actor')
      fireEvent.click(screen.getByText('pick-actor'))
      expect(await screen.findByText('No audit events match the selected filters.')).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
      await waitFor(() => expect(lastParams().actor_id).toBeUndefined())
      expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    })
  })

  describe('refresh', () => {
    it('re-requests the first page with the same sort when refreshKey changes', async () => {
      const { rerender } = render(<ProjectAuditSection projectInstanceId="inst-1" refreshKey={0} />)
      await screen.findByText('Subject e1')
      const before = eventCalls().length
      rerender(<ProjectAuditSection projectInstanceId="inst-1" refreshKey={1} />)
      await waitFor(() => expect(eventCalls()).toHaveLength(before + 1))
      expect(lastParams()).toMatchObject({ offset: '0', sort_dir: 'desc' })
    })

    it('reloads the metadata when refreshKey changes', async () => {
      const metadataCalls = () =>
        apiGet.mock.calls.filter(([url]) => String(url).endsWith('/metadata')).length
      const { rerender } = render(<ProjectAuditSection projectInstanceId="inst-1" refreshKey={0} />)
      await screen.findByText('Subject e1')
      const before = metadataCalls()
      rerender(<ProjectAuditSection projectInstanceId="inst-1" refreshKey={1} />)
      await waitFor(() => expect(metadataCalls()).toBe(before + 1))
    })

    it('does not re-request when rerendered with the same refreshKey', async () => {
      const { rerender } = render(<ProjectAuditSection projectInstanceId="inst-1" refreshKey={1} />)
      await screen.findByText('Subject e1')
      const before = eventCalls().length
      rerender(<ProjectAuditSection projectInstanceId="inst-1" refreshKey={1} />)
      await act(async () => {})
      expect(eventCalls()).toHaveLength(before)
    })
  })

  describe('rows', () => {
    it('renders six columns, one row per event, the change count and Unavailable', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              attributes: { updated_fields: ['name'], new_name: 'B' },
            }),
            makeEvent('e2'),
          ])
        )
      renderSection()
      await screen.findByText('Subject e1')
      const headers = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())
      expect(headers).toEqual(['When', 'Who', 'Area', 'Subject', 'Action', 'Values'])
      expect(screen.getAllByRole('row')).toHaveLength(3)
      expect(screen.getByText('1 change')).toBeInTheDocument()
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
    })

    it('renders "Description changed" once, without arrow or Unavailable, when values are not recorded', async () => {
      eventsHandler = () =>
        response(page([makeEvent('e1', { attributes: { updated_fields: ['description'] } })]))
      renderSection()
      expect(await screen.findByText('Description changed')).toBeInTheDocument()
      expect(screen.queryByText('Unavailable')).not.toBeInTheDocument()
      expect(screen.getByText('1 change')).toBeInTheDocument()
    })

    it('does not show the Actor ID in Values while Who shows the actor name and email', async () => {
      eventsHandler = () =>
        response(page([makeEvent('e1', { actor_id: 'user-42', attributes: { note: 'hello' } })]))
      renderSection()
      expect(await screen.findByText('hello')).toBeInTheDocument()
      expect(screen.getByText('Ann')).toBeInTheDocument()
      expect(screen.getByText('ann@example.com')).toBeInTheDocument()
      expect(screen.queryByText('Actor ID')).not.toBeInTheDocument()
      expect(screen.queryByText('user-42')).not.toBeInTheDocument()
    })

    it('keeps the from → to line for description when a value is recorded', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              attributes: { updated_fields: ['description'], previous_description: 'old' },
            }),
          ])
        )
      renderSection()
      expect(await screen.findByText('old')).toBeInTheDocument()
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
      expect(screen.queryByText('Description changed')).not.toBeInTheDocument()
    })

    it('shows Unavailable → Unavailable for name and "Notification owner email changed" for the email without values', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              attributes: { updated_fields: ['name', 'notification_owner_email'] },
            }),
          ])
        )
      renderSection()
      await screen.findByText('Subject e1')
      expect(screen.getAllByText('Unavailable')).toHaveLength(2)
      expect(screen.getByText('Notification owner email changed')).toBeInTheDocument()
      expect(screen.queryByText('Name changed')).not.toBeInTheDocument()
    })

    it('renders "Category allocation changed" for categories without values and keeps the change count', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              event_type: 'budget.project_budget_group.updated',
              attributes: { updated_fields: ['categories', 'description', 'name'] },
            }),
          ])
        )
      renderSection()
      expect(await screen.findByText('Category allocation changed')).toBeInTheDocument()
      expect(screen.getByText('Description changed')).toBeInTheDocument()
      expect(screen.getAllByText('Unavailable')).toHaveLength(2)
      expect(screen.getByText('3 changes')).toBeInTheDocument()
    })

    it('keeps the from → to line for categories when a value is recorded', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              attributes: { updated_fields: ['categories'], new_categories: 'a, b' },
            }),
          ])
        )
      renderSection()
      expect(await screen.findByText('a, b')).toBeInTheDocument()
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
      expect(screen.queryByText('Category allocation changed')).not.toBeInTheDocument()
    })

    it('collapses values behind "+N more" and expands to "Show less"', async () => {
      const attributes = {
        updated_fields: ['a', 'b', 'c', 'd', 'e'],
        previous_a: '1',
        new_a: '2',
      }
      eventsHandler = () => response(page([makeEvent('e1', { attributes })]))
      renderSection()
      fireEvent.click(await screen.findByRole('button', { name: '+2 more' }))
      expect(screen.getByRole('button', { name: 'Show less' })).toBeInTheDocument()
      expect(screen.getByText('E')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
      expect(screen.getByRole('button', { name: '+2 more' })).toBeInTheDocument()
    })

    it('shows Category first, above Domain and field changes', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              domain: 'user_management',
              entity_label: 'audit-verify/premium_models',
              attributes: { updated_fields: ['name'], previous_name: 'A', new_name: 'B' },
            }),
          ])
        )
      renderSection()
      await screen.findByText('premium_models')
      const text = screen.getAllByRole('row')[1].textContent ?? ''
      expect(text.indexOf('Category')).toBeGreaterThan(-1)
      expect(text.indexOf('Category')).toBeLessThan(text.indexOf('Domain'))
      expect(text.indexOf('Category')).toBeLessThan(text.indexOf('Name'))
    })

    it('labels the Subject of project_budget events by event type, not the group entity type', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', { entity_type: 'project_budget_group', entity_label: 'Plain budget' }),
            makeEvent('e2', {
              event_type: 'budget.project_budget_group.updated',
              entity_type: 'project_budget_group',
              entity_label: 'Group budget',
            }),
          ])
        )
      renderSection()
      await screen.findByText('Plain budget')
      expect(screen.getAllByText('Project Budget')).toHaveLength(1)
      expect(screen.getAllByText('Project Budget Group')).toHaveLength(1)
    })

    it('hides Domain when it matches the Area and shows it otherwise', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', { domain: 'budget_management', category: 'Budget' }),
            makeEvent('e2', { domain: 'user_management', category: 'Budget' }),
          ])
        )
      renderSection()
      await screen.findByText('Subject e1')
      const [, same, different] = screen.getAllByRole('row')
      expect(within(same).queryByText('Domain')).not.toBeInTheDocument()
      expect(within(different).getByText('Domain')).toBeInTheDocument()
    })

    it('shows Category once for rebalanced events with attributes.budget_category', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              event_type: 'budget.project_budget.rebalanced',
              attributes: { budget_category: 'cli' },
            }),
          ])
        )
      renderSection()
      await screen.findByText('cli')
      expect(screen.getByText('Category')).toBeInTheDocument()
      expect(screen.queryByText('Budget category')).not.toBeInTheDocument()
    })

    it('does not show Category for group events', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              event_type: 'budget.project_budget_group.updated',
              entity_label: 'audit-test-budget',
              attributes: { updated_fields: ['name'], new_name: 'B' },
            }),
          ])
        )
      renderSection()
      await screen.findByText('audit-test-budget')
      expect(screen.queryByText('Category')).not.toBeInTheDocument()
    })

    it('does not count the Category row in the 3-row limit', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              entity_label: 'p/premium_models',
              attributes: { updated_fields: ['a', 'b', 'c'] },
            }),
          ])
        )
      renderSection()
      expect(await screen.findByText('premium_models')).toBeInTheDocument()
      expect(screen.getByText('C')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /more/ })).not.toBeInTheDocument()
    })

    it('exposes aria-expanded on the "+N more" / "Show less" button', async () => {
      eventsHandler = () =>
        response(page([makeEvent('e1', { attributes: { updated_fields: ['a', 'b', 'c', 'd'] } })]))
      renderSection()
      const button = await screen.findByRole('button', { name: '+1 more' })
      expect(button).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(button)
      expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
        'aria-expanded',
        'true'
      )
    })

    it('labels previous and new values for screen readers', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              attributes: { updated_fields: ['name'], previous_name: 'A', new_name: 'B' },
            }),
          ])
        )
      renderSection()
      expect(await screen.findByText('previous value:')).toHaveClass('sr-only')
      expect(screen.getByText('new value:')).toHaveClass('sr-only')
    })

    it('keeps Unavailable → Unavailable for categories on non-group events', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('e1', {
              event_type: 'project.updated',
              attributes: { updated_fields: ['categories'] },
            }),
          ])
        )
      renderSection()
      await screen.findByText('Subject e1')
      expect(screen.getAllByText('Unavailable')).toHaveLength(2)
      expect(screen.queryByText('Category allocation changed')).not.toBeInTheDocument()
    })

    it('renders unknown event types and categories as rows', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('x1', {
              event_type: 'mystery.thing_happened',
              label: 'Mystery thing',
              category: 'brand-new-area',
            }),
          ])
        )
      renderSection()
      expect(await screen.findByText('Subject x1')).toBeInTheDocument()
      expect(screen.getByText('brand-new-area')).toBeInTheDocument()
      expect(screen.getByText('Mystery thing')).toBeInTheDocument()
    })
  })

  describe('request params', () => {
    it('first request is newest-first with offset 0 and default limit', async () => {
      renderSection()
      await screen.findByText('Subject e1')
      expect(eventCalls()).toHaveLength(1)
      expect(lastParams()).toMatchObject({ sort_dir: 'desc', offset: '0', limit: '50' })
    })

    it('renders rows in the order returned (newest first)', async () => {
      eventsHandler = () =>
        response(
          page([
            makeEvent('new', { created_at: '2026-03-01T10:00:00Z' }),
            makeEvent('old', { created_at: '2026-01-01T10:00:00Z' }),
          ])
        )
      renderSection()
      await screen.findByText('Subject new')
      const rows = screen.getAllByRole('row').slice(1)
      expect(within(rows[0]).getByText('Subject new')).toBeInTheDocument()
      expect(within(rows[1]).getByText('Subject old')).toBeInTheDocument()
    })

    it.each([
      ['Area', 'Area:Budget', 'category', ['Budget']],
      ['Action', 'Action:Budget updated', 'event_type', ['budget.project_budget.updated']],
      ['Who', 'pick-actor', 'actor_id', 'actor-1'],
      ['From', 'pick-From', 'from', '2026-01-02T03:04:00.000Z'],
      ['To', 'pick-To', 'to', '2026-01-02T03:04:00.000Z'],
    ])('%s filter sends %s param and resets offset', async (_n, control, param, expected) => {
      renderSection()
      await screen.findByText('Subject e1')
      await screen.findByText(/Area:Budget/)
      fireEvent.click(screen.getByText(control))
      await waitFor(() => expect(lastParams()[param]).toEqual(expected))
      expect(lastParams().offset).toBe('0')
    })

    it('toggles sort_dir from the When header and resets to desc on clear', async () => {
      renderSection()
      await screen.findByText('Subject e1')
      fireEvent.click(within(screen.getAllByRole('columnheader')[0]).getByRole('button'))
      await waitFor(() => expect(lastParams().sort_dir).toBe('asc'))
      fireEvent.click(within(screen.getAllByRole('columnheader')[0]).getByRole('button'))
      await waitFor(() => expect(lastParams().sort_dir).toBe('desc'))
    })

    it('shows Clear filters after only the sort order changed', async () => {
      renderSection()
      await screen.findByText('Subject e1')
      expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
      fireEvent.click(within(screen.getAllByRole('columnheader')[0]).getByRole('button'))
      expect(await screen.findByRole('button', { name: 'Clear filters' })).toBeInTheDocument()
    })

    it('Clear filters also resets sort_dir to desc and offset to 0', async () => {
      renderSection()
      await screen.findByText('Subject e1')
      fireEvent.click(within(screen.getAllByRole('columnheader')[0]).getByRole('button'))
      await waitFor(() => expect(lastParams().sort_dir).toBe('asc'))
      fireEvent.click(screen.getByText('pick-actor'))
      fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))
      await waitFor(() => expect(lastParams().actor_id).toBeUndefined())
      expect(lastParams()).toMatchObject({ sort_dir: 'desc', offset: '0' })
    })

    it('a filter change after paging resets offset to 0 and keeps the limit', async () => {
      eventsHandler = (params) =>
        response(page([makeEvent('e1')], 120, 3, Number(params.offset) / Number(params.limit)))
      renderSection()
      await screen.findByText('Subject e1')
      fireEvent.click(screen.getByText('2'))
      await waitFor(() => expect(lastParams().offset).toBe('50'))
      await screen.findByText(/Area:Budget/)
      fireEvent.click(screen.getByText('pick-actor'))
      await waitFor(() => expect(lastParams()).toMatchObject({ actor_id: 'actor-1', offset: '0' }))
    })
  })

  describe('pagination', () => {
    it('shows "of N items", pages with offset and changes per page with limit', async () => {
      eventsHandler = (params) =>
        response(page([makeEvent('e1')], 120, 3, Number(params.offset) / Number(params.limit)))
      renderSection()
      expect(await screen.findByText('of 120 items')).toBeInTheDocument()
      fireEvent.click(screen.getByText('3'))
      await waitFor(() => expect(lastParams()).toMatchObject({ offset: '100', limit: '50' }))
      fireEvent.click(document.querySelector('#per-page') as HTMLElement)
      fireEvent.click(await screen.findByLabelText('20 items'))
      await waitFor(() => expect(lastParams()).toMatchObject({ limit: '20', offset: '0' }))
    })
  })

  describe('action badge', () => {
    it.each([
      ['budget.project_budget.updated', 'in-progress'],
      ['user.project.role_updated', 'in-progress'],
      ['user.login', 'not-started'],
      ['thing.created', 'success'],
      ['thing.deleted', 'failed'],
    ])('colours %s from the map, then the suffix fallback', async (eventType, tone) => {
      eventsHandler = () =>
        response(page([makeEvent('e1', { event_type: eventType, label: 'Lbl' })]))
      renderSection()
      await screen.findByText('Subject e1')
      const badge = screen.getAllByRole('status').find((el) => el.getAttribute('aria-label'))!
      expect(badge.className).toContain(`bg-${tone}-`)
    })
  })

  describe('pagination loading and per-page', () => {
    it('hides the total count while the first request is pending', async () => {
      const d = deferred()
      eventsHandler = () => d.promise
      renderSection()
      await waitFor(() => expect(eventCalls()).toHaveLength(1))
      expect(screen.queryByText(/of 0 items/)).not.toBeInTheDocument()
      await act(async () => d.resolve(page([makeEvent('e1')], 120, 3)))
      expect(await screen.findByText('of 120 items')).toBeInTheDocument()
    })

    it('sends exactly one request when the page size changes', async () => {
      eventsHandler = () => response(page([makeEvent('e1')], 120, 3))
      renderSection()
      await screen.findByText('of 120 items')
      const before = eventCalls().length
      fireEvent.click(document.querySelector('#per-page') as HTMLElement)
      fireEvent.click(await screen.findByLabelText('20 items'))
      await waitFor(() => expect(lastParams()).toMatchObject({ limit: '20', offset: '0' }))
      await new Promise((resolve) => {
        setTimeout(resolve, 50)
      })
      expect(eventCalls().length - before).toBe(1)
    })
  })

  describe('out-of-order responses', () => {
    it('does not let an older, slower response overwrite a newer one', async () => {
      const initial = deferred()
      const first = deferred()
      const second = deferred()
      const queue = [initial, first, second]
      eventsHandler = () => queue.shift()!.promise
      renderSection()
      await waitFor(() => expect(eventCalls()).toHaveLength(1))
      await act(async () => initial.resolve(page([makeEvent('init')])))
      await screen.findByText('Subject init')
      await screen.findByText(/Area:Budget/)

      fireEvent.click(screen.getByText('pick-actor'))
      await waitFor(() => expect(eventCalls()).toHaveLength(2))
      fireEvent.click(screen.getByText('pick-From'))
      await waitFor(() => expect(eventCalls()).toHaveLength(3))

      await act(async () => second.resolve(page([makeEvent('newer')])))
      await screen.findByText('Subject newer')
      await act(async () => first.resolve(page([makeEvent('older')])))
      expect(screen.getByText('Subject newer')).toBeInTheDocument()
      expect(screen.queryByText('Subject older')).not.toBeInTheDocument()
    })
  })
})

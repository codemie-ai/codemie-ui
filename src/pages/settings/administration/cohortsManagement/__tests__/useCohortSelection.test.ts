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

import { EnrichmentUser } from '@/store/cohorts'

import { CohortFilters } from '../cohortAttributes'
import { useCohortSelection } from '../hooks/useCohortSelection'

const user = (email: string, attrs: Partial<EnrichmentUser> = {}): EnrichmentUser => ({
  email,
  first_name: null,
  last_name: null,
  country: null,
  job_title: null,
  primary_skill: null,
  job_title_group: null,
  ...attrs,
})

const ua = user('a@x.com', { country: 'UA', primary_skill: 'Java' })
const pl = user('p@x.com', { country: 'PL', primary_skill: 'Java' })
const de = user('d@x.com', { country: 'DE', primary_skill: 'Go' })

type Props = {
  filters: CohortFilters
  search: string
  total: number
  memberCount?: number
  memberTotal?: number
}

const setup = (initial: Props) =>
  renderHook((props: Props) => useCohortSelection(props), { initialProps: initial })

type Hook = ReturnType<typeof setup>['result']

// As on the page: Select all is offered only on a fully ticked page, so tick it first.
const selectAllFrom = (result: Hook, rows: EnrichmentUser[]) => {
  if (!rows.every(result.current.isSelected)) act(() => result.current.togglePage(rows))
  act(() => result.current.selectAll(rows))
}

describe('useCohortSelection', () => {
  describe('canSelectAll', () => {
    it('is false until every row of the page is ticked', () => {
      const { result } = setup({ filters: { country: ['UA', 'PL'] }, search: '', total: 50 })
      expect(result.current.canSelectAll([ua, pl])).toBe(false)
      act(() => result.current.toggle(ua))
      expect(result.current.canSelectAll([ua, pl])).toBe(false)
      act(() => result.current.toggle(pl))
      expect(result.current.canSelectAll([ua, pl])).toBe(true)
    })

    it('is false on an empty page or when the page holds every matching user', () => {
      const { result } = setup({ filters: {}, search: '', total: 2 })
      expect(result.current.canSelectAll([])).toBe(false)
      act(() => result.current.togglePage([ua, pl]))
      expect(result.current.canSelectAll([ua, pl])).toBe(false)
    })

    it('is offered only when the create request can name the group: a filter and no search', () => {
      const noFilter = setup({ filters: {}, search: '', total: 50 })
      act(() => noFilter.result.current.togglePage([ua, pl]))
      expect(noFilter.result.current.canSelectAll([ua, pl])).toBe(false)

      const searched = setup({ filters: { country: ['UA', 'PL'] }, search: 'x.com', total: 9 })
      act(() => searched.result.current.togglePage([ua, pl]))
      expect(searched.result.current.canSelectAll([ua, pl])).toBe(false)

      const notSent = setup({ filters: { job_title_group: ['Eng'] }, search: '', total: 9 })
      act(() => notSent.result.current.togglePage([ua, pl]))
      expect(notSent.result.current.canSelectAll([ua, pl])).toBe(false)

      const filtered = setup({ filters: { country: ['UA', 'PL'] }, search: '', total: 9 })
      act(() => filtered.result.current.togglePage([ua, pl]))
      expect(filtered.result.current.canSelectAll([ua, pl])).toBe(true)
    })

    it('is false once select all is on', () => {
      const { result } = setup({ filters: { country: ['UA', 'PL'] }, search: '', total: 50 })
      selectAllFrom(result, [ua, pl])
      expect(result.current.isAllSelected).toBe(true)
      expect(result.current.canSelectAll([ua, pl])).toBe(false)
    })

    it('selectAll does nothing where it is not offered: no filter, or a search', () => {
      const noFilter = setup({ filters: {}, search: '', total: 50 })
      selectAllFrom(noFilter.result, [ua, pl])
      expect(noFilter.result.current.isAllSelected).toBe(false)
      expect(noFilter.result.current.count).toBe(2)

      const searched = setup({ filters: { country: ['UA', 'PL'] }, search: 'a', total: 50 })
      selectAllFrom(searched.result, [ua, pl])
      expect(searched.result.current.isAllSelected).toBe(false)
      expect(searched.result.current.buildRequest().filters).toEqual({})
    })
  })

  describe('manual selection', () => {
    it('toggles rows and counts hand-ticked users', () => {
      const { result } = setup({ filters: {}, search: '', total: 3 })
      act(() => result.current.toggle(ua))
      act(() => result.current.toggle(de))
      expect(result.current.count).toBe(2)
      expect(result.current.isSelected(ua)).toBe(true)
      act(() => result.current.toggle(ua))
      expect(result.current.count).toBe(1)
      expect(result.current.isSelected(ua)).toBe(false)
    })

    it('togglePage ticks the current page only, then unticks it when all are ticked', () => {
      const { result } = setup({ filters: {}, search: '', total: 3 })
      act(() => result.current.toggle(de))
      act(() => result.current.togglePage([ua, pl]))
      expect(result.current.count).toBe(3)
      act(() => result.current.togglePage([ua, pl]))
      expect(result.current.count).toBe(1)
      expect(result.current.isSelected(de)).toBe(true)
    })

    it('togglePage ticks every row of a partially ticked page', () => {
      const { result } = setup({ filters: {}, search: '', total: 3 })
      act(() => result.current.toggle(ua))
      act(() => result.current.togglePage([ua, pl]))
      expect(result.current.count).toBe(2)
      expect(result.current.isSelected(pl)).toBe(true)
    })
  })

  describe('select all', () => {
    const filters: CohortFilters = { country: ['UA', 'PL'], primary_skill: ['Java'] }

    it('counts N and selects users matching OR within an attribute and AND across', () => {
      const { result } = setup({ filters, search: '', total: 40 })
      selectAllFrom(result, [ua, pl])
      expect(result.current.isAllSelected).toBe(true)
      expect(result.current.count).toBe(40)
      expect(result.current.isSelected(ua)).toBe(true)
      expect(result.current.isSelected(pl)).toBe(true)
      expect(
        result.current.isSelected(user('x@x.com', { country: 'UA', primary_skill: 'Go' }))
      ).toBe(false)
      expect(result.current.isSelected(de)).toBe(false)
    })

    it('adds hand-ticked users outside the filters to N', () => {
      const { result } = setup({ filters, search: '', total: 40 })
      act(() => result.current.toggle(de))
      selectAllFrom(result, [ua, pl])
      expect(result.current.count).toBe(41)
    })

    it('counts a hand-ticked user matching the filters once, and its untick lowers the count by one', () => {
      const { result } = setup({ filters, search: '', total: 40 })
      act(() => result.current.toggle(ua))
      selectAllFrom(result, [ua, pl])
      expect(result.current.count).toBe(40)
      act(() => result.current.toggle(ua))
      expect(result.current.count).toBe(39)
      expect(result.current.isSelected(ua)).toBe(false)
      const request = result.current.buildRequest()
      expect(request.exceptions).toEqual(['a@x.com'])
      expect(request.chosen_ids).not.toContain('a@x.com')
    })

    it('unticking a matching row adds an exception; re-ticking removes it', () => {
      const { result } = setup({ filters, search: '', total: 40 })
      selectAllFrom(result, [ua, pl])
      act(() => result.current.toggle(pl))
      expect(result.current.count).toBe(39)
      expect(result.current.buildRequest().exceptions).toEqual(['p@x.com'])
      act(() => result.current.toggle(pl))
      expect(result.current.count).toBe(40)
      expect(result.current.buildRequest().exceptions).toEqual([])
    })

    it('unticking a non-matching row removes it from chosen', () => {
      const { result } = setup({ filters, search: '', total: 40 })
      act(() => result.current.toggle(de))
      selectAllFrom(result, [ua, pl])
      act(() => result.current.toggle(de))
      expect(result.current.count).toBe(40)
      expect(result.current.buildRequest()).toEqual({ filters, exceptions: [], chosen_ids: [] })
    })

    it('keeps N from the moment of select all', () => {
      const { result, rerender } = setup({ filters, search: '', total: 40 })
      selectAllFrom(result, [ua, pl])
      rerender({ filters, search: '', total: 12 })
      expect(result.current.count).toBe(40)
    })

    it('search typed after select all clears it and keeps hand-ticked users', () => {
      const { result, rerender } = setup({ filters, search: '', total: 40 })
      act(() => result.current.toggle(de))
      act(() => result.current.toggle(ua))
      selectAllFrom(result, [ua, pl])
      act(() => result.current.toggle(pl))
      rerender({ filters, search: 'a', total: 3 })
      expect(result.current.isAllSelected).toBe(false)
      // Not under a search: the create request cannot carry it.
      expect(result.current.canSelectAll([de, ua])).toBe(false)
      expect(result.current.count).toBe(2)
      expect(result.current.isSelected(de)).toBe(true)
      expect(result.current.isSelected(ua)).toBe(true)
      expect(result.current.isSelected(pl)).toBe(false)
      expect(result.current.buildRequest()).toEqual({
        filters: {},
        exceptions: [],
        chosen_ids: ['d@x.com', 'a@x.com'],
      })
    })

    it('a filter change clears select all and keeps hand-ticked users', () => {
      const { result, rerender } = setup({ filters, search: '', total: 40 })
      act(() => result.current.toggle(de))
      selectAllFrom(result, [ua, pl])
      rerender({ filters: { country: ['UA'] }, search: '', total: 20 })
      expect(result.current.isAllSelected).toBe(false)
      // The hand-ticked user and the ticked page stay; users selected only by select all go.
      expect(result.current.count).toBe(3)
      expect(result.current.isSelected(de)).toBe(true)
      expect(
        result.current.isSelected(user('y@x.com', { country: 'UA', primary_skill: 'Java' }))
      ).toBe(false)
    })

    it('a new but equal filters object does not clear select all', () => {
      const { result, rerender } = setup({ filters, search: '', total: 40 })
      selectAllFrom(result, [ua, pl])
      rerender({
        filters: { primary_skill: ['Java'], country: ['PL', 'UA'], job_title: [] },
        search: '',
        total: 40,
      })
      expect(result.current.isAllSelected).toBe(true)
      expect(result.current.count).toBe(40)
    })

    it('togglePage unticks a fully selected page under select all', () => {
      const { result } = setup({ filters, search: '', total: 40 })
      selectAllFrom(result, [ua, pl])
      act(() => result.current.togglePage([ua, pl]))
      expect(result.current.count).toBe(38)
      expect(result.current.buildRequest().exceptions).toEqual(['a@x.com', 'p@x.com'])
    })
  })

  describe('buildRequest', () => {
    it('sends empty filters and chosen ids without select all', () => {
      const { result } = setup({ filters: { country: ['UA'] }, search: '', total: 40 })
      act(() => result.current.toggle(de))
      expect(result.current.buildRequest()).toEqual({
        filters: {},
        exceptions: [],
        chosen_ids: ['d@x.com'],
      })
    })

    it('leaves users already inside the select-all scope out of chosen_ids', () => {
      const { result } = setup({ filters: { country: ['UA'] }, search: '', total: 40 })
      act(() => result.current.toggle(ua))
      act(() => result.current.toggle(de))
      selectAllFrom(result, [ua])
      expect(result.current.count).toBe(41)
      expect(result.current.buildRequest()).toEqual({
        filters: { country: ['UA'] },
        exceptions: [],
        chosen_ids: ['d@x.com'],
      })
    })

    it('sends only the scope filters, exceptions and chosen ids, never a user list', () => {
      const { result } = setup({
        filters: { country: ['UA'], job_title: [], job_title_group: ['Eng'] },
        search: '',
        total: 40,
      })
      act(() => result.current.toggle(de))
      selectAllFrom(result, [ua])
      expect(result.current.buildRequest()).toEqual({
        filters: { country: ['UA'] },
        exceptions: [],
        chosen_ids: ['d@x.com'],
      })
    })
  })

  describe('starting from the members of a cohort', () => {
    const memberUa = user('mu@x.com', { country: 'UA', in_cohort: true })
    const memberPl = user('mp@x.com', { country: 'PL', in_cohort: true })
    const memberDe = user('md@x.com', { country: 'DE', in_cohort: true })
    const noFilter = { filters: {}, search: '', total: 200, memberCount: 50, memberTotal: 50 }
    const filters: CohortFilters = { country: ['UA', 'PL'] }
    const filtered = { filters, search: '', total: 40, memberCount: 50, memberTotal: 12 }
    const noChange = { filters: {}, exceptions: [], chosen_ids: [] }

    it('counts and ticks the members, with nothing changed', () => {
      const { result } = setup(noFilter)
      expect(result.current.count).toBe(50)
      expect(result.current.isSelected(memberUa)).toBe(true)
      expect(result.current.isSelected(ua)).toBe(false)
      expect(result.current.hasChanges).toBe(false)
      expect(result.current.buildRequest()).toEqual(noChange)
    })

    it('unticking a member removes them, and ticking them again leaves no change', () => {
      const { result } = setup(noFilter)
      act(() => result.current.toggle(memberUa))
      expect(result.current.count).toBe(49)
      expect(result.current.isSelected(memberUa)).toBe(false)
      expect(result.current).toMatchObject({ added: 0, removed: 1, hasChanges: true })
      expect(result.current.buildRequest()).toEqual({ ...noChange, exceptions: ['mu@x.com'] })

      act(() => result.current.toggle(memberUa))
      expect(result.current.count).toBe(50)
      expect(result.current.hasChanges).toBe(false)
      expect(result.current.buildRequest()).toEqual(noChange)
    })

    it('ticking another user adds them, and unticking them again leaves no change', () => {
      const { result } = setup(noFilter)
      act(() => result.current.toggle(de))
      expect(result.current).toMatchObject({ count: 51, added: 1, removed: 0, hasChanges: true })
      expect(result.current.buildRequest()).toEqual({ ...noChange, chosen_ids: ['d@x.com'] })

      act(() => result.current.toggle(de))
      expect(result.current).toMatchObject({ count: 50, hasChanges: false })
      expect(result.current.buildRequest()).toEqual(noChange)
    })

    it('unticking the page removes every member on it', () => {
      const { result } = setup(noFilter)
      act(() => result.current.togglePage([memberUa, memberPl]))
      expect(result.current).toMatchObject({ count: 48, removed: 2 })
      expect(result.current.buildRequest().exceptions).toEqual(['mu@x.com', 'mp@x.com'])
    })

    it('keeps an unticked member unticked when the search or filter changes', () => {
      const { result, rerender } = setup(noFilter)
      act(() => result.current.toggle(memberUa))
      rerender({ ...noFilter, search: 'mu', total: 1, memberTotal: 1 })
      expect(result.current.isSelected(memberUa)).toBe(false)
      rerender(filtered)
      expect(result.current.isSelected(memberUa)).toBe(false)
      expect(result.current.count).toBe(49)
    })

    it('select all adds only the matching users who are not members yet', () => {
      const { result } = setup(filtered)
      act(() => result.current.toggle(ua))
      act(() => result.current.selectAll([memberUa, memberPl]))
      expect(result.current).toMatchObject({ count: 78, added: 28, removed: 0 })
      expect(result.current.buildRequest()).toEqual({ filters, exceptions: [], chosen_ids: [] })
    })

    it('select all restores unticked members it matches and keeps the others unticked', () => {
      const { result } = setup(filtered)
      act(() => result.current.toggle(memberUa))
      act(() => result.current.toggle(memberDe))
      act(() => result.current.selectAll([memberPl]))
      expect(result.current.isSelected(memberUa)).toBe(true)
      expect(result.current.isSelected(memberDe)).toBe(false)
      expect(result.current).toMatchObject({ count: 77, added: 28, removed: 1 })
      expect(result.current.buildRequest().exceptions).toEqual(['md@x.com'])
    })

    it('a filter change drops the added group and keeps the unticked members', () => {
      const { result, rerender } = setup(filtered)
      act(() => result.current.selectAll([memberUa, memberPl]))
      act(() => result.current.toggle(memberUa))
      act(() => result.current.toggle(pl))
      expect(result.current).toMatchObject({ count: 76, added: 27, removed: 1 })
      expect(result.current.buildRequest().exceptions).toEqual(['mu@x.com', 'p@x.com'])

      rerender({ ...filtered, filters: { country: ['DE'] }, total: 9, memberTotal: 3 })
      expect(result.current).toMatchObject({ count: 49, added: 0, removed: 1 })
      expect(result.current.buildRequest()).toEqual({ ...noChange, exceptions: ['mu@x.com'] })
    })

    it.each([
      ['another filter', { filters: { country: ['DE'] } }],
      ['no filter', { filters: {} }],
      ['a search', { search: 'mu' }],
    ])(
      'brings back an untick that select all cleared when the group is dropped by %s',
      (_, change) => {
        const { result, rerender } = setup(filtered)
        act(() => result.current.toggle(memberUa))
        act(() => result.current.selectAll([memberPl]))
        expect(result.current.isSelected(memberUa)).toBe(true)

        rerender({ ...filtered, ...change })
        expect(result.current.isSelected(memberUa)).toBe(false)
        expect(result.current).toMatchObject({ count: 49, added: 0, removed: 1 })
        expect(result.current.buildRequest()).toEqual({ ...noChange, exceptions: ['mu@x.com'] })
      }
    )

    it('keeps a member ticked by hand under select all after the group is dropped', () => {
      const { result, rerender } = setup(filtered)
      act(() => result.current.toggle(memberUa))
      act(() => result.current.selectAll([memberPl]))
      act(() => result.current.toggle(memberUa))
      act(() => result.current.toggle(memberUa))

      rerender({ ...filtered, filters: {} })
      expect(result.current.isSelected(memberUa)).toBe(true)
      expect(result.current).toMatchObject({ count: 50, hasChanges: false })
    })

    it('offers select all only while a matching user is not selected yet', () => {
      const allMembers = setup({ ...filtered, memberTotal: 40 })
      expect(allMembers.result.current.canSelectAll([memberUa, memberPl])).toBe(false)
      act(() => allMembers.result.current.toggle(memberUa))
      expect(allMembers.result.current.canSelectAll([memberPl])).toBe(true)

      const oneMissing = setup({ ...filtered, memberTotal: 39 })
      expect(oneMissing.result.current.canSelectAll([memberUa, memberPl])).toBe(true)
      act(() => oneMissing.result.current.toggle(ua))
      expect(oneMissing.result.current.canSelectAll([memberUa, memberPl])).toBe(false)
    })
  })
})

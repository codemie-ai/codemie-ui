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

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { categoriesStore } from '@/store/categories'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { mockAPI } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import { getFilters, setFilters } from '@/utils/filters'

const ROUTE = '/settings/administration/categories'

const adminUser = {
  user_id: 'admin-1',
  id: 'admin-1',
  email: 'admin@test.com',
  name: 'Admin User',
  username: 'admin',
  is_admin: true,
  is_maintainer: true,
  user_type: 'INTERNAL',
  applications: [],
  projects: [],
}

const counts = (overrides: Record<string, number | undefined> = {}) => ({
  projectAssistantCount: 0,
  marketplaceAssistantCount: 0,
  projectWorkflowCount: 0,
  marketplaceWorkflowCount: 0,
  projectHostedAppCount: 0,
  marketplaceHostedAppCount: 0,
  projectSkillCount: 0,
  marketplaceSkillCount: 0,
  ...overrides,
})

const category = (
  id: string,
  name: string,
  overrides: Record<string, number | undefined> = {}
) => ({
  id,
  name,
  description: '',
  ...counts(overrides),
})

const mockCategories = (categories: unknown[]) => {
  mockAPI('GET', 'v1/user', adminUser)
  mockAPI('GET', 'v1/assistants/categories/list', {
    categories,
    page: 0,
    per_page: 10,
    total: categories.length,
  })
}

const rowFor = async (name: string): Promise<HTMLElement> => {
  const nameCell = await screen.findByText(name)
  return nameCell.closest('tr') as HTMLElement
}

// Columns: Name, Description, Usage, Actions. The empty description also renders "-",
// so assertions about the usage text must be scoped to this cell.
const usageCell = (row: HTMLElement): HTMLElement => row.querySelectorAll('td')[2] as HTMLElement

const tooltipTargets = (row: HTMLElement, content: string) =>
  Array.from(row.querySelectorAll<HTMLElement>(`[data-tooltip-content="${content}"]`))

// The hosted counts link to the hosted catalog only when the user can view it.
const setHostedViewable = (viewable: boolean) => {
  hostedApplicationsStore.reset()
  mockAPI('GET', 'v1/config', [
    { id: 'features:hostedApplications', settings: { enabled: viewable } },
  ])
  mockAPI('GET', 'v1/hosted-applications/capabilities', { create: false, view: true, limits: {} })
}

describe('CategoriesManagementPage usage column (EPMCDME-18040)', () => {
  beforeEach(() => {
    mockRouterState.push.mockClear()
    setHostedViewable(true)
  })

  it('shows project and marketplace counts for assistants, workflows, hosted apps and skills (AC1)', async () => {
    mockCategories([
      category('c1', 'Mixed Category', {
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
        projectWorkflowCount: 3,
        marketplaceWorkflowCount: 4,
        projectHostedAppCount: 5,
        marketplaceHostedAppCount: 6,
        projectSkillCount: 7,
        marketplaceSkillCount: 8,
      }),
    ])
    renderPage(ROUTE)

    const row = await rowFor('Mixed Category')

    const expected: Array<[string, string]> = [
      ['Project assistants', '1'],
      ['Marketplace assistants', '2'],
      ['Project workflows', '3'],
      ['Marketplace workflows', '4'],
      ['Project hosted apps', '5'],
      ['Marketplace hosted apps', '6'],
      ['Project skills', '7'],
      ['Marketplace skills', '8'],
    ]
    expected.forEach(([label, value]) => {
      const [target] = tooltipTargets(row, label)
      expect(target, label).toBeDefined()
      expect(target).toHaveTextContent(value)
    })
  })

  it('heads the column "Usage" and names what is counted on each count (AC2)', async () => {
    mockCategories([category('c1', 'Any Category', { projectWorkflowCount: 1 })])
    renderPage(ROUTE)

    await screen.findByText('Any Category')

    expect(screen.getByRole('columnheader', { name: 'Usage' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Assignments' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Open 1 project workflows in Any Category' })
    ).toBeInTheDocument()
  })

  it('opens the assistants list from the assistant counts (AC4)', async () => {
    mockCategories([
      category('c1', 'Assistant Category', {
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
      }),
    ])
    renderPage(ROUTE)
    const row = await rowFor('Assistant Category')

    fireEvent.click(tooltipTargets(row, 'Project assistants')[0])
    expect(mockRouterState.push).toHaveBeenLastCalledWith({ name: 'assistants-project' })

    fireEvent.click(tooltipTargets(row, 'Marketplace assistants')[0])
    expect(mockRouterState.push).toHaveBeenLastCalledWith({ name: 'assistants-marketplace' })
  })

  it.each([
    ['Project assistants', { name: 'assistants-project' }],
    ['Marketplace assistants', { name: 'assistants-marketplace' }],
    ['Project workflows', { name: 'workflows-all' }],
    ['Marketplace workflows', { name: 'workflows-marketplace' }],
    [
      'Project hosted apps',
      { name: 'hosted-applications-project', query: { category: 'c1', is_global: 'false' } },
    ],
    [
      'Marketplace hosted apps',
      { name: 'hosted-applications-marketplace', query: { category: 'c1' } },
    ],
    ['Project skills', { name: 'skills-project' }],
    ['Marketplace skills', { name: 'skills-marketplace' }],
  ])('opens the list from the %s count', async (label, route) => {
    mockCategories([
      category('c1', 'Drill Category', {
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
        projectWorkflowCount: 3,
        marketplaceWorkflowCount: 4,
        projectHostedAppCount: 5,
        marketplaceHostedAppCount: 6,
        projectSkillCount: 7,
        marketplaceSkillCount: 8,
      }),
    ])
    renderPage(ROUTE)
    const row = await rowFor('Drill Category')

    const [target] = tooltipTargets(row, label)
    expect(target.closest('button'), label).not.toBeNull()
    fireEvent.click(target)

    expect(mockRouterState.push).toHaveBeenLastCalledWith(route)
  })

  it('has eight buttons in the usage cell and saves the category for workflows', async () => {
    mockCategories([category('c1', 'Eight Category', { projectWorkflowCount: 3 })])
    renderPage(ROUTE)
    const row = await rowFor('Eight Category')

    expect(within(usageCell(row)).getAllByRole('button')).toHaveLength(8)

    fireEvent.click(tooltipTargets(row, 'Project workflows')[0])
    expect(getFilters('workflows.all')).toMatchObject({ categories: ['c1'] })
    fireEvent.click(tooltipTargets(row, 'Marketplace workflows')[0])
    expect(getFilters('workflows.marketplace')).toMatchObject({
      categories: ['c1'],
    })
  })

  it('names each count button by what it opens, with its count and category', async () => {
    mockCategories([
      category('c1', 'Named Category', {
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
        projectWorkflowCount: 3,
        marketplaceWorkflowCount: 4,
        projectHostedAppCount: 5,
        marketplaceHostedAppCount: 6,
        projectSkillCount: 7,
        marketplaceSkillCount: 8,
      }),
    ])
    renderPage(ROUTE)
    const row = await rowFor('Named Category')

    const labels = within(usageCell(row))
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
    expect(labels).toEqual([
      'Open 1 project assistants in Named Category',
      'Open 3 project workflows in Named Category',
      'Open 5 project hosted apps in Named Category',
      'Open 7 project skills in Named Category',
      'Open 2 marketplace assistants in Named Category',
      'Open 4 marketplace workflows in Named Category',
      'Open 6 marketplace hosted apps in Named Category',
      'Open 8 marketplace skills in Named Category',
    ])
    expect(
      within(usageCell(row)).getByRole('button', {
        name: 'Open 3 project workflows in Named Category',
      })
    ).toBeInTheDocument()
  })

  it('still navigates from a count of 0', async () => {
    mockCategories([category('c1', 'Zero Category', { projectAssistantCount: 1 })])
    renderPage(ROUTE)
    const row = await rowFor('Zero Category')

    fireEvent.click(tooltipTargets(row, 'Marketplace workflows')[0])
    expect(mockRouterState.push).toHaveBeenLastCalledWith({ name: 'workflows-marketplace' })
    fireEvent.click(tooltipTargets(row, 'Project hosted apps')[0])
    expect(mockRouterState.push).toHaveBeenLastCalledWith({
      name: 'hosted-applications-project',
      query: { category: 'c1', is_global: 'false' },
    })
  })

  it('shows the hosted counts as plain values when the hosted catalog is not viewable', async () => {
    setHostedViewable(false)
    mockCategories([
      category('c1', 'No Hosted Category', {
        projectWorkflowCount: 1,
        projectHostedAppCount: 2,
        marketplaceHostedAppCount: 3,
      }),
    ])
    renderPage(ROUTE)
    const row = await rowFor('No Hosted Category')

    expect(within(usageCell(row)).getAllByRole('button')).toHaveLength(6)
    const [projectHosted] = tooltipTargets(row, 'Project hosted apps')
    const [marketplaceHosted] = tooltipTargets(row, 'Marketplace hosted apps')
    expect(projectHosted.closest('button')).toBeNull()
    expect(projectHosted).toHaveTextContent('2')
    expect(projectHosted).toHaveAttribute(
      'aria-label',
      '2 project hosted apps in No Hosted Category'
    )
    expect(marketplaceHosted.closest('button')).toBeNull()

    fireEvent.click(projectHosted)
    expect(mockRouterState.push).not.toHaveBeenCalled()
  })

  it('shows "-" for a category nothing uses (AC5)', async () => {
    mockCategories([category('c1', 'Unused Category')])
    renderPage(ROUTE)

    const row = await rowFor('Unused Category')

    expect(within(usageCell(row)).getByText('-')).toBeInTheDocument()
    expect(within(usageCell(row)).queryByText('Usage unavailable')).not.toBeInTheDocument()
  })

  it('says usage is unavailable when the counts are missing (AC6)', async () => {
    mockCategories([
      {
        id: 'c1',
        name: 'Legacy Category',
        description: '',
        projectAssistantCount: 1,
        marketplaceAssistantCount: 1,
        projectWorkflowCount: 0,
        marketplaceWorkflowCount: 0,
        projectHostedAppCount: 0,
        marketplaceHostedAppCount: 0,
      },
    ])
    renderPage(ROUTE)

    const row = await rowFor('Legacy Category')

    expect(within(usageCell(row)).getByText('Usage unavailable')).toBeInTheDocument()
    expect(within(usageCell(row)).queryByText('-')).not.toBeInTheDocument()
  })
})

const IN_USE_TOOLTIP =
  'This category is in use by assistants, workflows, hosted apps or skills and cannot be deleted. Remove it from all of them first.'
const UNAVAILABLE_TOOLTIP = 'Cannot delete category: usage data unavailable'

const openActions = async (name: string) => {
  const row = await rowFor(name)
  const cells = row.querySelectorAll('td')
  fireEvent.click(within(cells[cells.length - 1] as HTMLElement).getByRole('button'))
  return screen.findByRole('menuitem', { name: 'Delete' })
}

describe('CategoriesManagementPage delete gating (EPMCDME-18040)', () => {
  it.each([
    ['workflow-only', { projectWorkflowCount: 2 }],
    ['hosted-app-only', { marketplaceHostedAppCount: 1 }],
    ['project-skill-only', { projectSkillCount: 2 }],
    ['marketplace-skill-only', { marketplaceSkillCount: 1 }],
  ])('disables Delete for a %s category and says it is in use (AC3)', async (_label, usage) => {
    mockCategories([category('c1', 'Busy Category', usage)])
    renderPage(ROUTE)

    const deleteItem = await openActions('Busy Category')

    expect(deleteItem).toBeDisabled()
    expect(deleteItem).toHaveAttribute('data-tooltip-content', IN_USE_TOOLTIP)
  })

  it('enables Delete for an unused category and shows the plain confirmation (AC5)', async () => {
    mockCategories([category('c1', 'Free Category')])
    renderPage(ROUTE)

    const deleteItem = await openActions('Free Category')

    expect(deleteItem).toBeEnabled()
    fireEvent.click(deleteItem)

    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(
        'This action cannot be undone. The category will be permanently removed.'
      )
    ).toBeInTheDocument()
    expect(within(dialog).queryByText(/in use by assistants/)).not.toBeInTheDocument()
  })

  it('keeps Delete disabled when the counts are missing (AC6)', async () => {
    mockCategories([
      { id: 'c1', name: 'Unknown Category', description: '', projectAssistantCount: 0 },
    ])
    renderPage(ROUTE)

    const deleteItem = await openActions('Unknown Category')

    expect(deleteItem).toBeDisabled()
    expect(deleteItem).toHaveAttribute('data-tooltip-content', UNAVAILABLE_TOOLTIP)
  })

  it('keeps Delete disabled for an assistant-only category (AC3)', async () => {
    mockCategories([category('c1', 'Assistant Only', { projectAssistantCount: 3 })])
    renderPage(ROUTE)

    const deleteItem = await openActions('Assistant Only')

    expect(deleteItem).toBeDisabled()
    expect(deleteItem).toHaveAttribute('data-tooltip-content', IN_USE_TOOLTIP)
  })
})

describe('CategoriesManagementPage edit flow (EPMCDME-18040)', () => {
  it('replaces the row with the update response, including the new counts', async () => {
    mockCategories([category('c1', 'Old Name')])
    mockAPI(
      'PUT',
      'v1/assistants/categories/c1',
      category('c1', 'New Name', { projectWorkflowCount: 4, marketplaceHostedAppCount: 2 })
    )
    renderPage(ROUTE)

    const row = await rowFor('Old Name')
    const cells = row.querySelectorAll('td')
    fireEvent.click(within(cells[cells.length - 1] as HTMLElement).getByRole('button'))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: 'New Name' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    const updatedRow = await rowFor('New Name')
    const [workflows] = tooltipTargets(updatedRow, 'Project workflows')
    const [hostedApps] = tooltipTargets(updatedRow, 'Marketplace hosted apps')
    expect(workflows).toHaveTextContent('4')
    expect(hostedApps).toHaveTextContent('2')
  })

  it('shows the alert banner, no rows and no Delete control when a reload fails after rows were shown (AC6)', async () => {
    Object.assign(categoriesStore, {
      categories: [],
      error: null,
      loadError: null,
      loading: false,
    })
    mockCategories([category('c1', 'Loaded Category')])
    renderPage(ROUTE)
    await rowFor('Loaded Category')

    mockAPI('GET', 'v1/assistants/categories/list', { message: 'Bad gateway' }, 502)
    await act(async () => {
      await categoriesStore.indexCategories(0, 10).catch(() => undefined)
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Usage unavailable: categories could not be loaded/
    )
    expect(screen.queryByText('Loaded Category')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('row', { name: /Loaded Category/ })).toHaveLength(0)
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('keeps Delete disabled for a category created while the list is failing', async () => {
    Object.assign(categoriesStore, {
      categories: [],
      error: null,
      loadError: null,
      loading: false,
    })
    mockAPI('GET', 'v1/user', adminUser)
    mockAPI('GET', 'v1/assistants/categories/list', { message: 'Bad gateway' }, 502)
    mockAPI('POST', 'v1/assistants/categories', category('c9', 'Fresh Category'))
    renderPage(ROUTE)
    await screen.findByRole('alert')

    await act(async () => {
      await categoriesStore.createCategory({ name: 'Fresh Category', description: '' } as never)
    })

    const deleteItem = await openActions('Fresh Category')
    expect(deleteItem).toBeDisabled()
    expect(deleteItem).toHaveAttribute('data-tooltip-content', UNAVAILABLE_TOOLTIP)
  })

  it('disables the open Delete confirmation when a reload fails', async () => {
    Object.assign(categoriesStore, {
      categories: [],
      error: null,
      loadError: null,
      loading: false,
    })
    mockCategories([category('c1', 'Doomed Category')])
    renderPage(ROUTE)

    fireEvent.click(await openActions('Doomed Category'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: /Delete/ })).toBeEnabled()

    mockAPI('GET', 'v1/assistants/categories/list', { message: 'Bad gateway' }, 502)
    await act(async () => {
      await categoriesStore.indexCategories(0, 10).catch(() => undefined)
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('CategoriesManagementPage skill counters (EPMCDME-19225)', () => {
  beforeEach(() => {
    mockRouterState.push.mockClear()
    localStorage.clear()
    setHostedViewable(true)
  })

  it('shows counters, not "-", for a category only skills use', async () => {
    mockCategories([category('c1', 'Skills Only', { projectSkillCount: 2 })])
    renderPage(ROUTE)
    const row = await rowFor('Skills Only')

    expect(within(usageCell(row)).queryByText('-')).not.toBeInTheDocument()
    expect(within(usageCell(row)).queryByText('Usage unavailable')).not.toBeInTheDocument()
    expect(tooltipTargets(row, 'Project skills')[0]).toHaveTextContent('2')
  })

  it('disables Delete for a skills-only category with a tooltip that names skills', async () => {
    mockCategories([category('c1', 'Skills Only', { marketplaceSkillCount: 1 })])
    renderPage(ROUTE)

    const deleteItem = await openActions('Skills Only')

    expect(deleteItem).toBeDisabled()
    expect(deleteItem.dataset.tooltipContent).toContain('skills')
  })

  it('finds each of the eight counters by its tooltip, with the exact accessible label', async () => {
    mockCategories([
      category('c1', 'Labelled', {
        projectAssistantCount: 1,
        marketplaceAssistantCount: 2,
        projectWorkflowCount: 3,
        marketplaceWorkflowCount: 4,
        projectHostedAppCount: 5,
        marketplaceHostedAppCount: 6,
        projectSkillCount: 7,
        marketplaceSkillCount: 8,
      }),
    ])
    renderPage(ROUTE)
    const row = await rowFor('Labelled')

    const expected: Array<[string, string]> = [
      ['Project assistants', 'Open 1 project assistants in Labelled'],
      ['Marketplace assistants', 'Open 2 marketplace assistants in Labelled'],
      ['Project workflows', 'Open 3 project workflows in Labelled'],
      ['Marketplace workflows', 'Open 4 marketplace workflows in Labelled'],
      ['Project hosted apps', 'Open 5 project hosted apps in Labelled'],
      ['Marketplace hosted apps', 'Open 6 marketplace hosted apps in Labelled'],
      ['Project skills', 'Open 7 project skills in Labelled'],
      ['Marketplace skills', 'Open 8 marketplace skills in Labelled'],
    ]
    expected.forEach(([tooltip, label]) => {
      const targets = tooltipTargets(row, tooltip)
      expect(targets, tooltip).toHaveLength(1)
      expect(targets[0]).toHaveAttribute('aria-label', label)
    })
  })

  it('shows no visible "Project" or "Marketplace" row header in the Usage cell', async () => {
    mockCategories([category('c1', 'No Headers', { projectSkillCount: 1 })])
    renderPage(ROUTE)
    const row = await rowFor('No Headers')

    const cell = usageCell(row)
    expect(within(cell).queryByText('Project')).not.toBeInTheDocument()
    expect(within(cell).queryByText('Marketplace')).not.toBeInTheDocument()
  })

  it('lays the counters out in a project row and a marketplace row of four columns each', async () => {
    mockCategories([
      category('c1', 'Grid', {
        projectAssistantCount: 100,
        marketplaceAssistantCount: 200,
        projectWorkflowCount: 300,
        marketplaceWorkflowCount: 400,
        projectHostedAppCount: 500,
        marketplaceHostedAppCount: 600,
        projectSkillCount: 700,
        marketplaceSkillCount: 800,
      }),
    ])
    renderPage(ROUTE)
    const row = await rowFor('Grid')
    const cell = usageCell(row)

    const rows = Array.from(cell.querySelectorAll<HTMLElement>('[data-usage-row]'))
    expect(rows.map((element) => element.dataset.usageRow)).toEqual(['project', 'marketplace'])

    rows.forEach((element) => {
      expect(element.className).toContain('grid-cols-4')
      expect(element.className).not.toMatch(/auto-fit|auto-fill/)
      expect(element.children).toHaveLength(4)
    })

    const names = (element: HTMLElement) =>
      Array.from(element.querySelectorAll<HTMLElement>('[data-tooltip-content]')).map(
        (counter) => counter.dataset.tooltipContent
      )
    expect(names(rows[0])).toEqual([
      'Project assistants',
      'Project workflows',
      'Project hosted apps',
      'Project skills',
    ])
    expect(names(rows[1])).toEqual([
      'Marketplace assistants',
      'Marketplace workflows',
      'Marketplace hosted apps',
      'Marketplace skills',
    ])

    // Every counter's nearest row container holds only its own scope.
    Array.from(cell.querySelectorAll<HTMLElement>('[data-tooltip-content]')).forEach((counter) => {
      const container = counter.closest<HTMLElement>('[data-usage-row]')
      const scope = counter.dataset.tooltipContent?.startsWith('Project')
        ? 'project'
        : 'marketplace'
      expect(container?.dataset.usageRow).toBe(scope)
    })
  })

  it.each([
    ['Project skills', 'skills-project', 'skills.project'],
    ['Marketplace skills', 'skills-marketplace', 'skills.marketplace'],
  ])(
    'opens %s and replaces any filter saved before with only the category',
    async (label, routeName, filterKey) => {
      mockCategories([
        category('c1', 'Skill Drill', { projectSkillCount: 1, marketplaceSkillCount: 2 }),
      ])
      renderPage(ROUTE)
      const row = await rowFor('Skill Drill')
      setFilters(filterKey, { search: 'old', project: ['p1'], categories: ['other'] })

      fireEvent.click(tooltipTargets(row, label)[0])

      expect(mockRouterState.push).toHaveBeenLastCalledWith({ name: routeName })
      const saved = getFilters<Record<string, unknown>>(filterKey)
      expect(saved).toMatchObject({ categories: ['c1'] })
      expect(saved.search).toBeFalsy()
      expect(saved.project ?? []).toEqual([])
    }
  )

  it('keeps the hosted counters plain when hosted apps cannot be viewed, skills stay clickable', async () => {
    setHostedViewable(false)
    mockCategories([category('c1', 'Gated', { projectHostedAppCount: 1, projectSkillCount: 1 })])
    renderPage(ROUTE)
    const row = await rowFor('Gated')

    expect(tooltipTargets(row, 'Project hosted apps')[0].closest('button')).toBeNull()
    expect(tooltipTargets(row, 'Project skills')[0].closest('button')).not.toBeNull()
  })
})

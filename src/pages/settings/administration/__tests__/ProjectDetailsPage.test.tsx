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

import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { FEATURE_FLAGS } from '@/constants/featureFlags'
import ProjectDetailsPage from '@/pages/settings/administration/ProjectDetailsPage'
import { save as saveCodeMinions } from '@/store/codeminionsAdmin'
import { projectBudgetsStore } from '@/store/projectBudgets'
import { projectDisplayNamesStore } from '@/store/projectDisplayNames'
import { projectsStore } from '@/store/projects'
import { userStore } from '@/store/user'
import { ProjectDetail } from '@/types/entity/projectManagement'

const routeState = vi.hoisted(() => ({ name: 'projects-management-detail' }))
const pushMock = vi.fn()
const projectMembersManagerMock = vi.fn()
const projectBudgetsSectionMock = vi.fn()

const { mockUserStore } = vi.hoisted(() => ({
  mockUserStore: {
    user: null as null | {
      isAdmin: boolean
      isMaintainer: boolean
      isAuditor: boolean
      applicationsAdmin: string[]
    },
    getCurrentUser: vi.fn(),
    getUserById: vi.fn(),
  },
}))

vi.mock('valtio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('valtio')>()
  return {
    ...actual,
    useSnapshot: vi.fn((store: unknown) => store),
  }
})

vi.mock('@/store/user', () => ({ userStore: mockUserStore }))

vi.mock('@/pages/settings/administration/projectsManagement/ProjectBudgetsSection', () => ({
  default: (props: any) => {
    projectBudgetsSectionMock(props)
    return <div data-testid="project-budgets-section" data-access={props.access} />
  },
  ProjectBudgetManagementControl: () => <div data-testid="project-budget-management-control" />,
}))

const projectAuditSectionMock = vi.hoisted(() => vi.fn())
vi.mock('@/pages/settings/administration/projectsManagement/ProjectAuditSection', () => ({
  default: (props: any) => {
    projectAuditSectionMock(props)
    return <div data-testid="project-audit-section" />
  },
}))

vi.mock('@/hooks/useVueRouter', () => ({
  useVueRouter: () => ({
    push: pushMock,
    params: { projectName: 'Test Project' },
    name: routeState.name,
  }),
}))

vi.mock('@/components/Button', () => ({
  default: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}))

vi.mock('@/components/Spinner', () => ({
  default: () => <div data-testid="spinner" />,
}))

vi.mock('@/pages/settings/components/SettingsLayout', () => ({
  default: ({ contentTitle, content, rightContent }: any) => (
    <div>
      <h1>{contentTitle}</h1>
      {rightContent}
      {content}
    </div>
  ),
}))

const projectModalMock = vi.fn()

vi.mock('@/pages/settings/administration/projectsManagement/ProjectModal', () => ({
  default: (props: any) => {
    projectModalMock(props)
    return <div data-testid="project-modal" />
  },
}))

vi.mock('@/pages/settings/administration/projectsManagement/ProjectMembersManager', () => ({
  default: (props: any) => {
    projectMembersManagerMock(props)
    return <div data-testid="project-members-manager">{props.project.name}</div>
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    info: vi.fn(),
    error: vi.fn(),
  },
}))

const { costCentersFlag, budgetManagementFlag, userModelOverrideFlag } = vi.hoisted(() => ({
  userModelOverrideFlag: vi.fn(() => [true, true] as [boolean, boolean]),
  costCentersFlag: vi.fn(() => [true, true] as [boolean, boolean]),
  budgetManagementFlag: vi.fn(() => [false, true] as [boolean, boolean]),
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: (flag: string) => {
    if (flag === FEATURE_FLAGS.COST_CENTERS) return costCentersFlag()
    if (flag === FEATURE_FLAGS.USER_MODEL_OVERRIDE) return userModelOverrideFlag()
    return [true, true]
  },
  useBudgetManagementEnabled: () => budgetManagementFlag(),
  useProjectChargebackEnabled: () => [false, true] as [boolean, boolean],
}))

const mockProject: ProjectDetail = {
  name: 'Test Project',
  project_instance_id: 'project-instance-1',
  description: 'Project description',
  project_type: 'shared',
  created_by: 'admin@epam.com',
  created_at: '2026-03-19T10:00:00Z',
  user_count: 3,
  admin_count: 1,
  cost_center_id: 'cc-1',
  cost_center_name: 'Cost Center',
  enforce_member_spend_limits: true,
  members: [],
}

vi.mock('@/store/codeminionsAdmin', () => ({ save: vi.fn().mockResolvedValue(true) }))

describe('ProjectDetailsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    routeState.name = 'projects-management-overview'
    mockUserStore.user = null
    costCentersFlag.mockReturnValue([true, true])
    userModelOverrideFlag.mockReturnValue([true, true])
    projectsStore.getProject = vi.fn().mockResolvedValue(mockProject)
    projectsStore.updateProject = vi.fn().mockResolvedValue(mockProject)
    userStore.user = { isAdmin: true } as any
    userStore.getCurrentUser = vi.fn().mockResolvedValue(userStore.user)
    userStore.getUserById = vi.fn().mockResolvedValue({ id: 'owner-1', name: 'Owner' })
    projectDisplayNamesStore.invalidate = vi.fn()
  })

  afterEach(() => {
    budgetManagementFlag.mockReturnValue([false, true])
  })

  it('renders ProjectMembersManager with the loaded project', async () => {
    routeState.name = 'projects-management-members'
    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectsStore.getProject).toHaveBeenCalledWith('Test Project', true)
    })

    expect(await screen.findByTestId('project-members-manager')).toHaveTextContent('Test Project')
    expect(screen.getByRole('tab', { name: 'Members' })).toHaveAttribute('aria-selected', 'true')
  })

  it.each([
    [true, true],
    [false, false],
  ])(
    'passes isUserModelOverrideEnabled=%s to ProjectMembersManager when only the USER_MODEL_OVERRIDE flag is %s',
    async (flagValue, expected) => {
      userModelOverrideFlag.mockReturnValue([flagValue, true])
      routeState.name = 'projects-management-members'
      render(<ProjectDetailsPage />)

      await screen.findByTestId('project-members-manager')

      expect(projectMembersManagerMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ isUserModelOverrideEnabled: expected })
      )
    }
  )

  it('renders Members as a route-level section', async () => {
    routeState.name = 'projects-management-members'
    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectMembersManagerMock).toHaveBeenCalled()
    })

    const { onMembersChanged } = projectMembersManagerMock.mock.calls[0][0]
    await act(async () => {
      await onMembersChanged()
    })

    expect(projectsStore.getProject).toHaveBeenCalledTimes(2)
    expect(projectsStore.getProject).toHaveBeenNthCalledWith(2, 'Test Project', true)
    routeState.name = 'projects-management-detail'
  })

  describe('background refresh keeps the section mounted (EPMCDME-16408)', () => {
    const deferred = () => {
      let resolve!: (value: ProjectDetail) => void
      const promise = new Promise<ProjectDetail>((res) => {
        resolve = res
      })
      return { promise, resolve }
    }

    afterEach(() => {
      routeState.name = 'projects-management-detail'
    })

    it('does not replace Members with the spinner while onMembersChanged refreshes', async () => {
      routeState.name = 'projects-management-members'
      render(<ProjectDetailsPage />)

      const manager = await screen.findByTestId('project-members-manager')
      const { onMembersChanged } = projectMembersManagerMock.mock.calls[0][0]

      const pending = deferred()
      projectsStore.getProject = vi.fn().mockReturnValue(pending.promise)

      let refresh: Promise<void> | undefined
      act(() => {
        refresh = onMembersChanged()
      })

      expect(screen.getByTestId('project-members-manager')).toBe(manager)
      expect(screen.queryByTestId('spinner')).not.toBeInTheDocument()

      await act(async () => {
        pending.resolve(mockProject)
        await refresh
      })

      expect(screen.getByTestId('project-members-manager')).toBe(manager)
      expect(screen.queryByTestId('spinner')).not.toBeInTheDocument()
    })

    it('still shows the spinner until the initial load resolves', async () => {
      routeState.name = 'projects-management-members'
      const pending = deferred()
      projectsStore.getProject = vi.fn().mockReturnValue(pending.promise)

      render(<ProjectDetailsPage />)

      expect(screen.getByTestId('spinner')).toBeInTheDocument()
      expect(screen.queryByTestId('project-members-manager')).not.toBeInTheDocument()

      await act(async () => {
        pending.resolve(mockProject)
      })

      expect(await screen.findByTestId('project-members-manager')).toBeInTheDocument()
      expect(screen.queryByTestId('spinner')).not.toBeInTheDocument()
    })

    it('does not show the spinner when the budgets section refreshes the project', async () => {
      routeState.name = 'projects-management-budgets'
      mockUserStore.user = {
        isAdmin: false,
        isMaintainer: true,
        isAuditor: false,
        applicationsAdmin: [],
      }
      budgetManagementFlag.mockReturnValue([true, true])
      render(<ProjectDetailsPage />)

      const section = await screen.findByTestId('project-budgets-section')
      const { onProjectChanged } = projectBudgetsSectionMock.mock.calls[0][0]

      const pending = deferred()
      projectsStore.getProject = vi.fn().mockReturnValue(pending.promise)

      let refresh: Promise<void> | undefined
      act(() => {
        refresh = onProjectChanged()
      })

      expect(screen.getByTestId('project-budgets-section')).toBe(section)
      expect(screen.queryByTestId('spinner')).not.toBeInTheDocument()

      await act(async () => {
        pending.resolve(mockProject)
        await refresh
      })
    })
  })

  it('keeps the tab navigation mounted when switching into and out of Members', async () => {
    const { rerender } = render(<ProjectDetailsPage />)

    const membersTab = await screen.findByRole('tab', { name: 'Members' })
    act(() => membersTab.focus())

    routeState.name = 'projects-management-members'
    rerender(<ProjectDetailsPage />)
    await screen.findByTestId('project-members-manager')

    expect(screen.getByRole('tab', { name: 'Members' })).toBe(membersTab)
    expect(membersTab).toHaveFocus()

    const overviewTab = screen.getByRole('tab', { name: 'Overview' })
    act(() => overviewTab.focus())

    routeState.name = 'projects-management-overview'
    rerender(<ProjectDetailsPage />)
    expect(screen.queryByTestId('project-members-manager')).not.toBeInTheDocument()

    expect(screen.getByRole('tab', { name: 'Overview' })).toBe(overviewTab)
    expect(overviewTab).toHaveFocus()
  })

  it('renders the no-value placeholder when the project description is null (EPMCDME-14336)', async () => {
    projectsStore.getProject = vi.fn().mockResolvedValue({
      ...mockProject,
      description: null,
    })

    render(<ProjectDetailsPage />)

    const descriptionLabel = await screen.findByText('Description')
    const descriptionSection = descriptionLabel.parentElement
    expect(descriptionSection).toBeTruthy()
    expect(descriptionSection?.textContent).toContain('No description')
  })

  it('explains why Members is unavailable for a personal project', async () => {
    routeState.name = 'projects-management-members'
    projectsStore.getProject = vi.fn().mockResolvedValue({
      ...mockProject,
      project_type: 'personal',
    })

    render(<ProjectDetailsPage />)

    expect(
      await screen.findByText('This section is not available for personal projects.')
    ).toBeInTheDocument()
    expect(projectMembersManagerMock).not.toHaveBeenCalled()

    routeState.name = 'projects-management-detail'
  })

  it('renders project member budget tracking status', async () => {
    budgetManagementFlag.mockReturnValue([true, true])
    render(<ProjectDetailsPage />)

    expect(await screen.findByText('Member spend limits')).toBeInTheDocument()
    expect(screen.getAllByText('Enabled').length).toBeGreaterThan(0)
  })

  it('forwards the edited display_name to updateProject and refreshes stale caches on save', async () => {
    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectModalMock).toHaveBeenCalled()
    })

    const { onSubmit } = projectModalMock.mock.calls[0][0]
    await act(async () => {
      await onSubmit({
        name: 'Test Project',
        display_name: 'New Display Name',
        description: 'Project description',
        cost_center_id: 'cc-1',
        enforce_member_spend_limits: true,
      })
    })

    expect(projectsStore.updateProject).toHaveBeenCalledWith(
      'Test Project',
      expect.objectContaining({ display_name: 'New Display Name' })
    )
    expect(projectDisplayNamesStore.invalidate).toHaveBeenCalledWith('Test Project')
    expect(userStore.getCurrentUser).toHaveBeenCalled()
  })

  it('forwards clear_display_name to updateProject when the form requests clearing (EPMCDME-13486)', async () => {
    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectModalMock).toHaveBeenCalled()
    })

    const { onSubmit } = projectModalMock.mock.calls[0][0]
    await act(async () => {
      await onSubmit({
        name: 'Test Project',
        display_name: undefined,
        clear_display_name: true,
        description: 'Project description',
        cost_center_id: 'cc-1',
        enforce_member_spend_limits: true,
      })
    })

    expect(projectsStore.updateProject).toHaveBeenCalledWith(
      'Test Project',
      expect.objectContaining({ clear_display_name: true })
    )
  })

  it('forwards cli_analytics_enabled to updateProject for a writer payload and leaves it undefined otherwise (EPMCDME-16025)', async () => {
    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectModalMock).toHaveBeenCalled()
    })

    const { onSubmit } = projectModalMock.mock.calls[0][0]
    await act(async () => {
      await onSubmit({ name: 'Test Project', cli_analytics_enabled: true })
    })
    expect(projectsStore.updateProject).toHaveBeenLastCalledWith(
      'Test Project',
      expect.objectContaining({ cli_analytics_enabled: true })
    )

    await act(async () => {
      await onSubmit({ name: 'Test Project', display_name: 'Other' })
    })
    const lastPayload = vi.mocked(projectsStore.updateProject).mock.calls.at(-1)![1]
    expect(lastPayload.cli_analytics_enabled).toBeUndefined()
  })

  it('shows the project name in the success toast when name is omitted from the payload (EPMCDME-13165)', async () => {
    const { default: toaster } = await import('@/utils/toaster')

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectModalMock).toHaveBeenCalled()
    })

    const { onSubmit } = projectModalMock.mock.calls[0][0]
    await act(async () => {
      await onSubmit({
        name: undefined,
        display_name: 'New Display Name',
        description: 'Project description',
        cost_center_id: 'cc-1',
        enforce_member_spend_limits: true,
      })
    })

    expect(toaster.info).toHaveBeenCalledWith(expect.stringContaining('Test Project'))
  })
  it('keeps the edit modal open on the renamed project when the switch save fails', async () => {
    const { default: toaster } = await import('@/utils/toaster')
    vi.mocked(saveCodeMinions).mockResolvedValue(false)
    projectsStore.updateProject = vi
      .fn()
      .mockResolvedValue({ ...mockProject, name: 'Renamed Project' })

    render(<ProjectDetailsPage />)
    await waitFor(() => {
      expect(projectModalMock).toHaveBeenCalled()
    })

    const { onSubmit } = projectModalMock.mock.calls.at(-1)![0]
    const outcome = await act(async () =>
      onSubmit({ name: 'Renamed Project', codeminions_enabled: true })
    )

    expect(outcome).toBe(false)
    expect(saveCodeMinions).toHaveBeenCalledWith('Renamed Project', true)
    expect(toaster.info).not.toHaveBeenCalledWith(expect.stringContaining('updated successfully'))
    expect(projectDisplayNamesStore.invalidate).not.toHaveBeenCalled()
    const lastProps = projectModalMock.mock.calls.at(-1)![0]
    expect(lastProps.project.name).toBe('Renamed Project')
  })
})

describe('budgetsAccess — project-admin access control (EPMCDME-13962)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    routeState.name = 'projects-management-budgets'
    projectsStore.getProject = vi.fn().mockResolvedValue(mockProject)
    budgetManagementFlag.mockReturnValue([true, true])
  })

  it('project admin of this project gets distribution access when flag is on and project is not personal', async () => {
    mockUserStore.user = {
      isAdmin: false,
      isMaintainer: false,
      isAuditor: false,
      applicationsAdmin: ['Test Project'],
    }

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectBudgetsSectionMock).toHaveBeenCalled()
    })

    expect(projectBudgetsSectionMock).toHaveBeenCalledWith(
      expect.objectContaining({ access: 'distribution' })
    )
  })

  it('project admin of this project does not see the budget section when project is personal', async () => {
    mockUserStore.user = {
      isAdmin: false,
      isMaintainer: false,
      isAuditor: false,
      applicationsAdmin: ['Test Project'],
    }
    projectsStore.getProject = vi.fn().mockResolvedValue({
      ...mockProject,
      project_type: 'personal',
    })

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectsStore.getProject).toHaveBeenCalled()
    })

    expect(screen.queryByTestId('project-budgets-section')).not.toBeInTheDocument()
  })

  it('project admin of a different project does not see the budget section', async () => {
    mockUserStore.user = {
      isAdmin: false,
      isMaintainer: false,
      isAuditor: false,
      applicationsAdmin: ['Other Project'],
    }

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectsStore.getProject).toHaveBeenCalled()
    })

    expect(screen.queryByTestId('project-budgets-section')).not.toBeInTheDocument()
  })

  it('platform admin gets distribution access', async () => {
    mockUserStore.user = {
      isAdmin: true,
      isMaintainer: false,
      isAuditor: false,
      applicationsAdmin: [],
    }

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectBudgetsSectionMock).toHaveBeenCalled()
    })

    expect(projectBudgetsSectionMock).toHaveBeenCalledWith(
      expect.objectContaining({ access: 'distribution' })
    )
  })

  it('maintainer gets full access', async () => {
    mockUserStore.user = {
      isAdmin: false,
      isMaintainer: true,
      isAuditor: false,
      applicationsAdmin: [],
    }

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectBudgetsSectionMock).toHaveBeenCalled()
    })

    expect(projectBudgetsSectionMock).toHaveBeenCalledWith(
      expect.objectContaining({ access: 'full' })
    )
  })

  it('auditor gets view access', async () => {
    mockUserStore.user = {
      isAdmin: false,
      isMaintainer: false,
      isAuditor: true,
      applicationsAdmin: [],
    }

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectBudgetsSectionMock).toHaveBeenCalled()
    })

    expect(projectBudgetsSectionMock).toHaveBeenCalledWith(
      expect.objectContaining({ access: 'view' })
    )
  })

  it('regular user does not see the budget section', async () => {
    mockUserStore.user = {
      isAdmin: false,
      isMaintainer: false,
      isAuditor: false,
      applicationsAdmin: [],
    }

    render(<ProjectDetailsPage />)

    await waitFor(() => {
      expect(projectsStore.getProject).toHaveBeenCalled()
    })

    expect(screen.queryByTestId('project-budgets-section')).not.toBeInTheDocument()
  })

  describe('member budget override props (EPMCDME-15234)', () => {
    const lastMembersProps = () => projectMembersManagerMock.mock.calls.at(-1)?.[0]
    const lastSectionProps = () => projectBudgetsSectionMock.mock.calls.at(-1)?.[0]
    const user = (overrides: Partial<NonNullable<typeof mockUserStore.user>>) => ({
      isAdmin: false,
      isMaintainer: false,
      isAuditor: false,
      applicationsAdmin: [] as string[],
      ...overrides,
    })

    // ProjectDetailsPage now renders one tab at a time, so Members and Budgets props
    // can't be observed from the same render — check each tab separately.
    const renderMembersTab = async () => {
      routeState.name = 'projects-management-members'
      render(<ProjectDetailsPage />)
      await waitFor(() => expect(projectMembersManagerMock).toHaveBeenCalled())
    }

    const renderBudgetsTab = async () => {
      routeState.name = 'projects-management-budgets'
      render(<ProjectDetailsPage />)
      await waitFor(() => expect(projectBudgetsSectionMock).toHaveBeenCalled())
    }

    const expectMemberBudgetPropsGranted = async () => {
      expect(Array.isArray(lastMembersProps().budgets)).toBe(true)
      expect(typeof lastMembersProps().onBudgetsChanged).toBe('function')

      vi.clearAllMocks()
      await renderBudgetsTab()
      expect(typeof lastSectionProps().onBudgetsChanged).toBe('function')
    }

    const expectMemberBudgetPropsWithheld = () => {
      expect(lastMembersProps().budgets).toBeUndefined()
      expect(lastMembersProps().onBudgetsChanged).toBeUndefined()
    }

    it('project admin of this project gets member budgets and the override callback', async () => {
      mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })

      await renderMembersTab()
      mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })
      await expectMemberBudgetPropsGranted()
    })

    it('maintainer keeps member budgets and the override callback', async () => {
      mockUserStore.user = user({ isMaintainer: true })

      await renderMembersTab()
      mockUserStore.user = user({ isMaintainer: true })
      await expectMemberBudgetPropsGranted()
    })

    it('regular user does not get member budgets', async () => {
      mockUserStore.user = user({})

      await renderMembersTab()
      expectMemberBudgetPropsWithheld()
    })

    it('project admin of a different project does not get member budgets', async () => {
      mockUserStore.user = user({ applicationsAdmin: ['Other Project'] })

      await renderMembersTab()
      expectMemberBudgetPropsWithheld()
    })

    it('super admin who is not a maintainer does not get member budgets but keeps distribution access', async () => {
      mockUserStore.user = user({ isAdmin: true })

      await renderMembersTab()
      expectMemberBudgetPropsWithheld()

      vi.clearAllMocks()
      mockUserStore.user = user({ isAdmin: true })
      await renderBudgetsTab()
      expect(lastSectionProps().onBudgetsChanged).toBeUndefined()
      expect(lastSectionProps().access).toBe('distribution')
    })

    describe('hasAssignedBudget', () => {
      beforeEach(() => {
        budgetManagementFlag.mockReturnValue([true, true])
      })
      afterEach(() => {
        budgetManagementFlag.mockReturnValue([false, true])
      })

      it('is false before the fetch resolves, true after a non-empty list, never flipping back', async () => {
        let resolveList: (value: any[]) => void = () => {}
        vi.spyOn(projectBudgetsStore, 'listProjectBudgets').mockReturnValue(
          new Promise((resolve) => {
            resolveList = resolve
          })
        )
        mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })

        await renderMembersTab()
        const flags = () => projectMembersManagerMock.mock.calls.map(([p]) => p.hasAssignedBudget)
        expect(flags().every((f) => f === false)).toBe(true)

        await act(async () => resolveList([{ id: 'b-1' }]))
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(true))
        const all = flags()
        expect(all.lastIndexOf(false)).toBeLessThan(all.indexOf(true))
      })

      it('is false after a refresh returns an empty list', async () => {
        const listSpy = vi
          .spyOn(projectBudgetsStore, 'listProjectBudgets')
          .mockResolvedValueOnce([{ id: 'b-1' }] as any)
          .mockResolvedValue([])
        mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })

        await renderMembersTab()
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(true))

        await act(async () => {
          await lastMembersProps().onBudgetsChanged()
        })
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(false))
        expect(listSpy).toHaveBeenCalledTimes(2)
      })

      it('stays false for a revisit until its own load succeeds, not showing the previous list', async () => {
        let resolveRevisit: (value: any[]) => void = () => {}
        vi.spyOn(projectBudgetsStore, 'listProjectBudgets')
          .mockResolvedValueOnce([{ id: 'b-1' }] as any)
          .mockReturnValueOnce(
            new Promise((resolve) => {
              resolveRevisit = resolve
            })
          )
        mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })

        routeState.name = 'projects-management-members'
        const { rerender } = render(<ProjectDetailsPage />)
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(true))

        routeState.name = 'projects-management-overview'
        rerender(<ProjectDetailsPage />)
        await waitFor(() =>
          expect(screen.queryByTestId('project-members-manager')).not.toBeInTheDocument()
        )

        projectMembersManagerMock.mockClear()
        routeState.name = 'projects-management-members'
        rerender(<ProjectDetailsPage />)
        await waitFor(() => expect(projectMembersManagerMock).toHaveBeenCalled())
        expect(projectMembersManagerMock.mock.calls.every(([p]) => !p.hasAssignedBudget)).toBe(true)

        await act(async () => resolveRevisit([]))
        await waitFor(() => expect(lastMembersProps().budgets).toEqual([]))
        expect(lastMembersProps().hasAssignedBudget).toBe(false)
      })

      it('hides the item during an in-place refresh while keeping the old budgets list', async () => {
        let resolveRefresh: (value: any[]) => void = () => {}
        vi.spyOn(projectBudgetsStore, 'listProjectBudgets')
          .mockResolvedValueOnce([{ id: 'b-1' }] as any)
          .mockReturnValueOnce(
            new Promise((resolve) => {
              resolveRefresh = resolve
            })
          )
        mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })

        await renderMembersTab()
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(true))

        let refresh: Promise<void> = Promise.resolve()
        act(() => {
          refresh = lastMembersProps().onBudgetsChanged()
        })
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(false))
        expect(lastMembersProps().budgets).toEqual([{ id: 'b-1' }])

        await act(async () => {
          resolveRefresh([{ id: 'b-2' }])
          await refresh
        })
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(true))
        expect(lastMembersProps().budgets).toEqual([{ id: 'b-2' }])
      })

      it('is false when the budget load fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.spyOn(projectBudgetsStore, 'listProjectBudgets').mockRejectedValue(new Error('boom'))
        mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })

        await renderMembersTab()
        await waitFor(() => expect(projectBudgetsStore.listProjectBudgets).toHaveBeenCalled())
        await act(async () => {})
        expect(lastMembersProps().hasAssignedBudget).toBe(false)
      })

      it('keeps budgets undefined for an admin who is neither maintainer nor project admin', async () => {
        vi.spyOn(projectBudgetsStore, 'listProjectBudgets').mockResolvedValue([
          { id: 'b-1' },
        ] as any)
        mockUserStore.user = user({ isAdmin: true })

        await renderMembersTab()
        await waitFor(() => expect(lastMembersProps().hasAssignedBudget).toBe(true))
        expectMemberBudgetPropsWithheld()
      })
    })

    it('grants member budgets when the project admin user resolves after the project loads', async () => {
      mockUserStore.user = null
      routeState.name = 'projects-management-members'

      const { rerender } = render(<ProjectDetailsPage />)

      await waitFor(() => expect(projectMembersManagerMock).toHaveBeenCalled())
      expect(lastMembersProps().onBudgetsChanged).toBeUndefined()

      mockUserStore.user = user({ applicationsAdmin: ['Test Project'] })
      rerender(<ProjectDetailsPage />)

      await waitFor(() => {
        expect(Array.isArray(lastMembersProps().budgets)).toBe(true)
        expect(typeof lastMembersProps().onBudgetsChanged).toBe('function')
      })
    })
  })
})

describe('ProjectDetailsPage — audit tab (EPMCDME-17817)', () => {
  const asUser = (overrides: Record<string, unknown>) => ({
    isAdmin: false,
    isMaintainer: false,
    isAuditor: false,
    applicationsAdmin: [],
    ...overrides,
  })

  beforeEach(() => {
    vi.clearAllMocks()
    routeState.name = 'projects-management-detail'
    mockUserStore.user = null
    costCentersFlag.mockReturnValue([true, true])
    projectsStore.getProject = vi.fn().mockResolvedValue(mockProject)
    projectsStore.updateProject = vi.fn().mockResolvedValue(mockProject)
    userStore.getCurrentUser = vi.fn().mockResolvedValue(userStore.user)
    projectDisplayNamesStore.invalidate = vi.fn()
  })

  it.each([
    ['admin', { isAdmin: true }],
    ['maintainer', { isMaintainer: true }],
    ['project admin', { applicationsAdmin: ['Test Project'] }],
  ])('shows the Audit tab and no History button for %s', async (_label, overrides) => {
    mockUserStore.user = asUser(overrides)

    render(<ProjectDetailsPage />)

    expect(await screen.findByRole('tab', { name: /audit/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /history/i })).not.toBeInTheDocument()
  })

  it('gives the Audit section a new refreshKey after a successful save', async () => {
    routeState.name = 'projects-management-audit'
    mockUserStore.user = asUser({ isAdmin: true })

    render(<ProjectDetailsPage />)

    await screen.findByTestId('project-audit-section')
    const initialKey = projectAuditSectionMock.mock.calls.at(-1)![0].refreshKey
    await waitFor(() => expect(projectModalMock).toHaveBeenCalled())

    const { onSubmit } = projectModalMock.mock.calls.at(-1)![0]
    await act(async () => {
      await onSubmit({
        name: 'Test Project',
        description: 'Project description',
        cost_center_id: 'cc-1',
        enforce_member_spend_limits: true,
      })
    })

    expect(projectAuditSectionMock.mock.calls.at(-1)![0].refreshKey).not.toBe(initialKey)
  })

  it.each([
    ['auditor', { isAuditor: true }],
    ['plain user', {}],
  ])('hides the Audit tab for %s', async (_label, overrides) => {
    mockUserStore.user = asUser(overrides)

    render(<ProjectDetailsPage />)

    await screen.findByText('Description')
    expect(screen.queryByRole('tab', { name: /audit/i })).not.toBeInTheDocument()
  })

  it('hides the Audit tab and shows no History button for a personal project', async () => {
    mockUserStore.user = asUser({ isAdmin: true })
    projectsStore.getProject = vi.fn().mockResolvedValue({
      ...mockProject,
      project_type: 'personal',
    })

    render(<ProjectDetailsPage />)

    await screen.findByText('Description')
    expect(screen.queryByRole('tab', { name: /audit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /history/i })).not.toBeInTheDocument()
  })

  it('shows the access message on a direct /audit route without permission', async () => {
    routeState.name = 'projects-management-audit'
    mockUserStore.user = asUser({ isAuditor: true })

    render(<ProjectDetailsPage />)

    expect(await screen.findByText('You do not have access to this section.')).toBeInTheDocument()
  })
})

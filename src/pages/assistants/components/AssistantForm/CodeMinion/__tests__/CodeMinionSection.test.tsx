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

import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ToolCallPolicy } from '@/components/ToolCallPolicyDropdown/ToolCallPolicyDropdown'
import { settingsStore } from '@/store/settings'
import { CodeMinionFormValue, toCodeminionFormValue } from '@/store/utils/assistants'
import { Setting } from '@/types/entity/setting'

import CodeMinionSection, { CodeMinionSectionValues } from '../CodeMinionSection'

// The real dropdown is a PrimeReact overlay; the stand-in exposes what the section hands it.
vi.mock(
  '@/pages/assistants/components/AssistantForm/components/Toolkits/IntegrationSelectDropdown',
  () => ({
    IntegrationSelectDropdown: ({
      value,
      settingsDefinitions,
      clearable,
      ariaLabel,
      onChange,
      onAddSettingClick,
    }: {
      value?: Setting | null
      settingsDefinitions?: Setting[]
      clearable?: boolean
      ariaLabel?: string
      onChange: (s?: Setting) => void
      onAddSettingClick?: () => void
    }) => (
      <fieldset
        data-testid="integration-dropdown"
        data-clearable={String(clearable)}
        aria-label={ariaLabel}
      >
        <span>{value ? `selected:${value.id}` : 'selected:none'}</span>
        <button type="button" onClick={onAddSettingClick}>
          add new
        </button>
        {settingsDefinitions?.map((s) => (
          <button key={s.id} type="button" onClick={() => onChange(s)}>
            pick {s.id}
          </button>
        ))}
      </fieldset>
    ),
  })
)

// Ace needs a real browser; a textarea stands in for the code editor
vi.mock('@/components/AceEditor/AceEditor', () => ({
  default: ({
    value,
    onChange,
    name,
    placeholder,
  }: {
    value: string
    onChange?: (v: string) => void
    name?: string
    placeholder?: string
  }) => (
    <textarea
      aria-label={name}
      placeholder={placeholder}
      data-testid="ace-editor"
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}))

// The real select is a PrimeReact overlay too; a native select stands in for it.
vi.mock('@/components/form/Select', () => ({
  default: ({
    value,
    options,
    placeholder,
    ariaLabel,
    onChangeValue,
  }: {
    value?: string | null
    options: { label: string; value: string }[]
    placeholder?: string
    ariaLabel?: string
    onChangeValue?: (value: string | null) => void
  }) => (
    <select
      aria-label={ariaLabel}
      value={value ?? ''}
      onChange={(e) => onChangeValue?.(e.target.value || null)}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}))

// The picker's own behaviour is covered in PublicHostGroupsPicker.test; here it only has to mount
// Counts the components that mount the hook, i.e. the fetches the form would start
const hostGroupsMounts = vi.fn()
vi.mock('../usePublicHostGroups', () => ({
  usePublicHostGroups: () => {
    useEffect(() => {
      hostGroupsMounts()
    }, [])
    return { groups: [], loading: false, error: false }
  },
}))

const setting = (id: string, extra: Partial<Setting> = {}) =>
  ({
    id,
    alias: id,
    setting_type: 'user',
    project_name: 'demo',
    is_global: false,
    credential_type: 'Git',
    ...extra,
  } as Setting)

let latest: CodeMinionSectionValues

const Harness = ({
  codeminion,
  policy = ToolCallPolicy.ASK_FOR_APPROVAL,
  onAddIntegration = vi.fn(),
  project = 'demo',
  withSave = false,
}: {
  withSave?: boolean
  project?: string
  codeminion?: Partial<CodeMinionFormValue>
  policy?: string
  onAddIntegration?: (type: string) => void
}) => {
  const { control, watch, handleSubmit } = useForm<CodeMinionSectionValues>({
    // Stands in for the form's schema: a plugin marketplace and a repository url are required
    resolver: (values) => {
      const errors: Record<string, unknown> = {}
      const plugins = values.codeminion.plugins.map((p) =>
        p.marketplace ? undefined : { marketplace: { type: 'required', message: 'Required' } }
      )
      const repositories = values.codeminion.repositories.map((r) =>
        r.url ? undefined : { url: { type: 'required', message: 'URL is required' } }
      )
      if (plugins.some(Boolean) || repositories.some(Boolean)) {
        errors.codeminion = {
          ...(plugins.some(Boolean) && { plugins }),
          ...(repositories.some(Boolean) && { repositories }),
        }
      }
      return { values: Object.keys(errors).length ? {} : values, errors } as never
    },
    defaultValues: {
      codeminion: { ...toCodeminionFormValue(), ...codeminion },
      tool_call_policy: policy,
    },
  })
  latest = watch()
  return (
    <>
      <CodeMinionSection
        control={control}
        project={project}
        onAddIntegration={onAddIntegration}
        modelField={<div data-testid="model-field">LLM model</div>}
        instructionsField={<div data-testid="instructions-field">System Instructions</div>}
      />
      {withSave && (
        <button type="button" onClick={handleSubmit(() => {})}>
          Save form
        </button>
      )}
    </>
  )
}

// The section of the form a field sits in: the accordion under its heading
const sectionOf = (title: string) =>
  screen.getByRole('heading', { name: title }).closest('[data-pc-name="accordion"]') as HTMLElement

describe('CodeMinionSection', () => {
  beforeEach(() => {
    vi.spyOn(settingsStore, 'indexSettings').mockImplementation(() =>
      Promise.resolve(settingsStore.settings)
    )
    settingsStore.settings = {
      git: [
        setting('git-1'),
        setting('proj-git', { setting_type: 'project' }),
        setting('other-project', { project_name: 'x' }),
      ],
      jira: [setting('jira-1', { credential_type: 'Jira' })],
    }
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('has no Public host groups block', () => {
    render(<Harness />)
    expect(screen.queryByRole('group', { name: 'Public host groups' })).toBeNull()
    expect(screen.queryByText('Public host groups')).toBeNull()
  })

  it('lays the sections out as agent, repositories, agent access, setup access', () => {
    render(<Harness />)
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
      'Agent',
      'Repositories',
      'Agent access',
      'Setup access',
    ])
  })

  it('keeps the agent, its model, its plugins and its instructions in the agent section', () => {
    render(<Harness />)
    const agent = sectionOf('Agent')
    expect(within(agent).getByLabelText('Agent')).toBeInTheDocument()
    expect(within(agent).getByTestId('model-field')).toBeInTheDocument()
    expect(within(agent).getByRole('group', { name: 'Claude Code plugins' })).toBeInTheDocument()
    expect(within(agent).getByTestId('instructions-field')).toBeInTheDocument()
  })

  it('explains the chosen approval level in one line, in the CodeMinion wording', () => {
    render(<Harness policy={ToolCallPolicy.APPROVE_FOR_ME} />)
    expect(
      within(sectionOf('Agent access')).getByText(
        'Safe requests (reading) run on their own; changes wait for your approval.'
      )
    ).toBeInTheDocument()
  })

  const setupSwitch = () => screen.getByRole('switch', { name: 'Separate setup integrations' })

  it('uses the agent integrations for setup by default: switch off, no list, null sent', () => {
    render(<Harness codeminion={{ setup_integrations: null }} />)
    expect(setupSwitch()).not.toBeChecked()
    expect(screen.queryByRole('group', { name: 'Integrations for setup' })).toBeNull()
    const text = sectionOf('Setup access').textContent ?? ''
    expect(text).toContain("By default setup uses the agent's integrations, read-only")
    expect(text).toContain('the gateway refuses writes during setup')
    expect(latest.codeminion.setup_integrations).toBeNull()
  })

  it('shows the setup lists when switched on with the no-access hint; off sends null and [] again', async () => {
    render(<Harness codeminion={{ setup_integrations: null }} />)
    expect(screen.queryByText('Setup public hosts (no credentials)')).toBeNull()
    await userEvent.click(setupSwitch())

    expect(screen.getByRole('group', { name: 'Integrations for setup' })).toBeInTheDocument()
    expect(latest.codeminion.setup_integrations).toEqual([])
    const setup = sectionOf('Setup access')
    expect(setup.textContent).toContain('Setup has no network access')
    expect(setup.textContent).toContain('Writes are always denied during setup.')
    expect(setup.textContent).toContain('No public hosts configured')

    await userEvent.click(setupSwitch())
    expect(latest.codeminion.setup_integrations).toBeNull()
    expect(latest.codeminion.public_hosts.setup).toEqual([])
    expect(screen.queryByText(/Setup has no network access/)).toBeNull()
  })

  it('toggle off clears saved setup hosts to [] and integrations to null', async () => {
    render(
      <Harness
        codeminion={{
          setup_integrations: ['git-1'],
          public_hosts: { setup: ['npm'], work: ['pypi'] },
        }}
      />
    )
    await userEvent.click(setupSwitch())
    expect(latest.codeminion.setup_integrations).toBeNull()
    expect(latest.codeminion.public_hosts).toEqual({ setup: [], work: ['pypi'] })
  })

  it('shows saved setup hosts with null integrations: switch on, empty picker, null kept', () => {
    render(
      <Harness
        codeminion={{ setup_integrations: null, public_hosts: { setup: ['npm'], work: [] } }}
      />
    )
    expect(setupSwitch()).toBeChecked()
    const list = screen.getByRole('group', { name: 'Integrations for setup' })
    expect(within(list).queryAllByTestId('integration-dropdown')).toHaveLength(0)
    expect(screen.getByText('npm')).toBeInTheDocument()
    expect(sectionOf('Setup access').textContent).toContain(
      "Setup keeps using the agent's integrations, read-only, until it gets integrations of its own. Writes are always denied during setup."
    )
    expect(latest.codeminion.setup_integrations).toBeNull()
  })

  it('puts the setup public hosts picker after the setup integrations and the public hosts picker in Agent access', () => {
    render(<Harness codeminion={{ setup_integrations: [] }} />)
    const setup = sectionOf('Setup access')
    const text = setup.textContent ?? ''
    expect(text.indexOf('Integrations for setup')).toBeLessThan(text.indexOf('No public hosts'))
    expect(sectionOf('Agent access').textContent).toContain('No public hosts configured')
  })

  it('starts one public hosts fetch with both pickers mounted', () => {
    hostGroupsMounts.mockClear()
    render(<Harness codeminion={{ setup_integrations: [] }} />)
    expect(hostGroupsMounts).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['an empty list', []],
    ['a list', ['git-1']],
  ])('opens a stored CodeMinion with %s for setup with the switch on', (_, list) => {
    render(<Harness codeminion={{ setup_integrations: list }} />)
    expect(setupSwitch()).toBeChecked()
    expect(screen.getByRole('group', { name: 'Integrations for setup' })).toBeInTheDocument()
  })

  it('shows a short example in an empty setup script', () => {
    render(<Harness />)
    expect(
      screen.getByRole('textbox', { name: 'codeminion_setup_script' }).getAttribute('placeholder')
    ).toMatch(/npm ci/)
  })

  it('puts the setup integrations before the setup script', () => {
    render(<Harness />)
    const setup = sectionOf('Setup access')
    const text = setup.textContent ?? ''
    expect(text.indexOf('Separate setup integrations')).toBeLessThan(text.indexOf('Setup script'))
    expect(
      within(sectionOf('Agent access')).getByRole('group', {
        name: 'Integrations for the agent',
      })
    ).toBeInTheDocument()
    expect(within(sectionOf('Agent access')).getByText('Outgoing requests:')).toBeInTheDocument()
  })

  it('shows the agent as Claude Code, read-only', () => {
    render(<Harness />)
    const agent = screen.getByLabelText<HTMLInputElement>('Agent')
    expect(agent.value).toBe('Claude Code')
    expect(agent.readOnly || agent.disabled).toBe(true)
  })

  it('shows the chosen policy in the dropdown', () => {
    render(<Harness policy={ToolCallPolicy.AUTO_APPROVE} />)
    expect(screen.getByText('Auto', { selector: 'span' })).toBeInTheDocument()
  })

  it('keeps approval in Agent access: no Tool permissions heading, no Tool calls label', () => {
    render(<Harness />)
    expect(screen.queryByRole('heading', { name: 'Tool permissions' })).toBeNull()
    expect(screen.queryByText('Tool calls:')).toBeNull()
    const access = sectionOf('Agent access')
    expect(access.textContent).toContain('Approval of outgoing requests')
    expect(access.textContent).toContain('No public hosts configured')
  })

  it('offers Manual, Guarded and Auto for outgoing requests with the CodeMinion subtitles, and writes the policy', async () => {
    render(<Harness />)
    expect(screen.getByText('Outgoing requests:')).toBeInTheDocument()
    const trigger = screen.getByText('Manual', { selector: 'span' })
    await userEvent.click(trigger.closest('[data-pc-name="dropdown"]') as HTMLElement)
    const panel = await waitFor(() => {
      const found = document.querySelector('[data-pc-section="panel"]')
      if (!found) throw new Error('policy panel did not open')
      return found as HTMLElement
    })
    // the panel is still mid-transition in jsdom, so its items count as hidden
    const options = within(panel).getAllByRole('option', { hidden: true })
    expect(options.map((o) => o.getAttribute('aria-label'))).toEqual(['Manual', 'Guarded', 'Auto'])
    expect(within(panel).getByText('Every request waits for your approval.')).toBeTruthy()
    expect(within(panel).getByText('Requests run without confirmation.')).toBeTruthy()
    await userEvent.click(options[1])
    expect(latest.tool_call_policy).toBe(ToolCallPolicy.APPROVE_FOR_ME)
  })

  it('shows a stored approve_for_me as Guarded', () => {
    render(<Harness policy={ToolCallPolicy.APPROVE_FOR_ME} />)
    expect(screen.getByText('Guarded', { selector: 'span' })).toBeInTheDocument()
    expect(latest.tool_call_policy).toBe(ToolCallPolicy.APPROVE_FOR_ME)
  })

  it('starts with no repository rows and can remove the last one', async () => {
    render(<Harness />)
    expect(latest.codeminion.repositories).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: /add repository/i }))
    expect(latest.codeminion.repositories).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: /remove repository 1/i }))
    expect(latest.codeminion.repositories).toHaveLength(0)
  })

  it('cannot add a 21st repository', () => {
    const repositories = Array.from({ length: 20 }, (_, i) => ({ url: `https://g/r${i}.git` }))
    render(<Harness codeminion={{ repositories }} />)
    expect(screen.getByRole('button', { name: /add repository/i })).toBeDisabled()
  })

  it('edits a repository url', async () => {
    render(<Harness codeminion={{ repositories: [{ url: '' }] }} />)
    await userEvent.type(screen.getByLabelText('Repository 1 URL'), 'https://g/a.git')
    expect(latest.codeminion.repositories[0].url).toBe('https://g/a.git')
  })

  it('edits a repository name', async () => {
    render(<Harness codeminion={{ repositories: [{ url: '' }] }} />)
    await userEvent.type(screen.getByLabelText('Repository 1 name'), 'app')
    expect(latest.codeminion.repositories[0].name).toBe('app')
  })

  it('shows a loaded repository name', () => {
    render(<Harness codeminion={{ repositories: [{ url: 'https://g/a.git', name: 'app' }] }} />)
    expect(screen.getByLabelText<HTMLInputElement>('Repository 1 name').value).toBe('app')
  })

  const group = (name: string) => screen.getByRole('group', { name })
  const agentList = () => group('Integrations for the agent')
  const setupList = () => group('Integrations for setup')
  const addRow = async (list: HTMLElement, type: string) => {
    await userEvent.click(within(list).getByRole('button', { name: 'Add integration' }))
    const types = within(list).getAllByRole('combobox', { name: /type$/ })
    await userEvent.selectOptions(types.at(-1)!, type)
  }
  const lastDropdown = (list: HTMLElement) => {
    const all = within(list).getAllByTestId('integration-dropdown')
    return all.at(-1)!
  }

  it('shows the agent integration list with its hint', () => {
    render(<Harness />)
    expect(agentList()).toBeInTheDocument()
    expect(
      within(agentList()).getByText(
        'Others who run this CodeMinion can use only project integrations'
      )
    ).toBeInTheDocument()
  })

  it('adds git and Jira rows, several per type, holding ids only', async () => {
    render(<Harness />)
    await addRow(agentList(), 'git')
    const gitDropdown = lastDropdown(agentList())
    expect(gitDropdown.dataset.clearable).toBe('false')
    // Personal and project integrations of this project (or global) are offered alike
    expect(within(gitDropdown).getByText('pick proj-git')).toBeInTheDocument()
    expect(within(gitDropdown).queryByText('pick other-project')).toBeNull()
    expect(within(gitDropdown).queryByText('pick jira-1')).toBeNull()
    await userEvent.click(within(gitDropdown).getByText('pick git-1'))

    await addRow(agentList(), 'jira')
    await userEvent.click(within(lastDropdown(agentList())).getByText('pick jira-1'))

    await addRow(agentList(), 'git')
    // An id chosen in another row is not offered again
    expect(within(lastDropdown(agentList())).queryByText('pick git-1')).toBeNull()
    await userEvent.click(within(lastDropdown(agentList())).getByText('pick proj-git'))

    expect(latest.codeminion.integrations).toEqual(['git-1', 'jira-1', 'proj-git'])
  })

  it('changing a row type clears its id', async () => {
    render(<Harness codeminion={{ integrations: ['git-1'] }} />)
    const type = within(agentList()).getByRole('combobox', { name: /type$/ })
    expect(type).toHaveValue('git')
    await userEvent.selectOptions(type, 'jira')
    expect(latest.codeminion.integrations).toEqual([])
    expect(within(agentList()).getByText('selected:none')).toBeInTheDocument()
  })

  it("names each row's integration selector after the row", async () => {
    render(<Harness codeminion={{ integrations: ['git-1'], setup_integrations: [] }} />)
    expect(
      within(agentList()).getByRole('group', { name: 'agent integration 1 integration' })
    ).toBeInTheDocument()
    await addRow(setupList(), 'jira')
    expect(
      within(setupList()).getByRole('group', { name: 'setup integration 1 integration' })
    ).toBeInTheDocument()
  })

  it('opens the new-integration popup for the row type', async () => {
    const onAdd = vi.fn()
    render(<Harness onAddIntegration={onAdd} codeminion={{ setup_integrations: [] }} />)
    await addRow(setupList(), 'jira')
    await userEvent.click(within(lastDropdown(setupList())).getByText('add new'))
    expect(onAdd).toHaveBeenCalledWith('jira')
  })

  it('loads integration settings when it mounts', () => {
    render(<Harness />)
    expect(settingsStore.indexSettings).toHaveBeenCalled()
  })

  it('shows an unresolved id neutrally until the settings load', () => {
    vi.mocked(settingsStore.indexSettings).mockReturnValue(new Promise(() => {}))
    render(<Harness codeminion={{ integrations: ['gone'] }} />)
    expect(screen.getByText('gone')).toBeInTheDocument()
    expect(screen.queryByText(/no longer available/i)).toBeNull()
  })

  it('marks an unknown integration id unavailable and keeps it in the value', async () => {
    render(<Harness codeminion={{ integrations: ['git-1', 'gone'] }} />)
    expect(await screen.findByText(/no longer available/i)).toBeInTheDocument()
    expect(screen.getByText('gone')).toBeInTheDocument()
    expect(latest.codeminion.integrations).toEqual(['git-1', 'gone'])
  })

  describe.each([
    ['agent', agentList, { integrations: ['git-1'] }, 'agent integration'],
    ['setup', setupList, { setup_integrations: ['git-1'] }, 'setup integration'],
  ])('an id from another project in the %s picker', (_name, list, codeminion, itemName) => {
    it('shows an out-of-project row with Remove after the project changes', async () => {
      const { rerender } = render(<Harness codeminion={codeminion} />)
      expect(within(list()).queryByText(/another project/i)).toBeNull()

      rerender(<Harness codeminion={codeminion} project="elsewhere" />)

      expect(await within(list()).findByText(/belongs to another project/i)).toBeInTheDocument()
      expect(within(list()).getByText('git-1')).toBeInTheDocument()
      expect(within(list()).queryByText(/no longer available/i)).toBeNull()
      expect(within(list()).queryByRole('combobox', { name: /type$/ })).toBeNull()

      await userEvent.click(screen.getByRole('button', { name: `Remove ${itemName} 1` }))
      expect(within(list()).queryByText(/another project/i)).toBeNull()
    })
  })

  it('removes an unavailable integration id', async () => {
    render(<Harness codeminion={{ integrations: ['git-1', 'gone'] }} />)
    await userEvent.click(screen.getByRole('button', { name: /remove agent integration 2/i }))
    expect(latest.codeminion.integrations).toEqual(['git-1'])
  })

  it('stops adding rows at 20 integrations', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `id-${i}`)
    render(<Harness codeminion={{ integrations: ids }} />)
    expect(within(agentList()).getByRole('button', { name: 'Add integration' })).toBeDisabled()
  })

  it('edits the separate setup list', async () => {
    render(<Harness codeminion={{ setup_integrations: [] }} />)
    await addRow(setupList(), 'git')
    await userEvent.click(within(lastDropdown(setupList())).getByText('pick git-1'))
    expect(latest.codeminion.setup_integrations).toEqual(['git-1'])
    await userEvent.click(screen.getByRole('button', { name: /remove setup integration 1/i }))
    expect(latest.codeminion.setup_integrations).toEqual([])
  })

  it('adds, edits and removes Claude Code plugin rows', async () => {
    render(<Harness />)
    const block = screen.getByRole('group', { name: 'Claude Code plugins' })
    await userEvent.click(within(block).getByRole('button', { name: 'Add plugin' }))
    await userEvent.type(
      within(block).getByLabelText('Plugin 1 marketplace'),
      'https://git.example.com/grp/skills.git'
    )
    await userEvent.type(within(block).getByLabelText('Plugin 1 name'), 'sdlc-factory')
    expect(latest.codeminion.plugins).toEqual([
      { marketplace: 'https://git.example.com/grp/skills.git', plugin: 'sdlc-factory' },
    ])
    await userEvent.click(within(block).getByRole('button', { name: 'Remove plugin 1' }))
    expect(latest.codeminion.plugins).toEqual([])
  })

  it('cannot add a 21st plugin', () => {
    const plugins = Array.from({ length: 20 }, (_, i) => ({
      marketplace: 'https://g/m.git',
      plugin: `p${i}`,
    }))
    render(<Harness codeminion={{ plugins }} />)
    expect(screen.getByRole('button', { name: 'Add plugin' })).toBeDisabled()
  })

  it('edits the setup script in a code editor', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByRole('textbox', { name: 'codeminion_setup_script' }), 'npm ci')
    expect(latest.codeminion.setup_script).toBe('npm ci')
  })

  it('expands the setup script into a large editor that edits the same script', async () => {
    render(<Harness codeminion={{ setup_script: 'npm ci' }} />)
    await userEvent.click(screen.getByRole('button', { name: /expand/i }))

    const expanded = await screen.findByRole('textbox', {
      name: 'codeminion_setup_script_expanded',
    })
    expect(expanded).toHaveValue('npm ci')
    await userEvent.type(expanded, ' && npm test')
    expect(latest.codeminion.setup_script).toBe('npm ci && npm test')

    await userEvent.click(screen.getByRole('button', { name: /collapse/i }))
    expect(screen.getByRole('textbox', { name: 'codeminion_setup_script' })).toHaveValue(
      'npm ci && npm test'
    )
  })

  describe('a row that fails validation', () => {
    const header = (title: string) =>
      screen.getByRole('heading', { name: title }).closest('[role="tab"], a, [aria-expanded]')!
    const isOpen = (title: string) =>
      sectionOf(title).querySelector('[aria-expanded]')!.getAttribute('aria-expanded') === 'true'
    const collapse = async (title: string) => {
      await userEvent.click(header(title))
      expect(isOpen(title)).toBe(false)
    }
    const save = () => userEvent.click(screen.getByRole('button', { name: 'Save form' }))

    it('opens the collapsed Agent accordion when a plugin row fails validation', async () => {
      render(<Harness withSave codeminion={{ plugins: [{ marketplace: '', plugin: 'p' }] }} />)
      await collapse('Agent')
      await save()
      await waitFor(() => expect(isOpen('Agent')).toBe(true))
      expect(within(sectionOf('Agent')).getByText('Required', { exact: false })).toBeVisible()
    })

    it('opens the collapsed Repositories accordion when a repository row fails validation', async () => {
      render(<Harness withSave codeminion={{ repositories: [{ url: '' }] }} />)
      await collapse('Repositories')
      await save()
      await waitFor(() => expect(isOpen('Repositories')).toBe(true))
      expect(within(sectionOf('Repositories')).getByText('URL is required')).toBeVisible()
    })

    it('does not reopen an accordion the user collapses again', async () => {
      render(<Harness withSave codeminion={{ repositories: [{ url: '' }] }} />)
      await save()
      await collapse('Repositories')
      expect(isOpen('Repositories')).toBe(false)
    })

    it('leaves the Agent accordion collapsed when only a repository row fails', async () => {
      render(<Harness withSave codeminion={{ repositories: [{ url: '' }] }} />)
      await collapse('Agent')
      await save()
      await waitFor(() => expect(isOpen('Repositories')).toBe(true))
      expect(isOpen('Agent')).toBe(false)
    })
  })
  it('keeps the setup block open after its last host is removed', async () => {
    render(
      <Harness
        codeminion={{ setup_integrations: null, public_hosts: { setup: ['npm'], work: [] } }}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Remove npm' }))
    expect(setupSwitch()).toBeChecked()
    expect(screen.getByRole('group', { name: 'Integrations for setup' })).toBeInTheDocument()
    expect(latest.codeminion.public_hosts.setup).toEqual([])
    expect(latest.codeminion.setup_integrations).toBeNull()
  })

  it('closes the setup block when the switch goes off after the last host was removed', async () => {
    render(
      <Harness
        codeminion={{ setup_integrations: null, public_hosts: { setup: ['npm'], work: [] } }}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Remove npm' }))
    await userEvent.click(setupSwitch())
    expect(setupSwitch()).not.toBeChecked()
    expect(screen.queryByRole('group', { name: 'Integrations for setup' })).toBeNull()
    expect(latest.codeminion.setup_integrations).toBeNull()
    expect(latest.codeminion.public_hosts.setup).toEqual([])
  })
})

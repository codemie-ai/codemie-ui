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

import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Thought from '@/components/Thought/Thought'
import { ToolCallAction } from '@/types/chatGeneration'
import { ChatMessage, ThoughtAuthorType, Thought as ThoughtType } from '@/types/entity/conversation'
import { hidesToolOutputs } from '@/utils/chatHelpers'

import { createThoughtView } from '../thoughtView'

const { mockChatGenerationStore } = vi.hoisted(() => ({
  mockChatGenerationStore: {
    decideToolCall: vi.fn(async (): Promise<void> => undefined),
    toolCallChoices: {} as Record<string, string>,
  },
}))

vi.mock('@/store/chatGeneration', () => ({ chatGenerationStore: mockChatGenerationStore }))

const APPROVAL_ID = 'apr-1'
const RAW_SCOPE = JSON.stringify({
  repo: 'grp/app',
  refs: { 'refs/heads/fix-build': 'abc1234def' },
})

const approvalThought = (overrides: Partial<ThoughtType> = {}): ThoughtType => ({
  id: APPROVAL_ID,
  author_name: 'Git push',
  author_type: ThoughtAuthorType.Tool,
  message: 'Waiting for your decision',
  in_progress: false,
  interrupted: true,
  input_text: RAW_SCOPE,
  metadata: { kind: 'codeminion_approval', approval_id: APPROVAL_ID, approval_kind: 'git_push' },
  source: 'gateway',
  ...overrides,
})

const renderThought = (
  thought: ThoughtType,
  message: Partial<ChatMessage> = {},
  stepView: 'default' | 'codeminion' = 'codeminion'
) => {
  const fullMessage = {
    inProgress: true,
    thoughts: [thought],
    ...message,
  } as ChatMessage
  const getView = createThoughtView({
    message: fullMessage,
    hideToolOutputs: false,
    canShowDecision: true,
    choices: {},
    stepView,
  })
  return render(<Thought thought={thought} getView={getView} />)
}

const allowButton = () => screen.queryByRole('button', { name: /allow/i })
const denyButton = () => screen.queryByRole('button', { name: /deny/i })

describe('createThoughtView in a CodeMinion chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockChatGenerationStore.decideToolCall.mockImplementation(async () => undefined)
  })

  it('offers Allow/Deny on a waiting gateway thought', () => {
    renderThought(approvalThought())

    expect(allowButton()).not.toBeNull()
    expect(denyButton()).not.toBeNull()
  })

  it('offers no Allow/Deny on an agent thought carrying interrupted: an agent cannot ask the user', () => {
    renderThought(approvalThought({ source: 'agent' }))

    expect(allowButton()).toBeNull()
    expect(denyButton()).toBeNull()
  })

  it('offers no Allow/Deny on a thought that is not waiting', () => {
    renderThought(approvalThought({ interrupted: false }))

    expect(allowButton()).toBeNull()
    expect(denyButton()).toBeNull()
  })

  describe('the step view of the turn, not of the chat', () => {
    const agentText = (id: string): ThoughtType => ({
      id,
      author_name: 'Agent',
      author_type: ThoughtAuthorType.Assistant,
      message: 'Now pushing.',
      in_progress: false,
    })
    const done = { inProgress: false }

    it.each(['agent:text:1', 'agent:process:p:text:2'])(
      'renders %s as text in its place in the codeminion view',
      (id) => {
        renderThought(agentText(id), done, 'codeminion')

        expect(screen.getByText('Now pushing.')).toBeInTheDocument()
        expect(screen.queryByRole('button')).toBeNull()
      }
    )

    it.each(['agent:text:1', 'agent:process:p:text:2'])(
      'renders %s as on main in the default view',
      (id) => {
        renderThought(agentText(id), done, 'default')

        expect(screen.getByRole('button', { name: 'Agent' })).toBeInTheDocument()
      }
    )

    it('keeps a gateway approval as on main in the default view, Allow/Deny included', () => {
      renderThought(approvalThought(), {}, 'default')

      expect(screen.getByRole('button', { name: 'Git push' })).toBeInTheDocument()
      expect(allowButton()).toBeEnabled()
      expect(denyButton()).toBeEnabled()
      expect(screen.queryByTestId('approval-git-push')).toBeNull()
    })
  })

  it('offers enabled Allow/Deny on a gateway approval while the turn awaits the user', () => {
    renderThought(approvalThought())

    expect(allowButton()).not.toBeNull()
    expect(allowButton()).toBeEnabled()
    expect(denyButton()).toBeEnabled()
  })

  it('keeps Allow/Deny disabled while this tab reads a live stream of the turn', () => {
    renderThought(approvalThought(), { reading: true })

    expect(allowButton()).toBeDisabled()
    expect(denyButton()).toBeDisabled()
  })

  it('shows the formatted scope in place of the raw input', () => {
    renderThought(approvalThought())

    expect(screen.getAllByText(/Branch: fix-build/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/abc1234/).length).toBeGreaterThan(0)
    expect(screen.queryByText(RAW_SCOPE)).toBeNull()
    expect(screen.queryByText(/refs\/heads/)).toBeNull()
  })

  it('shows a git push card as its branch → commit table, open while it waits', () => {
    renderThought(approvalThought())

    expect(screen.getByTestId('approval-git-push')).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'fix-build' })).toBeInTheDocument()
  })

  it('shows an http write card as its request, with the gateway request body from metadata', () => {
    renderThought(
      approvalThought({
        author_name: 'API write',
        input_text: JSON.stringify({
          method: 'POST',
          url: 'https://jira.example.com/rest/api/2/issue',
        }),
        metadata: {
          kind: 'codeminion_approval',
          approval_id: APPROVAL_ID,
          approval_kind: 'http_write',
          integration_name: 'Team Jira',
          request: { body: '{"fields":{"summary":"Fix"}}' },
        },
      })
    )

    expect(screen.getByTestId('approval-http-write')).toHaveTextContent('Team Jira')
    expect(screen.getByText(/"summary": "Fix"/)).toBeInTheDocument()
    expect(screen.queryByText(/binding_kind|"method"/)).toBeNull()
  })

  it('decides at once and disables the buttons while the decision is in flight', async () => {
    let fail: (error: Error) => void = () => undefined
    mockChatGenerationStore.decideToolCall.mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject
        })
    )
    renderThought(approvalThought())

    fireEvent.click(allowButton()!)
    fireEvent.click(denyButton()!)

    expect(mockChatGenerationStore.decideToolCall).toHaveBeenCalledTimes(1)
    expect(mockChatGenerationStore.decideToolCall).toHaveBeenCalledWith(
      APPROVAL_ID,
      ToolCallAction.ALLOW
    )
    expect(allowButton()).toBeDisabled()
    expect(denyButton()).toBeDisabled()

    await act(async () => {
      fail(new Error('approval_closed'))
    })

    expect(allowButton()).toBeEnabled()
    expect(denyButton()).toBeEnabled()
  })

  it('marks a gateway thought as verified', () => {
    renderThought(
      approvalThought({ id: 'gw:7', interrupted: false, metadata: {}, author_name: 'Gateway ✓' }),
      { inProgress: false }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Gateway' }))

    expect(screen.getByText('Verified by the gateway')).toBeInTheDocument()
  })

  it('does not mark an agent thought authored "Gateway" as verified', () => {
    renderThought(
      approvalThought({
        id: 'agent:7',
        interrupted: false,
        metadata: {},
        author_name: 'Gateway ✓',
        source: 'agent',
      }),
      { inProgress: false }
    )

    fireEvent.click(screen.getByRole('button', { name: 'Gateway ✓' }))
    expect(screen.queryByText(/verified/i)).toBeNull()
  })

  describe('the thoughts list', () => {
    const step = (overrides: Partial<ThoughtType>): ThoughtType => ({
      id: 'agent:tc-1',
      author_name: 'Terminal',
      author_type: ThoughtAuthorType.Tool,
      message: 'done',
      in_progress: false,
      ...overrides,
    })
    const gateway = (allowed: boolean, extra: Partial<ThoughtType> = {}) =>
      step({
        id: 'gw:7',
        author_name: allowed ? 'Gateway ✓' : 'Gateway ✗',
        message: allowed ? '`POST /push`' : '`POST /push — approval_required`',
        metadata: { kind: 'gateway_verified' },
        source: 'gateway',
        ...extra,
      })
    const icon = (container: HTMLElement) =>
      container.querySelector<HTMLElement>('[data-icon]')?.dataset.icon
    const done = { inProgress: false }

    it.each([
      ['a gateway record', gateway(true), 'gateway'],
      ['a gateway approval', approvalThought(), 'gateway'],
      ['the setup', step({ id: 'setup', author_name: 'Setup' }), 'setup'],
      ['a repository clone', step({ id: 'setup:clone:app', author_name: 'Clone app' }), 'clone'],
      ['the plugins', step({ id: 'setup:plugins', author_name: 'Plugins' }), 'plugins'],
      ['the setup script', step({ id: 'setup:script', author_name: 'Setup script' }), 'script'],
      ['a later setup run', step({ id: 'setup:2', author_name: 'Setup' }), 'setup'],
      [
        'a clone in a later setup run',
        step({ id: 'setup:2:clone:app', author_name: 'Clone app' }),
        'clone',
      ],
      [
        'plugins in a later setup run',
        step({ id: 'setup:2:plugins:x', author_name: 'Plugin x' }),
        'plugins',
      ],
      [
        'a script in a later setup run',
        step({ id: 'setup:2:script', author_name: 'Setup script' }),
        'script',
      ],
      [
        'a subagent',
        step({
          author_name: 'Task',
          children: [step({ id: 'agent:tc-1:message', author_name: 'Agent' })],
        }),
        'subagent',
      ],
      ['a tool call', step({}), 'tool'],
    ])('gives %s its own icon', (_, thought, expected) => {
      const { container } = renderThought(thought, done)

      expect(icon(container)).toBe(expected)
    })

    it('folds a long setup log the way a long tool output folds', () => {
      const log = Array.from({ length: 70 }, (_, i) => `step ${i + 1}`).join('\n')
      renderThought(
        step({ id: 'setup:script', author_name: 'Setup script', message: log, in_progress: true }),
        done
      )

      expect(screen.getByRole('button', { name: 'Show 30 hidden lines' })).toBeInTheDocument()
      expect(screen.getByText('step 1')).toBeInTheDocument()
      expect(screen.queryByText('step 30')).toBeNull()
      expect(screen.getByText('step 70')).toBeInTheDocument()
    })

    it("shows a tool call's arguments in the row and in full as its input, then its calls, then the result", () => {
      const args = { command: 'git push origin fix-build', description: 'Push the fix' }
      renderThought(
        step({
          input_text: JSON.stringify(args),
          message: 'Everything up-to-date',
          children: [gateway(true, { message: '`GET https://h/a.git/info/refs`' })],
        }),
        done
      )
      const header = screen.getByRole('button', { name: 'Terminal' })
      expect(header).toHaveTextContent('git push origin fix-build')
      expect(header).not.toHaveTextContent('"command"')

      fireEvent.click(header)
      const body = header.parentElement!.textContent ?? ''
      const input = body.indexOf('Input:')
      const call = body.indexOf('GET https://h/a.git/info/refs')
      const result = body.indexOf('Result:')
      expect(input).toBeGreaterThan(-1)
      expect(input).toBeLessThan(call)
      expect(call).toBeLessThan(result)
      expect(screen.getByText(/"command": "git push origin fix-build"/)).toBeInTheDocument()
      expect(screen.getByText('Everything up-to-date')).toBeInTheDocument()
    })

    it('shows a call without a command as its arguments on one line', () => {
      renderThought(step({ input_text: JSON.stringify({ file_path: '/var/work/a.txt' }) }), done)

      expect(screen.getByRole('button', { name: 'Terminal' })).toHaveTextContent(
        '{"file_path":"/var/work/a.txt"}'
      )
    })

    it.each([
      ['a finished', '```console\nabc HEAD\ndef refs/heads/main\n```'],
      ['a streaming', '```console\nabc HEAD\ndef refs/heads/main\n'],
    ])('shows %s fenced tool output as its lines, without the fence', (_, output) => {
      renderThought(step({ input_text: '{"command":"git ls-remote"}', message: output }), done)
      fireEvent.click(screen.getByRole('button', { name: 'Terminal' }))
      const body = screen.getByRole('button', { name: 'Terminal' }).parentElement!.textContent ?? ''

      expect(body).toContain('abc HEAD')
      expect(body).not.toContain('```')
    })

    it('shows no Input while a tool call has only empty arguments', () => {
      renderThought(step({ input_text: '{}', message: '' }), done)
      const header = screen.getByRole('button', { name: 'Terminal' })
      expect(header).not.toHaveTextContent('{}')

      fireEvent.click(header)
      expect(screen.queryByText('Input:')).toBeNull()
    })

    it('shows no empty Result under a step that only holds other steps', () => {
      renderThought(
        step({
          id: 'setup',
          author_name: 'Setup',
          message: '',
          children: [step({ id: 'setup:script', author_name: 'Setup script', message: 'ok' })],
        }),
        done
      )
      fireEvent.click(screen.getByRole('button', { name: 'Setup' }))

      expect(screen.queryAllByText('Result:')).toHaveLength(0)
    })

    it('shows the agent text between tool calls as plain text, with no row', () => {
      renderThought(
        step({
          id: 'agent:text:4',
          author_type: ThoughtAuthorType.Assistant,
          author_name: '',
          message: 'Now pushing.',
        }),
        done
      )

      expect(screen.getByText('Now pushing.')).toBeInTheDocument()
      expect(screen.queryByRole('button')).toBeNull()
    })

    it('titles a subagent by its task, gives its prompt as the input and its text in place', () => {
      renderThought(
        step({
          id: 'agent:tc-task',
          author_name: 'Task',
          input_text: JSON.stringify({
            description: 'Check the remote branches',
            prompt: 'List the remote branches.',
            subagent_type: 'general-purpose',
          }),
          message: 'main and fix-build exist on the remote.',
          children: [
            step({ id: 'agent:tc-sub-1', author_name: 'Terminal' }),
            step({
              id: 'agent:tc-task:text:1',
              author_name: 'Agent',
              author_type: ThoughtAuthorType.Assistant,
              message: 'Both branches are there.',
            }),
          ],
        }),
        done
      )
      fireEvent.click(screen.getByRole('button', { name: 'Subagent · Check the remote branches' }))

      // The prompt is the row's summary and the body's input
      expect(screen.getAllByText('List the remote branches.')).toHaveLength(2)
      expect(screen.getByText('Both branches are there.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Agent' })).toBeNull()
      expect(screen.getByText('main and fix-build exist on the remote.')).toBeInTheDocument()
    })

    it('names a subagent type other than general-purpose', () => {
      renderThought(
        step({
          id: 'agent:tc-task',
          author_name: 'Task',
          input_text: JSON.stringify({
            description: 'Review',
            prompt: 'p',
            subagent_type: 'code-reviewer',
          }),
          children: [step({ id: 'agent:tc-task:message', author_name: 'Agent', message: 'x' })],
        }),
        done
      )

      expect(
        screen.getByRole('button', { name: 'Subagent · code-reviewer · Review' })
      ).toBeInTheDocument()
    })

    it('shows an allowed gateway record once: plain title, the native success status', () => {
      renderThought(gateway(true), done)

      const header = screen.getByRole('button', { name: 'Gateway' })
      expect(header).not.toHaveTextContent(/[✓✗]/)
      expect(header).toHaveTextContent('Success')
    })

    it('shows a refused gateway record in the native error state, with no ✗ in the title', () => {
      renderThought(gateway(false), done)

      const header = screen.getByRole('button', { name: 'Gateway' })
      expect(header).not.toHaveTextContent(/[✓✗]/)
      expect(header).toHaveTextContent('Denied')
      expect(header).not.toHaveTextContent('Success')
    })

    it('shows no outcome on a gateway record still being decided', () => {
      renderThought(
        gateway(true, { author_name: 'Gateway', in_progress: true, message: '`POST https://h/a`' }),
        done
      )
      fireEvent.click(screen.getByRole('button', { name: 'Gateway' }))

      expect(screen.queryByText('Allowed')).toBeNull()
      expect(screen.queryByText(/Refused/)).toBeNull()
    })

    it('shows a gateway record request in the row and as an HTTP exchange, with no backticks', () => {
      renderThought(
        gateway(false, {
          message:
            '`POST https://bot:pw@h.example/a.git/git-receive-pack?service=x — approval_required`',
        }),
        done
      )

      const header = screen.getByRole('button', { name: 'Gateway' })
      expect(header).toHaveTextContent('POST https://h.example/a.git/git-receive-pack?service')
      fireEvent.click(header)
      expect(
        screen.getAllByText(/POST https:\/\/h\.example\/a\.git\/git-receive-pack\?service/).length
      ).toBe(2)
      expect(screen.getByText('Refused: approval_required')).toBeInTheDocument()
      expect(document.body.textContent).not.toContain('`')
      expect(document.body.textContent).not.toContain('pw@')
    })

    it('says verified only in the expanded details, not in the collapsed row', () => {
      renderThought(gateway(true), done)

      const header = screen.getByRole('button', { name: 'Gateway' })
      expect(screen.queryByText(/verified/i)).toBeNull()
      expect(header.querySelector('[aria-label*="erified"]')).toBeNull()

      fireEvent.click(header)
      expect(screen.getByText('Verified by the gateway')).toBeInTheDocument()
    })
  })
})

describe('hide tool outputs in a mixed chat', () => {
  const chat = {
    assistantIds: ['bot', 'minion'],
    assistantData: [
      { id: 'bot', type: 'codemie' },
      { id: 'minion', type: 'codeminion' },
    ],
  } as any
  const toolThought = approvalThought({ id: 't-1', interrupted: false })

  const viewFor = (assistantId: string) => {
    const message = { inProgress: false, thoughts: [toolThought], assistantId } as ChatMessage
    return createThoughtView({
      message,
      hideToolOutputs: hidesToolOutputs(chat, message, true),
      canShowDecision: false,
      choices: {},
      stepView: assistantId === 'minion' ? 'codeminion' : 'default',
    })(toolThought)
  }

  it('keeps the CodeMinion thoughts visible with hide on', () => {
    expect(viewFor('minion').hidden).toBeFalsy()
  })

  it('hides the tool thoughts of the regular assistant with hide on', () => {
    expect(viewFor('bot').hidden).toBe(true)
  })
})

describe('the codeminion step view groups gateway reads', () => {
  const GITHUB = 'https://github.com/o/r.git/info/refs?service=git-upload-pack'
  const gatewayRead = (id: string): ThoughtType => ({
    id,
    parent_id: 'setup',
    author_name: 'Gateway ✓',
    author_type: ThoughtAuthorType.Tool,
    message: `\`GET ${GITHUB}\``,
    in_progress: false,
    metadata: { kind: 'gateway_verified' },
    source: 'gateway',
    children: [],
  })
  const reads = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => gatewayRead(`${prefix}:${i}`))
  const viewFor = (thought: ThoughtType) =>
    createThoughtView({
      message: { inProgress: true, thoughts: [thought] } as ChatMessage,
      hideToolOutputs: false,
      canShowDecision: true,
      choices: {},
      stepView: 'codeminion',
    })(thought)

  it('a setup step folds its six allowed reads of one host into one summary row', () => {
    const setup = {
      id: 'setup',
      author_name: 'Setup',
      author_type: 'System',
      message: '',
      in_progress: false,
      children: reads('gw', 6),
    } as ThoughtType

    const rows = viewFor(setup).groupChildren?.(setup.children ?? []) ?? []

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'summary', count: 6, host: 'github.com' })
  })

  it('an agent work step keeps each of its records as its own row', () => {
    const agent = {
      id: 'agent:work',
      author_name: 'Work',
      author_type: ThoughtAuthorType.Tool,
      message: '',
      in_progress: false,
      children: reads('gw', 6),
    } as ThoughtType

    expect(viewFor(agent).groupChildren).toBeUndefined()
  })
})

describe('background tasks in createThoughtView', () => {
  const exitCodeFor = (state: 'running' | 'completed' | 'failed' | 'stopped' | 'unknown') => {
    if (state === 'completed') return 0
    if (state === 'failed') return 1
    return null
  }

  const bgStep = (
    id: string,
    state: 'running' | 'completed' | 'failed' | 'stopped' | 'unknown',
    overrides: Partial<ThoughtType> = {}
  ): ThoughtType => ({
    id,
    author_name: `BG ${id}`,
    author_type: ThoughtAuthorType.Tool,
    message: state === 'running' ? 'working...' : 'finished',
    in_progress: state === 'running',
    metadata: {
      background_task: {
        task_id: id,
        kind: 'command',
        state,
        exit_code: exitCodeFor(state),
      },
    },
    ...overrides,
  })

  const buildView = (
    thoughts: ThoughtType[],
    options: {
      inProgress?: boolean
      choices?: Record<string, ToolCallAction>
      stoppedStepName?: string | null
      canShowDecision?: boolean
    } = {}
  ) =>
    createThoughtView({
      message: {
        inProgress: options.inProgress ?? false,
        thoughts,
      } as ChatMessage,
      hideToolOutputs: false,
      canShowDecision: options.canShowDecision ?? true,
      choices: options.choices ?? {},
      stoppedStepName: options.stoppedStepName,
      stepView: 'codeminion',
    })

  it('keeps post-turn running ancestors collapsed with In Progress status, but expands them during the turn', () => {
    const child = bgStep('bg-1', 'running', { parent_id: 'parent-1' })
    const parent: ThoughtType = {
      id: 'parent-1',
      author_name: 'Parent',
      author_type: ThoughtAuthorType.Tool,
      message: 'started bg',
      in_progress: false,
      children: [child],
    }

    const postTurnView = buildView([parent], { inProgress: false })
    expect(postTurnView(parent).forceExpanded).toBeFalsy()
    expect(postTurnView(parent).status).toEqual({ status: 'in_progress', label: 'In Progress' })
    expect(postTurnView(child).pinExpanded).toBe(false)

    const inTurnView = buildView([parent], { inProgress: true })
    expect(inTurnView(parent).forceExpanded).toBe(true)
    expect(inTurnView(parent).status).toEqual({ status: 'in_progress', label: 'In Progress' })
    expect(inTurnView(child).pinExpanded).toBeUndefined()
  })

  it('allows toggling a post-turn running background step off waitingPathIds', () => {
    const child = bgStep('bg-1', 'running')
    const getView = buildView([child], { inProgress: false })
    const { container } = render(<Thought thought={child} getView={getView} />)

    const header = screen.getByRole('button', { name: 'BG bg-1' })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(header.className).not.toContain('rounded-b-none')
    expect(container.querySelector('svg.size-4.min-w-4')).toBeInTheDocument()
    expect(screen.queryByText('working...')).toBeNull()

    fireEvent.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(header.className).toContain('rounded-b-none')
    expect(screen.getByText('working...')).toBeInTheDocument()

    fireEvent.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('working...')).toBeNull()
  })

  it('handles coexistence of a waiting approval and a running background descendant', () => {
    const runningBg = bgStep('bg-run', 'running', { parent_id: 'root' })
    const approval = approvalThought({ id: 'apr-bg', parent_id: 'root' })
    const root: ThoughtType = {
      id: 'root',
      author_name: 'Root',
      author_type: ThoughtAuthorType.Tool,
      message: '',
      in_progress: false,
      children: [runningBg, approval],
    }

    const getView = buildView([root], { inProgress: false })
    // Root is on waitingPathIds so it stays expanded, and running descendant beats Waiting
    expect(getView(root).forceExpanded).toBe(true)
    expect(getView(root).status).toEqual({ status: 'in_progress', label: 'In Progress' })
    // Running background sibling off waitingPathIds is collapsible
    expect(getView(runningBg).pinExpanded).toBe(false)
    // Approval itself stays forced open
    expect(getView(approval).forceExpanded).toBe(true)

    // A running background step that itself owns a waiting approval stays pinned open
    const nestedApproval = approvalThought({ id: 'apr-nested', parent_id: 'bg-parent' })
    const bgParent = bgStep('bg-parent', 'running', { children: [nestedApproval] })
    const nestedView = buildView([bgParent], { inProgress: false })
    expect(nestedView(bgParent).forceExpanded).toBe(true)
    expect(nestedView(bgParent).pinExpanded).toBeUndefined()
  })

  it('applies resolveBackgroundOutcome badges in strict precedence order', () => {
    // 1. Basic terminal background outcomes
    const completed = bgStep('bg-ok', 'completed')
    const failed = bgStep('bg-fail', 'failed')
    const stopped = bgStep('bg-stop', 'stopped')
    const unknown = bgStep('bg-unk', 'unknown')
    const basicView = buildView([completed, failed, stopped, unknown])
    expect(basicView(completed).status).toEqual({ status: 'success', label: 'Success' })
    expect(basicView(failed).status).toEqual({ status: 'error', label: 'Failed' })
    expect(basicView(stopped).status).toEqual({ status: 'warning', label: 'Stopped' })
    expect(basicView(unknown).status).toEqual({ status: 'not_started', label: 'Ended' })

    // 2. Failed/stopped parent keeps its own terminal status ahead of running descendant (#7),
    // while a non-failed parent with a running descendant shows In Progress
    const runningChild = bgStep('bg-child-run', 'running', { parent_id: 'bg-failed-parent' })
    const failedParent = bgStep('bg-failed-parent', 'failed', { children: [runningChild] })
    expect(buildView([failedParent])(failedParent).status).toEqual({
      status: 'error',
      label: 'Failed',
    })
    const stoppedParent = bgStep('bg-stopped-parent', 'stopped', {
      children: [bgStep('bg-child-run-2', 'running', { parent_id: 'bg-stopped-parent' })],
    })
    expect(buildView([stoppedParent])(stoppedParent).status).toEqual({
      status: 'warning',
      label: 'Stopped',
    })
    const completedParentWithRunning = bgStep('bg-done-parent', 'completed', {
      children: [bgStep('bg-child-run-3', 'running', { parent_id: 'bg-done-parent' })],
    })
    expect(buildView([completedParentWithRunning])(completedParentWithRunning).status).toEqual({
      status: 'in_progress',
      label: 'In Progress',
    })

    // 3. Failed / stopped / denied > waiting
    const approval = approvalThought({ id: 'apr-pause' })
    const stoppedEmpty = bgStep('bg-stop-empty', 'stopped', { message: '' })
    const failedEmpty = bgStep('bg-fail-empty', 'failed', { message: '' })
    const deniedGateway: ThoughtType = {
      id: 'gw-denied',
      author_name: 'Gateway ✗',
      author_type: ThoughtAuthorType.Tool,
      message: '',
      in_progress: false,
      metadata: { kind: 'gateway_verified' },
      source: 'gateway',
    }
    const pauseView = buildView([approval, stoppedEmpty, failedEmpty, deniedGateway])
    expect(pauseView(stoppedEmpty).status).toEqual({ status: 'warning', label: 'Stopped' })
    expect(pauseView(failedEmpty).status).toEqual({ status: 'error', label: 'Failed' })
    expect(pauseView(deniedGateway).status).toEqual({ status: 'error', label: 'Denied' })

    // 4. Waiting / chosen > completed / unknown
    const waitingChild = approvalThought({ id: 'apr-child', parent_id: 'bg-completed-parent' })
    const completedParent = bgStep('bg-completed-parent', 'completed', {
      children: [waitingChild],
    })
    const unknownParent = bgStep('bg-unknown-parent', 'unknown', {
      children: [approvalThought({ id: 'apr-child-2', parent_id: 'bg-unknown-parent' })],
    })
    const waitingView = buildView([completedParent, unknownParent])
    expect(waitingView(completedParent).status).toEqual({
      status: 'not_started',
      label: 'Waiting',
    })
    expect(waitingView(unknownParent).status).toEqual({
      status: 'not_started',
      label: 'Waiting',
    })

    // 5. Completed / unknown > stoppedStepId
    const unknownStopped = bgStep('bg-unk-stop', 'unknown', { author_name: 'Fetch Data' })
    const stoppedNameView = buildView([unknownStopped], { stoppedStepName: 'fetch_data' })
    expect(stoppedNameView(unknownStopped).status).toEqual({
      status: 'not_started',
      label: 'Ended',
    })
  })

  it('shows local Allow/Deny choice status even when the waiting step has in_progress: true (CR-002)', () => {
    const waitingInProgress = approvalThought({ id: 'apr-in-prog', in_progress: true })
    const getView = buildView([waitingInProgress], {
      inProgress: true,
      choices: { 'apr-in-prog': ToolCallAction.ALLOW },
    })

    expect(getView(waitingInProgress).status).toEqual({
      status: 'not_started',
      label: 'Allowed',
    })
  })

  it('keeps gateway Denied badge when a denied gateway thought also carries aborted: true (CR-003)', () => {
    const deniedAborted: ThoughtType = {
      id: 'gw-denied-aborted',
      author_name: 'Gateway ✗',
      author_type: ThoughtAuthorType.Tool,
      message: '`POST /push — approval_required`',
      in_progress: false,
      aborted: true,
      metadata: { kind: 'gateway_verified' },
      source: 'gateway',
    }
    const getView = buildView([deniedAborted], { inProgress: false })

    expect(getView(deniedAborted).status).toEqual({
      status: 'error',
      label: 'Denied',
    })
  })

  it('hides empty agent:bg-turn:* background delivery wrapper thoughts while keeping metadata on the entry', () => {
    const delivery: ThoughtType = {
      id: 'agent:bg-turn:del-1',
      author_name: 'Background update',
      author_type: ThoughtAuthorType.Tool,
      message: '   ',
      in_progress: false,
      metadata: {
        background_delivery: {
          delivery_id: 'del-1',
          task_id: 'task-1',
          kind: 'command',
          continuing: false,
        },
      },
    }
    const getView = buildView([delivery])
    expect(getView(delivery).hidden).toBe(true)
  })

  it('renders non-empty background delivery thoughts with neutral non-Success Update badge', () => {
    const delivery: ThoughtType = {
      id: 'agent:bg-turn:del-2',
      author_name: 'Background update',
      author_type: ThoughtAuthorType.Tool,
      message: 'Build failed with exit code 1',
      in_progress: false,
      source: 'gateway',
      metadata: {
        background_delivery: {
          delivery_id: 'del-2',
        },
      },
    }
    const getView = buildView([delivery])
    const view = getView(delivery)
    expect(view.hidden).toBeFalsy()
    expect(view.verified).toBeFalsy()
    expect(view.icon).toBe('tool')
    expect(view.status).toEqual({ status: 'not_started', label: 'Update' })
  })

  it('never styles gateway-updated background steps as gateway-verified shield cards and uses subagent icon for subagent kind', () => {
    const gwBgCmd = bgStep('agent:bg-1', 'stopped', { source: 'gateway' })
    const gwBgSub = bgStep('agent:bg-2', 'running', {
      source: 'gateway',
      metadata: {
        background_task: {
          task_id: 'sub-1',
          kind: 'subagent',
          state: 'running',
          exit_code: null,
        },
      },
    })
    const getView = buildView([gwBgCmd, gwBgSub])

    expect(getView(gwBgCmd).verified).toBeFalsy()
    expect(getView(gwBgCmd).icon).toBe('tool')
    expect(getView(gwBgCmd).status).toEqual({ status: 'warning', label: 'Stopped' })

    expect(getView(gwBgSub).verified).toBeFalsy()
    expect(getView(gwBgSub).icon).toBe('subagent')
  })

  it('keeps CodeMinion background view logic scoped to the codeminion stepView', () => {
    const stoppedBg = bgStep('agent:bg-3', 'stopped')
    const defaultView = createThoughtView({
      message: { inProgress: false, thoughts: [stoppedBg] } as ChatMessage,
      hideToolOutputs: false,
      canShowDecision: true,
      choices: {},
    })
    expect(defaultView(stoppedBg).status).toBeUndefined()
    expect(defaultView(stoppedBg).pinExpanded).toBeUndefined()
  })
})

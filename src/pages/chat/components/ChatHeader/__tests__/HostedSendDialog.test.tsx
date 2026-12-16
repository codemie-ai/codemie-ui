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

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import HostedSendDialog from '../HostedSendDialog'
import { clearUnresolvedSendKeys } from '../workspaceSendKeys'

import type { SendTarget } from '../workspaceTree'

const { mockWorkspaceStore, mockHostedStore, mockNavigate, mockUser } = vi.hoisted(() => ({
  mockWorkspaceStore: {
    files: [] as any[],
    isContentLoading: false,
    contentError: null as string | null,
    readFileContent: vi.fn().mockResolvedValue(null),
  },
  mockHostedStore: {
    workspaceSend: { loading: false, error: null },
    managedApplications: { loading: false, error: null as string | null },
    sendWorkspaceArtifact: vi.fn(),
    listManagedApplications: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
  },
  mockNavigate: vi.fn(),
  mockUser: { userId: 'u1' },
}))

vi.mock('valtio', () => ({
  proxy: (obj: any) => obj,
  useSnapshot: vi.fn((store) => store),
  subscribe: vi.fn(),
}))

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
}))

vi.mock('@/store/agentWorkspace', () => ({ agentWorkspaceStore: mockWorkspaceStore }))
vi.mock('@/store/chats', () => ({ chatsStore: { currentChat: { name: 'Chat', project: '' } } }))
vi.mock('@/store/user', () => ({
  userStore: { user: mockUser, getProjects: vi.fn().mockResolvedValue([{ name: 'proj' }]) },
}))
vi.mock('@/store/hostedApplications', () => ({
  hostedApplicationsStore: mockHostedStore,
  hostedErrorMessage: (error: Error) => error.message,
}))

vi.mock('@/components/form/Select', () => ({
  default: ({ id, value, options, onChangeValue, disabled }: any) => (
    <select
      data-testid={id}
      id={id}
      value={value}
      disabled={disabled}
      onChange={(event) => onChangeValue(event.target.value)}
    >
      <option value="" />
      {options.map((option: any) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}))

const { popupProps } = vi.hoisted(() => ({ popupProps: { current: null as any } }))

// Runs the real usePopupBusy over a minimal dialog so busy handling and focus are exercised.
vi.mock('@/components/Popup', async () => {
  const { usePopupBusy } = await vi.importActual<any>('@/components/Popup/usePopupBusy')
  const { useRef } = await vi.importActual<typeof import('react')>('react')
  return {
    default: function MockPopup(props: any) {
      const contentRef = useRef<HTMLDivElement>(null)
      const dialogRef = useRef<any>({ getContent: () => contentRef.current })
      const { handleHide } = usePopupBusy({
        busy: props.busy ?? false,
        hasBusyHint: false,
        visible: props.visible,
        onHide: props.onHide,
        dialogRef,
      })
      popupProps.current = { ...props, handleHide }
      return props.visible ? (
        <div>
          <div ref={contentRef} tabIndex={-1} data-testid="popup-content">
            {props.children}
          </div>
          {props.footerContent}
        </div>
      ) : null
    },
  }
})

vi.mock('@/components/ProjectSelector', () => ({
  default: ({ value, error, onChange }: any) => (
    <div>
      <button data-testid="pick-project" onClick={() => onChange('proj')}>
        {value || 'no project'}
      </button>
      {error && <span>{error}</span>}
    </div>
  ),
}))

const target: SendTarget = {
  kind: 'file',
  path: 'report.html',
  files: [{ path: 'report.html' } as any],
}

const field = (id: string) => document.getElementById(id) as HTMLInputElement

const renderDialog = () =>
  render(<HostedSendDialog target={target} conversationId="chat-1" onClose={vi.fn()} />)

describe('HostedSendDialog validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHostedStore.listManagedApplications.mockResolvedValue({ items: [], nextCursor: null })
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
  })

  it('marks name and description as required and keeps Send enabled', () => {
    renderDialog()

    expect(field('hosted-send-name')).toBeRequired()
    expect(field('hosted-send-description')).toBeRequired()
    expect(screen.getByTestId('hosted-send-confirm')).toBeEnabled()
  })

  it('shows required errors on Send and sends nothing', async () => {
    renderDialog()

    fireEvent.click(screen.getByTestId('hosted-send-confirm'))

    expect(await screen.findByText('Description is required')).toBeInTheDocument()
    expect(screen.getByText('Project is required')).toBeInTheDocument()
    expect(mockHostedStore.sendWorkspaceArtifact).not.toHaveBeenCalled()
  })

  it('requires the name once it is cleared', async () => {
    renderDialog()

    fireEvent.change(field('hosted-send-name'), { target: { value: '' } })
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))

    expect(await screen.findByText('Name is required')).toBeInTheDocument()
  })

  it('clears the description error when it is edited', async () => {
    renderDialog()
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))
    await screen.findByText('Description is required')

    fireEvent.change(field('hosted-send-description'), { target: { value: 'About' } })

    expect(screen.queryByText('Description is required')).not.toBeInTheDocument()
  })

  it('sends once every field is valid', async () => {
    mockHostedStore.sendWorkspaceArtifact.mockResolvedValue({ app_id: 'a1' })
    renderDialog()

    fireEvent.change(field('hosted-send-description'), { target: { value: ' About ' } })
    fireEvent.click(screen.getByTestId('pick-project'))
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))

    await waitFor(() => expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(1))
    expect(mockHostedStore.sendWorkspaceArtifact.mock.calls[0][0].new_app).toEqual({
      name: 'report',
      description: 'About',
      project: 'proj',
    })
  })
})

describe('HostedSendDialog dependency check', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHostedStore.listManagedApplications.mockResolvedValue({ items: [], nextCursor: null })
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
  })

  it('disables Send while the page is being checked', () => {
    mockWorkspaceStore.isContentLoading = true
    renderDialog()

    expect(screen.getByTestId('hosted-send-confirm')).toBeDisabled()
    expect(screen.getByTestId('hosted-send-references-checking')).toBeInTheDocument()
  })

  it('keeps Send enabled and says so when the check failed', () => {
    mockWorkspaceStore.contentError = 'Boom'
    renderDialog()

    expect(screen.getByTestId('hosted-send-confirm')).toBeEnabled()
    expect(screen.getByTestId('hosted-send-references-unchecked')).toBeInTheDocument()
  })
})

const app = (id: string) => ({ id, name: `App ${id}` } as any)

describe('HostedSendDialog version picker', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHostedStore.managedApplications = { loading: false, error: null }
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
  })

  const chooseNewVersion = () =>
    fireEvent.change(screen.getByTestId('hosted-send-mode'), { target: { value: 'new_version' } })

  it('follows next_cursor and lets the user pick an app from a later page', async () => {
    mockHostedStore.listManagedApplications
      .mockResolvedValueOnce({ items: [app('a1')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [app('a2')], nextCursor: null })
    mockHostedStore.sendWorkspaceArtifact.mockResolvedValue({ app_id: 'a2' })
    renderDialog()

    chooseNewVersion()
    await screen.findByText('App a1')
    expect(mockHostedStore.listManagedApplications).toHaveBeenLastCalledWith(null)
    expect(screen.queryByText('App a2')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('hosted-send-load-more-apps'))

    await screen.findByText('App a2')
    expect(mockHostedStore.listManagedApplications).toHaveBeenLastCalledWith('c1')
    expect(screen.getByText('App a1')).toBeInTheDocument()
    expect(screen.queryByTestId('hosted-send-load-more-apps')).not.toBeInTheDocument()

    fireEvent.change(screen.getByTestId('hosted-send-app'), { target: { value: 'a2' } })
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))

    await waitFor(() => expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(1))
    expect(mockHostedStore.sendWorkspaceArtifact.mock.calls[0][0].app_id).toBe('a2')
  })

  it('offers more pages instead of the empty message when a page has no managed apps', async () => {
    mockHostedStore.listManagedApplications.mockResolvedValueOnce({ items: [], nextCursor: 'c1' })
    renderDialog()

    chooseNewVersion()

    expect(await screen.findByTestId('hosted-send-load-more-apps')).toBeInTheDocument()
    expect(screen.queryByText(/do not manage any/)).not.toBeInTheDocument()
  })

  it('does not request another page while one is loading, and ignores repeated apps', async () => {
    let finish: (page: unknown) => void = () => undefined
    mockHostedStore.listManagedApplications
      .mockResolvedValueOnce({ items: [app('a1')], nextCursor: 'c1' })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve
        })
      )
    renderDialog()
    chooseNewVersion()
    await screen.findByText('App a1')

    fireEvent.click(screen.getByTestId('hosted-send-load-more-apps'))
    fireEvent.click(screen.getByTestId('hosted-send-load-more-apps'))
    expect(mockHostedStore.listManagedApplications).toHaveBeenCalledTimes(2)

    finish({ items: [app('a1'), app('a2')], nextCursor: null })
    await screen.findByText('App a2')
    expect(screen.getAllByText('App a1')).toHaveLength(1)
  })

  it('keeps the loaded apps and shows the error when a later page fails', async () => {
    mockHostedStore.listManagedApplications
      .mockResolvedValueOnce({ items: [app('a1')], nextCursor: 'c1' })
      .mockImplementationOnce(() => {
        mockHostedStore.managedApplications = { loading: false, error: 'Page failed' }
        return Promise.reject(new Error('Page failed'))
      })
    const { rerender } = renderDialog()
    chooseNewVersion()
    await screen.findByText('App a1')

    fireEvent.click(screen.getByTestId('hosted-send-load-more-apps'))
    await waitFor(() => expect(mockHostedStore.listManagedApplications).toHaveBeenCalledTimes(2))
    rerender(<HostedSendDialog target={target} conversationId="chat-1" onClose={vi.fn()} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Page failed')
    expect(screen.getByText('App a1')).toBeInTheDocument()
    expect(screen.getByTestId('hosted-send-load-more-apps')).toBeEnabled()
  })
})

describe('HostedSendDialog poster reference', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHostedStore.managedApplications = { loading: false, error: null }
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
    mockWorkspaceStore.files = [{ path: 'report.html' }, { path: 'cover.webp' }]
    mockWorkspaceStore.readFileContent.mockResolvedValue({
      is_binary: false,
      content: '<video poster="cover.webp" controls></video>',
    })
  })

  it('warns about a neighboring poster image and offers the folder instead', async () => {
    mockHostedStore.sendWorkspaceArtifact.mockResolvedValue({ app_id: 'a1' })
    renderDialog()

    const warning = await screen.findByTestId('hosted-send-references-warning')
    expect(warning).toHaveTextContent('cover.webp')

    fireEvent.click(screen.getByText('Send the folder instead'))
    expect(screen.getByTestId('hosted-send-file-cover.webp')).toBeChecked()
    expect(screen.queryByTestId('hosted-send-references-warning')).not.toBeInTheDocument()

    fireEvent.change(field('hosted-send-description'), { target: { value: 'About' } })
    fireEvent.click(screen.getByTestId('pick-project'))
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))

    await waitFor(() => expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(1))
    const payload = mockHostedStore.sendWorkspaceArtifact.mock.calls[0][0]
    expect(payload.mode).toBe('folder')
    expect(payload.paths).toEqual(['report.html', 'cover.webp'])
  })
})

describe('HostedSendDialog reference scope', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHostedStore.managedApplications = { loading: false, error: null }
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
  })

  const renderPage = (path: string, html: string, paths: string[]) => {
    mockWorkspaceStore.files = paths.map((p) => ({ path: p }))
    mockWorkspaceStore.readFileContent.mockResolvedValue({ is_binary: false, content: html })
    render(
      <HostedSendDialog
        target={{ kind: 'file', path, files: [{ path } as any] }}
        conversationId="chat-1"
        onClose={vi.fn()}
      />
    )
  }

  it('keeps the page folder when every reference is inside it', async () => {
    renderPage('pages/report.html', '<img src="img/logo.svg">', [
      'pages/report.html',
      'pages/img/logo.svg',
      'assets/other.svg',
    ])
    await screen.findByTestId('hosted-send-references-warning')
    expect(screen.queryByTestId('hosted-send-broader-scope')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Send the folder instead'))

    expect(screen.getByTestId('hosted-send-file-pages/img/logo.svg')).toBeChecked()
    expect(screen.queryByTestId('hosted-send-file-assets/other.svg')).not.toBeInTheDocument()
    expect(screen.queryByTestId('hosted-send-references-warning')).not.toBeInTheDocument()
  })

  it('offers the whole workspace for a ../assets reference and keeps the warning until chosen', async () => {
    renderPage('pages/report.html', '<img src="../assets/logo.svg">', [
      'pages/report.html',
      'assets/logo.svg',
    ])
    const warning = await screen.findByTestId('hosted-send-references-warning')
    expect(warning).toHaveTextContent('assets/logo.svg')
    expect(screen.getByTestId('hosted-send-broader-scope')).toHaveTextContent('the whole workspace')
    expect(screen.queryByText('Send the folder instead')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Send the whole workspace instead'))

    expect(screen.getByTestId('hosted-send-file-assets/logo.svg')).toBeChecked()
    expect(screen.getByTestId('hosted-send-file-pages/report.html')).toBeChecked()
    expect(screen.queryByTestId('hosted-send-references-warning')).not.toBeInTheDocument()
  })

  it('names a shared ancestor folder when the whole workspace is not needed', async () => {
    renderPage('site/pages/report.html', '<img src="../assets/logo.svg">', [
      'site/pages/report.html',
      'site/assets/logo.svg',
      'other/x.txt',
    ])
    await screen.findByTestId('hosted-send-references-warning')

    fireEvent.click(screen.getByText('Send the folder site instead'))

    expect(screen.getByTestId('hosted-send-file-site/assets/logo.svg')).toBeChecked()
    expect(screen.queryByTestId('hosted-send-file-other/x.txt')).not.toBeInTheDocument()
  })
})

describe('HostedSendDialog busy handling', () => {
  const onClose = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    mockWorkspaceStore.files = []
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
    mockWorkspaceStore.readFileContent.mockResolvedValue(null)
    mockHostedStore.managedApplications = { loading: false, error: null }
  })

  afterEach(() => {
    mockHostedStore.workspaceSend = { loading: false, error: null }
  })

  const renderWith = () =>
    render(<HostedSendDialog target={target} conversationId="chat-1" onClose={onClose} />)

  it('hands dismissal to Popup and ignores it while sending', () => {
    mockHostedStore.workspaceSend = { loading: true, error: null }
    renderWith()

    expect(popupProps.current.busy).toBe(true)
    expect(popupProps.current.onHide).toBe(onClose)
    popupProps.current.handleHide()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('keeps the form and footer disabled and moves focus into the dialog while sending', () => {
    mockHostedStore.workspaceSend = { loading: true, error: null }
    renderWith()

    expect(screen.getByTestId('hosted-send-cancel')).toBeDisabled()
    expect(screen.getByTestId('hosted-send-confirm')).toBeDisabled()
    expect(field('hosted-send-name')).toBeDisabled()
    expect(field('hosted-send-description')).toBeDisabled()
    expect(screen.getByTestId('hosted-send-mode')).toBeDisabled()
    expect(screen.getByTestId('popup-content')).toHaveFocus()
  })

  it('dismisses through Popup when idle', () => {
    renderWith()

    expect(popupProps.current.busy).toBe(false)
    popupProps.current.handleHide()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('HostedSendDialog retry key', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearUnresolvedSendKeys()
    mockUser.userId = 'u1'
    mockHostedStore.managedApplications = { loading: false, error: null }
    mockWorkspaceStore.isContentLoading = false
    mockWorkspaceStore.contentError = null
    mockWorkspaceStore.files = []
    mockWorkspaceStore.readFileContent.mockResolvedValue(null)
    mockHostedStore.sendWorkspaceArtifact.mockRejectedValue(new Error('Network error'))
  })

  const sendWith = async (description: string, expectedCalls: number) => {
    fireEvent.change(field('hosted-send-description'), { target: { value: description } })
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))
    await waitFor(() =>
      expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(expectedCalls)
    )
    await screen.findByText('Network error')
  }
  const keyOfCall = (index: number) => mockHostedStore.sendWorkspaceArtifact.mock.calls[index][1]

  it('reuses the key of A when B was sent in between', async () => {
    renderDialog()
    fireEvent.click(screen.getByTestId('pick-project'))

    await sendWith('A', 1)
    await sendWith('B', 2)
    await sendWith('A', 3)

    expect(keyOfCall(2)).toBe(keyOfCall(0))
    expect(keyOfCall(1)).not.toBe(keyOfCall(0))
  })

  it('uses a new key once a send has succeeded', async () => {
    mockHostedStore.sendWorkspaceArtifact
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ app_id: 'a1' })
      .mockResolvedValueOnce({ app_id: 'a1' })
    renderDialog()
    fireEvent.click(screen.getByTestId('pick-project'))
    await sendWith('A', 1)

    fireEvent.click(screen.getByTestId('hosted-send-confirm'))
    await waitFor(() => expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(2))
    expect(keyOfCall(1)).toBe(keyOfCall(0))

    fireEvent.click(screen.getByTestId('hosted-send-confirm'))
    await waitFor(() => expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(3))
    expect(keyOfCall(2)).not.toBe(keyOfCall(0))
  })

  it('does not reuse a key for another signed-in user', async () => {
    renderDialog()
    fireEvent.click(screen.getByTestId('pick-project'))
    await sendWith('A', 1)

    mockUser.userId = 'u2'
    await sendWith('A', 2)
    expect(keyOfCall(1)).not.toBe(keyOfCall(0))

    mockUser.userId = 'u1'
    await sendWith('A', 3)
    expect(keyOfCall(2)).toBe(keyOfCall(0))
  })

  const refusal = (code: string, message: string) =>
    Object.assign(new Error(message), { parsedError: { message, details: { code } } })

  const retryAfter = async (error: unknown, message: string) => {
    mockHostedStore.sendWorkspaceArtifact.mockRejectedValue(error)
    renderDialog()
    fireEvent.click(screen.getByTestId('pick-project'))
    fireEvent.change(field('hosted-send-description'), { target: { value: 'A' } })
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))
    await screen.findByText(message)
    fireEvent.click(screen.getByTestId('hosted-send-confirm'))
    await waitFor(() => expect(mockHostedStore.sendWorkspaceArtifact).toHaveBeenCalledTimes(2))
  }

  it('replays the key after a lost response', async () => {
    await retryAfter(new TypeError('Failed to fetch'), 'Failed to fetch')
    expect(keyOfCall(1)).toBe(keyOfCall(0))
  })

  it.each([
    ['SEND_IN_PROGRESS', 'This send is still being uploaded; retry later'],
    ['SEND_CLEANUP_FAILED', 'The send failed and the new application could not be removed'],
  ])('replays the key after %s', async (code, message) => {
    await retryAfter(refusal(code, message), message)
    expect(keyOfCall(1)).toBe(keyOfCall(0))
  })

  it('uses a new key for identical values after a definitive refusal', async () => {
    await retryAfter(refusal('QUOTA_EXCEEDED', 'Storage quota exceeded'), 'Storage quota exceeded')
    expect(keyOfCall(1)).not.toBe(keyOfCall(0))
    expect(mockHostedStore.sendWorkspaceArtifact.mock.calls[1][0]).toEqual(
      mockHostedStore.sendWorkspaceArtifact.mock.calls[0][0]
    )
  })
})

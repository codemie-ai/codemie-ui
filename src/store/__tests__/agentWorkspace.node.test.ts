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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPostMultipart = vi.fn()
const mockDownloadFileStream = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    postMultipart: (...args: unknown[]) => mockPostMultipart(...args),
    downloadFileStream: (...args: unknown[]) => mockDownloadFileStream(...args),
  },
}))

vi.mock('@/utils/toaster', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}))

describe('agentWorkspaceStore', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn().mockReturnValue('blob:workspace-preview')
    URL.revokeObjectURL = vi.fn()
    const { oldRuntimeLockStore } = await import('@/store/oldRuntimeLock')
    oldRuntimeLockStore.byChat = {}
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  describe('readFileContent', () => {
    const openWorkspace = async () => {
      mockGet
        .mockResolvedValueOnce({ json: async () => ({ id: 'workspace-1' }) })
        .mockResolvedValueOnce({ json: async () => [] })
      const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
      await agentWorkspaceStore.openForConversation('chat-123')
      return agentWorkspaceStore
    }

    it('tracks loading while the content is read and returns it', async () => {
      const store = await openWorkspace()
      let release: (value: unknown) => void = () => undefined
      mockGet.mockReturnValueOnce(
        new Promise((resolve) => {
          release = resolve
        })
      )

      const pending = store.readFileContent('report.html')
      expect(store.isContentLoading).toBe(true)

      release({ json: async () => ({ content: '<p>hi</p>' }) })
      await expect(pending).resolves.toEqual({ content: '<p>hi</p>' })
      expect(store.isContentLoading).toBe(false)
      expect(store.contentError).toBeNull()
    })

    it('records the error and returns null when the read fails', async () => {
      const store = await openWorkspace()
      mockGet.mockRejectedValueOnce({ parsedError: { message: 'Boom' } })

      await expect(store.readFileContent('report.html')).resolves.toBeNull()

      expect(store.contentError).toBe('Boom')
      expect(store.isContentLoading).toBe(false)
    })
  })

  it('opens existing workspace and lists files', async () => {
    mockGet
      .mockResolvedValueOnce({
        json: async () => ({
          id: 'workspace-1',
          conversation_id: 'chat-123',
          user_id: 'user-1',
          name: 'Chat workspace',
          status: 'active',
          date: '2026-04-23T10:00:00',
          update_date: '2026-04-23T10:00:00',
        }),
      })
      .mockResolvedValueOnce({
        json: async () => [
          {
            path: 'README.txt',
            mime_type: 'text/plain',
            checksum: 'hash',
            size: 12,
            version: 1,
            update_date: '2026-04-23T10:05:00',
          },
        ],
      })

    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    await agentWorkspaceStore.openForConversation('chat-123')

    expect(mockGet).toHaveBeenNthCalledWith(1, 'v1/workspaces/conversations/chat-123', {
      skipErrorHandling: true,
    })
    expect(mockGet).toHaveBeenNthCalledWith(2, 'v1/workspaces/workspace-1/files', {
      params: { recursive: true },
      skipErrorHandling: true,
    })
    expect(agentWorkspaceStore.workspace?.id).toBe('workspace-1')
    expect(agentWorkspaceStore.files).toHaveLength(1)
  })

  it('creates workspace when conversation lookup misses', async () => {
    mockGet
      .mockRejectedValueOnce({ status: 400, parsedError: { message: 'Workspace not found' } })
      .mockResolvedValueOnce({
        json: async () => [],
      })
    mockPost.mockResolvedValueOnce({
      json: async () => ({
        id: 'workspace-created',
        conversation_id: 'chat-123',
        user_id: 'user-1',
        name: null,
        status: 'active',
        date: '2026-04-23T10:00:00',
        update_date: '2026-04-23T10:00:00',
      }),
    })

    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    await agentWorkspaceStore.openForConversation('chat-123')

    expect(mockPost).toHaveBeenCalledWith(
      'v1/workspaces',
      {
        conversation_id: 'chat-123',
        name: undefined,
      },
      { skipErrorHandling: true }
    )
    expect(agentWorkspaceStore.workspace?.id).toBe('workspace-created')
  })

  it('loads selected file preview', async () => {
    mockGet.mockResolvedValueOnce({
      json: async () => ({
        path: 'notes/todo.txt',
        mime_type: 'text/plain',
        checksum: 'hash',
        size: 10,
        version: 1,
        is_binary: false,
        content: 'hello\nworld',
      }),
    })

    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    await agentWorkspaceStore.selectFile('notes/todo.txt')

    expect(mockGet).toHaveBeenCalledWith('v1/workspaces/workspace-1/files/content', {
      params: { file_path: 'notes/todo.txt' },
      skipErrorHandling: true,
    })
    expect(agentWorkspaceStore.selectedFile?.content).toBe('hello\nworld')
    expect(agentWorkspaceStore.selectedFilePreviewUrl).toBeNull()
  })

  it('loads image preview blob url when binary image content is absent', async () => {
    mockGet
      .mockResolvedValueOnce({
        json: async () => ({
          path: 'images/example.png',
          mime_type: 'image/png',
          checksum: 'hash',
          size: 15260,
          version: 0,
          is_binary: true,
          content: null,
        }),
      })
      .mockResolvedValueOnce({
        blob: async () => new Blob(['png-bytes'], { type: 'image/png' }),
      })

    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    await agentWorkspaceStore.selectFile('images/example.png')

    expect(mockGet).toHaveBeenNthCalledWith(1, 'v1/workspaces/workspace-1/files/content', {
      params: { file_path: 'images/example.png' },
      skipErrorHandling: true,
    })
    expect(mockGet).toHaveBeenNthCalledWith(2, 'v1/workspaces/workspace-1/files/download', {
      params: { file_path: 'images/example.png' },
      skipErrorHandling: true,
    })
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
    expect(agentWorkspaceStore.selectedFilePreviewUrl).toBe('blob:workspace-preview')
  })

  it('downloads selected file through the download endpoint', async () => {
    mockDownloadFileStream.mockResolvedValue(true)

    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }
    agentWorkspaceStore.selectedFilePath = 'scripts/example.py'

    const result = await agentWorkspaceStore.downloadSelectedFile()

    expect(result).toBe(true)
    expect(mockDownloadFileStream).toHaveBeenCalledWith(
      'v1/workspaces/workspace-1/files/download?file_path=scripts%2Fexample.py',
      undefined,
      'example.py'
    )
  })

  it('does not call downloadFileStream when no workspace is set', async () => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')

    const result = await agentWorkspaceStore.downloadAllFiles()

    expect(result).toBe(false)
    expect(mockDownloadFileStream).not.toHaveBeenCalled()
  })

  it('downloads the whole workspace as an archive', async () => {
    mockDownloadFileStream.mockResolvedValue(true)
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    const result = await agentWorkspaceStore.downloadAllFiles()

    expect(result).toBe(true)
    expect(mockDownloadFileStream).toHaveBeenCalledWith(
      'v1/workspaces/workspace-1/files/download-all',
      undefined,
      'workspace-files.zip',
      expect.any(Function)
    )
  })

  it('shows a toast naming the skipped count when the archive is partial', async () => {
    mockDownloadFileStream.mockResolvedValue(true)
    const toaster = (await import('@/utils/toaster')).default
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    await agentWorkspaceStore.downloadAllFiles()
    const onSuccessHeaders = mockDownloadFileStream.mock.calls[0][3]
    onSuccessHeaders(new Headers({ 'x-workspace-skipped-count': '3' }))

    expect(toaster.info).toHaveBeenCalledWith(expect.stringContaining('3'))
  })

  it('does not toast when the skipped-count header is absent', async () => {
    mockDownloadFileStream.mockResolvedValue(true)
    const toaster = (await import('@/utils/toaster')).default
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    await agentWorkspaceStore.downloadAllFiles()
    const onSuccessHeaders = mockDownloadFileStream.mock.calls[0][3]
    onSuccessHeaders(new Headers())

    expect(toaster.info).not.toHaveBeenCalled()
  })

  it('returns false and clears isDownloadingAll when the download fails', async () => {
    mockDownloadFileStream.mockResolvedValue(false)
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    const result = await agentWorkspaceStore.downloadAllFiles()

    expect(result).toBe(false)
    expect(agentWorkspaceStore.isDownloadingAll).toBe(false)
  })

  it('ignores a second call while a download is already in flight', async () => {
    let resolveDownload: (value: boolean) => void = () => {}
    mockDownloadFileStream.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveDownload = resolve
      })
    )
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }

    const first = agentWorkspaceStore.downloadAllFiles()
    const second = await agentWorkspaceStore.downloadAllFiles()

    expect(second).toBe(false)
    expect(mockDownloadFileStream).toHaveBeenCalledTimes(1)

    resolveDownload(true)
    expect(await first).toBe(true)
  })

  it('downloads a workspace artifact under its own file name', async () => {
    mockDownloadFileStream.mockResolvedValue(true)

    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.workspace = {
      id: 'workspace-1',
      conversation_id: 'chat-123',
      user_id: 'user-1',
      name: null,
      status: 'active',
      date: '2026-04-23T10:00:00',
      update_date: '2026-04-23T10:00:00',
    }
    agentWorkspaceStore.selectedFilePath = 'artifacts/t1/report (2).csv'

    await agentWorkspaceStore.downloadSelectedFile()

    expect(mockDownloadFileStream).toHaveBeenCalledWith(
      'v1/workspaces/workspace-1/files/download?file_path=artifacts%2Ft1%2Freport%20(2).csv',
      undefined,
      'report (2).csv'
    )
  })
})

/** A 422 the backend answers for an old runtime: the reason is nested in `details` */
const oldRuntimeRefusal = {
  status: 422,
  parsedError: { details: { reason: 'unsupported', refusal: 'old_runtime' } },
}

describe('agentWorkspaceStore sandbox view, lock and actions', () => {
  const workspace = {
    source: 'sandbox' as const,
    id: 'workspace-1',
    conversation_id: 'chat-123',
    user_id: 'user-1',
    name: null,
    status: 'active',
    date: '2026-04-23T10:00:00',
    update_date: '2026-04-23T10:00:00',
  }

  const sandboxView = (
    files: { path: string; sync_state?: string; reason?: string; limit_bytes?: number }[]
  ) => files

  const openWorkspace = async (conversationId = 'chat-123') => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    // Start from a clean store: earlier cases may leave flags of calls they ended by hand
    agentWorkspaceStore.reset()
    agentWorkspaceStore.workspace = workspace
    agentWorkspaceStore.currentConversationId = conversationId
    agentWorkspaceStore.view = { sandboxBacked: true, files: [] }
    return agentWorkspaceStore
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    mockGet.mockReset()
    mockPost.mockReset()
    mockPostMultipart.mockReset()
    URL.createObjectURL = vi.fn().mockReturnValue('blob:workspace-preview')
    URL.revokeObjectURL = vi.fn()
    const { oldRuntimeLockStore } = await import('@/store/oldRuntimeLock')
    oldRuntimeLockStore.byChat = {}
  })

  afterEach(async () => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  it('sets the view from the adapter once per list', async () => {
    mockGet.mockResolvedValueOnce({
      json: async () => sandboxView([{ path: 'a.txt', sync_state: 'pending_put' }]),
    })
    const store = await openWorkspace()
    store.view = { sandboxBacked: false, files: [] }

    await store.listFiles('workspace-1')

    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(store.view).toEqual({
      sandboxBacked: true,
      files: [{ path: 'a.txt', syncState: 'pending_put' }],
    })
  })

  it('re-reads the source on each open, and an absent source stays hidden', async () => {
    const store = await openWorkspace()
    mockGet
      .mockResolvedValueOnce({ json: async () => ({ ...workspace, source: 'chat' }) })
      .mockResolvedValueOnce({ json: async () => [{ path: 'a.txt' }] })
    await store.openForConversation('chat-123')
    expect(store.view.sandboxBacked).toBe(false)

    mockGet
      .mockResolvedValueOnce({ json: async () => ({ ...workspace, source: 'sandbox' }) })
      .mockResolvedValueOnce({ json: async () => [{ path: 'a.txt' }] })
    await store.openForConversation('chat-123')
    expect(store.view.sandboxBacked).toBe(true)

    mockGet
      .mockResolvedValueOnce({ json: async () => ({ ...workspace, source: undefined }) })
      .mockResolvedValueOnce({ json: async () => [{ path: 'a.txt' }] })
    await store.openForConversation('chat-123')
    expect(store.view.sandboxBacked).toBe(false)
  })

  describe('preview reload', () => {
    const deferred = <T>() => {
      let resolve: (value: T) => void = () => {}
      const promise = new Promise<T>((res) => {
        resolve = res
      })
      return { promise, resolve }
    }
    const contentOf = (
      version: number,
      checksum: string,
      content: string | null,
      mime = 'text/plain'
    ) => ({
      path: 'a.txt',
      mime_type: mime,
      checksum,
      size: 5,
      version,
      update_date: '2026-04-23T10:00:00',
      is_binary: false,
      content,
    })
    const contentCalls = () =>
      mockGet.mock.calls.filter(([url]) => String(url).endsWith('/files/content')).length
    /** Lists a.txt at version 1 and opens it, so the view holds the record a reload compares against */
    const openFileAtVersionOne = async (content: string | null, mime = 'text/plain') => {
      const store = await openWorkspace()
      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 1, checksum: 'h1' }],
        })
        .mockResolvedValueOnce({ json: async () => contentOf(1, 'h1', content, mime) })
      await store.listFiles('workspace-1')
      await store.selectFile('a.txt')
      return store
    }

    it('reloads the open file once when its version changes, and not when the record is equal', async () => {
      const store = await openFileAtVersionOne('old')
      const callsAfterOpen = contentCalls()

      mockGet.mockResolvedValueOnce({
        json: async () => [{ path: 'a.txt', version: 1, checksum: 'h1' }],
      })
      await store.listFiles('workspace-1')
      expect(contentCalls()).toBe(callsAfterOpen)

      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 2, checksum: 'h1' }],
        })
        .mockResolvedValueOnce({ json: async () => contentOf(2, 'h1', 'new') })
      await store.listFiles('workspace-1')
      await vi.waitFor(() => expect(store.selectedFile?.content).toBe('new'))
      expect(contentCalls()).toBe(callsAfterOpen + 1)
    })

    it('reloads the open file when only its checksum changes', async () => {
      const store = await openFileAtVersionOne('old')

      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 1, checksum: 'h2' }],
        })
        .mockResolvedValueOnce({ json: async () => contentOf(1, 'h2', 'changed') })
      await store.listFiles('workspace-1')

      await vi.waitFor(() => expect(store.selectedFile?.content).toBe('changed'))
    })

    it('keeps the content on screen while the reload runs, and revokes the old preview on swap', async () => {
      vi.mocked(URL.createObjectURL).mockReturnValueOnce('blob:old').mockReturnValueOnce('blob:new')
      const store = await openWorkspace()
      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 1, checksum: 'h1' }],
        })
        .mockResolvedValueOnce({ json: async () => contentOf(1, 'h1', null, 'image/png') })
        .mockResolvedValueOnce({ blob: async () => new Blob(['old']) })
      await store.listFiles('workspace-1')
      await store.selectFile('a.txt')
      expect(store.selectedFilePreviewUrl).toBe('blob:old')
      const reloadBlob = deferred<{ blob: () => Promise<Blob> }>()

      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 2, checksum: 'h2' }],
        })
        .mockResolvedValueOnce({ json: async () => contentOf(2, 'h2', null, 'image/png') })
        .mockReturnValueOnce(reloadBlob.promise)
      await store.listFiles('workspace-1')
      // list, content and preview download of the open file, then the same three again for the reload
      await vi.waitFor(() => expect(mockGet).toHaveBeenCalledTimes(6))

      expect(store.selectedFilePreviewUrl).toBe('blob:old')
      expect(store.selectedFile).not.toBeNull()

      reloadBlob.resolve({ blob: async () => new Blob(['new']) })
      await vi.waitFor(() => expect(store.selectedFilePreviewUrl).toBe('blob:new'))
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:old')
    })

    it('drops an older reload of the same path that resolves after a newer one', async () => {
      const store = await openFileAtVersionOne('v1')

      const older = deferred<unknown>()
      const newer = deferred<unknown>()
      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 2, checksum: 'h2' }],
        })
        .mockReturnValueOnce(older.promise)
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 3, checksum: 'h3' }],
        })
        .mockReturnValueOnce(newer.promise)
      await store.listFiles('workspace-1')
      await store.listFiles('workspace-1')

      newer.resolve({ json: async () => contentOf(3, 'h3', 'v3') })
      await vi.waitFor(() => expect(store.selectedFile?.content).toBe('v3'))
      older.resolve({ json: async () => contentOf(2, 'h2', 'v2') })
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })

      expect(store.selectedFile?.content).toBe('v3')
    })

    it('reports a failing reload once and still resolves the list', async () => {
      const { default: toaster } = await import('@/utils/toaster')
      const store = await openFileAtVersionOne('old')
      vi.mocked(toaster.error).mockClear()

      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 2, checksum: 'h2' }],
        })
        .mockRejectedValueOnce({ status: 500, parsedError: { message: 'Preview broke' } })
      await expect(store.listFiles('workspace-1')).resolves.toHaveLength(1)

      await vi.waitFor(() => expect(toaster.error).toHaveBeenCalledTimes(1))
      expect(toaster.error).toHaveBeenCalledWith('Preview broke')
    })

    it('clears the preview spinner when a reload supersedes a pick that is still loading', async () => {
      const store = await openWorkspace()
      mockGet.mockResolvedValueOnce({
        json: async () => [{ path: 'a.txt', version: 1, checksum: 'h1' }],
      })
      await store.listFiles('workspace-1')

      const pick = deferred<unknown>()
      mockGet.mockReturnValueOnce(pick.promise)
      const selecting = store.selectFile('a.txt')
      expect(store.isPreviewLoading).toBe(true)

      mockGet
        .mockResolvedValueOnce({
          json: async () => [{ path: 'a.txt', version: 2, checksum: 'h2' }],
        })
        .mockResolvedValueOnce({ json: async () => contentOf(2, 'h2', 'new') })
      await store.listFiles('workspace-1')
      await vi.waitFor(() => expect(store.selectedFile?.content).toBe('new'))

      pick.resolve({ json: async () => contentOf(1, 'h1', 'old') })
      await selecting

      expect(store.isPreviewLoading).toBe(false)
      expect(store.selectedFile?.content).toBe('new')
    })
  })

  it('drops a list response that arrives after the conversation changed', async () => {
    let resolveList: (value: unknown) => void = () => {}
    mockGet.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve
      })
    )
    const store = await openWorkspace()
    const pending = store.listFiles('workspace-1')
    store.currentConversationId = 'chat-999'
    resolveList({ json: async () => sandboxView([{ path: 'stale.txt' }]) })
    await pending

    expect(store.view).toEqual({ sandboxBacked: true, files: [] })
  })

  it('drops a list response that arrives after the workspace changed', async () => {
    let resolveList: (value: unknown) => void = () => {}
    mockGet.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve
      })
    )
    const store = await openWorkspace()
    const pending = store.listFiles('workspace-1')
    store.workspace = { ...workspace, id: 'workspace-2' }
    resolveList({ json: async () => sandboxView([{ path: 'stale.txt' }]) })
    await pending

    expect(store.view).toEqual({ sandboxBacked: true, files: [] })
  })

  it('sets the old-runtime lock on an old_runtime refusal and clears it explicitly', async () => {
    mockPostMultipart.mockRejectedValueOnce(oldRuntimeRefusal)
    const store = await openWorkspace()
    const { clearOldRuntimeLock, isOldRuntimeLocked } = await import('@/store/oldRuntimeLock')

    await store.uploadFiles([new File(['x'], 'a.txt')])

    expect(isOldRuntimeLocked('chat-123')).toBe(true)
    clearOldRuntimeLock('chat-123')
    expect(isOldRuntimeLocked('chat-123')).toBe(false)
  })

  it('keeps the lock of a chat across reset, switching away and back', async () => {
    const store = await openWorkspace('chat-123')
    const { isOldRuntimeLocked, setOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    setOldRuntimeLock('chat-123')

    store.reset()
    mockGet
      .mockResolvedValueOnce({
        json: async () => ({ ...workspace, id: 'workspace-9', conversation_id: 'chat-999' }),
      })
      .mockResolvedValueOnce({ json: async () => [] })
    await store.openForConversation('chat-999')
    mockGet
      .mockResolvedValueOnce({ json: async () => workspace })
      .mockResolvedValueOnce({ json: async () => [] })
    await store.openForConversation('chat-123')

    expect(isOldRuntimeLocked('chat-123')).toBe(true)
  })

  it('clears the lock after a later successful upload', async () => {
    mockPostMultipart.mockResolvedValueOnce({ json: async () => ({}) })
    mockGet.mockResolvedValueOnce({ json: async () => sandboxView([{ path: 'a.txt' }]) })
    const store = await openWorkspace()
    const { isOldRuntimeLocked, setOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    setOldRuntimeLock('chat-123')

    await store.uploadFiles([new File(['x'], 'a.txt')])

    expect(isOldRuntimeLocked('chat-123')).toBe(false)
  })

  it('does not leak the lock into another conversation', async () => {
    const store = await openWorkspace('chat-999')
    const { isOldRuntimeLocked, setOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    setOldRuntimeLock('chat-123')

    expect(isOldRuntimeLocked('chat-999')).toBe(false)
    expect(mockPostMultipart).not.toHaveBeenCalled()
    await store.uploadFiles([new File(['x'], 'a.txt')])
    expect(mockPostMultipart).toHaveBeenCalledTimes(1)
  })

  it('posts each file with its name as file_path and does not parse the record it answers with', async () => {
    const response = { json: vi.fn(async () => ({ path: 'a.txt' })) }
    mockPostMultipart.mockResolvedValueOnce(response)
    mockGet.mockResolvedValueOnce({ json: async () => sandboxView([{ path: 'a.txt' }]) })
    const store = await openWorkspace()

    const result = await store.uploadFiles([new File(['x'], 'a.txt')])

    const body = mockPostMultipart.mock.calls[0][1] as FormData
    expect(body.get('file_path')).toBe('a.txt')
    expect(body.get('file')).toHaveProperty('name', 'a.txt')
    expect(response.json).not.toHaveBeenCalled()
    expect(result.uploaded).toEqual(['a.txt'])
  })

  it('keeps uploading the other files after a size refusal and refetches the list', async () => {
    mockPostMultipart
      .mockRejectedValueOnce({
        status: 422,
        parsedError: { details: { reason: 'size_limit', limit_bytes: 1048576 } },
      })
      .mockResolvedValueOnce({ json: async () => ({}) })
    mockGet.mockResolvedValueOnce({
      json: async () => sandboxView([{ path: 'small.txt' }]),
    })
    const store = await openWorkspace()

    const result = await store.uploadFiles([
      new File(['x'], 'big.bin'),
      new File(['y'], 'small.txt'),
    ])

    expect(mockPostMultipart).toHaveBeenCalledTimes(2)
    expect(result.refusals).toEqual([
      { file: 'big.bin', refusal: { kind: 'size_limit', limit: 1048576 } },
    ])
    expect(result.uploaded).toEqual(['small.txt'])
    expect(store.view.files).toEqual([{ path: 'small.txt', syncState: 'synced' }])
  })

  it('skips a file over the shared 100 MB limit without a request and uploads the rest', async () => {
    mockPostMultipart.mockResolvedValueOnce({ json: async () => ({}) })
    mockGet.mockResolvedValueOnce({
      json: async () => sandboxView([{ path: 'small.txt' }]),
    })
    const store = await openWorkspace()
    const huge = new File(['x'], 'huge.bin')
    Object.defineProperty(huge, 'size', { value: 101 * 1024 * 1024 })

    const result = await store.uploadFiles([huge, new File(['y'], 'small.txt')])

    expect(mockPostMultipart).toHaveBeenCalledTimes(1)
    expect(mockPostMultipart.mock.calls[0][1].get('file')).toHaveProperty('name', 'small.txt')
    expect(result.refusals).toEqual([
      { file: 'huge.bin', refusal: { kind: 'size_limit', limit: 104_857_600 } },
    ])
    expect(result.uploaded).toEqual(['small.txt'])
  })

  it('stops posting after an old_runtime refusal and lists the unsent files as not uploaded', async () => {
    mockPostMultipart
      .mockResolvedValueOnce({ json: async () => ({}) })
      .mockRejectedValueOnce(oldRuntimeRefusal)
    mockGet.mockResolvedValueOnce({ json: async () => sandboxView([{ path: 'a.txt' }]) })
    const store = await openWorkspace()

    const result = await store.uploadFiles([
      new File(['x'], 'a.txt'),
      new File(['y'], 'b.txt'),
      new File(['z'], 'c.txt'),
    ])

    expect(mockPostMultipart).toHaveBeenCalledTimes(2)
    expect(result.uploaded).toEqual(['a.txt'])
    expect(result.refusals).toEqual([{ file: 'b.txt', refusal: { kind: 'old_runtime' } }])
    expect(result.notUploaded).toEqual(['c.txt'])
  })

  it('stops sending the remaining files when the conversation changes mid-upload and returns what was uploaded', async () => {
    const store = await openWorkspace()
    mockPostMultipart.mockImplementationOnce(async () => {
      store.currentConversationId = 'chat-999'
      return { json: async () => ({}) }
    })

    const result = await store.uploadFiles([new File(['x'], 'a.txt'), new File(['y'], 'b.txt')])

    expect(mockPostMultipart).toHaveBeenCalledTimes(1)
    expect(result.uploaded).toEqual(['a.txt'])
    expect(result.refusals).toEqual([])
    expect(result.notUploaded).toEqual([])
  })

  it('reads limit_bytes of a refused record from the file list', async () => {
    mockGet.mockResolvedValueOnce({
      json: async () =>
        sandboxView([
          { path: 'big.bin', sync_state: 'refused', reason: 'sync_limit', limit_bytes: 1048576 },
        ]),
    })
    const store = await openWorkspace()

    await store.refetch()

    expect(store.view.files).toEqual([
      { path: 'big.bin', syncState: 'refused', reason: 'sync_limit', limitBytes: 1048576 },
    ])
  })

  it('refetches the open workspace on refetch', async () => {
    mockGet.mockResolvedValueOnce({ json: async () => sandboxView([{ path: 'new.txt' }]) })
    const store = await openWorkspace()

    await store.refetch()

    expect(mockGet).toHaveBeenCalledWith('v1/workspaces/workspace-1/files', {
      params: { recursive: true },
      skipErrorHandling: true,
    })
    expect(store.view.files).toEqual([{ path: 'new.txt', syncState: 'synced' }])
  })
})

describe('agentWorkspaceStore stale responses and selection', () => {
  const workspace = {
    source: 'sandbox' as const,
    id: 'workspace-1',
    conversation_id: 'chat-123',
    user_id: 'user-1',
    name: null,
    status: 'active',
    date: '2026-04-23T10:00:00',
    update_date: '2026-04-23T10:00:00',
  }

  const sandboxView = (files: { path: string; sync_state?: string }[]) => files

  const deferred = <T>() => {
    let resolve: (value: T) => void = () => {}
    let reject: (reason: unknown) => void = () => {}
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  // Chat B opens with its own workspace and an empty list; every other URL stays unanswered
  const answerChatB = (url: string) => {
    if (url === 'v1/workspaces/conversations/chat-B') {
      return Promise.resolve({
        json: async () => ({ ...workspace, id: 'workspace-B', conversation_id: 'chat-B' }),
      })
    }
    return Promise.resolve({ json: async () => sandboxView([]) })
  }

  const openWorkspace = async (conversationId = 'chat-123') => {
    const store = (await import('@/store/agentWorkspace')).agentWorkspaceStore
    Object.assign(store, {
      workspace,
      currentConversationId: conversationId,
      view: { sandboxBacked: true, files: [] },
    })
    return store
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    mockGet.mockReset()
    mockPost.mockReset()
    mockPostMultipart.mockReset()
    URL.createObjectURL = vi.fn().mockReturnValue('blob:workspace-preview')
    URL.revokeObjectURL = vi.fn()
    const { oldRuntimeLockStore } = await import('@/store/oldRuntimeLock')
    oldRuntimeLockStore.byChat = {}
  })

  afterEach(async () => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  it('drops a lookup that resolves after the switch to another chat', async () => {
    const lookupA = deferred<unknown>()
    mockGet.mockImplementation((url: string) =>
      url === 'v1/workspaces/conversations/chat-A' ? lookupA.promise : answerChatB(url)
    )
    const { agentWorkspaceStore: store } = await import('@/store/agentWorkspace')
    const pendingA = store.openForConversation('chat-A')

    await store.openForConversation('chat-B')
    lookupA.resolve({
      json: async () => ({ ...workspace, id: 'workspace-A', conversation_id: 'chat-A' }),
    })
    await pendingA

    expect(store.workspace?.id).toBe('workspace-B')
    expect(store.isWorkspaceLoading).toBe(false)
    expect(store.error).toBeNull()
    expect(mockGet).not.toHaveBeenCalledWith('v1/workspaces/workspace-A/files', expect.anything())
  })

  it('a lookup failure after the switch sets no error and no toast', async () => {
    const lookupA = deferred<unknown>()
    mockGet.mockImplementation((url: string) =>
      url === 'v1/workspaces/conversations/chat-A' ? lookupA.promise : answerChatB(url)
    )
    const { agentWorkspaceStore: store } = await import('@/store/agentWorkspace')
    const toaster = (await import('@/utils/toaster')).default
    const pendingA = store.openForConversation('chat-A')

    await store.openForConversation('chat-B')
    lookupA.reject({ status: 500, parsedError: { message: 'Lookup broke' } })

    await expect(pendingA).resolves.toBeUndefined()
    expect(store.workspace?.id).toBe('workspace-B')
    expect(store.error).toBeNull()
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('keeps the loading flag until the newest list ends', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const store = await openWorkspace()

    const olderList = store.listFiles('workspace-1')
    const newerList = store.listFiles('workspace-1')
    older.resolve({ json: async () => sandboxView([{ path: 'old.txt' }]) })
    await olderList

    expect(store.view.files).toEqual([])
    expect(store.isFilesLoading).toBe(true)

    newer.resolve({ json: async () => sandboxView([{ path: 'new.txt' }]) })
    await newerList

    expect(store.view.files).toEqual([{ path: 'new.txt', syncState: 'synced' }])
    expect(store.isFilesLoading).toBe(false)
  })

  it('a list that resolves after a newer one does not overwrite it', async () => {
    const older = deferred<unknown>()
    const newer = deferred<unknown>()
    mockGet.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const store = await openWorkspace()

    const olderList = store.listFiles('workspace-1')
    const newerList = store.listFiles('workspace-1')
    newer.resolve({ json: async () => sandboxView([{ path: 'new.txt' }]) })
    await newerList
    older.resolve({ json: async () => sandboxView([{ path: 'old.txt' }]) })
    await olderList

    expect(store.view.files).toEqual([{ path: 'new.txt', syncState: 'synced' }])
  })

  it('a list that fails after reset() sets no error and no toast', async () => {
    const pending = deferred<unknown>()
    mockGet.mockReturnValueOnce(pending.promise)
    const store = await openWorkspace()
    const toaster = (await import('@/utils/toaster')).default
    const list = store.listFiles('workspace-1')

    store.reset()
    pending.reject({ status: 500, parsedError: { message: 'List broke' } })

    await expect(list).resolves.toEqual([])
    expect(store.error).toBeNull()
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('clears the selection and its preview when a list omits the selected file', async () => {
    mockGet.mockResolvedValueOnce({ json: async () => sandboxView([{ path: 'other.txt' }]) })
    const store = await openWorkspace()
    store.selectedFilePath = 'a.txt'
    store.selectedFile = { path: 'a.txt', content: 'hello' } as never
    store.selectedFilePreviewUrl = 'blob:a-preview'

    await store.listFiles('workspace-1')

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:a-preview')
    expect(store.selectedFilePath).toBeNull()
    expect(store.selectedFile).toBeNull()
    expect(store.selectedFilePreviewUrl).toBeNull()
  })

  it('keeps the selection when a list still contains the selected file', async () => {
    mockGet.mockResolvedValueOnce({ json: async () => sandboxView([{ path: 'a.txt' }]) })
    const store = await openWorkspace()
    store.selectedFilePath = 'a.txt'
    store.selectedFile = { path: 'a.txt', content: 'hello' } as never
    store.selectedFilePreviewUrl = 'blob:a-preview'

    await store.listFiles('workspace-1')

    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    expect(store.selectedFilePath).toBe('a.txt')
    expect(store.selectedFile).not.toBeNull()
    expect(store.selectedFilePreviewUrl).toBe('blob:a-preview')
  })

  it('creates no object URL when the preview blob resolves after another file was picked', async () => {
    const blob = deferred<unknown>()
    mockGet.mockImplementation((url: string, options: { params: { file_path: string } }) => {
      if (url.endsWith('/files/download')) return blob.promise
      const path = options.params.file_path
      const isImage = path === 'images/example.png'
      return Promise.resolve({
        json: async () => ({
          path,
          mime_type: isImage ? 'image/png' : 'text/plain',
          checksum: 'hash',
          size: 5,
          version: 1,
          is_binary: !!isImage,
          content: isImage ? null : 'hello',
        }),
      })
    })
    const store = await openWorkspace()

    const pendingImage = store.selectFile('images/example.png')
    await vi.waitFor(() =>
      expect(mockGet.mock.calls.some(([url]) => String(url).endsWith('/files/download'))).toBe(true)
    )
    await store.selectFile('notes.txt')
    blob.resolve({ blob: async () => new Blob(['png-bytes'], { type: 'image/png' }) })
    await pendingImage

    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(store.selectedFilePath).toBe('notes.txt')
    expect(store.selectedFilePreviewUrl).toBeNull()
  })

  it('does not let a stale upload clear the flag of a newer upload', async () => {
    const staleUpload = deferred<unknown>()
    const newUpload = deferred<unknown>()
    mockPostMultipart
      .mockReturnValueOnce(staleUpload.promise)
      .mockReturnValueOnce(newUpload.promise)
    mockGet.mockImplementation(answerChatB)
    const store = await openWorkspace('chat-123')

    const stale = store.uploadFiles([new File(['x'], 'a.txt')])
    await store.openForConversation('chat-B')
    expect(store.isUploading).toBe(false)

    const current = store.uploadFiles([new File(['y'], 'b.txt')])
    expect(store.isUploading).toBe(true)

    staleUpload.resolve({ json: async () => ({}) })
    await stale
    expect(store.isUploading).toBe(true)

    newUpload.resolve({ json: async () => ({}) })
    await current
    expect(store.isUploading).toBe(false)
    expect(mockGet).not.toHaveBeenCalledWith('v1/workspaces/workspace-1/files', expect.anything())
  })
})

describe('agentWorkspaceStore throttled refresh of the open chat', () => {
  const workspace = {
    source: 'sandbox' as const,
    id: 'workspace-1',
    conversation_id: 'chat-123',
    user_id: 'user-1',
    name: null,
    status: 'active',
    date: '2026-04-23T10:00:00',
    update_date: '2026-04-23T10:00:00',
  }

  const openChat = async (conversationId = 'chat-123') => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
    agentWorkspaceStore.workspace = workspace
    agentWorkspaceStore.currentConversationId = conversationId
    return agentWorkspaceStore
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(async () => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  it('refetches at once for a batch, then once more at the window end for the batches inside it', async () => {
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const store = await openChat()
    const list = vi.spyOn(store, 'listFiles').mockResolvedValue([])

    refreshWorkspaceFor('chat-123', { throttled: true })
    refreshWorkspaceFor('chat-123', { throttled: true })
    refreshWorkspaceFor('chat-123', { throttled: true })
    expect(list).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1999)
    expect(list).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(list).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenLastCalledWith('workspace-1')
  })

  it('a batch after the window gets its own immediate refetch', async () => {
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const store = await openChat()
    const list = vi.spyOn(store, 'listFiles').mockResolvedValue([])

    refreshWorkspaceFor('chat-123', { throttled: true })
    vi.advanceTimersByTime(2000)
    refreshWorkspaceFor('chat-123', { throttled: true })

    expect(list).toHaveBeenCalledTimes(2)
  })

  it('an unthrottled end refetches at once and cancels the waiting trailing refetch', async () => {
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const store = await openChat()
    const list = vi.spyOn(store, 'listFiles').mockResolvedValue([])

    refreshWorkspaceFor('chat-123', { throttled: true })
    refreshWorkspaceFor('chat-123', { throttled: true })
    refreshWorkspaceFor('chat-123', { throttled: false })
    expect(list).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(2000)
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('a frame or an end of another chat refetches nothing and takes no window', async () => {
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const store = await openChat()
    const list = vi.spyOn(store, 'listFiles').mockResolvedValue([])

    refreshWorkspaceFor('chat-other', { throttled: true })
    refreshWorkspaceFor('chat-other', { throttled: false })
    expect(list).not.toHaveBeenCalled()

    refreshWorkspaceFor('chat-123', { throttled: true })
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('reset cancels the waiting trailing refetch', async () => {
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const store = await openChat()
    const list = vi.spyOn(store, 'listFiles').mockResolvedValue([])
    refreshWorkspaceFor('chat-123', { throttled: true })
    refreshWorkspaceFor('chat-123', { throttled: true })

    store.reset()
    store.currentConversationId = 'chat-123'
    store.workspace = workspace
    vi.advanceTimersByTime(2000)

    expect(list).toHaveBeenCalledTimes(1)
  })

  it('switching to another chat cancels the waiting trailing refetch', async () => {
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const store = await openChat()
    const list = vi.spyOn(store, 'listFiles').mockResolvedValue([])
    refreshWorkspaceFor('chat-123', { throttled: true })
    refreshWorkspaceFor('chat-123', { throttled: true })
    mockGet.mockResolvedValueOnce({ json: async () => ({ ...workspace, id: 'workspace-2' }) })

    await store.openForConversation('chat-other')
    const callsAfterSwitch = list.mock.calls.length
    vi.advanceTimersByTime(2000)

    expect(list.mock.calls.length).toBe(callsAfterSwitch)
  })
})

describe('agentWorkspaceStore workspace support record', () => {
  const workspace = {
    source: 'sandbox' as const,
    id: 'workspace-1',
    conversation_id: 'chat-123',
    user_id: 'user-1',
    name: null,
    status: 'active',
    date: '2026-04-23T10:00:00',
    update_date: '2026-04-23T10:00:00',
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    mockGet.mockReset()
    mockPost.mockReset()
    mockPostMultipart.mockReset()
    const { resetWorkspaceSupport } = await import('@/store/workspaceSupport')
    resetWorkspaceSupport()
  })

  afterEach(async () => {
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  it('keeps the support record of a chat after the panel is reset', async () => {
    mockGet
      .mockResolvedValueOnce({ json: async () => ({ ...workspace, supports_files: true }) })
      .mockResolvedValueOnce({ json: async () => [] })
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')

    await agentWorkspaceStore.openForConversation('chat-123')
    agentWorkspaceStore.reset()

    expect(workspaceSupportStore.byChat['chat-123']).toBe(true)
  })

  it('writes no support record when the lookup carries no boolean', async () => {
    mockGet
      .mockResolvedValueOnce({ json: async () => ({ ...workspace }) })
      .mockResolvedValueOnce({ json: async () => [] })
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')

    await agentWorkspaceStore.openForConversation('chat-123')

    expect(workspaceSupportStore.byChat).not.toHaveProperty('chat-123')
  })

  it('sets the support record of a chat to false when its old-runtime lock is set', async () => {
    const { setOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')

    setOldRuntimeLock('chat-123')

    expect(workspaceSupportStore.byChat['chat-123']).toBe(false)
  })
})

describe('agentWorkspaceStore turn-end support lookup', () => {
  const LOOKUP = 'v1/workspaces/conversations/chat-123'
  const workspace = {
    source: 'sandbox' as const,
    id: 'workspace-1',
    conversation_id: 'chat-123',
    user_id: 'user-1',
    name: null,
    status: 'active',
    date: '2026-04-23T10:00:00',
    update_date: '2026-04-23T10:00:00',
  }
  const readme = {
    path: 'README.txt',
    mime_type: 'text/plain',
    checksum: 'hash',
    size: 12,
    version: 1,
    update_date: '2026-04-23T10:05:00',
  }

  // A promise its test settles by hand; the handle is filled in when the promise is created
  const pending = <T>() => {
    const handle: { settle?: (value: T) => void } = {}
    const promise = new Promise<T>((res) => {
      handle.settle = res
    })
    return { promise, resolve: (value: T) => handle.settle?.(value) }
  }

  const lookupAnswer = (supportsFiles: boolean) => ({
    json: async () => ({ ...workspace, supports_files: supportsFiles }),
  })

  // The chat's lookup answers with `lookup`; every other call (the file list) lists the README
  const answerLookupWith = (lookup: (url: string) => Promise<unknown>) =>
    mockGet.mockImplementation((url: string) =>
      url === LOOKUP ? lookup(url) : Promise.resolve({ json: async () => [readme] })
    )

  // Lets the pending lookup and its continuations run
  const settle = () =>
    new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

  // The panel open on chat-123 with its workspace, as the store holds it after an open
  const openPanel = async () => {
    const { agentWorkspaceStore: store } = await import('@/store/agentWorkspace')
    store.reset()
    Object.assign(store, { workspace, currentConversationId: 'chat-123' })
    return store
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    mockGet.mockReset()
    mockPost.mockReset()
    mockPostMultipart.mockReset()
    const { resetWorkspaceSupport } = await import('@/store/workspaceSupport')
    resetWorkspaceSupport()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    const { agentWorkspaceStore } = await import('@/store/agentWorkspace')
    agentWorkspaceStore.reset()
  })

  it('replaces the open workspace and its record with an unthrottled lookup that says no files, keeping the selection', async () => {
    mockGet
      .mockResolvedValueOnce(lookupAnswer(true))
      .mockResolvedValueOnce({ json: async () => [readme] })
    const { agentWorkspaceStore: store } = await import('@/store/agentWorkspace')
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')
    await store.openForConversation('chat-123')
    store.selectedFilePath = 'README.txt'
    answerLookupWith(() => Promise.resolve(lookupAnswer(false)))

    refreshWorkspaceFor('chat-123', { throttled: false })

    await vi.waitFor(() => expect(store.workspace?.supports_files).toBe(false))
    expect(workspaceSupportStore.byChat['chat-123']).toBe(false)
    expect(store.selectedFilePath).toBe('README.txt')
  })

  it('clears isUploading when a lookup swaps the workspace during an upload', async () => {
    const upload = pending<unknown>()
    mockPostMultipart.mockReturnValueOnce(upload.promise)
    mockGet
      .mockResolvedValueOnce(lookupAnswer(true))
      .mockResolvedValueOnce({ json: async () => [readme] })
    const { agentWorkspaceStore: store, refreshWorkspaceFor } = await import(
      '@/store/agentWorkspace'
    )
    await store.openForConversation('chat-123')
    answerLookupWith(() =>
      Promise.resolve({
        json: async () => ({ ...workspace, id: 'workspace-2', supports_files: true }),
      })
    )

    const uploading = store.uploadFiles([new File(['x'], 'a.txt')])
    expect(store.isUploading).toBe(true)
    refreshWorkspaceFor('chat-123', { throttled: false })
    await vi.waitFor(() => expect(store.workspace?.id).toBe('workspace-2'))
    upload.resolve({ json: async () => ({}) })
    await uploading

    expect(store.isUploading).toBe(false)
  })

  it('drops the support record when the old-runtime lock is cleared', async () => {
    const { setOldRuntimeLock, clearOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')
    setOldRuntimeLock('chat-123')
    expect(workspaceSupportStore.byChat['chat-123']).toBe(false)
    clearOldRuntimeLock('chat-123')
    expect(workspaceSupportStore.byChat['chat-123']).toBeUndefined()
  })

  it('keeps a lookup record when a successful upload clears a lock that was never set', async () => {
    const { clearOldRuntimeLock } = await import('@/store/oldRuntimeLock')
    const { setChatSupportsFiles, workspaceSupportStore } = await import('@/store/workspaceSupport')
    setChatSupportsFiles('chat-123', true)

    clearOldRuntimeLock('chat-123')

    expect(workspaceSupportStore.byChat['chat-123']).toBe(true)
  })

  it('writes the record of a closed panel to false and opens no workspace', async () => {
    const { agentWorkspaceStore: store } = await import('@/store/agentWorkspace')
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { setChatSupportsFiles, workspaceSupportStore } = await import('@/store/workspaceSupport')
    store.reset()
    setChatSupportsFiles('chat-123', true)
    answerLookupWith(() => Promise.resolve(lookupAnswer(false)))

    refreshWorkspaceFor('chat-123', { throttled: false })

    await vi.waitFor(() => expect(workspaceSupportStore.byChat['chat-123']).toBe(false))
    expect(store.workspace).toBeNull()
    expect(mockGet.mock.calls.map((call) => call[0])).toEqual([LOOKUP])
  })

  it('discards a lookup that lands after the open chat changed, and still writes the record', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')
    const lookup = pending<unknown>()
    answerLookupWith(() => lookup.promise)

    refreshWorkspaceFor('chat-123', { throttled: false })
    store.currentConversationId = 'chat-B'
    store.workspace = { ...workspace, id: 'workspace-B', conversation_id: 'chat-B' }
    lookup.resolve(lookupAnswer(false))

    await vi.waitFor(() => expect(workspaceSupportStore.byChat['chat-123']).toBe(false))
    expect(store.workspace?.id).toBe('workspace-B')
  })

  it('discards a lookup that lands after the epoch changed', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')
    const lookup = pending<unknown>()
    answerLookupWith(() => lookup.promise)

    refreshWorkspaceFor('chat-123', { throttled: false })
    store.reset()
    const reopened = { ...workspace, name: 'reopened' }
    Object.assign(store, { workspace: reopened, currentConversationId: 'chat-123' })
    lookup.resolve(lookupAnswer(false))

    await vi.waitFor(() => expect(workspaceSupportStore.byChat['chat-123']).toBe(false))
    expect(store.workspace).toMatchObject({ name: 'reopened' })
    expect(store.workspace?.supports_files).toBeUndefined()
  })

  it('discards a lookup that lands after the workspace id changed', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')
    const lookup = pending<unknown>()
    answerLookupWith(() => lookup.promise)

    refreshWorkspaceFor('chat-123', { throttled: false })
    store.workspace = { ...workspace, id: 'workspace-2' }
    lookup.resolve(lookupAnswer(false))

    await vi.waitFor(() => expect(workspaceSupportStore.byChat['chat-123']).toBe(false))
    expect(store.workspace?.id).toBe('workspace-2')
    expect(store.workspace?.supports_files).toBeUndefined()
  })

  it('keeps the newer lookup of a chat when the older one lands last', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { workspaceSupportStore } = await import('@/store/workspaceSupport')
    const older = pending<unknown>()
    const newer = pending<unknown>()
    const queue = [older, newer]
    answerLookupWith(() => queue.shift()!.promise)

    refreshWorkspaceFor('chat-123', { throttled: false })
    refreshWorkspaceFor('chat-123', { throttled: false })
    newer.resolve(lookupAnswer(true))
    older.resolve(lookupAnswer(false))
    await settle()

    expect(store.workspace?.supports_files).toBe(true)
    expect(workspaceSupportStore.byChat['chat-123']).toBe(true)
  })

  it('applies the results of two overlapping lookups of different chats', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { setChatSupportsFiles, workspaceSupportStore } = await import('@/store/workspaceSupport')
    const open = pending<unknown>()
    const other = pending<unknown>()
    mockGet.mockImplementation((url: string) => {
      if (url === LOOKUP) return open.promise
      if (url === 'v1/workspaces/conversations/chat-B') return other.promise
      return Promise.resolve({ json: async () => [readme] })
    })

    // A chat is looked up when it is the open one or already has a record
    setChatSupportsFiles('chat-B', true)
    refreshWorkspaceFor('chat-123', { throttled: false })
    refreshWorkspaceFor('chat-B', { throttled: false })
    other.resolve(lookupAnswer(false))
    open.resolve(lookupAnswer(true))
    await settle()

    expect(workspaceSupportStore.byChat['chat-B']).toBe(false)
    expect(workspaceSupportStore.byChat['chat-123']).toBe(true)
    expect(store.workspace?.supports_files).toBe(true)
  })

  it('makes no lookup for a chat with neither an open workspace nor a record', async () => {
    await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    mockGet.mockClear()

    refreshWorkspaceFor('chat-ordinary', { throttled: false })
    await settle()

    expect(mockGet).not.toHaveBeenCalledWith('v1/workspaces/conversations/chat-ordinary')
  })

  it('a rejected lookup changes nothing and shows no toast', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    const { setChatSupportsFiles, workspaceSupportStore } = await import('@/store/workspaceSupport')
    const toaster = (await import('@/utils/toaster')).default
    const before = store.workspace
    setChatSupportsFiles('chat-123', true)
    answerLookupWith(() => Promise.reject({ status: 500, parsedError: { message: 'boom' } }))

    refreshWorkspaceFor('chat-123', { throttled: false })
    await settle()

    expect(store.workspace).toBe(before)
    expect(workspaceSupportStore.byChat['chat-123']).toBe(true)
    expect(toaster.error).not.toHaveBeenCalled()
  })

  it('a throttled refresh makes no lookup call', async () => {
    const store = await openPanel()
    const { refreshWorkspaceFor } = await import('@/store/agentWorkspace')
    answerLookupWith(() => Promise.resolve(lookupAnswer(false)))

    refreshWorkspaceFor('chat-123', { throttled: true })
    await settle()

    expect(mockGet.mock.calls.map((call) => call[0])).not.toContain(LOOKUP)
    store.reset()
  })

  it('a refetch and an upload list the workspace without a lookup', async () => {
    const store = await openPanel()
    store.view = { sandboxBacked: true, files: [] }
    mockPostMultipart.mockResolvedValueOnce({ json: async () => ({}) })
    answerLookupWith(() => Promise.resolve(lookupAnswer(false)))

    await store.refetch()
    await store.uploadFiles([new File(['x'], 'a.txt')])

    expect(mockGet.mock.calls.map((call) => call[0])).not.toContain(LOOKUP)
  })
})

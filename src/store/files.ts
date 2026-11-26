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

import { proxy } from 'valtio'

import api, { artifactFileName } from '@/utils/api'
import { decodeFileName, FILES_PATH, isSafeFileId, splitShareToken } from '@/utils/sandboxFileLink'
import toaster from '@/utils/toaster'
import { hash } from '@/utils/utils'

const UPLOAD_ERROR = 'An error occured while uploading file:'

const mermaidCache = {
  cache: new Map<string | number, string>(),
  maxSize: 100,

  get(key: string | number) {
    return this.cache.get(key)
  },

  set(key: string | number, value: string) {
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value!
      this.cache.delete(firstKey)
    }
    this.cache.set(key, value)
  },

  has(key: string | number) {
    return this.cache.has(key)
  },

  clear() {
    this.cache.clear()
  },
}

interface FilesStoreType {
  pendingIconUploads: number
  uploadFiles: (
    files: File[]
  ) => Promise<{ files: { file_url: string }[]; failed_files: Record<string, string> | null }>
  uploadWorkflowIcon: (file: File) => Promise<string>
  downloadFile: (fileId: string) => Promise<void>
  getFileURL: (fileId: string) => string
  getMermaidFile: (code: string) => Promise<string>
  clearMermaidCache: () => void
}

export const filesStore = proxy<FilesStoreType>({
  pendingIconUploads: 0,

  async uploadFiles(files) {
    const body = new FormData()

    files.forEach((file) => {
      body.append('files', file)
    })

    try {
      const response = await api.postMultipart('v1/files/bulk', body)
      return response.json()
    } catch (error: any) {
      if (error.json) {
        const body = await error.json()
        const errorMsg = `${UPLOAD_ERROR} ${body.detail || body.message}`
        toaster.error(errorMsg)

        throw new Error(errorMsg)
      } else {
        const errorMsg = `${UPLOAD_ERROR} ${error.message || 'Unknown error'}`
        toaster.error(errorMsg)

        throw new Error(errorMsg)
      }
    }
  },

  async uploadWorkflowIcon(file) {
    const body = new FormData()
    body.append('file', file)

    try {
      const response = await api.postMultipart('v1/workflows/icon', body)
      const { file_url } = await response.json()
      if (!file_url) {
        throw new Error('upload response is missing file_url')
      }
      return file_url
    } catch (error: any) {
      const { parsedError } = error
      const backendReason = [
        parsedError?.message,
        typeof parsedError?.details === 'string' ? parsedError.details : undefined,
      ]
        .filter(Boolean)
        .join(': ')
      const errorMsg = `${UPLOAD_ERROR} ${backendReason || error.message || 'Unknown error'}`
      toaster.error(errorMsg)

      throw new Error(errorMsg)
    }
  },

  async downloadFile(fileUrl) {
    const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

    if (!isSafeFileId(fileUrl)) {
      toaster.error('Cannot download file: invalid file reference')
      return
    }

    const { bareId } = splitShareToken(fileUrl)

    if (UUID_PATTERN.test(bareId)) {
      // UUID fileId: name comes from Content-Disposition header
      await api.downloadFileStream(`v1/files/${fileUrl}`)
      return
    }

    const [_mimeType, _user, originalFileName] = decodeFileName(bareId)

    if (originalFileName) {
      // Legacy base64-encoded fileId: name decoded directly from the id
      const response = await api.get(`v1/files/${fileUrl}`)
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      // `artifactFileName` is the helper the chip label uses (artifactLink.ts), so both surfaces
      // name the artifact identically; `download` is a filesystem-facing sink.
      a.download = artifactFileName(originalFileName) ?? 'download'
      a.click()
      window.URL.revokeObjectURL(url)
    } else {
      await api.downloadFileStream(`v1/files/${fileUrl}`)
    }
  },

  async getMermaidFile(code) {
    const cacheKey = hash(code)
    if (mermaidCache.has(cacheKey)) {
      return mermaidCache.get(cacheKey)!
    }
    const response = await api.post(
      'v1/files/diagram/mermaid',
      { code, theme: 'dark' },
      { skipErrorHandling: true }
    )
    const { file_url } = await response.json()
    // file_url is built from the host the backend sees; behind a proxy (the standalone
    // nginx, the local dev stack) it can be unreachable. Load the file through the API
    // client like other file downloads, so the UI's own base URL and auth are used.
    const segmentIndex = file_url.indexOf(FILES_PATH)
    const svgResponse =
      segmentIndex === -1
        ? await fetch(file_url, { credentials: 'include', headers: api.authHeaders() })
        : await api.get(`v1/files/${file_url.slice(segmentIndex + FILES_PATH.length)}`, {
            skipErrorHandling: true,
          })
    const svgText = await svgResponse.text()
    mermaidCache.set(cacheKey, svgText)
    return svgText
  },

  clearMermaidCache() {
    mermaidCache.clear()
  },

  getFileURL(fileName: string): string {
    return `${api.BASE_URL}/v1/files/${fileName}`
  },
})

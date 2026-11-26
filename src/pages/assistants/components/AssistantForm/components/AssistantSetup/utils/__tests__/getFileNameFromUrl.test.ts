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

import { describe, it, expect, vi, beforeEach } from 'vitest'

import { decodeFileName } from '@/utils/sandboxFileLink'

import { getFileNameFromUrl, isBackendFileUrl } from '../getFileNameFromUrl'

vi.mock('@/utils/sandboxFileLink', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/sandboxFileLink')>()
  return { ...actual, decodeFileName: vi.fn() }
})

const encodeCurrent = (name: string) =>
  btoa(['application/pdf', 'u-1', name].map((word) => `${word.length}~${word}`).join(''))

describe('getFileNameFromUrl', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('when given an empty or falsy value', () => {
    it('should return empty string for an empty string', () => {
      expect(getFileNameFromUrl('')).toBe('')
    })
  })

  describe('when given a backend file URL (contains /v1/files/)', () => {
    it('should extract the file ID and decode it as a filename', () => {
      vi.mocked(decodeFileName).mockReturnValue(['application/pdf', 'user1', 'document.pdf'])

      const result = getFileNameFromUrl('https://example.com/v1/files/encodedFileId')

      expect(decodeFileName).toHaveBeenCalledWith('encodedFileId')
      expect(result).toBe('document.pdf')
    })

    it('should work with relative backend URLs', () => {
      vi.mocked(decodeFileName).mockReturnValue(['application/pdf', 'user1', 'document.pdf'])

      const result = getFileNameFromUrl('/api/v1/files/encodedFileId')

      expect(decodeFileName).toHaveBeenCalledWith('encodedFileId')
      expect(result).toBe('document.pdf')
    })

    it('should return the raw file ID when decoding fails', () => {
      vi.mocked(decodeFileName).mockReturnValue([])

      const result = getFileNameFromUrl('https://example.com/v1/files/rawFileId')

      expect(result).toBe('rawFileId')
    })

    it('should return the raw file ID when decodeFileName returns null originalFileName', () => {
      vi.mocked(decodeFileName).mockReturnValue(['application/pdf', 'user1', ''])

      const result = getFileNameFromUrl('https://example.com/v1/files/someFileId')

      expect(result).toBe('someFileId')
    })
  })

  describe('when given a non-backend URL or plain string', () => {
    it('should return the full URL for external image URLs', () => {
      const url = 'https://example.com/images/photo.png'
      const result = getFileNameFromUrl(url)

      expect(decodeFileName).not.toHaveBeenCalled()
      expect(result).toBe(url)
    })

    it('should return the raw string for plain strings without /v1/files/', () => {
      const result = getFileNameFromUrl('someEncodedId')

      expect(result).toBe('someEncodedId')
    })

    it('should return the full URL when URL contains /files/ but not /v1/files/', () => {
      const url = 'https://example.com/files/photo.png'
      const result = getFileNameFromUrl(url)

      expect(decodeFileName).not.toHaveBeenCalled()
      expect(result).toBe(url)
    })
  })

  describe('bare workflow icon token', () => {
    const token = 'MTB+aW1h'

    it('is recognised as a backend file and shows the name without the workflow-icons prefix', () => {
      vi.mocked(decodeFileName).mockReturnValue([
        'image/png',
        'user1',
        'workflow-icons/0123abcd.png',
      ])

      expect(isBackendFileUrl(token)).toBe(false)
      expect(getFileNameFromUrl(token)).toBe('0123abcd.png')
    })

    it('is not recognised when the decoded name is outside the workflow-icons namespace', () => {
      vi.mocked(decodeFileName).mockReturnValue(['text/plain', 'user1', 'notes.txt'])

      expect(isBackendFileUrl(token)).toBe(false)
      expect(getFileNameFromUrl(token)).toBe(token)
    })

    it('does not treat the retired /v1/workflows/icon/ path as a backend file', () => {
      const url = '/api/v1/workflows/icon/abc123'

      expect(isBackendFileUrl(url)).toBe(false)
      expect(getFileNameFromUrl(url)).toBe(url)
    })
  })

  describe('with the real decoder', () => {
    beforeEach(async () => {
      const actual = await vi.importActual<typeof import('@/utils/sandboxFileLink')>(
        '@/utils/sandboxFileLink'
      )
      vi.mocked(decodeFileName).mockImplementation(actual.decodeFileName)
    })

    it('decodes the current format', () => {
      expect(getFileNameFromUrl(`/api/v1/files/${encodeCurrent('report.pdf')}`)).toBe('report.pdf')
    })

    it('decodes a legacy id with three parts', () => {
      const id = btoa('application/pdf_u-1_report.pdf')
      expect(getFileNameFromUrl(`/api/v1/files/${id}`)).toBe('report.pdf')
    })

    it('falls back to the raw id for a legacy id with fewer than three parts', () => {
      const id = btoa('application/pdf_u-1')
      expect(getFileNameFromUrl(`/api/v1/files/${id}`)).toBe(id)
    })

    it('falls back to the raw id when the id is not base64', () => {
      expect(getFileNameFromUrl('/api/v1/files/not base64!')).toBe('not base64!')
      expect(isBackendFileUrl('/api/v1/files/not base64!')).toBe(false)
    })
  })
})

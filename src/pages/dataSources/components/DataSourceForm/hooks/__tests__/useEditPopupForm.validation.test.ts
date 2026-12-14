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

import { describe, it, expect } from 'vitest'

import { INDEX_TYPES } from '@/constants/dataSources'

import { editingSchema, makeBaseValidationSchema, makeEditingSchema } from '../useEditPopupForm'

const baseValidObject = {
  indexType: INDEX_TYPES.FILE,
  projectName: 'test-project',
  description: 'test description',
  projectSpaceVisible: true,
  isEditing: true,
  uploadedFiles: [],
  files: [],
  guardrail_assignments: [],
}

describe('editingSchema — uploadedFiles validation', () => {
  it('passes when 1 uploadedFile + 0 new files (FILE type)', async () => {
    const values = {
      ...baseValidObject,
      uploadedFiles: ['a.pdf'],
      files: [],
    }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })

  it('passes when 0 uploadedFiles + 1 new file (FILE type)', async () => {
    const values = {
      ...baseValidObject,
      uploadedFiles: [],
      files: [new File(['content'], 'b.csv')],
    }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })

  it('passes when 1 uploadedFile + 1 new file (FILE type)', async () => {
    const values = {
      ...baseValidObject,
      uploadedFiles: ['a.pdf'],
      files: [new File(['content'], 'b.csv')],
    }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })

  it('fails when 0 uploadedFiles + 0 new files (FILE type)', async () => {
    const values = {
      ...baseValidObject,
      uploadedFiles: [],
      files: [],
    }
    await expect(editingSchema.validate(values, { abortEarly: false })).rejects.toThrow(
      'At least one file is required'
    )
  })

  it('fails when retained and new files exceed the default total limit', async () => {
    const values = {
      ...baseValidObject,
      uploadedFiles: Array.from({ length: 10 }, (_, index) => `stored-${index}.pdf`),
      files: [new File(['content'], 'new.txt')],
    }

    await expect(editingSchema.validate(values, { abortEarly: false })).rejects.toThrow(
      'Files field must have less than or equal to 10 items'
    )
  })

  it('fails when retained and new files exceed a configured total limit', async () => {
    const values = {
      ...baseValidObject,
      uploadedFiles: Array.from({ length: 10 }, (_, index) => `stored-${index}.pdf`),
      files: [
        new File(['content'], 'new-a.txt'),
        new File(['content'], 'new-b.txt'),
        new File(['content'], 'new-c.txt'),
      ],
    }

    await expect(makeEditingSchema(12).validate(values, { abortEarly: false })).rejects.toThrow(
      'Files field must have less than or equal to 12 items'
    )
  })

  it('does not fire for non-FILE index types', async () => {
    const values = {
      ...baseValidObject,
      indexType: INDEX_TYPES.BEDROCK,
      uploadedFiles: [],
      files: [],
    }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })
})

describe('editingSchema — timezone validation', () => {
  const baseWithFiles = { ...baseValidObject, uploadedFiles: ['a.pdf'] }

  it('accepts a valid IANA timezone string', async () => {
    const values = { ...baseWithFiles, timezone: 'Europe/Warsaw' }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })

  it('accepts UTC (always present in IANA options for legacy compat)', async () => {
    const values = { ...baseWithFiles, timezone: 'UTC' }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })

  it('accepts undefined timezone (optional — server defaults to UTC)', async () => {
    const values = { ...baseWithFiles, timezone: undefined }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })

  it('accepts empty string timezone (payload key omitted, server uses UTC)', async () => {
    const values = { ...baseWithFiles, timezone: '' }
    await expect(editingSchema.validate(values, { abortEarly: false })).resolves.toBeTruthy()
  })
})

describe('editingSchema — xWiki space validation', () => {
  const baseXWiki = {
    indexType: INDEX_TYPES.XWIKI,
    projectName: 'test-project',
    description: 'test description',
    projectSpaceVisible: true,
    isEditing: true,
    guardrail_assignments: [],
    setting_id: 'setting-1',
  }

  it('passes when space is provided', async () => {
    await expect(
      editingSchema.validate({ ...baseXWiki, xwikiSpace: 'KB' }, { abortEarly: false })
    ).resolves.toBeTruthy()
  })

  it('fails when space is missing', async () => {
    await expect(
      editingSchema.validate({ ...baseXWiki, xwikiSpace: '' }, { abortEarly: false })
    ).rejects.toThrow('Space is required')
  })

  it('treats wiki as optional — the backend defaults it to "xwiki"', async () => {
    await expect(
      editingSchema.validate(
        { ...baseXWiki, xwikiSpace: 'KB', xwikiWiki: '' },
        { abortEarly: false }
      )
    ).resolves.toBeTruthy()
  })

  it('requires an integration for xWiki', async () => {
    await expect(
      editingSchema.validate(
        { ...baseXWiki, xwikiSpace: 'KB', setting_id: '' },
        { abortEarly: false }
      )
    ).rejects.toThrow('Integration is required for this data source type')
  })

  it('does not require space for other index types', async () => {
    await expect(
      editingSchema.validate(
        { ...baseValidObject, uploadedFiles: ['a.pdf'], xwikiSpace: '' },
        { abortEarly: false }
      )
    ).resolves.toBeTruthy()
  })
})

describe('file-type validation', () => {
  const MSG =
    'Unsupported file type: clip.mp4. Files with extension .mp4 cannot be indexed. Remove them and try again.'
  const baseCreate = { ...baseValidObject, name: 'ds-name', isEditing: false }

  it('fails creation with an mp4 file', async () => {
    const values = { ...baseCreate, files: [new File(['c'], 'clip.mp4')] }
    await expect(
      makeBaseValidationSchema(10).validate(values, { abortEarly: false })
    ).rejects.toThrow(MSG)
  })

  it('fails editing with a new mp4 file', async () => {
    const values = { ...baseValidObject, files: [new File(['c'], 'clip.mp4')] }
    await expect(makeEditingSchema(10).validate(values, { abortEarly: false })).rejects.toThrow(MSG)
  })

  it('passes pdf and clip.mp4.txt', async () => {
    const values = {
      ...baseCreate,
      files: [new File(['c'], 'a.pdf'), new File(['c'], 'clip.mp4.txt')],
    }
    await expect(
      makeBaseValidationSchema(10).validate(values, { abortEarly: false })
    ).resolves.toBeTruthy()
  })

  describe('stored uploadedFiles file type', () => {
    const validate = (uploadedFiles: string[], files: File[] = []) =>
      makeEditingSchema(10).validate(
        { ...baseValidObject, uploadedFiles, files },
        { abortEarly: false }
      )

    it('rejects a stored mp4 with the unsupported-type message', async () => {
      await expect(validate(['old.mp4'])).rejects.toThrow(
        'Unsupported file type: old.mp4. Files with extension .mp4 cannot be indexed. Remove them and try again.'
      )
    })

    it('names every stored mp4 in a single error among other files', async () => {
      await expect(validate(['a.pdf', 'b.mp4', 'C.MP4'])).rejects.toThrow(
        'Unsupported file type: b.mp4, C.MP4.'
      )
    })

    it('passes once the stored mp4 is removed', async () => {
      await expect(validate(['a.pdf'])).resolves.toBeTruthy()
    })

    it('accepts stored names that only contain mp4', async () => {
      await expect(validate(['clip.mp4.txt'])).resolves.toBeTruthy()
    })
  })
})

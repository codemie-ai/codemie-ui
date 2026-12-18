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

import { act, render } from '@testing-library/react'
import { forwardRef, useImperativeHandle, useRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Editor from '../Editor'

const fake = vi.hoisted(() => ({
  quill: null as any,
  readOnlyAtMount: undefined as boolean | undefined,
  onLoad: undefined as (() => void) | undefined,
}))

const makeQuill = vi.hoisted(() => (enabledAtInit: boolean) => {
  const state = { enabled: enabledAtInit }
  return {
    root: document.createElement('div'),
    getLength: vi.fn(() => 12),
    setSelection: vi.fn(),
    focus: vi.fn(),
    enable: vi.fn(() => {
      state.enabled = true
    }),
    disable: vi.fn(() => {
      state.enabled = false
    }),
    setText: vi.fn(),
    getModule: vi.fn(),
    isEnabled: () => state.enabled,
  }
})

vi.mock('primereact/editor', () => ({
  Editor: forwardRef(({ readOnly, onLoad }: any, ref) => {
    const mountedReadOnly = useRef(readOnly)
    if (fake.readOnlyAtMount === undefined) fake.readOnlyAtMount = mountedReadOnly.current
    fake.onLoad = onLoad
    useImperativeHandle(ref, () => ({ getQuill: () => fake.quill }))
    return null
  }),
}))

vi.mock('../quillModules', () => ({
  getEditorModules: vi.fn(() => ({})),
  registerEditorHandlers: vi.fn(),
  unregisterEditorHandlers: vi.fn(),
}))

vi.mock('@/store/assistants', () => ({ assistantsStore: { getAllAssistantsOptions: vi.fn() } }))
vi.mock('@/store/chats', () => ({ chatsStore: { currentChat: null } }))
vi.mock('../Editor.scss', () => ({}))

const baseProps = { value: { messageRaw: '<p>hello</p>' }, onChange: vi.fn() } as any

const createQuill = () => {
  fake.quill = makeQuill(!fake.readOnlyAtMount)
  act(() => {
    fake.onLoad?.()
  })
  return fake.quill
}

describe('Editor disabled state vs. deferred Quill creation (EPMCDME-18217)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fake.quill = null
    fake.readOnlyAtMount = undefined
    fake.onLoad = undefined
  })

  it('ends enabled when disabled goes false before Quill exists and Quill is created afterwards', () => {
    const { rerender } = render(<Editor {...baseProps} disabled />)
    rerender(<Editor {...baseProps} disabled={false} />)

    const quill = createQuill()

    expect(quill.isEnabled()).toBe(true)
  })

  it('stays read-only when disabled is still true when Quill is created', () => {
    render(<Editor {...baseProps} disabled />)

    const quill = createQuill()

    expect(quill.isEnabled()).toBe(false)
  })

  it('still follows disabled changes after Quill exists', () => {
    const { rerender } = render(<Editor {...baseProps} disabled={false} />)
    const quill = createQuill()

    rerender(<Editor {...baseProps} disabled />)
    expect(quill.isEnabled()).toBe(false)

    rerender(<Editor {...baseProps} disabled={false} />)
    expect(quill.isEnabled()).toBe(true)
  })
})

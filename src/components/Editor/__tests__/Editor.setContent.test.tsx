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
import { render } from '@testing-library/react'
import { createRef, forwardRef, useEffect, useImperativeHandle } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Editor, { type EditorRef } from '../Editor'

const quill = vi.hoisted(() => ({
  root: document.createElement('div'),
  focused: false,
  hasFocus: vi.fn(),
  getLength: vi.fn(() => 1),
  setSelection: vi.fn(),
  focus: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
  setText: vi.fn(),
  getModule: vi.fn(),
}))

// Like PrimeReact's editor: a `value` change is ignored while Quill has focus
vi.mock('primereact/editor', () => ({
  Editor: forwardRef(({ value, onLoad }: any, ref) => {
    useImperativeHandle(ref, () => ({ getQuill: () => quill }))
    useEffect(() => {
      onLoad?.()
    }, [])
    useEffect(() => {
      if (!quill.focused) quill.root.innerHTML = value ?? ''
    }, [value])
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

const baseProps = {
  value: { message: '', messageRaw: '' },
  onChange: vi.fn(),
  onSubmit: vi.fn(),
  onAddFiles: vi.fn(),
  autoFocus: false,
}

describe('Editor setContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    quill.root.innerHTML = ''
    quill.focused = false
    quill.hasFocus.mockImplementation(() => quill.focused)
  })

  it('puts the content into a focused editor, which a value change does not do', () => {
    const ref = createRef<EditorRef>()
    render(<Editor ref={ref} {...baseProps} />)
    quill.focused = true

    ref.current!.setContent('<p>keep me</p>')

    expect(quill.root.innerHTML).toBe('<p>keep me</p>')
    expect(quill.setSelection).toHaveBeenCalledWith(1, 0)
  })

  it('sanitizes the content it puts in', () => {
    const ref = createRef<EditorRef>()
    render(<Editor ref={ref} {...baseProps} />)

    ref.current!.setContent('<p>hi<img src=x onerror="alert(1)"></p>')

    expect(quill.root.innerHTML).not.toContain('onerror')
  })
})

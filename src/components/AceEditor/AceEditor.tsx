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

import ace from 'ace-builds'
import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react'

import 'ace-builds/src-noconflict/mode-yaml'
import 'ace-builds/src-noconflict/mode-json'
import 'ace-builds/src-noconflict/mode-sh'
import 'ace-builds/src-noconflict/theme-tomorrow_night'
import 'ace-builds/src-noconflict/theme-tomorrow'
import 'ace-builds/src-noconflict/ext-language_tools'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/utils/utils'

import './AceEditor.css'

interface AceEditorProps {
  value: string
  onChange?: (value: string) => void
  lang?: string
  readonly?: boolean
  name?: string
  className?: string
  placeholder?: string
  showInvisibles?: boolean
  wrap?: boolean
  /** Custom autocompletion sources; enables live autocompletion when provided. */
  completers?: ace.Ace.Completer[]
}

export interface AceEditorRef {
  editor: ace.Ace.Editor | null
  jumpToLine: (line: number, column?: number) => void
}

const AceEditor = forwardRef<AceEditorRef, AceEditorProps>(
  (
    {
      value,
      onChange,
      lang = 'yaml',
      readonly = false,
      name = 'ace_editor',
      className,
      placeholder,
      showInvisibles = false,
      wrap = false,
      completers,
    },
    ref
  ) => {
    const { isDark } = useTheme()
    const containerRef = useRef<HTMLDivElement>(null)
    const editorRef = useRef<ace.Ace.Editor | null>(null)
    const valueRef = useRef(value)
    const isApplyingValueRef = useRef(false)

    useEffect(() => {
      valueRef.current = value
    }, [value])

    useEffect(() => {
      if (!containerRef.current) {
        return () => {}
      }

      const editor = ace.edit(containerRef.current, {
        mode: `ace/mode/${lang}`,
        theme: `ace/theme/${isDark ? 'tomorrow_night' : 'tomorrow'}`,
        value,
        readOnly: readonly,
        fontSize: 14,
        fontFamily: 'var(--font-family-code-block, GeistMono, monospace)',
        showPrintMargin: false,
        highlightActiveLine: !readonly,
        highlightGutterLine: !readonly,
        useWorker: false,
        placeholder: placeholder || '',
        enableKeyboardAccessibility: true,
        showInvisibles,
        wrap: wrap ? 'free' : 'off',
      })

      editorRef.current = editor

      editor.commands.addCommand({
        name: 'copy',
        bindKey: { win: 'Ctrl-C', mac: 'Command-C' },
        exec: (editor: ace.Ace.Editor) => {
          const selectedText = editor.getSelectedText()
          if (selectedText) {
            navigator.clipboard.writeText(selectedText)
          }
        },
      })

      editor.on('change', () => {
        if (isApplyingValueRef.current) return
        const newValue = editor.getValue()
        if (onChange && newValue !== valueRef.current) {
          onChange(newValue)
        }
      })

      return () => {
        editor.destroy()
      }
    }, [])

    useEffect(() => {
      const editor = editorRef.current
      if (!editor || !completers?.length) return () => {}

      const previousCompleters = editor.completers
      editor.setOptions({
        enableBasicAutocompletion: true,
        enableLiveAutocompletion: true,
      })
      editor.completers = completers

      return () => {
        editor.setOptions({
          enableBasicAutocompletion: false,
          enableLiveAutocompletion: false,
        })
        editor.completers = previousCompleters
      }
    }, [completers])

    useEffect(() => {
      if (editorRef.current) {
        editorRef.current.setTheme(`ace/theme/${isDark ? 'tomorrow_night' : 'tomorrow'}`)
      }
    }, [isDark])

    useEffect(() => {
      if (editorRef.current && value !== editorRef.current.getValue()) {
        const cursorPosition = editorRef.current.getCursorPosition()
        isApplyingValueRef.current = true
        try {
          editorRef.current.setValue(value, -1)
        } finally {
          isApplyingValueRef.current = false
        }
        editorRef.current.moveCursorToPosition(cursorPosition)
      }
    }, [value])

    useEffect(() => {
      if (editorRef.current) {
        editorRef.current.setReadOnly(readonly)
        const renderer = editorRef.current.renderer as unknown as { scroller?: HTMLElement }
        renderer.scroller?.setAttribute(
          'aria-label',
          readonly
            ? 'Read-only editor content, press Enter to navigate'
            : 'Editor content, press Enter to start editing'
        )
      }
    }, [readonly])

    useImperativeHandle(
      ref,
      () => ({
        editor: editorRef.current,
        jumpToLine: (line: number, column: number = 0) => {
          if (!editorRef.current) return

          const row = line - 1
          editorRef.current.gotoLine(line, column, true)
          editorRef.current.scrollToLine(row, true, true, () => {})
          editorRef.current.focus()
        },
      }),
      []
    )

    return (
      <div
        ref={containerRef}
        className={cn(
          'text-sm rounded-xl w-full h-full [&_div]:!font-code',
          { 'ace-show-tabs': showInvisibles },
          className
        )}
        data-name={name}
      />
    )
  }
)

AceEditor.displayName = 'AceEditor'

export default AceEditor

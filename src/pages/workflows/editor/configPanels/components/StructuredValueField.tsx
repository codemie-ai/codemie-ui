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

import React, { RefObject, Ref, useEffect, useId, useRef, useState } from 'react'

import Input from '@/components/form/Input'
import Textarea, { TextareaRef } from '@/components/form/Textarea'
import {
  InvalidJsonDraft,
  isStructuredValue,
  looksLikeStructuredText,
  parseStructuredJson,
  STRUCTURED_TEXT_NOTE,
  textMatchesValue,
} from '@/utils/workflowEditor/structuredValue'

import { FieldElement } from '../../hooks/useWorkflowFieldIssues'

interface StructuredValueFieldProps {
  value: unknown
  /** Receives a parsed array/object, an InvalidJsonDraft, undefined (cleared) or, in text mode, the raw string. */
  onCommit: (next: unknown) => void
  name?: string
  label?: string
  placeholder?: string
  error?: string
  warning?: string
  required?: boolean
  inputRef?: Ref<FieldElement>
  /** Called before onCommit on every change (e.g. to mark the field's workflow issue dirty). */
  onBeforeChange?: () => void
  /**
   * Names of fields that were edited as JSON. A cleared JSON box has no saved value to pick the
   * mode from, so the owner keeps this set across unmounts (e.g. a collapsed mapping row).
   */
  jsonModeMemory?: RefObject<Set<string>>
}

const JSON_ROWS = 6

const isJsonMode = (value: unknown) => isStructuredValue(value) || value instanceof InvalidJsonDraft

const toText = (value: unknown): string => {
  if (value instanceof InvalidJsonDraft) return value.raw
  return isStructuredValue(value) ? JSON.stringify(value, null, 2) : ''
}

/**
 * Edits a mapping value as JSON when the saved value is an array or object, and as plain text
 * otherwise. The mode is picked from the saved value, never from what is typed.
 */
const StructuredValueField: React.FC<StructuredValueFieldProps> = ({
  value,
  onCommit,
  name,
  label,
  placeholder,
  error,
  warning,
  required,
  inputRef,
  onBeforeChange,
  jsonModeMemory,
}) => {
  const id = useId()
  const [jsonMode, setJsonMode] = useState(
    () => isJsonMode(value) || (value == null && !!name && !!jsonModeMemory?.current.has(name))
  )
  const [text, setText] = useState(() => toText(value))
  const latest = useRef({ jsonMode, text })
  latest.current = { jsonMode, text }

  useEffect(() => {
    if (!name || !jsonModeMemory) return
    if (jsonMode) jsonModeMemory.current.add(name)
    else jsonModeMemory.current.delete(name)
  }, [jsonMode, name, jsonModeMemory])

  // Re-sync when the saved value changes from outside (row removed, YAML applied), but leave the
  // user's text alone while it still describes the same value.
  useEffect(() => {
    const { jsonMode: currentMode, text: currentText } = latest.current
    if (!currentMode) {
      if (isJsonMode(value)) {
        setJsonMode(true)
        setText(toText(value))
      }
      return
    }
    if (textMatchesValue(currentText, value)) return
    if (value == null && currentText.trim() === '') return
    setJsonMode(isJsonMode(value))
    setText(toText(value))
  }, [value])

  if (!jsonMode) {
    const displayed = (value as string | number | undefined) ?? ''
    const scalarText = String(displayed)
    return (
      <Input
        name={name}
        label={label}
        value={displayed}
        onChange={(e) => {
          onBeforeChange?.()
          onCommit(e.target.value)
        }}
        placeholder={placeholder}
        ref={inputRef as Ref<HTMLInputElement>}
        error={error}
        warning={
          warning || (looksLikeStructuredText(scalarText) ? STRUCTURED_TEXT_NOTE : undefined)
        }
        required={required}
      />
    )
  }

  return (
    <Textarea
      id={id}
      name={name}
      label={label}
      value={text}
      onChange={(e) => {
        const next = e.target.value
        setText(next)
        onBeforeChange?.()
        onCommit(next.trim() === '' ? undefined : parseStructuredJson(next))
      }}
      placeholder={placeholder}
      rows={JSON_ROWS}
      ref={inputRef as Ref<TextareaRef>}
      error={error}
      warning={warning}
      required={required}
    />
  )
}

export default StructuredValueField

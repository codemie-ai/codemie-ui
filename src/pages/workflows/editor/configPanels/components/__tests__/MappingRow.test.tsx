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

import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { WorkflowContext } from '@/pages/workflows/editor/hooks/useWorkflowContext'
import { TransformMappingType } from '@/types/workflowEditor/configuration'
import { InvalidJsonDraft } from '@/utils/workflowEditor/structuredValue'

import MappingRow from '../MappingRow'

vi.mock('@/assets/icons/chevron-up.svg?react', () => ({
  default: (props: any) => <svg data-testid="chevron-up-icon" {...props} />,
}))
vi.mock('@/assets/icons/delete.svg?react', () => ({
  default: (props: any) => <svg data-testid="delete-icon" {...props} />,
}))
vi.mock('@/components/form/Input', () => ({
  default: (props: any) => {
    inputProps[props.name] = props
    return null
  },
}))
vi.mock('@/components/form/Select', () => ({ default: () => null }))
vi.mock('@/components/form/Textarea', () => ({ default: () => null }))
vi.mock('../StructuredValueField', () => ({
  default: (props: any) => {
    structuredProps[props.name] = props
    return <div data-testid={`structured-${props.name}`} />
  },
}))

const structuredProps: Record<string, any> = {}
const inputProps: Record<string, any> = {}

const workflowContext = {
  selectedStateId: null,
  issues: null,
  activeIssue: null,
  setActiveIssue: vi.fn(),
  getIssueField: vi.fn(() => ({ ref: { current: null }, message: undefined })),
  getToolIssue: vi.fn(),
  getMcpIssue: vi.fn(),
  goToField: vi.fn(),
  isIssueResolved: vi.fn(() => false),
  isIssueDirty: vi.fn(() => false),
  markIssueDirty: vi.fn(),
  clearAllDirtyIssues: vi.fn(),
  clearAllDirtyMcpIssues: vi.fn(),
  resolveAllDirtyIssues: vi.fn(),
  removeArrayIssue: vi.fn(),
  tempIssues: null,
  setIssues: vi.fn(),
  setTempIssues: vi.fn(),
}

const defaultMapping = { output_field: 'result', type: TransformMappingType.EXTRACT }

const renderMappingRow = (propsOverride: any = {}) => {
  const props = {
    mapping: defaultMapping,
    index: 0,
    isExpanded: false,
    onToggle: vi.fn(),
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
    invalid: false,
    ...propsOverride,
  }
  return render(
    <WorkflowContext.Provider value={workflowContext as any}>
      <MappingRow {...props} />
    </WorkflowContext.Provider>
  )
}

describe('MappingRow — toggle button accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders the toggle as a button with type="button"', () => {
    renderMappingRow()
    const btn = screen.getByRole('button', { name: /toggle result/i })
    expect(btn).toBeInTheDocument()
    expect(btn).toHaveAttribute('type', 'button')
  })

  it('toggle button has aria-expanded="false" when collapsed', () => {
    renderMappingRow({ isExpanded: false })
    expect(screen.getByRole('button', { name: /toggle result/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })

  it('toggle button has aria-expanded="true" when expanded', () => {
    renderMappingRow({ isExpanded: true })
    expect(screen.getByRole('button', { name: /toggle result/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })

  it('toggle button aria-label uses index fallback when output_field is empty', () => {
    renderMappingRow({
      mapping: { output_field: '', type: TransformMappingType.EXTRACT },
      index: 2,
    })
    expect(screen.getByRole('button', { name: /toggle mapping #3/i })).toBeInTheDocument()
  })

  it('clicking the toggle button calls onToggle', () => {
    const onToggle = vi.fn()
    renderMappingRow({ onToggle })
    fireEvent.click(screen.getByRole('button', { name: /toggle result/i }))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('clicking the delete button calls onDelete and does NOT call onToggle', () => {
    const onToggle = vi.fn()
    const onDelete = vi.fn()
    renderMappingRow({ onToggle, onDelete })
    fireEvent.click(screen.getByRole('button', { name: /delete mapping/i }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('chevron icon has aria-hidden="true"', () => {
    renderMappingRow()
    expect(screen.getByTestId('chevron-up-icon')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('MappingRow — finding ownership by mapping index', () => {
  const STATE_ID = 'transform_1'
  const warning = {
    id: 'issue-10',
    stateId: STATE_ID,
    path: 'config.mappings.10.source_path',
    outcome: 'WARNING',
    message: 'Unknown source path',
  }

  const renderWithIssues = (index: number) => {
    const context = { ...workflowContext, selectedStateId: STATE_ID, tempIssues: [warning] }
    const { container } = render(
      <WorkflowContext.Provider value={context as any}>
        <MappingRow
          mapping={defaultMapping}
          index={index}
          isExpanded={false}
          onToggle={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
          invalid={false}
        />
      </WorkflowContext.Provider>
    )
    return container.firstElementChild as HTMLElement
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    [1, false],
    [10, true],
    [11, false],
  ])('index %i %s a warning on mapping 10', (index, marked) => {
    const row = renderWithIssues(index)
    expect(row.className.includes('!border-aborted-secondary')).toBe(marked)
  })
})

describe('MappingRow — structured values', () => {
  const FIELDS: [string, TransformMappingType, Record<string, unknown>][] = [
    ['value', TransformMappingType.CONSTANT, {}],
    ['then_value', TransformMappingType.CONDITION, { condition: 'a' }],
    ['else_value', TransformMappingType.CONDITION, { condition: 'a' }],
    ['default', TransformMappingType.EXTRACT, { source_path: 'a' }],
  ]
  const build = (field: string, type: TransformMappingType, extra: object, value?: unknown) => ({
    output_field: 'out',
    type,
    ...extra,
    ...(value === undefined ? {} : { [field]: value }),
  })

  it.each(FIELDS)('passes a structured %s to the JSON-capable field', (field, type, extra) => {
    const value = [{ x: 'first' }]
    renderMappingRow({ isExpanded: true, mapping: build(field, type, extra, value) })
    expect(screen.getByTestId(`structured-${field}`)).toBeInTheDocument()
    expect(structuredProps[field].value).toEqual(value)
  })

  it.each(FIELDS)('keeps [] and {} and drops undefined for %s', (field, type, extra) => {
    const onUpdate = vi.fn()
    renderMappingRow({ isExpanded: true, onUpdate, mapping: build(field, type, extra, 'x') })
    structuredProps[field].onCommit([])
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ [field]: [] }))
    structuredProps[field].onCommit({})
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ [field]: {} }))
    structuredProps[field].onCommit(undefined)
    expect(onUpdate.mock.calls.at(-1)![0]).not.toHaveProperty(field)
  })

  it('still cleans other empty fields while preserving []', () => {
    const onUpdate = vi.fn()
    renderMappingRow({
      isExpanded: true,
      onUpdate,
      mapping: {
        output_field: 'out',
        type: TransformMappingType.EXTRACT,
        source_path: 'a',
        default: 'x',
      },
    })
    structuredProps.default.onCommit([])
    const updated = onUpdate.mock.calls[0][0]
    expect(updated.default).toEqual([])
    expect(updated.source_path).toBe('a')
  })

  it.each([
    ['default', TransformMappingType.EXTRACT, { source_path: 'a' }, 'source_path'],
    ['value', TransformMappingType.CONSTANT, {}, 'output_field'],
    ['then_value', TransformMappingType.CONDITION, { condition: 'a' }, 'condition'],
    ['else_value', TransformMappingType.CONDITION, { condition: 'a' }, 'output_field'],
  ])('keeps a saved [] in %s when another field is edited', (field, type, extra, edited) => {
    workflowContext.getIssueField.mockImplementation((() => ({
      ref: { current: null },
      onChange: vi.fn(),
    })) as any)
    const onUpdate = vi.fn()
    renderMappingRow({ isExpanded: true, onUpdate, mapping: build(field, type, extra, []) })
    inputProps[edited].onChange({ target: { value: 'changed' } })
    const updated = onUpdate.mock.calls[0][0]
    expect(updated[edited]).toBe('changed')
    expect(updated[field]).toEqual([])
  })

  it('stores an invalid JSON marker in the mapping', () => {
    const onUpdate = vi.fn()
    renderMappingRow({
      isExpanded: true,
      onUpdate,
      mapping: build('value', TransformMappingType.CONSTANT, {}, [1]),
    })
    structuredProps.value.onCommit(new InvalidJsonDraft('{bad'))
    expect(onUpdate.mock.calls[0][0].value).toBeInstanceOf(InvalidJsonDraft)
  })

  it('stores a typed scalar constant as text', () => {
    const onUpdate = vi.fn()
    renderMappingRow({
      isExpanded: true,
      onUpdate,
      mapping: build('value', TransformMappingType.CONSTANT, {}, 'a'),
    })
    structuredProps.value.onCommit('42')
    expect(onUpdate.mock.calls[0][0].value).toBe('42')
  })

  it.each(FIELDS)('shows the form error for %s on the control', (field, type, extra) => {
    renderMappingRow({
      isExpanded: true,
      mapping: build(field, type, extra, [1]),
      errors: { [field]: { message: 'Invalid JSON format' } },
    })
    expect(structuredProps[field].error).toBe('Invalid JSON format')
  })

  it('wires the issue ref and calls the issue onChange before the change applies', () => {
    const calls: string[] = []
    const ref = { current: null }
    workflowContext.getIssueField.mockImplementation((() => ({
      ref,
      onChange: () => calls.push('issue'),
    })) as any)
    const onUpdate = vi.fn(() => calls.push('update'))
    renderMappingRow({
      isExpanded: true,
      onUpdate,
      mapping: build('value', TransformMappingType.CONSTANT, {}, [1]),
    })
    expect(structuredProps.value.inputRef).toBe(ref)
    structuredProps.value.onBeforeChange()
    structuredProps.value.onCommit([2])
    expect(calls).toEqual(['issue', 'update'])
  })
})

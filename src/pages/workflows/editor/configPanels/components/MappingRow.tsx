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

import React, { useRef } from 'react'

import ChevronUpSvg from '@/assets/icons/chevron-up.svg?react'
import DeleteSvg from '@/assets/icons/delete.svg?react'
import Button from '@/components/Button'
import Input from '@/components/form/Input'
import Select from '@/components/form/Select'
import Textarea, { TextareaRef } from '@/components/form/Textarea'
import { ButtonType, ButtonSize } from '@/constants'
import { WorkflowIssue } from '@/types/entity'
import { TransformMapping, TransformMappingType } from '@/types/workflowEditor/configuration'
import { cleanObject } from '@/utils/helpers'
import { cn } from '@/utils/utils'
import { worstSeverity } from '@/utils/workflowEditor/helpers/issueSeverity'

import StructuredValueField from './StructuredValueField'
import { useWorkflowContext } from '../../hooks/useWorkflowContext'
import { FieldElement } from '../../hooks/useWorkflowFieldIssues'

interface MappingRowProps {
  mapping: TransformMapping
  index: number
  isExpanded: boolean
  onToggle: () => void
  onUpdate: (mapping: TransformMapping) => void
  onDelete: () => void
  invalid: boolean
  errors?: Record<string, { message?: string }>
  onClearErrors?: () => void
}

const MAPPING_TYPE_OPTIONS = [
  { label: 'Extract (JSONPath)', value: TransformMappingType.EXTRACT },
  { label: 'Condition (if-then-else)', value: TransformMappingType.CONDITION },
  { label: 'Template (Jinja2)', value: TransformMappingType.TEMPLATE },
  { label: 'Constant (static value)', value: TransformMappingType.CONSTANT },
  { label: 'Script (Python)', value: TransformMappingType.SCRIPT },
  { label: 'Array Map (extract from array)', value: TransformMappingType.ARRAY_MAP },
]

const MAPPING_TYPE_DESCRIPTIONS: Record<TransformMappingType, string> = {
  [TransformMappingType.EXTRACT]:
    'Extract field using JSONPath or dot notation (e.g., user.profile.email)',
  [TransformMappingType.CONDITION]:
    'If-then-else logic based on expression (e.g., status == "open" ? "active" : "closed")',
  [TransformMappingType.TEMPLATE]: 'Jinja2 template rendering (e.g., "Hello {{ user.name }}")',
  [TransformMappingType.CONSTANT]: 'Static constant value',
  [TransformMappingType.SCRIPT]: 'Python expression for complex calculations',
  [TransformMappingType.ARRAY_MAP]:
    'Extract specific fields from array items with optional filtering',
}

const TYPE_FIELD = 'type' as const satisfies keyof TransformMapping

const MappingRow: React.FC<MappingRowProps> = ({
  mapping,
  index,
  isExpanded,
  onToggle,
  onUpdate,
  onDelete,
  invalid,
  errors,
  onClearErrors,
}) => {
  const {
    getIssueField,
    tempIssues,
    selectedStateId,
    markIssueDirty,
    isIssueDirty,
    isIssueResolved,
  } = useWorkflowContext()

  // Structured fields edited as JSON; kept here because collapsing the row unmounts them.
  const jsonModeMemory = useRef(new Set<string>())

  const getFieldIssue = <T extends FieldElement = HTMLInputElement>(fieldName: string) => {
    return getIssueField<T>(`config.mappings.${index}.${fieldName}`)
  }

  const isIssueBelongsToMapping = (issue: WorkflowIssue) => {
    const mappingPath = `config.mappings.${index}`
    // Compare whole path segments: `config.mappings.1` must not match `config.mappings.10`.
    return (
      issue.stateId === selectedStateId &&
      (issue.path === mappingPath || issue.path.startsWith(`${mappingPath}.`))
    )
  }

  const markAllMappingIssuesDirty = () => {
    if (!tempIssues) return
    tempIssues.forEach((issue) => {
      if (isIssueBelongsToMapping(issue)) {
        markIssueDirty(issue)
      }
    })
  }

  /** Worst unresolved outcome among this mapping's issues, so a warning never paints the row red. */
  const getMappingIssueSeverity = () => {
    if (!tempIssues) return null
    return worstSeverity(
      tempIssues.filter((issue) => isIssueBelongsToMapping(issue) && !isIssueDirty(issue)),
      isIssueResolved
    )
  }

  const handleFieldChange = (field: keyof TransformMapping, value: any) => {
    if (field === TYPE_FIELD) {
      setTimeout(() => onClearErrors?.(), 0)
      markAllMappingIssuesDirty()
      jsonModeMemory.current.clear()

      onUpdate({ output_field: mapping.output_field, type: value })
      return
    }

    const next = { ...mapping, [field]: value }
    // An empty array is a real value for structured fields; cleanObject would drop it,
    // whichever field of the mapping is being edited.
    const emptyArrays = Object.entries(next).filter(([, v]) => Array.isArray(v) && v.length === 0)
    onUpdate({ ...cleanObject(next), ...Object.fromEntries(emptyArrays) } as TransformMapping)
  }

  const handleDelete = () => {
    markAllMappingIssuesDirty()
    onDelete()
  }

  const renderTypeSpecificFields = () => {
    switch (mapping.type) {
      case TransformMappingType.EXTRACT: {
        const sourcePathIssue = getFieldIssue('source_path')
        const defaultIssue = getFieldIssue<FieldElement>('default')
        return (
          <>
            <Input
              name="source_path"
              label="Source Path"
              value={mapping.source_path ?? ''}
              onChange={(e) => {
                sourcePathIssue.onChange()
                handleFieldChange('source_path', e.target.value)
              }}
              placeholder="e.g., user.profile.email"
              hint="JSONPath or dot notation to extract field"
              ref={sourcePathIssue.ref}
              error={errors?.source_path?.message || sourcePathIssue.fieldError}
              warning={sourcePathIssue.fieldWarning}
              required
            />
            <StructuredValueField
              jsonModeMemory={jsonModeMemory}
              name="default"
              label="Default Value"
              value={mapping.default}
              onBeforeChange={() => defaultIssue.onChange()}
              onCommit={(next) => handleFieldChange('default', next)}
              placeholder="Optional: fallback value if path not found"
              inputRef={defaultIssue.ref}
              error={errors?.default?.message || defaultIssue.fieldError}
              warning={defaultIssue.fieldWarning}
            />
          </>
        )
      }

      case TransformMappingType.CONDITION: {
        const conditionIssue = getFieldIssue('condition')
        const thenValueIssue = getFieldIssue<FieldElement>('then_value')
        const elseValueIssue = getFieldIssue<FieldElement>('else_value')
        return (
          <>
            <Input
              name="condition"
              label="Condition Expression"
              value={mapping.condition ?? ''}
              onChange={(e) => {
                conditionIssue.onChange()
                handleFieldChange('condition', e.target.value)
              }}
              placeholder='e.g., status == "open"'
              hint="Python expression that evaluates to boolean"
              ref={conditionIssue.ref}
              error={errors?.condition?.message || conditionIssue.fieldError}
              warning={conditionIssue.fieldWarning}
              required
            />
            <StructuredValueField
              jsonModeMemory={jsonModeMemory}
              name="then_value"
              label="Then Value"
              value={mapping.then_value}
              onBeforeChange={() => thenValueIssue.onChange()}
              onCommit={(next) => handleFieldChange('then_value', next)}
              placeholder="Value if condition is true"
              inputRef={thenValueIssue.ref}
              error={errors?.then_value?.message || thenValueIssue.fieldError}
              warning={thenValueIssue.fieldWarning}
              required
            />
            <StructuredValueField
              jsonModeMemory={jsonModeMemory}
              name="else_value"
              label="Else Value"
              value={mapping.else_value}
              onBeforeChange={() => elseValueIssue.onChange()}
              onCommit={(next) => handleFieldChange('else_value', next)}
              placeholder="Value if condition is false"
              inputRef={elseValueIssue.ref}
              error={errors?.else_value?.message || elseValueIssue.fieldError}
              warning={elseValueIssue.fieldWarning}
              required
            />
          </>
        )
      }

      case TransformMappingType.TEMPLATE: {
        const templateIssue = getIssueField<TextareaRef>(`config.mappings.${index}.template`)
        return (
          <Textarea
            name="template"
            label="Template"
            value={mapping.template ?? ''}
            onChange={(e) => {
              templateIssue.onChange()
              handleFieldChange('template', e.target.value)
            }}
            placeholder="Hello {{ user.name }}, you have {{ count }} items"
            rows={3}
            hint="Jinja2 template syntax"
            ref={templateIssue.ref}
            error={errors?.template?.message || templateIssue.fieldError}
            warning={templateIssue.fieldWarning}
            required
          />
        )
      }

      case TransformMappingType.CONSTANT: {
        const valueIssue = getFieldIssue<FieldElement>('value')
        return (
          <StructuredValueField
            jsonModeMemory={jsonModeMemory}
            name="value"
            label="Constant Value"
            value={mapping.value}
            onBeforeChange={() => valueIssue.onChange()}
            onCommit={(next) => handleFieldChange('value', next)}
            placeholder="e.g., high, active, 42"
            inputRef={valueIssue.ref}
            error={errors?.value?.message || valueIssue.fieldError}
            warning={valueIssue.fieldWarning}
            required
          />
        )
      }

      case TransformMappingType.SCRIPT: {
        const scriptIssue = getIssueField<TextareaRef>(`config.mappings.${index}.script`)
        return (
          <Textarea
            name="script"
            label="Python Script"
            value={mapping.script ?? ''}
            onChange={(e) => {
              scriptIssue.onChange()
              handleFieldChange('script', e.target.value)
            }}
            placeholder="sum([item.price * item.quantity for item in cart])"
            rows={3}
            hint="Python expression (safe eval with restricted namespace)"
            ref={scriptIssue.ref}
            error={errors?.script?.message || scriptIssue.fieldError}
            warning={scriptIssue.fieldWarning}
            required
          />
        )
      }

      case TransformMappingType.ARRAY_MAP: {
        const sourcePathIssue = getFieldIssue('source_path')
        const itemFieldIssue = getFieldIssue('item_field')
        const filterConditionIssue = getFieldIssue('filter_condition')
        return (
          <>
            <Input
              name="source_path"
              label="Source Path (Array)"
              value={mapping.source_path ?? ''}
              onChange={(e) => {
                sourcePathIssue.onChange()
                handleFieldChange('source_path', e.target.value)
              }}
              placeholder="e.g., pull_request.labels"
              hint="Path to array in input data"
              ref={sourcePathIssue.ref}
              error={errors?.source_path?.message || sourcePathIssue.fieldError}
              warning={sourcePathIssue.fieldWarning}
              required
            />
            <Input
              name="item_field"
              label="Item Field"
              value={mapping.item_field ?? ''}
              onChange={(e) => {
                itemFieldIssue.onChange()
                handleFieldChange('item_field', e.target.value)
              }}
              placeholder="e.g., name"
              hint="Field to extract from each array item"
              ref={itemFieldIssue.ref}
              error={errors?.item_field?.message || itemFieldIssue.fieldError}
              warning={itemFieldIssue.fieldWarning}
              required
            />
            <Input
              name="filter_condition"
              label="Filter Condition"
              value={mapping.filter_condition ?? ''}
              onChange={(e) => {
                filterConditionIssue.onChange()
                handleFieldChange('filter_condition', e.target.value)
              }}
              placeholder='Optional: item.status == "active"'
              hint="Optional: filter items before extracting field"
              ref={filterConditionIssue.ref}
              error={filterConditionIssue.fieldError}
              warning={filterConditionIssue.fieldWarning}
            />
          </>
        )
      }

      default:
        return null
    }
  }

  const issueSeverity = getMappingIssueSeverity()
  const hasErrors =
    (errors && Object.keys(errors).length > 0) || invalid || issueSeverity === 'ERROR'
  const hasWarnings = !hasErrors && issueSeverity === 'WARNING'

  return (
    <div
      className={cn(
        'border rounded-lg overflow-hidden border-border-specific-panel-outline transition-colors',
        {
          '!border-failed-secondary': hasErrors,
          '!border-aborted-secondary': hasWarnings,
        }
      )}
    >
      {/* Header */}
      <div className="flex items-start gap-2 p-3 bg-surface-base-chat hover:bg-surface-elevated">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-label={`Toggle ${mapping.output_field || 'Mapping #' + (index + 1)}`}
          onClick={onToggle}
          className="flex items-start gap-2 flex-1 cursor-pointer text-left bg-transparent p-0 border-0 min-w-0"
        >
          <ChevronUpSvg
            aria-hidden="true"
            className={cn('w-4 h-4 mt-0.5 text-text-quaternary transition-transform shrink-0', {
              'transform rotate-180': !isExpanded,
            })}
          />
          <span className="text-sm font-medium text-text-primary flex-1 min-w-0 break-words">
            {mapping.output_field || `Mapping #${index + 1}`}{' '}
            <span className="text-xs text-text-quaternary inline-block">
              ({MAPPING_TYPE_OPTIONS.find((o) => o.value === mapping.type)?.label ?? mapping.type})
            </span>
          </span>
        </button>
        <Button
          type={ButtonType.DELETE}
          size={ButtonSize.SMALL}
          className="mt-0.5 shrink-0"
          onClick={(e) => {
            e.stopPropagation()
            handleDelete()
          }}
          aria-label="Delete mapping"
        >
          <DeleteSvg className="w-4 h-4" />
        </Button>
      </div>

      {/* Expanded content */}
      {isExpanded && (
        <div className="p-4 flex flex-col gap-3 border-t border-border-specific-panel-outline">
          {(() => {
            const outputFieldIssue = getFieldIssue('output_field')
            return (
              <Input
                name="output_field"
                label="Output Field Name"
                value={mapping.output_field}
                onChange={(e) => {
                  outputFieldIssue.onChange()
                  handleFieldChange('output_field', e.target.value)
                }}
                placeholder="e.g., user_email, status, total_price"
                required
                ref={outputFieldIssue.ref}
                error={errors?.output_field?.message || outputFieldIssue.fieldError}
                warning={outputFieldIssue.fieldWarning}
              />
            )
          })()}

          <Select
            id="mapping_type_select"
            value={mapping.type}
            label="Mapping Type"
            hint={MAPPING_TYPE_DESCRIPTIONS[mapping.type]}
            onChange={(e) => handleFieldChange('type', e.value)}
            options={MAPPING_TYPE_OPTIONS}
            inputRef={getFieldIssue<HTMLSelectElement>('type').ref}
            error={errors?.output_field?.message || getFieldIssue('type').fieldError}
            allowCustom
          />

          {renderTypeSpecificFields()}
        </div>
      )}
    </div>
  )
}

export default MappingRow

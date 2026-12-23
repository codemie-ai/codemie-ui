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
import { FC, useId } from 'react'

import { Cohort } from '@/store/cohorts'

import { CohortAttribute } from '../cohortAttributes'

const MIXED = 'Mixed'
const MAX_LISTED = 20

/** The values joined for a tooltip, the first `max` of them and how many more there are. */
export const tooltipList = (values: readonly string[], max = MAX_LISTED): string => {
  const listed = values.slice(0, max).join(', ')
  const rest = values.length - max
  return rest > 0 ? `${listed} and ${rest} more` : listed
}

interface TooltipValueProps {
  text: string
  values?: readonly string[]
  /** How many values to list before "and N more". */
  max?: number
}

/**
 * Text with the full list on hover; plain text when there is nothing to list. Like TooltipButton,
 * it is a focusable button whose description carries the list for keyboard and screen-reader users.
 */
export const TooltipValue: FC<TooltipValueProps> = ({ text, values, max }) => {
  const descriptionId = useId()
  if (!values?.length) return <>{text}</>
  const list = tooltipList(values, max)
  return (
    <>
      <button
        type="button"
        className="cursor-help underline decoration-dotted underline-offset-2"
        aria-describedby={descriptionId}
        data-tooltip-id="react-tooltip"
        data-tooltip-content={list}
      >
        {text}
      </button>
      <span id={descriptionId} className="sr-only">
        {list}
      </span>
    </>
  )
}

interface AttributeValueProps {
  cohort: Cohort
  attribute: CohortAttribute
  text: string
}

/** An attribute value; "Mixed" lists the members' values on hover. */
export const AttributeValue: FC<AttributeValueProps> = ({ cohort, attribute, text }) => (
  <TooltipValue
    text={text}
    values={text === MIXED ? cohort.mixed_values?.[attribute] : undefined}
  />
)

interface ModelsSummaryProps {
  models: readonly string[] | null
}

/** "N models" with every model name on hover, or "No restriction". */
export const ModelsSummary: FC<ModelsSummaryProps> = ({ models }) =>
  models?.length ? (
    <TooltipValue
      text={`${models.length} model${models.length === 1 ? '' : 's'}`}
      values={models}
      max={models.length}
    />
  ) : (
    <>No restriction</>
  )

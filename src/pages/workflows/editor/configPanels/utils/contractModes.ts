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

import * as Yup from 'yup'

import { VALIDATION_MODES } from '@/utils/workflowEditor/helpers/contractProtocol'

/** Save validation options; the empty value is the default named by `defaultLabel`. */
export const buildModeOptions = (defaultLabel: string) => [
  { label: defaultLabel, value: '' },
  ...VALIDATION_MODES.map((mode) => ({ label: mode, value: mode })),
]

/** What each mode does on save; the backend contract policy decides it. */
const MODE_LINES = `- warn: a broken requirement declared in an input contract blocks the save; other findings are reported as warnings.
- strict: every contract finding blocks the save.`

export const NODE_MODE_HINT = `How contract findings on this node are treated.

- Use workflow default: follow the workflow-level save validation (warn when that is unset).
${MODE_LINES}`

export const WORKFLOW_MODE_HINT = `Workflow-level save validation, used by nodes set to "Use workflow default".

- Default (warn): same as warn.
${MODE_LINES}`

export const REQUIRE_INPUT_CONTRACTS_HINT =
  'Every action node needs an input contract, declared or derived from its configuration. A node with neither blocks the save, in warn and strict mode.'

export const NODE_MODE_SELECT_ID = 'node_validation_mode_select'
export const WORKFLOW_MODE_SELECT_ID = 'workflow_validation_mode_select'

/**
 * `.when()` option for contract fields. With the contracts flag off (`$contractsEnabled` in the form
 * context) their controls are hidden, so the form cannot show an error on a value the YAML sets: the
 * field is not checked, the save goes through, and the backend's schema error opens in YAML.
 */
export const SKIP_WHEN_CONTRACTS_OFF = {
  is: false,
  then: () => Yup.mixed().optional(),
} as const

/**
 * `.when()` option for `runtime_validation`. Its control follows the runtime-checks flag
 * (`$runtimeChecksEnabled`), not the contracts flag, so its rule is skipped by the same flag.
 */
export const SKIP_WHEN_RUNTIME_CHECKS_OFF = SKIP_WHEN_CONTRACTS_OFF
/** What each mode does when a runtime contract check fails during a run. */
const RUNTIME_MODE_LINES = `- warn: a failed check is recorded as a finding and the node continues.
- strict: the node fails and is not retried.`

export const NODE_RUNTIME_HINT = `How a failed contract check on this node is treated during a run.

- Use workflow default: follow the workflow-level runtime validation (warn when that is unset).
${RUNTIME_MODE_LINES}`

export const WORKFLOW_RUNTIME_HINT = `Workflow-level runtime validation, used by nodes set to "Use workflow default".

- Default (warn): same as warn.
${RUNTIME_MODE_LINES}`

export const NODE_RUNTIME_SELECT_ID = 'node_runtime_validation_select'
export const WORKFLOW_RUNTIME_SELECT_ID = 'workflow_runtime_validation_select'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * Whether an output contract is a JSON schema, the only form the backend checks on a run
 * (`classify_output_contract`): an object whose `type` is a string other than `array` and whose
 * `properties` is an object. The backend also requires a valid Draft 7 schema; the editor has no
 * JSON Schema validator, so a malformed schema of that shape counts as one here.
 */
export const isSchemaOutputContract = (value: unknown): boolean => {
  let document = value
  if (typeof value === 'string') {
    if (!value.trim()) return false
    try {
      document = JSON.parse(value)
    } catch {
      return false
    }
  }
  return (
    isPlainObject(document) &&
    typeof document.type === 'string' &&
    document.type !== 'array' &&
    isPlainObject(document.properties)
  )
}

/** A runtime check runs on a node with an input contract or a JSON schema output contract. */
export const hasRuntimeContractCheck = (inputSchema: unknown, outputSchema: unknown): boolean =>
  (typeof inputSchema === 'string' && inputSchema.trim() !== '') ||
  isSchemaOutputContract(outputSchema)

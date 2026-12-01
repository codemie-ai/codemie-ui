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
import type { RuntimeFinding, RuntimeProvenance } from '@/types/entity/workflow'

type RawRecord = Record<string, unknown>

const isRecord = (value: unknown): value is RawRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const toText = (value: unknown): string => (typeof value === 'string' ? value : '')

const toNullableText = (value: unknown): string | null => (typeof value === 'string' ? value : null)

const toProvenance = (value: unknown): RuntimeProvenance | null => {
  if (!isRecord(value)) return null
  return {
    available: value.available === true,
    producers: Array.isArray(value.producers)
      ? value.producers.filter((p): p is string => typeof p === 'string')
      : [],
    overwrittenBy: toNullableText(value.overwritten_by),
    removedBy: toNullableText(value.removed_by),
    sourcesChecked: Array.isArray(value.sources_checked)
      ? value.sources_checked.filter((s): s is string => typeof s === 'string')
      : undefined,
  }
}

const toFinding = (raw: RawRecord, index: number): RuntimeFinding => ({
  // The backend record may carry no id; synthesize a unique one so list keys never collide.
  id: toText(raw.id) || `${toText(raw.execution_state_id)}:${index}`,
  executionStateId: toText(raw.execution_state_id),
  stateId: toText(raw.state_id),
  iterationKey: toText(raw.iteration_key),
  check: raw.check === 'output' ? 'output' : 'input',
  ...(typeof raw.field === 'string' ? { field: raw.field } : {}),
  expected: toText(raw.expected),
  actual: toText(raw.actual),
  mode: raw.mode === 'strict' ? 'strict' : 'warn',
  message: toText(raw.message),
  provenance: toProvenance(raw.provenance),
})

/**
 * Turns the raw execution response into findings plus counts. Tolerates a missing or malformed
 * findings field; "dropped" is the backend's dropped_count, never derived by subtraction.
 */
export const normalizeFindings = (
  raw: unknown
): { findings: RuntimeFinding[]; total: number; dropped: number } => {
  if (!isRecord(raw)) return { findings: [], total: 0, dropped: 0 }
  return {
    findings: Array.isArray(raw.findings)
      ? raw.findings.filter(isRecord).map((f, i) => toFinding(f, i))
      : [],
    total: isCount(raw.findings_total) ? raw.findings_total : 0,
    dropped: isCount(raw.dropped_count) ? raw.dropped_count : 0,
  }
}

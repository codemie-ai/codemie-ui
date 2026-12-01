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

import type { RuntimeProvenance } from '@/types/entity/workflow'

export type ProvenanceSegment = { text: string } | { node: string }

export interface ProvenanceText {
  kind: 'removed' | 'expected' | 'none' | 'unavailable'
  segments: ProvenanceSegment[]
}

const joinNodes = (names: string[]): ProvenanceSegment[] =>
  names.flatMap((node, i): ProvenanceSegment[] => (i ? [{ text: ', ' }, { node }] : [{ node }]))

/** Builds the provenance line of a missing-input finding as stored; infers nothing. */
export const provenanceText = (p: RuntimeProvenance): ProvenanceText => {
  if (!p.available && !p.sourcesChecked) {
    return { kind: 'unavailable', segments: [{ text: 'Producer: not available for this run' }] }
  }
  if (p.removedBy) {
    const produced = p.producers.length
      ? [{ text: 'Produced by ' }, ...joinNodes(p.producers), { text: ', removed by ' }]
      : [{ text: 'Removed by ' }]
    return { kind: 'removed', segments: [...produced, { node: p.removedBy }] }
  }
  if (p.producers.length) {
    return {
      kind: 'expected',
      segments: [{ text: 'Expected from ' }, ...joinNodes(p.producers)],
    }
  }
  // Not "no node produces it": the checked sources can include nodes whose output is unknown.
  const checked = p.sourcesChecked ?? []
  return {
    kind: 'none',
    segments: checked.length
      ? [{ text: 'No known producer. Sources checked: ' }, ...joinNodes(checked)]
      : [{ text: 'No known producer' }],
  }
}

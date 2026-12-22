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

import type { DecisionItem } from '@/types/entity/conversationStream'

/** Fields of the CodeMinion chat read model that the UI takes from the backend, in one place */
// Always written: a read without `effective_model` (a kind with no report) must overwrite an earlier value
export const readModelState = (raw: any) => ({
  effectiveModel: (raw?.effective_model ?? null) as string | null,
})

/** The open turn's cursor and pending approvals/questions of a history read made with `include_live` */
export const readLive = (raw: any) => ({
  cursor: (raw?.live?.cursor ?? null) as string | null,
  approvals: ((raw?.live?.decisions ?? []) as DecisionItem[])
    .filter((entry) => entry?.type === 'decision' && !!entry.item)
    .map(({ item }) => item),
})

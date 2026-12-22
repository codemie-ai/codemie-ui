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

import type {
  CleanupResponse,
  CleanupRow,
  EntityPromptResponse,
  EntityReviewDetail,
  FacetsResponse,
  OverviewResponse,
  PendingResponse,
} from '@/types/generated/marketplaceManagement'

import cleanupDeleteJson from './cleanup-delete.json'
import cleanupDuplicateJson from './cleanup-duplicate.json'
import cleanupVerifiedJson from './cleanup-verified.json'
import entityDetailJson from './entity-detail.json'
import entityDetailSimilarJson from './entity-detail-similar.json'
import entityPromptJson from './entity-prompt.json'
import facetsJson from './facets.json'
import overviewJson from './overview.json'
import pendingJson from './pending.json'
import pendingSeededJson from './pending-seeded.json'

export const overviewFixture = overviewJson as unknown as OverviewResponse

export const facetsFixture = facetsJson as unknown as FacetsResponse

export const cleanupDeleteFixture = cleanupDeleteJson as unknown as CleanupResponse

export const cleanupDuplicateFixture = cleanupDuplicateJson as unknown as CleanupResponse

export const cleanupVerifiedFixture = cleanupVerifiedJson as unknown as CleanupResponse

export const pendingFixture = pendingJson as unknown as PendingResponse

export const pendingSeededFixture = pendingSeededJson as unknown as PendingResponse

export const entityDetailFixture = entityDetailJson as unknown as EntityReviewDetail

export const entityDetailSimilarFixture = entityDetailSimilarJson as unknown as EntityReviewDetail

export const entityPromptFixture = entityPromptJson as unknown as EntityPromptResponse

export const entityDetailWithVerdictFixture: EntityReviewDetail = {
  ...(entityDetailJson as unknown as EntityReviewDetail),
  verdict_kind: 'CANDIDATE_FOR_CLEANUP',
  cleanup_reason: 'duplicate',
  bucket: 'DELETE',
  decision_detail: 'Near-duplicate of Foo Bot (42u vs 3u)',
  bucket_reason: 'similarity_too_high',
  usage_tier: 'COLD',
  polish_check_results: [
    { check: 'description', passed: true, threshold: 250 },
    { check: 'categories', passed: false, threshold: 1 },
    { check: 'icon', passed: true, threshold: true },
    { check: 'starters', passed: false, threshold: 1 },
  ],
}

export const firstCleanupRow = (payload: CleanupResponse): CleanupRow => {
  const row = payload.items[0]
  if (!row) {
    throw new Error('captured cleanup fixture has no rows — re-run npm run fixtures:refresh')
  }
  return row
}

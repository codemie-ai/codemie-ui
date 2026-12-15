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

import { useHostedFavoritesEnabled } from '@/hooks/useAssistantPreferenceFlags'
import { useFavoriteToggle, UseFavoriteToggleResult } from '@/hooks/useFavorites'
import { ResourceType } from '@/types/entity/favorites'
import type { HostedApplication } from '@/types/entity/hostedApplication'

export interface UseHostedFavoriteResult extends UseFavoriteToggleResult {
  /** Whether the star is shown at all: hosted favorites are available to this account. */
  showStar: boolean
}

/**
 * Star wiring of the hosted card and the details actions: the shared toggle, plus the hosted rule
 * for showing the star at all.
 */
export const useHostedFavorite = (
  app: HostedApplication,
  onRemoved?: () => void
): UseHostedFavoriteResult => {
  const showStar = useHostedFavoritesEnabled()
  const toggle = useFavoriteToggle(ResourceType.HOSTED_APP, app.id, app.name, { onRemoved })
  return { showStar, ...toggle }
}

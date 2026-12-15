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

import { useEffect } from 'react'
import { useSnapshot } from 'valtio'

import { useFavoritesEnabled, useHostedApplicationsEnabled } from '@/hooks/useFeatureFlags'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { preferencesStore } from '@/store/preferences'
import { userStore } from '@/store/user'
import { isHostedFavoritesAvailable } from '@/utils/hostedFavorites'

/**
 * Pinned state of an assistant, derived at render time from the reactive
 * preferences snapshot, so it stays correct regardless of whether the assistant list or the
 * preferences arrive first.
 */
export const useIsAssistantPinned = (id: string): boolean => {
  const { preferences } = useSnapshot(preferencesStore)
  return (preferences?.pinned_assistants ?? []).includes(id)
}

/**
 * Hosted favorites (star, Favorites tab and section, Applications tab) show only when the flags are
 * on, the account is internal and hosting is available. Same rule the favorites store applies.
 */
export const useHostedFavoritesEnabled = (): boolean => {
  const [favoritesEnabled] = useFavoritesEnabled()
  const [hostedEnabled] = useHostedApplicationsEnabled()
  const { user } = useSnapshot(userStore)
  const { capabilities } = useSnapshot(hostedApplicationsStore)
  const wanted = favoritesEnabled && hostedEnabled

  useEffect(() => {
    if (wanted) hostedApplicationsStore.ensureCapabilities()
  }, [wanted])

  return wanted && isHostedFavoritesAvailable(hostedEnabled, user?.user_type, capabilities)
}

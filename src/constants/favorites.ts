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

import { FavoritesFilters, ResourceType, UserPreferences } from '@/types/entity/favorites'

/** Key of the hosted apps list in the user preferences `favorites` document and the list URL. */
export const HOSTED_APPS_FAVORITES_KEY = 'hosted_applications' as const
export const HOSTED_APPS_FAVORITES_PATH = 'hosted-applications' as const
export const HOSTED_DEFAULT_PER_PAGE = 12

/** Preferences key and favorites-store list key of each resource type. */
export const RESOURCE_KEYS: Record<
  ResourceType,
  {
    prefsKey: keyof UserPreferences['favorites']
    storeKey: 'assistants' | 'skills' | 'workflows' | 'hostedApps'
  }
> = {
  [ResourceType.ASSISTANT]: { prefsKey: 'assistants', storeKey: 'assistants' },
  [ResourceType.SKILL]: { prefsKey: 'skills', storeKey: 'skills' },
  [ResourceType.WORKFLOW]: { prefsKey: 'workflows', storeKey: 'workflows' },
  [ResourceType.HOSTED_APP]: { prefsKey: HOSTED_APPS_FAVORITES_KEY, storeKey: 'hostedApps' },
}

export const FAVORITES_FILTER_INITIAL_STATE: FavoritesFilters = {
  search: '',
  name: '',
  project: [],
  categories: [],
  created_by: '',
  shared: null,
  visibility: null,
}

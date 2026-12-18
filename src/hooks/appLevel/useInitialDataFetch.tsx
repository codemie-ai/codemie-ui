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

import { HTTP_STATUS } from '@/constants'
import { appInfoStore } from '@/store/appInfo'
import { applicationsStore } from '@/store/applications'
import { assistantsStore } from '@/store/assistants'
import { chatsStore } from '@/store/chats'
import { favoritesStore } from '@/store/favorites'
import { hostedApplicationsStore, hostedAuthenticationGeneration } from '@/store/hostedApplications'
import { preferencesStore } from '@/store/preferences'
import { skillsStore } from '@/store/skills'
import { userStore } from '@/store/user'
import { profileSettingsStore } from '@/store/userProfileSettings'
import { isCoreAvailable } from '@/utils/coreAvailability'

const useInitialDataFetch = () => {
  useEffect(() => {
    const fetchInitialData = async () => {
      await appInfoStore.fetchCustomerConfig()

      try {
        await userStore.loadUser()
      } catch (error: unknown) {
        if (error instanceof Response && error.status === HTTP_STATUS.UNAUTHORIZED) return
        throw error
      }
      // Hosted applications keep state per signed-in person: another user starts over.
      const generation = hostedAuthenticationGeneration()
      hostedApplicationsStore.followUser(userStore.user!.userId)
      if (hostedAuthenticationGeneration() !== generation) favoritesStore.resetHostedApps()

      await Promise.all([
        preferencesStore.fetchPreferences(userStore.user!.userId),
        profileSettingsStore.fetchProfileSettings(userStore.user!.userId),
      ])

      // Read after the awaited config fetch: the effect runs once, so a render-time value is stale.
      const isCoreOn = isCoreAvailable(appInfoStore.configs)

      if (isCoreOn) {
        await assistantsStore.fetchPinnedAssistants().catch((error) => {
          console.error('[useInitialDataFetch] failed to fetch pinned assistants:', error)
        })
        chatsStore.getFolders().catch((error) => {
          console.error('[useInitialDataFetch] failed to fetch chat folders:', error)
        })
        chatsStore.getAssistantFolders().catch((error) => {
          console.error('[useInitialDataFetch] failed to fetch assistant folders:', error)
        })
        chatsStore.getChats().catch((error) => {
          console.error('[useInitialDataFetch] failed to fetch chats:', error)
        })
      }

      appInfoStore.loadAppInfo()
      appInfoStore.fetchToolConfigs()
      appInfoStore.getLLMModels()
      appInfoStore.getEmbeddingsModels()
      appInfoStore.setIsNavigationExpanded()
      appInfoStore.setIsSidebarExpanded()

      applicationsStore.fetchApplications()
      hostedApplicationsStore.ensureCapabilities()
      assistantsStore.loadShowNewAssistantAIPopup()

      if (isCoreOn) {
        assistantsStore.getAssistantCategories()
        skillsStore.getSkillCategories()
        assistantsStore.getDefaultAssistant()
        assistantsStore.getHelpAssistants()
      }
    }

    fetchInitialData()
  }, [])
}

export default useInitialDataFetch

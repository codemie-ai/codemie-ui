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

import { FC, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import Link from '@/components/Link'
import {
  CHATBOT_ASSISTANT_SLUG,
  FEEDBACK_ASSISTANT_SLUG,
  ONBOARDING_ASSISTANT_SLUG,
} from '@/constants/assistants'
import { ADDITIONAL_USER_MATERIALS } from '@/constants/common'
import { useVueRouter } from '@/hooks/useVueRouter'
import { appInfoStore } from '@/store/appInfo'
import { assistantsStore } from '@/store/assistants'
import { onboardingStore } from '@/store/onboarding'
import { ConfigItem } from '@/types/entity/configuration'
import { getBrand, getProductName } from '@/utils/brand'
import { getConfigItem } from '@/utils/settings'

interface MaterialLink {
  id?: string
  enabled: boolean
  name?: string
  url?: string
}

const isAssistantEnabled = async (config: ConfigItem[], slug: string): Promise<boolean> => {
  const configItem = getConfigItem(config, slug)
  if (!configItem?.settings?.enabled) return false
  return assistantsStore.doesAssistantBySlugExist(slug)
}

const FirstTimeWelcomeContent: FC = () => {
  const { configs } = useSnapshot(appInfoStore) as typeof appInfoStore
  const [isFeedbackAssistantEnabled, setIsFeedbackAssistantEnabled] = useState(false)
  const router = useVueRouter()

  useEffect(() => {
    isAssistantEnabled(configs, FEEDBACK_ASSISTANT_SLUG).then(setIsFeedbackAssistantEnabled)
  }, [configs])

  const materialLinks = useMemo(() => {
    if (!configs.length) return []

    return Object.values(ADDITIONAL_USER_MATERIALS)
      .map((id) => {
        const item = getConfigItem(configs, id)
        return item?.settings
      })
      .filter((settings): settings is MaterialLink => settings?.enabled === true)
  }, [configs])

  const navigateToAssistant = (slug: string) => {
    onboardingStore.skipFlow()
    router.push({
      name: 'start-assistant-chat',
      params: { slug },
    })
  }

  const assistants = [
    {
      label: 'AI/Run FAQ:',
      slug: ONBOARDING_ASSISTANT_SLUG,
      isEnabled: true,
      description: 'Guides you through initial setup and familiarisation.',
    },
    {
      label: 'AI/Run Feedback:',
      slug: FEEDBACK_ASSISTANT_SLUG,
      isEnabled: isFeedbackAssistantEnabled,
      description: `Helps report bugs and features efficiently to ${getProductName()} team.`,
    },
    {
      label: 'AI/Run Chatbot:',
      slug: CHATBOT_ASSISTANT_SLUG,
      isEnabled: true,
      description:
        'Assists with real-time conversations and generates instant responses for general inquiries and support',
    },
  ]

  return (
    <div className="mt-3">
      <h2 className="text-lg font-bold text-text-primary mb-3">Welcome to {getProductName()}!</h2>
      {/* Without a brand the sentence keeps its original name "AI/Run". */}
      To start using {getBrand()?.product.name ?? 'AI/Run'}, navigate to Explore Assistants and
      select one of the below:
      <br />
      <ul className="px-2 py-2">
        {assistants
          .filter((assistant) => assistant.isEnabled)
          .map((assistant) => (
            <li key={assistant.slug}>
              <Link
                label={assistant.label}
                className="font-bold mr-1"
                onClick={() => navigateToAssistant(assistant.slug)}
              />
              {assistant.description}
              <br />
            </li>
          ))}
      </ul>
      {materialLinks.length > 0 && (
        <>
          In addition, please familiarise yourself with the following materials:
          <br />
          <ul className="px-2 py-2 text-text-accent-status">
            {materialLinks.map((link) => (
              <li key={link.id ?? link.name}>
                <Link url={link.url} label={link.name} className="font-bold" />
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-sm text-text-secondary mt-4 mb-4">
        You are about to start the Navigation &amp; Core Features Tour. Click{' '}
        <span className="font-semibold text-text-primary">Next</span> to begin.
      </p>
    </div>
  )
}

export default FirstTimeWelcomeContent

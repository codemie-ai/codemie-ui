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
import { ReactNode, useEffect, useMemo, useState } from 'react'
import { useSnapshot } from 'valtio'

import CodeBlock from '@/components/CodeBlock'
import DetailsProperty from '@/components/details/DetailsProperty'
import DetailsSidebarSection from '@/components/details/DetailsSidebar/components/DetailsSidebarSection'
import { getToolCallPolicyLabel } from '@/components/ToolCallPolicyDropdown/ToolCallPolicyDropdown'
import {
  OUTGOING_APPROVAL_DETAILS_HEADLINE,
  OUTGOING_APPROVAL_DETAILS_PROPERTY,
} from '@/pages/assistants/components/AssistantForm/CodeMinion/outgoingApproval'
import { usePublicHostGroups } from '@/pages/assistants/components/AssistantForm/CodeMinion/usePublicHostGroups'
import { settingsStore } from '@/store/settings'
import { Assistant } from '@/types/entity/assistant'
import type { CodeMinionPublicHosts, PublicHostGroup } from '@/types/entity/codeminion'
import { Setting } from '@/types/entity/setting'

import SidebarTags from './sidebar_details/SidebarTags'

const AGENT_LABELS: Record<string, string> = { 'claude-code': 'Claude Code' }

const HEADING_ID = 'codeminion-details-heading'

/** Integration ids as tags: alias and type once the settings load, unavailable ones marked */
const useIntegrationTags = () => {
  const { settings } = useSnapshot(settingsStore)
  const [settingsLoaded, setSettingsLoaded] = useState(false)

  useEffect(() => {
    settingsStore
      .indexSettings()
      .catch(() => {})
      .finally(() => setSettingsLoaded(true))
  }, [])

  const all = useMemo(
    () => Object.values(settings).flatMap((list) => list as Setting[]),
    [settings]
  )

  return (ids: string[]) =>
    ids.map((id) => {
      const found = all.find((s) => s.id === id)
      if (found) return { value: `${found.alias} · ${found.credential_type}` }
      // Until the settings load, an id is not yet known to be unavailable
      return { value: settingsLoaded ? `${id} · not available to you` : id }
    })
}

const EMPTY_PUBLIC_HOSTS: CodeMinionPublicHosts = { setup: [], work: [] }

/** A group id as a tag label: its label, the id itself until the groups load, else marked gone */
export const publicHostGroupTagLabel = (
  id: string,
  groups: PublicHostGroup[],
  loaded: boolean
): string => {
  if (!loaded) return id
  const found = groups.find((group) => group.id === id && group.available)
  return found ? found.label : `${id} · no longer available`
}

/** The groups each phase may reach; ids stay neutral while the list is pending or failed */
const PublicHostGroupsPart = ({
  hosts,
  assistantId,
}: {
  hosts: CodeMinionPublicHosts
  assistantId?: string
}) => {
  const { groups, loading, error } = usePublicHostGroups(assistantId)
  const loaded = !loading && !error

  return (
    <>
      {(['setup', 'work'] as const).map((phase) => {
        const title = phase === 'setup' ? 'Setup' : 'Work'
        return (
          <fieldset
            key={phase}
            aria-label={`Public hosts for ${title}`}
            className="flex flex-col gap-1 min-w-0"
          >
            <span className="text-xs text-text-quaternary">{title}</span>
            <SidebarTags
              noItemsMessage="None"
              items={hosts[phase].map((id) => ({
                value: publicHostGroupTagLabel(id, groups, loaded),
              }))}
            />
          </fieldset>
        )
      })}
    </>
  )
}

// A heading as the details page titles its main-column parts (Conversation Starters)
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col gap-2">
    <h5 className="text-xs font-bold">{title}</h5>
    <div className="text-sm flex flex-col gap-2 break-words">{children}</div>
  </div>
)

interface CodeMinionDetailsProps {
  assistant: Assistant
}

/**
 * The main-column parts an assistant does not have, in the form's order: the agent and its
 * plugins, the repositories, the setup. The shared fields sit where the assistant shows them.
 */
const CodeMinionDetails = ({ assistant }: CodeMinionDetailsProps) => {
  const integrationTags = useIntegrationTags()
  const config = assistant.codeminion
  if (!config) return null

  let setupIntegrations = <p className="text-xs">Same as the agent&apos;s integrations</p>
  if (config.setup_integrations?.length === 0) {
    setupIntegrations = <p className="text-xs">None, setup runs without credentials</p>
  } else if (config.setup_integrations) {
    setupIntegrations = <SidebarTags items={integrationTags(config.setup_integrations)} />
  }

  return (
    <section
      aria-labelledby={HEADING_ID}
      className="flex flex-col bg-surface-base-secondary border border-border-specific-panel-outline rounded-lg overflow-hidden"
    >
      <div className="flex items-center px-4 py-2 bg-white/5">
        <h3 id={HEADING_ID} className="text-xs">
          CodeMinion
        </h3>
      </div>
      <div className="flex flex-col gap-4 p-4">
        <Part title="Agent">
          <p className="text-xs">{AGENT_LABELS[config.agent] ?? config.agent}</p>
        </Part>
        <Part title="Claude Code plugins">
          <SidebarTags
            noItemsMessage="None"
            items={(config.plugins ?? []).map((item) => ({
              value: `${item.marketplace} · ${item.plugin}`,
            }))}
          />
        </Part>
        <Part title="Repositories">
          <SidebarTags
            noItemsMessage="None"
            items={config.repositories.map((repo) => ({
              value: repo.branch ? `${repo.url} · ${repo.branch}` : repo.url,
            }))}
          />
        </Part>
        <Part title="Setup integrations">{setupIntegrations}</Part>
        <Part title="Setup script">
          {config.setup_script ? (
            <CodeBlock language="sh" text={config.setup_script} />
          ) : (
            <p className="text-xs">No setup script</p>
          )}
        </Part>
        <Part title="Public hosts">
          <PublicHostGroupsPart
            hosts={config.public_hosts ?? EMPTY_PUBLIC_HOSTS}
            assistantId={assistant.id}
          />
        </Part>
      </div>
    </section>
  )
}

/** The CodeMinion's shared configuration as sidebar sections: its integrations and approval of outgoing requests */
export const CodeMinionSidebarSections = ({ assistant }: CodeMinionDetailsProps) => {
  const integrationTags = useIntegrationTags()
  const config = assistant.codeminion
  if (!config) return null
  const policy = assistant.tool_permissions?.tool_call_policy

  return (
    <>
      <DetailsSidebarSection headline="INTEGRATIONS">
        <SidebarTags
          noItemsMessage="No integrations"
          items={integrationTags(config.integrations)}
        />
      </DetailsSidebarSection>
      {policy && (
        <DetailsSidebarSection
          headline={OUTGOING_APPROVAL_DETAILS_HEADLINE}
          itemsWrapperClassName="gap-2 -mt-2"
        >
          <DetailsProperty
            label={OUTGOING_APPROVAL_DETAILS_PROPERTY}
            value={getToolCallPolicyLabel(policy) ?? policy}
          />
        </DetailsSidebarSection>
      )}
    </>
  )
}

export default CodeMinionDetails

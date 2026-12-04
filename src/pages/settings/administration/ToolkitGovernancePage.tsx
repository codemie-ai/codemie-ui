// src/pages/settings/administration/ToolkitGovernancePage.tsx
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

import { FC, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import InfoWarning from '@/components/InfoWarning'
import { ButtonType, InfoWarningType } from '@/constants'
import SettingsLayout from '@/pages/settings/components/SettingsLayout'
import { assistantsStore } from '@/store'
import { toolkitGovernanceStore } from '@/store/toolkitGovernance'
import { userStore } from '@/store/user'
import { AssistantToolkit } from '@/types/entity/assistant'
import { ApprovedToolkitEntry } from '@/types/entity/toolkitGovernance'
import toaster from '@/utils/toaster'

import {
  getExplicitToolkits,
  policyToSelectedToolkits,
  selectedToolkitsToPolicy,
} from './utils/toolkitGovernanceConversion'
import { AssistantFormContext } from '../../assistants/components/AssistantForm/AssistantForm'
import ToolsConfiguration from '../../assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration'

const PAGE_TITLE = 'Toolkit management'
const ACCESS_DENIED_MESSAGE =
  'Access denied. Only admins and maintainers can manage toolkit management.'
const ADMINISTRATION_URL = '/settings/administration'
const EMPTY_POLICY_MESSAGE =
  'No restrictions configured — every built-in toolkit is currently allowed. Approve toolkits below to start restricting access.'
const LOAD_FAILED_MESSAGE = 'Failed to load the toolkit management policy'
const SAVED_MESSAGE = 'Toolkit management policy saved.'
const SAVE_FAILED_MESSAGE = 'Failed to save the toolkit management policy'
const ORPHANED_ENTRIES_MESSAGE =
  'These approved toolkits are no longer available and will be removed from the policy when you save:'

// api.ts unwraps the backend's `{ error: { message, details, help } }` envelope onto the
// rejected Response as `parsedError`; this page only shows message/details.
const getSaveErrorMessage = (error: unknown): string => {
  const parsedError = (error as { parsedError?: { message?: unknown; details?: unknown } } | null)
    ?.parsedError
  if (typeof parsedError?.message !== 'string' || !parsedError.message) return SAVE_FAILED_MESSAGE
  return typeof parsedError.details === 'string' && parsedError.details
    ? `${parsedError.message}: ${parsedError.details}`
    : parsedError.message
}

const ToolkitGovernancePage: FC = () => {
  const navigate = useNavigate()
  const { user } = useSnapshot(userStore)
  const { policy, loading } = useSnapshot(toolkitGovernanceStore)

  // The unrestricted catalog lives here, not in assistantsStore, so it never reaches the
  // policy-filtered pickers and is always the one fetched for this visit.
  const [catalog, setCatalog] = useState<AssistantToolkit[]>([])
  // True once this visit's policy and catalog have both loaded and seeded the selection.
  const [isSnapshotReady, setIsSnapshotReady] = useState(false)
  const [selectedToolkits, setSelectedToolkits] = useState<AssistantToolkit[]>([])
  // Toolkits the loaded policy approves by an explicit list; they stay explicit on save.
  const [explicitToolkits, setExplicitToolkits] = useState<ReadonlySet<string>>(new Set())
  // Policy entries whose toolkit is no longer in the current catalog (e.g. a built-in
  // toolkit was removed): there is nothing in the tree to represent them, and the backend
  // rejects the whole PUT for an unknown toolkit, so they are listed in a notice and
  // dropped on save.
  const [orphanedEntries, setOrphanedEntries] = useState<ApprovedToolkitEntry[]>([])
  const [isSaving, setIsSaving] = useState(false)

  const canEdit = (user?.isAdmin ?? false) || (user?.isMaintainer ?? false)

  useEffect(() => {
    if (user && !canEdit) {
      toaster.error(ACCESS_DENIED_MESSAGE)
      navigate(ADMINISTRATION_URL)
    }
  }, [canEdit, navigate, user])

  useEffect(() => {
    // Seed the selection from this visit's own responses only, never from store contents left by
    // an earlier visit. It runs once per visit, so a save cannot clobber edits by re-seeding.
    let cancelled = false
    if (canEdit) {
      Promise.all([
        assistantsStore.getAssistantToolkits(true),
        toolkitGovernanceStore.fetchPolicy(),
      ])
        .then(([loadedToolkits, loadedPolicy]) => {
          if (cancelled) return
          const loadedCatalog = (loadedToolkits ?? []) as AssistantToolkit[]
          const catalogToolkitIds = new Set<string>(loadedCatalog.map((tk) => tk.toolkit))
          setCatalog(loadedCatalog)
          setOrphanedEntries(
            loadedPolicy.approved_toolkits.filter((entry) => !catalogToolkitIds.has(entry.toolkit))
          )
          setExplicitToolkits(getExplicitToolkits(loadedPolicy))
          setSelectedToolkits(policyToSelectedToolkits(loadedPolicy, loadedCatalog))
          setIsSnapshotReady(true)
        })
        .catch(() => {
          if (!cancelled) toaster.error(LOAD_FAILED_MESSAGE)
        })
    }
    return () => {
      cancelled = true
    }
  }, [canEdit])

  const handleSave = useCallback(async () => {
    setIsSaving(true)
    try {
      const nextPolicy = selectedToolkitsToPolicy(selectedToolkits, catalog, explicitToolkits)
      const savedPolicy = await toolkitGovernanceStore.savePolicy(nextPolicy)
      setExplicitToolkits(getExplicitToolkits(savedPolicy))
      setOrphanedEntries([])
      toaster.info(SAVED_MESSAGE)
    } catch (error) {
      toaster.error(getSaveErrorMessage(error))
    } finally {
      setIsSaving(false)
    }
  }, [selectedToolkits, catalog, explicitToolkits])

  const assistantFormContextValue = useMemo(() => ({ project: '' }), [])

  if (!canEdit) return null

  const isPolicyEmpty = !policy?.approved_toolkits?.length

  const content = (
    <div className="flex flex-col gap-6 w-full max-w-[816px] mx-auto pt-8">
      {isSnapshotReady && isPolicyEmpty && !loading && (
        <p className="text-sm-1 text-text-secondary">{EMPTY_POLICY_MESSAGE}</p>
      )}
      {orphanedEntries.length > 0 && (
        <InfoWarning
          type={InfoWarningType.WARNING}
          message={`${ORPHANED_ENTRIES_MESSAGE} ${orphanedEntries
            .map((entry) => entry.toolkit)
            .join(', ')}`}
        />
      )}
      <ToolsConfiguration
        mode="governance"
        catalog={catalog}
        toolkits={selectedToolkits}
        mcpServers={[]}
        onToolkitsChange={setSelectedToolkits}
        onMcpServersChange={() => {}}
        showMcpServers={false}
        showExternalTools={false}
        showWrapper={false}
        showNewIntegrationPopup={() => {}}
      />
    </div>
  )

  const headerActions = (
    <Button
      type={ButtonType.PRIMARY}
      isLoading={isSaving}
      disabled={loading || !isSnapshotReady || catalog.length === 0}
      onClick={handleSave}
    >
      Save
    </Button>
  )

  return (
    <AssistantFormContext.Provider value={assistantFormContextValue}>
      <SettingsLayout contentTitle={PAGE_TITLE} content={content} rightContent={headerActions} />
    </AssistantFormContext.Provider>
  )
}

export default ToolkitGovernancePage

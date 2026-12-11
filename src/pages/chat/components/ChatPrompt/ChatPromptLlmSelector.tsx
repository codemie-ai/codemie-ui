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

import { FC, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import AiGenerateSvg from '@/assets/icons/ai-generate.svg?react'
import CheckSvg from '@/assets/icons/check.svg?react'
import ChevronDownSvg from '@/assets/icons/chevron-down.svg?react'
import PremiumModelBadge, { PREMIUM_MODEL_TOOLTIP } from '@/components/PremiumModelBadge'
import SearchableCombobox, { ComboboxItem } from '@/components/SearchableCombobox'
import { useIsTruncated } from '@/hooks/useIsTruncated'
import { appInfoStore } from '@/store/appInfo'
import { chatsStore } from '@/store/chats'
import { projectsStore } from '@/store/projects'
import { ModelStatus } from '@/types/entity/configuration'
import { routerToModelOption } from '@/utils/routerToModelOption'
import toaster from '@/utils/toaster'
import { composeRowTooltip } from '@/utils/tooltipContent'
import { cn } from '@/utils/utils'

interface ChatPromptLlmSelectorProps {
  disabled?: boolean
}

type LlmValue = string | null

const ASSISTANT_DEFAULT_VALUE = null
const ASSISTANT_DEFAULT_LABEL = 'Default'
const MAX_LABEL_LENGTH = 18

const LISTBOX_ID = 'chat-llm-selector-listbox'
const OPTION_ID_DEFAULT = 'chat-llm-selector-option-default'
const OPTION_ID_RECOMMENDED = 'chat-llm-selector-option-recommended'
const optionIdForModel = (value: string) => `chat-llm-selector-option-${value}`
const optionIdForRouter = (value: string) => `chat-llm-selector-router-option-${value}`

// Back to the pre-Task-11 sizing. The wide floor existed only to feed the
// badge's container query, and the containment that query needed was itself what
// made rows contribute zero intrinsic width. With premium on a meta line the
// name owns the row's full width, so the panel can shrink to its content again
// and the cap merely stops it running away.
const PANEL_CONTENT_CLASS = 'min-w-64 max-w-96'

const truncateLabel = (label: string) =>
  label.length > MAX_LABEL_LENGTH ? `${label.slice(0, MAX_LABEL_LENGTH)}…` : label

// The combobox row is `justify-between`, so mounting the check mark only on the
// selected row shifts everything before it. Reserving the slot on every row —
// hidden, not unmounted — keeps each premium badge at the same offset whichever
// row is selected.
const OptionCheckSlot: FC<{ selected: boolean }> = ({ selected }) => (
  <span
    data-testid="llm-option-check"
    aria-hidden={!selected}
    className={cn('flex shrink-0 items-center', !selected && 'invisible')}
  >
    <CheckSvg className="w-4 h-4 shrink-0" />
  </span>
)

// Left group: the name on the first line, the meta line under it. `min-w-0` is
// what lets the name truncate instead of pushing the reserved check slot out.
const OptionMain: FC<{ children: ReactNode }> = ({ children }) => (
  <span data-testid="llm-option-main" className="flex min-w-0 flex-1 flex-col text-left">
    {children}
  </span>
)

// The row is the single tooltip anchor of its subtree: nothing nested inside it
// anchors, so the pointer never crosses between two same-id anchors (which is
// what made the tooltip flicker). One content string per row.
const OptionRow: FC<{ content: string; children: ReactNode }> = ({ content, children }) => (
  <span
    data-testid="llm-option-row"
    className="flex w-full items-center justify-between gap-2"
    {...(content ? { 'data-tooltip-id': 'react-tooltip', 'data-tooltip-content': content } : {})}
  >
    {children}
  </span>
)

// Premium reads on the second line the recommended row already uses, so it never
// competes with the model name for horizontal width — the race the badge kept
// losing in one panel and winning in the other. A model that is both gets one
// line, not two. The amber token carries the premium signal the badge used to.
const OptionMeta: FC<{
  recommended: boolean
  isPremium: boolean
  isDeprecated?: boolean
  isRetired?: boolean
}> = ({ recommended, isPremium, isDeprecated, isRetired }) => {
  const parts = [
    recommended && <span key="recommended">Recommended</span>,
    isPremium && (
      <span key="premium" className="text-aborted-primary">
        Premium
      </span>
    ),
    isDeprecated && (
      <span key="deprecated" className="text-not-started-primary">
        Deprecated
      </span>
    ),
    isRetired && (
      <span key="retired" className="text-not-started-primary">
        Retired
      </span>
    ),
  ].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <span data-testid="llm-option-meta" className="truncate text-xs text-text-tertiary">
      {parts.flatMap((part, index) => (index === 0 ? [part] : [' · ', part]))}
    </span>
  )
}

// The meta line names the state; the hover still explains the rate consequence.
// Full name when the row truncates it, the premium sentence when the model is
// premium, both joined when both.
const ModelOptionRow: FC<{
  label: string
  isPremium: boolean
  selected: boolean
  recommended?: boolean
  status?: ModelStatus
}> = ({ label, isPremium, selected, recommended = false, status }) => {
  const labelRef = useRef<HTMLSpanElement>(null)
  const isTruncated = useIsTruncated(labelRef)
  const content = composeRowTooltip([isTruncated && label, isPremium && PREMIUM_MODEL_TOOLTIP])

  return (
    <OptionRow content={content}>
      <OptionMain>
        <span ref={labelRef} className="truncate">
          {label}
        </span>
        <OptionMeta
          recommended={recommended}
          isPremium={isPremium}
          isDeprecated={status === 'deprecated'}
          isRetired={status === 'retired'}
        />
      </OptionMain>
      <OptionCheckSlot selected={selected} />
    </OptionRow>
  )
}

const ChatPromptLlmSelector: FC<ChatPromptLlmSelectorProps> = ({ disabled = false }) => {
  const [search, setSearch] = useState('')
  const [projectDefaultModelId, setProjectDefaultModelId] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const notifiedModelIdRef = useRef<string | null>(null)
  // Bumped on every dropdown-open fetch so a response for an earlier, superseded
  // call can't overwrite state after a later call has already started or finished.
  const dropdownFetchTokenRef = useRef(0)

  const { llmModels, llmRouters, getLLMModels } = useSnapshot(appInfoStore)
  const {
    currentChat,
    filteredModels: projectFilteredModels,
    filteredRouters: projectFilteredRouters,
    filteredModelsProjectId,
    updateChat,
  } = useSnapshot(chatsStore)

  // Only fetch global models when there is no project context.
  // For project chats we must display project-scoped models only.
  useEffect(() => {
    if (!currentChat?.projectId) getLLMModels()
  }, [currentChat?.projectId, getLLMModels])

  // Fetch filtered models when projectId changes
  useEffect(() => {
    if (!currentChat) return
    chatsStore.getModelsForCurrentChat().catch(() => {})
  }, [currentChat?.id, currentChat?.projectId])

  // Fetch project default model on initial load
  useEffect(() => {
    if (!currentChat?.projectId) {
      // Leaving project context (or no project yet) — don't let a previous
      // project's default linger and get matched against the global list.
      setProjectDefaultModelId(null)
      return () => {}
    }
    // Guards against a response for a project we've since switched away from:
    // the cleanup below flips this before the next effect run (or unmount),
    // so a late-arriving response is dropped instead of overwriting state.
    let cancelled = false
    const fetchDefaultModel = async () => {
      try {
        const project = await projectsStore.getProject(currentChat.projectId, false, true)
        if (cancelled) return
        setProjectDefaultModelId(project.default_model ?? null)
      } catch (error) {
        if (cancelled) return
        console.error('Failed to fetch project default model:', error)
        setProjectDefaultModelId(null)
      }
    }
    fetchDefaultModel()
    return () => {
      cancelled = true
    }
  }, [currentChat?.projectId])

  const projectId = currentChat?.projectId
  const hasCurrentProjectModels = !projectId || filteredModelsProjectId === projectId

  // Wait for this project's lists; the store may still contain the previous project's lists.
  // IMPORTANT: never fall back to global model list for project chats.
  const modelsToDisplay = useMemo(() => {
    if (projectId) return hasCurrentProjectModels ? projectFilteredModels : []
    return llmModels
  }, [projectId, hasCurrentProjectModels, projectFilteredModels, llmModels])

  // Routers get the same project-scoped treatment as models: a project that disables a
  // router must hide it here too, not just in the Models tab checklist.
  const routersToDisplay = useMemo(() => {
    if (projectId) return hasCurrentProjectModels ? projectFilteredRouters : []
    return llmRouters
  }, [projectId, hasCurrentProjectModels, projectFilteredRouters, llmRouters])

  // A selectable project default takes precedence over the platform default, including routers.
  const recommendedModel = useMemo(() => {
    const models = modelsToDisplay.filter((model) => !model.status || model.status === 'enabled')
    const routers = routersToDisplay
      .filter((router) => !router.status || router.status === 'enabled')
      .map(routerToModelOption)
    const projectDefault = [...models, ...routers].find(
      (model) => model.value === projectDefaultModelId
    )
    return (
      projectDefault ??
      routers.find((router) => router.isDefault) ??
      models.find((model) => model.isDefault) ??
      models[0] ??
      routers[0] ??
      null
    )
  }, [modelsToDisplay, routersToDisplay, projectDefaultModelId])
  const defaultRouter = recommendedModel?.isRouter ? recommendedModel : null
  const defaultModel = recommendedModel?.isRouter ? null : recommendedModel

  const selectedModel = useMemo(() => {
    if (!currentChat?.llmModel) return null
    return (
      modelsToDisplay.find((m) => m.value === currentChat.llmModel) ??
      routersToDisplay.find((r) => r.value === currentChat.llmModel) ??
      null
    )
  }, [currentChat?.llmModel, modelsToDisplay, routersToDisplay])

  // A model (or router) the project's model settings hid after it was picked would
  // otherwise read as "Default" here while the backend quietly ran a different model;
  // say so and clear it.
  const unavailableModel =
    currentChat?.llmModel &&
    hasCurrentProjectModels &&
    (modelsToDisplay.length > 0 || routersToDisplay.length > 0) &&
    !selectedModel
      ? currentChat.llmModel
      : null
  const announcedUnavailableRef = useRef<string | null>(null)
  useEffect(() => {
    if (!unavailableModel || !currentChat) return
    // The snapshot re-renders before updateChat lands; announce each chat/model pair once.
    const key = `${currentChat.id}:${unavailableModel}`
    if (announcedUnavailableRef.current === key) return
    announcedUnavailableRef.current = key
    const scope = currentChat.project ? ` in project ${currentChat.project}` : ''
    toaster.info(
      `Model ${unavailableModel} is not available${scope}. The default model will be used.`
    )
    updateChat(currentChat.id, { llmModel: null })
  }, [unavailableModel, currentChat, updateChat])

  const filteredSearchResults = useMemo(() => {
    if (!search.trim()) return modelsToDisplay
    const q = search.toLowerCase()
    return modelsToDisplay.filter((m) => m.label.toLowerCase().includes(q))
  }, [modelsToDisplay, search])

  const filteredRouters = useMemo(() => {
    if (!search.trim()) return routersToDisplay
    const q = search.toLowerCase()
    return routersToDisplay.filter((r) => r.label.toLowerCase().includes(q))
  }, [routersToDisplay, search])

  // Grouped layout (Default / Routers / Models, with the recommended model as
  // the Models section's first row) only kicks in once there's at least one router to show
  // *in this project* — with none visible here (none deployed, or the project disabled all of
  // them), the list stays exactly the old flat shape (Default, Recommended, then every model).
  const isGrouped = routersToDisplay.length > 0

  const items = useMemo<ComboboxItem<LlmValue>[]>(() => {
    const list: ComboboxItem<LlmValue>[] = []
    const recommendedShown = !search && !!defaultModel
    if (!search) {
      list.push({ id: OPTION_ID_DEFAULT, value: ASSISTANT_DEFAULT_VALUE })
      if (!isGrouped && defaultModel) {
        list.push({
          id: OPTION_ID_RECOMMENDED,
          value: defaultModel.value,
          disabled: defaultModel.status === 'deprecated' || defaultModel.status === 'retired',
        })
      }
    }
    filteredRouters.forEach((r) => {
      // The recommended router already has its own row (pushed above/below as
      // OPTION_ID_RECOMMENDED); don't repeat it here.
      if (recommendedShown && r.value === defaultModel?.value) return
      list.push({
        id: optionIdForRouter(r.value),
        value: r.value,
        disabled: r.status === 'deprecated' || r.status === 'retired',
      })
    })
    if (isGrouped && !search && defaultModel) {
      list.push({
        id: OPTION_ID_RECOMMENDED,
        value: defaultModel.value,
        disabled: defaultModel.status === 'deprecated' || defaultModel.status === 'retired',
      })
    }
    filteredSearchResults.forEach((m) => {
      // The recommended model already has its own row above; don't repeat it here.
      if (recommendedShown && m.value === defaultModel?.value) return
      list.push({
        id: optionIdForModel(m.value),
        value: m.value,
        disabled: m.status === 'deprecated' || m.status === 'retired',
      })
    })
    return list
  }, [search, defaultModel, filteredRouters, filteredSearchResults, isGrouped])

  const isDefaultSelected = !currentChat?.llmModel

  const handleSelect = (value: LlmValue) => {
    if (!currentChat) return
    chatsStore.updateChat(currentChat.id, { llmModel: value })
    setSearch('')
  }

  const handleDropdownOpen = async () => {
    if (!currentChat?.projectId) return
    dropdownFetchTokenRef.current += 1
    const token = dropdownFetchTokenRef.current
    try {
      const project = await projectsStore.getProject(currentChat.projectId, false, true)
      if (dropdownFetchTokenRef.current !== token) return
      const newDefaultId = project.default_model ?? null

      if (newDefaultId !== projectDefaultModelId && notifiedModelIdRef.current !== newDefaultId) {
        const modelName =
          modelsToDisplay.find((m) => m.value === newDefaultId)?.label ?? newDefaultId ?? 'Unknown'
        toaster.success(`Default model updated to ${modelName}. Default has been updated.`)
        notifiedModelIdRef.current = newDefaultId
      }

      setProjectDefaultModelId(newDefaultId)
    } catch (error) {
      if (dropdownFetchTokenRef.current !== token) return
      console.error('Failed to sync project default model:', error)
      setProjectDefaultModelId(null)
    }
  }

  const isOptionSelected = (item: ComboboxItem<LlmValue>) => {
    return (currentChat?.llmModel ?? null) === item.value
  }

  const triggerLabel = selectedModel ? truncateLabel(selectedModel.label) : ASSISTANT_DEFAULT_LABEL
  const showPremiumBadge = selectedModel?.isPremium ?? false
  // When the badge is shown it already anchors the premium tooltip; a second
  // anchor on the surrounding button made the tooltip flicker as the pointer
  // crossed between them. Omit the attributes entirely rather than passing an
  // empty string, matching the ModelOptionLabel precedent.
  const triggerTooltipProps = showPremiumBadge
    ? {}
    : {
        'data-tooltip-id': 'react-tooltip',
        'data-tooltip-content': 'Select LLM model for this conversation',
      }

  const renderTrigger = ({
    onClick,
  }: {
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => void
  }) => (
    <button
      ref={triggerRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={triggerLabel}
      {...triggerTooltipProps}
      data-onboarding="chat-llm-selector"
      className={cn(
        'flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors max-lg:min-w-0',
        'text-text-quaternary hover:text-text-primary hover:bg-surface-elevated',
        !isDefaultSelected && 'text-text-primary bg-surface-elevated',
        disabled && 'opacity-50 cursor-not-allowed hover:bg-transparent'
      )}
    >
      <AiGenerateSvg aria-hidden="true" className="w-4 h-4 shrink-0" />
      <span className="text-xs font-medium max-lg:truncate">{triggerLabel}</span>
      {showPremiumBadge && <PremiumModelBadge />}
      <ChevronDownSvg aria-hidden="true" className="w-3 h-3 shrink-0 opacity-60" />
    </button>
  )

  const renderSeparatorBefore = (item: ComboboxItem<LlmValue>) => {
    if (!isGrouped) {
      if (item.id === OPTION_ID_RECOMMENDED) {
        return <div className="mx-3 my-1 border-t border-border-secondary" />
      }
      return null
    }

    if (filteredRouters.length > 0 && item.id === optionIdForRouter(filteredRouters[0].value)) {
      return (
        <div className="px-3 pt-2 pb-1 text-xs font-medium text-text-quaternary uppercase">
          Routers
        </div>
      )
    }

    let firstModelsSectionItemId: string | null = null
    if (!search && defaultModel) {
      firstModelsSectionItemId = OPTION_ID_RECOMMENDED
    } else if (filteredSearchResults.length > 0) {
      firstModelsSectionItemId = optionIdForModel(filteredSearchResults[0].value)
    }

    if (firstModelsSectionItemId && item.id === firstModelsSectionItemId) {
      return (
        <div className="px-3 pt-2 pb-1 text-xs font-medium text-text-quaternary uppercase">
          Models
        </div>
      )
    }

    return null
  }

  const renderOption = (item: ComboboxItem<LlmValue>, state: { selected: boolean }) => {
    if (item.id === OPTION_ID_DEFAULT) {
      return (
        <ModelOptionRow
          label={ASSISTANT_DEFAULT_LABEL}
          isPremium={false}
          selected={state.selected}
        />
      )
    }
    if (item.id === OPTION_ID_RECOMMENDED && defaultModel) {
      return (
        <ModelOptionRow
          label={defaultModel.label}
          recommended
          isPremium={defaultModel.isPremium ?? false}
          selected={state.selected}
          status={defaultModel.status}
        />
      )
    }
    const router = routersToDisplay.find((r) => r.value === item.value)
    if (router) {
      return (
        <ModelOptionRow
          label={router.label}
          recommended={router.value === defaultRouter?.value}
          isPremium={router.isPremium ?? false}
          selected={state.selected}
          status={router.status}
        />
      )
    }
    const model = modelsToDisplay.find((m) => m.value === item.value)
    if (!model) return null
    return (
      <ModelOptionRow
        label={model.label}
        isPremium={model.isPremium ?? false}
        selected={state.selected}
        status={model.status}
      />
    )
  }

  const optionClassName = (item: ComboboxItem<LlmValue>, state: { selected: boolean }) => {
    if (item.id === OPTION_ID_DEFAULT) {
      return state.selected ? 'text-action-primary-solid font-medium' : 'text-text-secondary'
    }
    return state.selected ? 'text-action-primary-solid font-medium' : 'text-text-primary'
  }

  return (
    <SearchableCombobox<LlmValue>
      triggerRef={triggerRef}
      items={items}
      isOptionSelected={isOptionSelected}
      onSelect={handleSelect}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search models…"
      listboxId={LISTBOX_ID}
      listboxAriaLabel="LLM models"
      searchAriaLabel="Search LLM models"
      renderTrigger={renderTrigger}
      renderOption={renderOption}
      renderSeparatorBefore={renderSeparatorBefore}
      renderEmpty={() => (
        <p className="px-3 py-4 text-sm text-text-tertiary text-center">No models found</p>
      )}
      optionClassName={optionClassName}
      contentClassName={PANEL_CONTENT_CLASS}
      disabled={disabled}
      onOpen={handleDropdownOpen}
    />
  )
}

ChatPromptLlmSelector.displayName = 'ChatPromptLlmSelector'

export default ChatPromptLlmSelector

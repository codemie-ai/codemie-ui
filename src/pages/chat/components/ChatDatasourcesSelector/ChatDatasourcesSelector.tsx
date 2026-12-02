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

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import SearchSvg from '@/assets/icons/search.svg?react'
import Button from '@/components/Button'
import Popup from '@/components/Popup'
import { ButtonType } from '@/constants'
import { ContextOverrideItem } from '@/utils/chatStorageUtils'
import { mergeRetainedOptions } from '@/utils/retainedSelection'

import DatasourceSelectorList from './DatasourceSelectorList'
import { useChatDatasourcesSelector } from '../../hooks/useChatDatasourcesSelector'

interface ChatDatasourcesSelectorProps {
  visible: boolean
  onClose: () => void
  selected: ContextOverrideItem[]
  defaultNames: string[]
  // Called with the draft selection when the user confirms
  onChange: (items: ContextOverrideItem[]) => void
}

const keyOf = (item: ContextOverrideItem) => item.id

const ChatDatasourcesSelector: React.FC<ChatDatasourcesSelectorProps> = ({
  visible,
  onClose,
  selected,
  defaultNames,
  onChange,
}) => {
  const { options, loading, searchQuery, setSearchQuery, initialLoad, reset } =
    useChatDatasourcesSelector()

  // Draft selection: only written to the parent on Confirm
  const [draft, setDraft] = useState<ContextOverrideItem[]>(selected)
  // Selection at the moment the modal opened: kept on top so rows do not jump while ticking
  const [initialSelected, setInitialSelected] = useState<ContextOverrideItem[]>(selected)

  const prevVisibleRef = useRef(false)

  useEffect(() => {
    const isOpening = visible && !prevVisibleRef.current
    prevVisibleRef.current = visible

    if (isOpening) {
      setDraft(selected)
      setInitialSelected(selected)
      reset()
      initialLoad()
    }
  }, [visible, selected, reset, initialLoad])

  // Initially selected first, then search results, then ticked items the search no longer returns
  const displayItems = useMemo(() => {
    const initialIds = new Set(initialSelected.map(keyOf))
    const fromResults = options.filter((item) => !initialIds.has(item.id))
    const head = initialSelected.map((item) => options.find((o) => o.id === item.id) ?? item)
    return mergeRetainedOptions([...head, ...fromResults], draft, keyOf)
  }, [options, initialSelected, draft])

  const handleToggle = useCallback((datasource: ContextOverrideItem) => {
    setDraft((prev) =>
      prev.some((item) => item.id === datasource.id)
        ? prev.filter((item) => item.id !== datasource.id)
        : [...prev, datasource]
    )
  }, [])

  const handleClearAll = useCallback(() => {
    setDraft([])
    setSearchQuery('')
  }, [setSearchQuery])

  const handleConfirm = useCallback(() => {
    onChange(draft)
    reset()
    onClose()
  }, [draft, onChange, reset, onClose])

  const handleClose = useCallback(() => {
    reset()
    onClose()
  }, [reset, onClose])

  const footerContent = (
    <div className="flex items-center justify-between w-full">
      <Button variant={ButtonType.TERTIARY} onClick={handleClearAll} disabled={draft.length === 0}>
        Clear All
      </Button>
      <div className="flex gap-3">
        <Button variant={ButtonType.BASE} onClick={handleClose}>
          Cancel
        </Button>
        <Button variant={ButtonType.PRIMARY} onClick={handleConfirm}>
          Confirm ({draft.length})
        </Button>
      </div>
    </div>
  )

  return (
    <Popup
      className="w-full max-w-2xl"
      header="Select Datasource Context"
      visible={visible}
      onHide={handleClose}
      withBorder
      footerContent={footerContent}
    >
      <div className="space-y-4">
        <p className="text-sm text-text-secondary">
          Choose datasources to use in this chat instead of the assistant&apos;s own. Confirm with
          an empty selection to go back to the default.
        </p>

        {draft.length === 0 && (
          <p data-testid="datasources-default-hint" className="text-xs text-text-quaternary">
            Default{defaultNames.length > 0 && `: ${defaultNames.join(', ')}`}
          </p>
        )}

        <div className="relative">
          <SearchSvg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-tertiary" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search datasources..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-surface-elevated border border-border-primary rounded-lg focus:outline-none focus:border-border-active placeholder:text-text-tertiary"
          />
        </div>

        <DatasourceSelectorList
          datasources={displayItems}
          selectedIds={draft.map(keyOf)}
          onToggle={handleToggle}
          loading={loading}
        />
      </div>
    </Popup>
  )
}

ChatDatasourcesSelector.displayName = 'ChatDatasourcesSelector'

export default ChatDatasourcesSelector

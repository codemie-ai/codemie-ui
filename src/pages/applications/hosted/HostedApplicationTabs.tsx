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

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'

interface Props {
  enabled: boolean
  activeTab: 'details' | 'usage'
  details: ReactNode
  usage: ReactNode
}

const TAB_IDS = ['details', 'usage'] as const

const HostedApplicationTabs = ({ enabled, activeTab, details, usage }: Props) => {
  const [, setSearchParams] = useSearchParams()
  const tabSetId = useId()
  const tabRefs = useRef<Record<(typeof TAB_IDS)[number], HTMLButtonElement | null>>({
    details: null,
    usage: null,
  })
  const [usageVisited, setUsageVisited] = useState(activeTab === 'usage')

  useEffect(() => {
    if (activeTab === 'usage') setUsageVisited(true)
  }, [activeTab])

  const selectTab = (id: (typeof TAB_IDS)[number]) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (id === 'details') next.delete('tab')
      else next.set('tab', id)
      return next
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: (typeof TAB_IDS)[number]) => {
    const currentIndex = TAB_IDS.indexOf(id)
    const lastIndex = TAB_IDS.length - 1
    const nextIndexByKey: Record<string, number> = {
      ArrowRight: (currentIndex + 1) % TAB_IDS.length,
      ArrowLeft: (currentIndex + lastIndex) % TAB_IDS.length,
      Home: 0,
      End: lastIndex,
    }
    const nextIndex = nextIndexByKey[event.key]
    if (nextIndex === undefined) return

    event.preventDefault()
    const nextTab = TAB_IDS[nextIndex]
    tabRefs.current[nextTab]?.focus()
    selectTab(nextTab)
  }

  if (!enabled) return <>{details}</>

  return (
    <div className="mt-6">
      <div
        role="tablist"
        aria-label="Application details"
        className="flex gap-6 border-b border-border-specific-panel-outline"
      >
        {TAB_IDS.map((id) => (
          <button
            key={id}
            ref={(element) => {
              tabRefs.current[id] = element
            }}
            type="button"
            role="tab"
            id={`${tabSetId}-${id}`}
            aria-controls={`${tabSetId}-panel`}
            aria-selected={activeTab === id}
            tabIndex={activeTab === id ? 0 : -1}
            onClick={() => selectTab(id)}
            onKeyDown={(event) => handleKeyDown(event, id)}
            className={`border-b-2 px-1 py-3 text-sm transition-colors ${
              activeTab === id
                ? 'border-text-primary font-semibold text-text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {id === 'details' ? 'Details' : 'Usage'}
          </button>
        ))}
      </div>
      <div
        id={`${tabSetId}-panel`}
        role="tabpanel"
        aria-labelledby={`${tabSetId}-${activeTab}`}
        className={activeTab === 'usage' ? 'pt-6' : ''}
      >
        <div hidden={activeTab !== 'details'}>{details}</div>
        {usageVisited && <div hidden={activeTab !== 'usage'}>{usage}</div>}
      </div>
    </div>
  )
}

export default HostedApplicationTabs

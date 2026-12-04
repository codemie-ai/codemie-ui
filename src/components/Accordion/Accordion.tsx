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

import { Accordion as PrimeAccordion, AccordionTab } from 'primereact/accordion'
import { ReactNode, useEffect, useState } from 'react'

import AIFieldSvg from '@/assets/icons/ai-field.svg?react'
import ChevronDownSvg from '@/assets/icons/chevron-down.svg?react'
import { cn } from '@/utils/utils'

interface AccordionProps {
  title: string | ReactNode
  description?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  /** Opens the accordion whenever this becomes true (e.g. to reveal a field error). */
  forceOpen?: boolean
  className?: string
  isAIGenerated?: boolean
  collapsible?: boolean
}

const Accordion = ({
  title,
  description,
  children,
  defaultOpen = true,
  forceOpen = false,
  className,
  isAIGenerated = false,
  collapsible = true,
}: AccordionProps) => {
  const [activeTabIndex, setActiveTabIndex] = useState<number | number[] | null>(
    defaultOpen || !collapsible ? 0 : null
  )

  useEffect(() => {
    if (forceOpen) setActiveTabIndex(0)
  }, [forceOpen])

  return (
    <PrimeAccordion
      expandIcon={() => null}
      collapseIcon={() => null}
      activeIndex={activeTabIndex}
      onTabChange={(e) => collapsible && setActiveTabIndex(e.index)}
      className={className}
      transitionOptions={{
        unmountOnExit: false,
        timeout: 0,
      }}
      pt={{
        root: () => 'border rounded-lg border-border-primary bg-surface-base-chat overflow-hidden',
      }}
    >
      <AccordionTab
        pt={{
          headerAction: () =>
            cn(
              'group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-inset rounded-lg transition-all duration-200',
              collapsible ? 'hover:no-underline' : 'cursor-default'
            ),
          content: () => '!p-0',
          toggleableContent: () => '',
        }}
        header={(props) => (
          <div
            className={cn(
              'flex items-center justify-between gap-3 p-4 bg-surface-base-secondary transition shadow-[0_1px_0_rgb(var(--colors-border-primary))]',
              collapsible && 'hover:opacity-85',
              'group-focus-visible:ring-2 group-focus-visible:ring-border-accent group-focus-visible:ring-inset rounded-lg'
            )}
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <h1 className="font-semibold text-text-primary">{title}</h1>
                {isAIGenerated && <AIFieldSvg className="w-4 h-4" />}
              </div>
              {description &&
                (typeof description === 'string' ? (
                  <p className="text-sm text-text-quaternary">{description}</p>
                ) : (
                  description
                ))}
            </div>
            {collapsible && (
              <ChevronDownSvg
                className={cn(
                  'text-text-quaternary transition group-hover:opacity-85 flex-shrink-0',
                  props.tabIndex === activeTabIndex && 'rotate-180'
                )}
              />
            )}
          </div>
        )}
      >
        <div
          className={cn(
            'grid transition-[grid-template-rows] duration-300 ease-in-out',
            activeTabIndex === 0 ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          )}
        >
          <div className="overflow-hidden">
            <div className="pt-4">{children}</div>
          </div>
        </div>
      </AccordionTab>
    </PrimeAccordion>
  )
}

export default Accordion

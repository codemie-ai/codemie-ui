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

import { FC } from 'react'

import { cn } from '@/utils/utils'

import NavigationLink, { NavigationLinkItem } from './NavigationLink'

interface NavigationSectionProps {
  className?: string
  isBottomSection?: boolean
  items: NavigationLinkItem[]
}

const NavigationSection: FC<NavigationSectionProps> = ({ items, className, isBottomSection }) => {
  return (
    <nav className={cn(className)}>
      {/* biome-ignore lint/a11y/noRedundantRoles: Tailwind list-none strips the implicit list role in Safari/VoiceOver */}
      <ul role="list" className="list-none p-0 m-0 flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.label}>
            <NavigationLink item={item} isBottomSection={isBottomSection} />
          </li>
        ))}
      </ul>
    </nav>
  )
}

export default NavigationSection

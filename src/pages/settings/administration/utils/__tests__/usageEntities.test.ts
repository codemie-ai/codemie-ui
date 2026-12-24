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

import { describe, expect, it } from 'vitest'

import LightningSvg from '@/assets/icons/lightning.svg?react'
import MarketplaceSkillSvg from '@/assets/icons/marketplace-skill.svg?react'

import { USAGE_ENTITIES } from '../usageEntities'

describe('USAGE_ENTITIES icons', () => {
  const icons = USAGE_ENTITIES.flatMap(({ icons: byScope }) => Object.values(byScope))
  const skills = USAGE_ENTITIES.find(({ id }) => id === 'skills')!

  it('gives each of the eight counters its own icon', () => {
    expect(icons).toHaveLength(8)
    expect(new Set(icons).size).toBe(8)
  })

  it('uses the marketplace skill icon, distinct from the project skill icon', () => {
    expect(skills.icons.marketplace).toBe(MarketplaceSkillSvg)
    expect(skills.icons.project).toBe(LightningSvg)
    expect(skills.icons.marketplace).not.toBe(skills.icons.project)
  })
})

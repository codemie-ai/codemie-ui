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

import { FC, useId } from 'react'

import DiagramSvg from '@/assets/icons/diagram.svg?react'
import { formatExactCount, formatMetricCount } from '@/utils/helpers'

interface Props {
  count: number
}

/** The "N use(s)" caption of a global asset: compact in the line and as its accessible name (the name equals the visible text), exact in the tooltip and in a hidden accessible description (hidden, so a screen reader in browse mode does not read it a second time as plain text). */
const MarketplaceUsesLabel: FC<Props> = ({ count }) => {
  const descriptionId = useId()
  const plural = count !== 1
  const visible = formatMetricCount(count) + (plural ? ' uses' : ' use')
  const exact = formatExactCount(count) + (plural ? ' total uses' : ' total use')
  return (
    <output
      aria-label={visible}
      aria-describedby={descriptionId}
      className="flex flex-row items-center gap-1 whitespace-nowrap text-xs"
      data-tooltip-id="react-tooltip"
      data-tooltip-content={exact}
    >
      <DiagramSvg />
      {visible}
      <span id={descriptionId} hidden>
        {exact}
      </span>
    </output>
  )
}

export default MarketplaceUsesLabel

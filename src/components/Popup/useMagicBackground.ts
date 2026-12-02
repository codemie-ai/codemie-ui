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

import { CSSProperties, useState } from 'react'

import gradientModal from '@/assets/images/gradient-modal.png'
import { useBrandGradientTint } from '@/hooks/useBrandGradientTint'
import { areBrandGradientsEnabled } from '@/utils/brand'

const GLOW_TINT_CLASSES = [
  'relative isolate',
  "before:content-[''] before:absolute before:inset-0 before:-z-10 before:pointer-events-none before:rounded-[inherit]",
  'before:bg-[var(--popup-glow-tint)]',
  'before:[mask-image:var(--popup-glow-image)] before:[-webkit-mask-image:var(--popup-glow-image)]',
  'before:[mask-size:cover] before:[-webkit-mask-size:cover]',
  'before:[mask-position:center] before:[-webkit-mask-position:center]',
  'before:[mask-repeat:no-repeat] before:[-webkit-mask-repeat:no-repeat]',
].join(' ')

interface MagicBackground {
  className?: string
  style?: CSSProperties
}

/**
 * Background glow of a "magic" popup. By default it is the purple image. A brand can recolour it with the
 * token surface.specific.gradient (the image then acts as a mask for that colour), and a brand that sets
 * gradients to "none" removes it. The user's Custom Appearance setting does not remove it: the popup glow
 * was never part of that setting, so a deployment without a brand looks as it did before.
 */
export const useMagicBackground = (isMagic: boolean): MagicBackground => {
  const [brandGradientsEnabled] = useState(areBrandGradientsEnabled)
  const tint = useBrandGradientTint()

  if (!isMagic || !brandGradientsEnabled) return {}

  if (tint) {
    return {
      className: GLOW_TINT_CLASSES,
      style: {
        '--popup-glow-tint': `rgb(${tint})`,
        '--popup-glow-image': `url(${gradientModal})`,
      } as CSSProperties,
    }
  }

  return {
    style: {
      backgroundImage: `url(${gradientModal})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    },
  }
}

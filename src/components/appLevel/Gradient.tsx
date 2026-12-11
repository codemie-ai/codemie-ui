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

import GradientDark from '@/assets/images/gradient-light.png'
import GradientLight from '@/assets/images/gradient.png'
import GradientImage from '@/components/GradientImage'
import { useBrandGradientTint } from '@/hooks/useBrandGradientTint'
import { getSidebarMaxWidthClass } from '@/utils/helpers'
import { cn } from '@/utils/utils'

/**
 * The glow behind the side panels. A brand can recolour it with the token surface.specific.gradient:
 * the images then act as masks for that colour. Without the token the images show as they are.
 */
const Gradient: FC = () => {
  const tint = useBrandGradientTint()

  return (
    <div
      className={cn(
        'absolute bottom-0 left-0 pointer-events-none transition-all duration-150 select-none',
        getSidebarMaxWidthClass()
      )}
    >
      <GradientImage
        src={GradientLight}
        minWidth="min-w-[450px]"
        themeClass="codemieLight:hidden"
        tint={tint}
      />
      <GradientImage
        src={GradientDark}
        minWidth="min-w-[600px]"
        themeClass="codemieDark:hidden"
        tint={tint}
      />
    </div>
  )
}

export default Gradient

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

import { CSSProperties, FC } from 'react'

import GradientDark from '@/assets/images/gradient-light.png'
import GradientLight from '@/assets/images/gradient.png'
import { useBrandGradientTint } from '@/hooks/useBrandGradientTint'
import { getSidebarMaxWidthClass } from '@/utils/helpers'
import { cn } from '@/utils/utils'

const tintStyle = (image: string, tint: string): CSSProperties => ({
  backgroundColor: `rgb(${tint})`,
  WebkitMaskImage: `url(${image})`,
  maskImage: `url(${image})`,
  WebkitMaskSize: '100% 100%',
  maskSize: '100% 100%',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
})

interface GradientImageProps {
  src: string
  minWidth: string
  themeClass: string
  tint: string | null
}

/**
 * One glow image. Without a tint it is the bare image. With a tint the image keeps its place (invisible)
 * and a mask span fills the same box, so the mask has the size of the image and not of the container.
 * The box carries the min width and the theme class, because the image overflows the container.
 */
const GradientImage: FC<GradientImageProps> = ({ src, minWidth, themeClass, tint }) => {
  if (!tint) return <img src={src} className={cn(minWidth, themeClass)} alt="" />

  return (
    <div className={cn('relative w-fit', minWidth, themeClass)}>
      <img src={src} className={cn('block', minWidth, 'invisible')} alt="" />
      <span
        data-testid="gradient-tint"
        aria-hidden="true"
        className="absolute inset-0"
        style={tintStyle(src, tint)}
      />
    </div>
  )
}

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

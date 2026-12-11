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
  /** Extra classes of the image, or of the box around it when a tint is set. For example the position. */
  className?: string
}

/**
 * One glow image. Without a tint it is the bare image. With a tint the image keeps its place (invisible)
 * and a mask span fills the same box, so the mask has the size of the image and not of the container.
 * The box carries the min width and the theme class, because the image overflows the container.
 */
const GradientImage: FC<GradientImageProps> = ({ src, minWidth, themeClass, tint, className }) => {
  if (!tint) return <img src={src} className={cn(minWidth, themeClass, className)} alt="" />

  return (
    <div className={cn('relative w-fit', minWidth, themeClass, className)}>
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

export default GradientImage

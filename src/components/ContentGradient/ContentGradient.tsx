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

import { CSSProperties, FC, ReactElement } from 'react'

import contentGradient from '@/assets/images/content-gradient.png'
import { useBrandGradientTint } from '@/hooks/useBrandGradientTint'

interface ContentGradientOptions {
  /** CSS size of the image, as for background-size and mask-size. */
  size: string
  /** CSS position of the image, as for background-position and mask-position. */
  position: string
}

interface ContentGradientProps extends ContentGradientOptions {
  tint: string
}

/**
 * Brand layer of the page background image. The image acts as a mask for the brand colour.
 * The parent must be `relative isolate`: the layer sits behind its content and above its own background.
 */
export const ContentGradientTint: FC<ContentGradientProps> = ({ tint, size, position }) => (
  <span
    data-testid="content-gradient-tint"
    aria-hidden="true"
    className="absolute inset-0 -z-10 pointer-events-none"
    style={{
      backgroundColor: `rgb(${tint})`,
      WebkitMaskImage: `url(${contentGradient})`,
      maskImage: `url(${contentGradient})`,
      WebkitMaskSize: size,
      maskSize: size,
      WebkitMaskPosition: position,
      maskPosition: position,
      WebkitMaskRepeat: 'no-repeat',
      maskRepeat: 'no-repeat',
    }}
  />
)

interface ContentGradientResult {
  /** Class names for the container: `relative isolate` only when the brand layer is used. */
  className: string
  /** Inline style for the container: the plain image, when the brand sets no tint. */
  style: CSSProperties
  /** The brand layer, to render inside the container; null when there is none. */
  layer: ReactElement | null
}

/**
 * Page background image of the light theme. Without a brand tint it is the bundled image as a CSS
 * background. With the token surface.specific.gradient it is the same image as a mask for that colour.
 * `visible` is false in the dark theme or when gradients are off: then there is no image at all.
 */
export const useContentGradient = (
  visible: boolean,
  options: ContentGradientOptions
): ContentGradientResult => {
  const tint = useBrandGradientTint()

  if (!visible) return { className: '', style: { backgroundImage: 'none' }, layer: null }

  if (tint) {
    return {
      className: 'relative isolate',
      style: { backgroundImage: 'none' },
      layer: <ContentGradientTint tint={tint} {...options} />,
    }
  }

  return { className: '', style: { backgroundImage: `url(${contentGradient})` }, layer: null }
}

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

import { useState } from 'react'

import { getBrand, getBrandLogoSrc } from '@/utils/brand'

export interface BrandLogo {
  /** URL of the brand logo for the active theme, or null when the caller shows its default logo. */
  src: string | null
  /** Pass to the `onError` of the `<img>`: the next render gives null and the default logo shows. */
  onError: () => void
}

/**
 * The logo of the deployment brand for the active theme.
 * `src` is null when no brand is set, the brand has no logo file, or its image failed to load.
 * A failed image is logged once with its URL, in the same way as the navigation logo.
 */
export const useBrandLogo = (isDark: boolean): BrandLogo => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const brandSrc = getBrandLogoSrc(getBrand(), isDark)

  const onError = () => {
    if (!brandSrc) return
    // eslint-disable-next-line no-console
    console.error(`Brand logo failed to load, using the default logo: ${brandSrc}`)
    setFailedSrc(brandSrc)
  }

  return { src: brandSrc && brandSrc !== failedSrc ? brandSrc : null, onError }
}

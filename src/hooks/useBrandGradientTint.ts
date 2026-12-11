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

import { useEffect, useState } from 'react'

import { useTheme } from '@/hooks/useTheme'
import { getBrandGradientTint, subscribeToBrandStyles } from '@/utils/brand'

/**
 * The brand tint ("r g b") of the glows for the active theme, or null when the brand sets none.
 * The token has a value per theme, so it is read again when the theme changes. A Custom Appearance preset
 * keeps `theme` at "custom" and changes only `isDark`, so both are dependencies. It is also read again when a
 * brand stylesheet finishes loading, so a screen that opened before a late stylesheet arrived adopts the tint.
 */
export const useBrandGradientTint = (): string | null => {
  const { theme, isDark } = useTheme()
  const [tint, setTint] = useState<string | null>(getBrandGradientTint)

  useEffect(() => setTint(getBrandGradientTint()), [theme, isDark])
  useEffect(() => {
    const refresh = () => setTint(getBrandGradientTint())
    const unsubscribe = subscribeToBrandStyles(refresh)
    refresh() // a stylesheet that loaded before the subscription is read here

    return unsubscribe
  }, [])

  return tint
}

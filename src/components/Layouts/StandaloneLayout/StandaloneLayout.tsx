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

import React, { ReactNode, useState } from 'react'

import MoonSvg from '@/assets/icons/moon.svg?react'
import SunSvg from '@/assets/icons/sun.svg?react'
import bottomGradientImg from '@/assets/images/auth-gradients/bottom-gradient.png'
import leftGradientImg from '@/assets/images/auth-gradients/left-gradient.png'
import rightGradientImg from '@/assets/images/auth-gradients/right-gradient.png'
import LogoFullDarkSvg from '@/assets/images/logo-full-dark.svg?react'
import LogoFullLightSvg from '@/assets/images/logo-full-light.svg?react'
import { DARK_THEME_KEY, LIGHT_THEME_KEY } from '@/constants'
import { useGradientsEnabled } from '@/hooks/useGradientsEnabled'
import { useTheme } from '@/hooks/useTheme'
import { getBrand, getBrandLogoSrc } from '@/utils/brand'

interface StandaloneLayoutProps {
  children: ReactNode
  headerContent?: ReactNode
  /** Replaces the default logo. `null` renders no logo and skips brand lookup. */
  logoNode?: ReactNode | null
  /** Overrides the gradient visibility derived from appearance settings. */
  showGradients?: boolean
}

const StandaloneLayout: React.FC<StandaloneLayoutProps> = ({
  children,
  headerContent,
  logoNode,
  showGradients: showGradientsOverride,
}) => {
  const { appearance, isDark, setTheme } = useTheme()
  const [failedBrandSrc, setFailedBrandSrc] = useState<string | null>(null)

  const toggleTheme = () => {
    setTheme(isDark ? LIGHT_THEME_KEY : DARK_THEME_KEY)
  }

  const isCustomAppearance = Boolean(appearance)

  const customLogo =
    appearance?.logoMode === 'custom' ? appearance.rectangularLogo || appearance.squareLogo : ''

  const gradientsEnabled = useGradientsEnabled()
  const showGradients = gradientsEnabled && (showGradientsOverride ?? true)

  const renderLogo = () => {
    if (logoNode !== undefined) return logoNode

    const brand = getBrand()
    // Order: deployment brand, then admin custom logo, then default. The brand wins on purpose.
    const brandLogo = getBrandLogoSrc(brand, isDark)

    if (brand && brandLogo && brandLogo !== failedBrandSrc) {
      return (
        <img
          src={brandLogo}
          onError={() => {
            // eslint-disable-next-line no-console
            console.error(`Brand logo failed to load, using the default logo: ${brandLogo}`)
            setFailedBrandSrc(brandLogo)
          }}
          className="h-full w-full object-contain"
          alt={`${brand.product.name} logo`}
        />
      )
    }

    if (customLogo) {
      return <img src={customLogo} className="h-full w-full object-contain" alt="Logo" />
    }

    if (isDark) return <LogoFullDarkSvg />

    return <LogoFullLightSvg />
  }

  return (
    <div className="relative min-h-screen bg-surface-base-primary overflow-hidden">
      <div id="toast-container" role="region" aria-live="polite" />

      {showGradients && (
        <>
          {/* Top-left gradient */}
          <img
            src={leftGradientImg}
            alt=""
            className="absolute pointer-events-none"
            style={{ top: '0', left: '-5vw', width: '40vw', opacity: 0.5 }}
          />

          {/* Top-right gradient */}
          <img
            src={rightGradientImg}
            alt=""
            className="absolute pointer-events-none"
            style={{ top: '-1vh', right: '-1vw', width: '50vw', opacity: 0.5 }}
          />

          {/* Bottom gradient */}
          <img
            src={bottomGradientImg}
            alt=""
            className="absolute pointer-events-none"
            style={{
              bottom: '10vh',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '35vw',
              opacity: 0.5,
            }}
          />
        </>
      )}

      {!isCustomAppearance && (
        <button
          type="button"
          onClick={toggleTheme}
          className="absolute right-8 top-8 z-30 flex h-8 w-8 items-center justify-center rounded-full text-text-quaternary transition-colors hover:bg-text-primary/10 hover:text-text-primary"
          aria-label="Toggle theme"
        >
          {isDark ? <MoonSvg className="h-5 w-5" /> : <SunSvg className="h-5 w-5" />}
        </button>
      )}

      {/* Header */}
      <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 pt-20">
        {/* Logo */}
        <div className="absolute left-[112px] top-[80px] h-[48px] w-[192px] max-sm:left-4 max-sm:top-6 max-sm:h-10 max-sm:w-40">
          {renderLogo()}
        </div>

        {/* Header content (e.g., Sign In/Sign Up buttons) */}
        <div className="ml-auto">{headerContent}</div>
      </header>

      {/* Content - centered on full screen. On phones it starts below the header and nothing in
          it (auth forms are sized in desktop pixels) may be wider than the screen. */}
      <div className="relative z-10 flex min-h-screen items-center justify-center max-sm:px-4 max-sm:pb-8 max-sm:pt-32 max-sm:[&_*]:max-w-full">
        {children}
      </div>
    </div>
  )
}

export default StandaloneLayout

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

import React, { useState } from 'react'

import LogoFullDarkSvg from '@/assets/images/logo-full-dark.svg?react'
import LogoFullLightSvg from '@/assets/images/logo-full-light.svg?react'
import { useTheme } from '@/hooks/useTheme'
import { getBrand, getBrandLogoSrc } from '@/utils/brand'
import { cn } from '@/utils/utils'

interface NavigationLogoProps {
  isExpanded: boolean
  onClick: () => void
}

const NavigationLogo: React.FC<NavigationLogoProps> = ({ isExpanded, onClick }) => {
  const { appearance, isDark } = useTheme()
  const [failedBrandSrc, setFailedBrandSrc] = useState<string | null>(null)

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault()
    onClick()
  }

  const getCustomLogo = () => {
    if (!appearance || appearance.logoMode !== 'custom') return ''
    if (isExpanded) return appearance.rectangularLogo || appearance.squareLogo

    return appearance.squareLogo || appearance.rectangularLogo
  }

  const brand = getBrand()
  const productName = brand?.product.name

  const renderLogo = () => {
    // Order: deployment brand, then admin custom logo, then default. The brand wins on purpose.
    const src = getBrandLogoSrc(brand, isDark)

    if (brand && src && src !== failedBrandSrc) {
      return (
        <img
          src={src}
          onError={() => {
            // eslint-disable-next-line no-console
            console.error(`Brand logo failed to load, using the default logo: ${src}`)
            setFailedBrandSrc(src)
          }}
          className={cn('h-[40px] object-contain', isExpanded ? 'w-[156px]' : 'w-[39px]')}
          alt={`${brand.product.name} logo`}
        />
      )
    }

    const customLogo = getCustomLogo()

    if (customLogo) {
      return (
        <img
          src={customLogo}
          className={cn('h-[40px] object-contain', isExpanded ? 'w-[156px]' : 'w-[39px]')}
          alt=""
        />
      )
    }

    if (isDark)
      return (
        <LogoFullDarkSvg aria-hidden="true" className="svg-logo-navigation h-[40px] w-[156px]" />
      )

    return (
      <LogoFullLightSvg aria-hidden="true" className="svg-logo-navigation h-[40px] w-[156px]" />
    )
  }

  return (
    <a
      href="#"
      aria-label={productName ? `${productName} logo` : 'EPAM AI/Run Codemie logo'}
      onClick={handleClick}
      data-tooltip-id={!isExpanded ? 'react-tooltip' : undefined}
      data-tooltip-content={!isExpanded ? productName ?? 'EPAM AI/Run' : undefined}
      data-tooltip-place="right"
      data-onboarding="navigation-logo"
      className={cn(
        'h-12 flex grow gap-4 ml-0.5 items-center relative select-none text-nowrap cursor-pointer hover:no-underline group overflow-hidden'
      )}
    >
      <div
        className={cn(
          'h-[40px] overflow-hidden transition-all duration-100 ease-in-out flex-shrink-0',
          isExpanded ? 'w-[156px]' : 'w-[39px]'
        )}
      >
        {renderLogo()}
      </div>
    </a>
  )
}

export default NavigationLogo

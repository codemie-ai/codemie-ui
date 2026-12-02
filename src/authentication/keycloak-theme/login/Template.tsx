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

import { useState, type ReactNode } from 'react'

import StandaloneLayout from '@/components/Layouts/StandaloneLayout'
import { useTheme } from '@/hooks/useTheme'

import { resolveBrand } from './brand'

import type { I18n } from './i18n'
import type { KcContext } from './KcContext'
import type { TemplateProps } from 'keycloakify/login/TemplateProps'

export default function Template(props: TemplateProps<KcContext, I18n>) {
  const { kcContext, displayMessage = true, children } = props
  const { isDark } = useTheme()
  const [failedLogoSrc, setFailedLogoSrc] = useState<string | null>(null)
  const brand = resolveBrand(kcContext.properties, kcContext.themeName)

  let logoSrc: string | null = null
  if (brand.state === 'branded') {
    const logoFile = isDark ? brand.logoDark : brand.logoLight
    logoSrc = `${kcContext.url.resourcesPath}/img/${logoFile}`
  }

  // A broken brand logo is dropped: the neutral page has no logo to fall back to.
  const brandLogoNode =
    brand.state === 'branded' && logoSrc !== failedLogoSrc ? (
      <img
        src={logoSrc!}
        onError={() => {
          // eslint-disable-next-line no-console
          console.error(`Brand logo failed to load, rendering no logo: ${logoSrc}`)
          setFailedLogoSrc(logoSrc)
        }}
        className="h-full w-full object-contain"
        alt={`${brand.productName} logo`}
      />
    ) : null

  // The vendor default theme passes no logo node, so the layout renders its built-in logo.
  const logoNode: ReactNode | undefined =
    brand.state === 'vendor-default' ? undefined : brandLogoNode

  return (
    <StandaloneLayout
      logoNode={logoNode}
      showGradients={brand.state === 'branded' || brand.state === 'vendor-default'}
    >
      <div className="flex flex-col items-center">
        {/* Server-side messages */}
        {displayMessage &&
          kcContext.message &&
          kcContext.message.type === 'error' &&
          !kcContext.messagesPerField?.existsError('username', 'password') && (
            <div className="mb-6 w-[400px] rounded-lg bg-failed-secondary/10 px-4 py-3 text-sm text-failed-secondary">
              <span>{kcContext.message.summary}</span>
            </div>
          )}

        {children}
      </div>
    </StandaloneLayout>
  )
}

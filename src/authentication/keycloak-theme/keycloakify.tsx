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

import ReactDOM from 'react-dom/client'

import { themeService } from '@/utils/themeService'

import { KcPage, type KcContext } from './kc.gen'
import { applyBrandToHead, resolveBrand } from './login/brand'

import '@/assets/stylesheets/main.scss'
import '@/assets/stylesheets/vue_components.scss'

declare global {
  interface Window {
    kcContext?: KcContext
  }
}

themeService.watchSystemTheme()

const kcContext = window.kcContext!

const renderPage = () =>
  ReactDOM.createRoot(document.getElementById('app')!).render(<KcPage kcContext={kcContext} />)

// Render after brand.css has loaded: the page reads brand CSS variables on its first render, and this
// avoids a flash of the default colours. applyBrandToHead resolves on load, error and a timeout, and a
// throw is caught too, so the login page is never left blank.
let brandReady: Promise<void>
try {
  brandReady = applyBrandToHead(
    document,
    resolveBrand(kcContext.properties ?? {}, kcContext.themeName),
    kcContext.url.resourcesPath,
    kcContext.realm.displayName?.trim() || 'Sign in'
  )
} catch (error) {
  // eslint-disable-next-line no-console
  console.error('Keycloak brand could not be applied, rendering without it', error)
  brandReady = Promise.resolve()
}

brandReady.then(renderPage)

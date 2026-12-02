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
import faviconIco from '@/assets/images/favicons/favicon.ico'
import faviconSvg from '@/assets/images/favicons/favicon.svg'

/**
 * The built-in vendor default. It is the only place in the Keycloak theme with vendor literals.
 * The theme `codemie` keeps the original login look, as before the white-label work, so a realm that
 * selects it does not change. The jar ships a second, neutral theme `codemie-base` next to it. Child
 * themes (custom brands) extend `codemie-base` and never see these values.
 */
export const VENDOR_DEFAULT_THEME_NAME = 'codemie'
export const VENDOR_DEFAULT_PRODUCT_NAME = 'CodeMie'
export const VENDOR_DEFAULT_TAB_TITLE = 'EPAM AI/Run CodeMie'
export const VENDOR_DEFAULT_FAVICON = faviconIco
export const VENDOR_DEFAULT_FAVICON_SVG = faviconSvg

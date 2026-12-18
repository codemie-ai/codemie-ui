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

import Quill from 'quill'
import QuillImageDropAndPaste from 'quill-image-drop-and-paste'
import 'quill-mention/autoregister'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { AnnouncerHostProvider } from '@/components/appLevel/ToasterAnnouncer/AnnouncerHostContext'
import ToasterAnnouncer from '@/components/appLevel/ToasterAnnouncer/ToasterAnnouncer'
import { monkeyPatchQuill } from '@/components/Editor/monkeyPatchQuill'
import { applyBrandToDocument } from '@/utils/brand'
import { redirectHashRoutes } from '@/utils/redirectHashRoutes'
import { themeService } from '@/utils/themeService'
import { setupGlobalTooltip } from '@/utils/tooltip'
import { removeTextFormattingOnCopy } from '@/utils/utils'

import './assets/stylesheets/main.scss'
import './assets/stylesheets/vue_components.scss'

import { router } from './router'

applyBrandToDocument()
redirectHashRoutes()
monkeyPatchQuill()
Quill.register('modules/imageDropAndPaste', QuillImageDropAndPaste)

themeService.watchSystemTheme()
removeTextFormattingOnCopy()
setupGlobalTooltip()

const root = document.getElementById('app')!

// Mounted above the router (not in App.tsx like the other appLevel components)
// so the live region also covers the sign-in/sign-up routes, which render
// outside App but still emit toasts.
ReactDOM.createRoot(root).render(
  <AnnouncerHostProvider>
    <ToasterAnnouncer />
    <RouterProvider router={router} />
  </AnnouncerHostProvider>
)

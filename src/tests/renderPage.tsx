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

import { type RenderOptions, type RenderResult, render } from '@testing-library/react'
import { Suspense } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { onTestFinished } from 'vitest'

import { routes } from '@/router'

// Fail with the real error. Otherwise the router shows its error page and hides it.
const throwError = (error: unknown) => {
  throw error
}

export const renderPage = (path: string): RenderResult => {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  onTestFinished(() => router.dispose())

  return render(
    <Suspense fallback={null}>
      <RouterProvider router={router} />
    </Suspense>,
    { onCaughtError: throwError } as unknown as RenderOptions
  )
}

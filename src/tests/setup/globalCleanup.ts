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

import { getJsdomDocument, getJsdomWindow } from './jsdomInternals'

/** Every open react-router router listens to `pagehide`, and nothing else in the app does. */
export const countOpenRouters = () => getJsdomWindow()?._eventListeners.pagehide?.length ?? 0

/** An open router keeps this file's copy of the app in memory while the next files run. */
export const failOnOpenRouters = (openBefore: number) => {
  const left = countOpenRouters() - openBefore
  if (left > 0) {
    throw new Error(
      `This test file left ${left} router(s) open. Close each one: onTestFinished(() => router.dispose())`
    )
  }
}

const removeKeys = (object: Record<string, unknown>) => {
  for (const key of Object.keys(object)) delete object[key]
}

/** jsdom's selector engine keeps the last found elements. A new engine would add listeners that nothing removes. */
export const forgetSelectorResults = () => {
  const jsdomDocument = getJsdomDocument()
  for (const engine of [jsdomDocument?._nwsapi, jsdomDocument?._nwsapiDontThrow]) {
    if (engine) {
      removeKeys(engine.selectResolvers)
      removeKeys(engine.matchResolvers)
    }
  }
}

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

interface SelectorEngine {
  selectResolvers: Record<string, unknown>
  matchResolvers: Record<string, unknown>
}

interface JsdomDocument {
  _defaultView: object | null
  _styleCache: object | null
  _nwsapi?: SelectorEngine
  _nwsapiDontThrow?: SelectorEngine
}

interface JsdomWindow {
  _eventListeners: Record<string, unknown[] | undefined>
}

/** jsdom keeps its own object behind this key. Node 20 doesn't list the key on the window, only on the document. */
const getImplementation = <T>(target: object): T | undefined => {
  const impl = Object.getOwnPropertySymbols(document).find((key) => key.description === 'impl')
  return impl && (target as Record<symbol, T>)[impl]
}

export const getJsdomDocument = () =>
  typeof document === 'undefined' ? undefined : getImplementation<JsdomDocument>(document)

/** Vitest replaces `window` and `document.defaultView`, so jsdom's own window is reachable only from inside. */
export const getJsdomWindow = () => {
  const jsdomWindow = getJsdomDocument()?._defaultView
  return jsdomWindow ? getImplementation<JsdomWindow>(jsdomWindow) : undefined
}

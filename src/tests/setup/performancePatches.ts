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

import { getJsdomDocument } from './jsdomInternals'

const workerGlobals = globalThis as {
  uncachedGetComputedStyle?: typeof globalThis.getComputedStyle
}

/**
 * Role queries read the style of many elements, and jsdom rebuilds it on every read. A result is reused until
 * jsdom drops its own style cache. Changes to detached elements don't drop it, so those are not cached.
 */
const cacheComputedStyles = () => {
  const jsdomDocument = getJsdomDocument()
  if (!jsdomDocument || !('_styleCache' in jsdomDocument)) return
  if (workerGlobals.uncachedGetComputedStyle) return

  const getComputedStyle = globalThis.getComputedStyle.bind(globalThis)
  workerGlobals.uncachedGetComputedStyle = getComputedStyle
  let styles = new WeakMap<Element, CSSStyleDeclaration>()
  let stylesVersion: object | null = null

  globalThis.getComputedStyle = (element, pseudoElement) => {
    if (pseudoElement || element.ownerDocument !== document || !element.isConnected) {
      return getComputedStyle(element, pseudoElement)
    }
    const isUnchanged = jsdomDocument._styleCache && jsdomDocument._styleCache === stylesVersion
    if (!isUnchanged) styles = new WeakMap()
    const style = styles.get(element) ?? getComputedStyle(element)
    stylesVersion = jsdomDocument._styleCache
    styles.set(element, style)
    return style
  }
}

/** PrimeReact writes the same CSS again on every mount, and jsdom would parse it and drop all computed styles. */
const skipUnchangedPrimeReactStyles = () => {
  if (typeof document === 'undefined') return
  if (Object.hasOwn(HTMLStyleElement.prototype, 'textContent')) return
  const textContent = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!

  Object.defineProperty(HTMLStyleElement.prototype, 'textContent', {
    ...textContent,
    set(this: HTMLStyleElement, css: string | null) {
      if ('primereactStyleId' in this.dataset && textContent.get?.call(this) === css) return
      textContent.set?.call(this, css)
    },
  })
}

cacheComputedStyles()
skipUnchangedPrimeReactStyles()

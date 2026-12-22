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

import { afterEach, describe, expect, it } from 'vitest'

const uncached = () =>
  (globalThis as { uncachedGetComputedStyle?: typeof getComputedStyle }).uncachedGetComputedStyle!

const addStyle = (css: string, primeReactId?: string) => {
  const style = document.createElement('style')
  if (primeReactId) style.dataset.primereactStyleId = primeReactId
  document.head.append(style)
  style.textContent = css
  return style
}

const addNestedElement = () => {
  document.body.innerHTML = '<section><p>text</p></section>'
  return {
    parent: document.querySelector('section')!,
    child: document.querySelector('p')!,
  }
}

afterEach(() => {
  document.head.replaceChildren()
  document.body.replaceChildren()
})

describe('cacheComputedStyles', () => {
  it('reuses the style while nothing changes', () => {
    const { child } = addNestedElement()

    expect(getComputedStyle(child)).toBe(getComputedStyle(child))
  })

  it.each<[string, (parent: HTMLElement, child: HTMLElement) => void]>([
    ['an inline style', (_, child) => child.style.setProperty('display', 'none')],
    ['an inherited inline style', (parent) => parent.style.setProperty('visibility', 'hidden')],
    ['a class', (_, child) => child.classList.add('hidden')],
    [
      'an attribute',
      (_, child) => {
        child.dataset.state = 'closed'
      },
    ],
    ['an added stylesheet', () => addStyle('p { display: none }')],
    [
      'stylesheet text',
      () => document.querySelector('style')!.replaceChildren('p { display: none }'),
    ],
    ['a removed stylesheet', () => document.querySelector('style')!.remove()],
  ])('sees a change of %s', (_name, change) => {
    addStyle('p { display: flex } .hidden, [data-state="closed"] { display: none }')
    const { parent, child } = addNestedElement()
    const before = getComputedStyle(child).cssText

    change(parent, child)

    expect(getComputedStyle(child).cssText).toBe(uncached()(child).cssText)
    expect(getComputedStyle(child).cssText).not.toBe(before)
  })

  it('sees a change of a detached element', () => {
    const element = document.createElement('p')
    element.style.display = 'flex'
    getComputedStyle(element)
    document.body.append(element)
    element.style.display = 'none'

    expect(getComputedStyle(element).display).toBe('none')
  })
})

describe('skipUnchangedPrimeReactStyles', () => {
  it('keeps the parsed sheet when PrimeReact writes the same CSS again', () => {
    const style = addStyle('p { display: flex }', 'dropdown')
    const { sheet } = style

    style.textContent = 'p { display: flex }'

    expect(sheet).not.toBeNull()
    expect(style.sheet).toBe(sheet)
  })

  it('applies changed CSS', () => {
    const style = addStyle('p { display: flex }', 'dropdown')
    document.body.innerHTML = '<p>text</p>'

    style.textContent = 'p { display: none }'

    expect(style).toHaveTextContent('p { display: none }')
    expect(getComputedStyle(document.querySelector('p')!).display).toBe('none')
  })

  it('leaves other style elements alone', () => {
    const style = addStyle('p { display: flex }')
    const { sheet } = style

    style.textContent = 'p { display: flex }'

    expect(style.sheet).not.toBe(sheet)
  })
})

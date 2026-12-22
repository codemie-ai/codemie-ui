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

import { vi } from 'vitest'

// Format numbers the same way everywhere. Node on Windows would use the locale of the OS.
const TEST_LOCALE = 'en-US'

const workerGlobals = globalThis as {
  originalNumberFormatting?: {
    NumberFormat: typeof Intl.NumberFormat
    toLocaleString: typeof Number.prototype.toLocaleString
  }
}
workerGlobals.originalNumberFormatting ??= {
  NumberFormat: Intl.NumberFormat,
  toLocaleString: Number.prototype.toLocaleString,
}
const { originalNumberFormatting: original } = workerGlobals

const TestNumberFormat = function (
  locales?: string | string[],
  options?: Intl.NumberFormatOptions
) {
  return new original.NumberFormat(locales ?? TEST_LOCALE, options)
} as unknown as typeof Intl.NumberFormat
Object.defineProperty(TestNumberFormat, 'prototype', { value: original.NumberFormat.prototype })
TestNumberFormat.supportedLocalesOf = original.NumberFormat.supportedLocalesOf
Intl.NumberFormat = TestNumberFormat

Reflect.defineProperty(Number.prototype, 'toLocaleString', {
  configurable: true,
  writable: true,
  value(this: number, locales?: string | string[], options?: Intl.NumberFormatOptions) {
    return original.toLocaleString.call(this, locales ?? TEST_LOCALE, options)
  },
})

const createLocalStorage = () => {
  let store: Record<string, string> = {}

  return {
    get length() {
      return Object.keys(store).length
    },
    key: (index: number) => Object.keys(store)[index] ?? null,
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString()
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      store = {}
    },
  }
}

// A `function`, because the code calls it with `new`. Passed to vi.fn() itself, so mockReset() keeps it.
const createObserver = () =>
  vi.fn(function () {
    return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
  })

Object.defineProperty(globalThis, 'localStorage', { value: createLocalStorage(), writable: true })
globalThis.ResizeObserver = createObserver()
globalThis.IntersectionObserver = createObserver() as unknown as typeof IntersectionObserver
URL.createObjectURL = vi.fn()
URL.revokeObjectURL = vi.fn()

if (globalThis.window !== undefined) {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo']
  Element.prototype.scrollIntoView = vi.fn()

  // Always null in jsdom, so PrimeReact takes an open overlay for a hidden one and leaves it with display: none.
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentElement
    },
  })

  Object.defineProperty(globalThis, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

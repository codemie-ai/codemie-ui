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

import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

export const REPO_ROOT = resolve(__dirname, '../..')

/** A path with forward slashes, also on Windows. */
export const toPosix = (path: string): string => path.replaceAll('\\', '/')

const isTestPath = (path: string) =>
  path.includes('/__tests__/') || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path)

const walk = (dir: string, out: string[]) => {
  readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else out.push(full)
  })
}

/** Source files below `src/` (no tests) as repo-relative paths. Reads the file system, not git. */
export const listSourceFiles = (extensions: string[]): string[] => {
  const all: string[] = []
  walk(join(REPO_ROOT, 'src'), all)

  return all
    .map((file) => toPosix(relative(REPO_ROOT, file)))
    .filter((file) => extensions.some((ext) => file.endsWith(ext)) && !isTestPath(`/${file}`))
    .sort((a, b) => a.localeCompare(b))
}

export const readSource = (file: string): string => readFileSync(join(REPO_ROOT, file), 'utf-8')

/** The index after the string or template literal that starts at `start`. */
const stringEnd = (source: string, start: number): number => {
  let j = start + 1
  while (j < source.length && source[j] !== source[start]) j += source[j] === '\\' ? 2 : 1

  return j + 1
}

/** The index after the comment that starts at `start`, or null when no comment starts there. */
const commentEnd = (source: string, start: number): number | null => {
  if (source.startsWith('//', start)) {
    const newline = source.indexOf('\n', start)

    return newline === -1 ? source.length : newline
  }
  if (source.startsWith('/*', start)) {
    const end = source.indexOf('*/', start + 2)

    return end === -1 ? source.length : end + 2
  }

  return null
}

/**
 * The source without comments, so a word in a comment does not count. A `//` or `/*` inside a string or a template
 * literal stays. A regular expression literal that holds a quote is not handled, which no checked file needs.
 */
export const stripComments = (source: string): string => {
  let out = ''
  let i = 0

  while (i < source.length) {
    const isQuote = ['"', "'", '`'].includes(source[i])
    const end = isQuote ? stringEnd(source, i) : commentEnd(source, i)

    if (end === null) {
      out += source[i]
      i += 1
    } else {
      if (isQuote) out += source.slice(i, end)
      i = end
    }
  }

  return out
}

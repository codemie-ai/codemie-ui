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

import { AgentWorkspaceFile } from '@/types/entity/agentWorkspace'

export interface SendTarget {
  kind: 'file' | 'folder' | 'root'
  /** Workspace path; empty for the root. */
  path: string
  files: AgentWorkspaceFile[]
}

const HTML_PATH_REGEX = /\.html?$/i

export const isHtmlPath = (path: string): boolean => HTML_PATH_REGEX.test(path)

const parentOf = (path: string) => {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

/** Every folder that contains at least one listed file, directly or through a subfolder. */
export const buildFolders = (files: AgentWorkspaceFile[]): string[] => {
  const folders = new Set<string>()
  files.forEach((file) => {
    let folder = parentOf(file.path)
    while (folder && !folders.has(folder)) {
      folders.add(folder)
      folder = parentOf(folder)
    }
  })
  return [...folders].sort((a, b) => a.localeCompare(b))
}

/** Files at any depth under `folder`; an empty `folder` is the root. */
export const filesUnder = (files: AgentWorkspaceFile[], folder: string): AgentWorkspaceFile[] =>
  folder ? files.filter((file) => file.path.startsWith(folder + '/')) : files

/** The deepest folder that contains every path; empty when they only share the workspace root. */
export const commonFolder = (paths: string[]): string => {
  const [first, ...rest] = paths.map((path) => parentOf(path).split('/').filter(Boolean))
  if (!first) return ''
  let depth = first.length
  for (const segments of rest) {
    let shared = 0
    while (shared < depth && shared < segments.length && segments[shared] === first[shared]) {
      shared += 1
    }
    depth = shared
  }
  return first.slice(0, depth).join('/')
}

export const relativePath = (path: string, folder: string): string =>
  folder && path.startsWith(folder + '/') ? path.slice(folder.length + 1) : path

/** Files that cannot go in a folder send: the packer drops macOS sidecars, dotfiles and source maps, and refuses ZIPs. */
export const isExcludedFromSend = (path: string, folder: string): boolean => {
  const relative = relativePath(path, folder)
  return (
    relative.startsWith('__MACOSX/') ||
    relative.split('/').some((segment) => segment.startsWith('.')) ||
    relative.toLowerCase().endsWith('.map') ||
    relative.toLowerCase().endsWith('.zip')
  )
}

// src="..." / href="..." / poster="..." (either quote, or none) and CSS url(...)
const ATTRIBUTE_REGEX = /\b(?:src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi
const CSS_URL_REGEX = /url\(\s*(?:"([^"]*)"\s*|'([^']*)'\s*|([^)"'\s][^)"']*)?)\)/gi
// CSS @import "file.css" (the url(...) form is caught by CSS_URL_REGEX)
const CSS_IMPORT_REGEX = /@import\s+(?:"([^"]*)"|'([^']*)')/gi
const SRCSET_REGEX = /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
const EXTERNAL_REGEX = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i

const resolveRelative = (folder: string, reference: string): string | null => {
  const parts = folder ? folder.split('/') : []
  for (const part of reference.split('/')) {
    if (part === '..') {
      if (!parts.length) return null
      parts.pop()
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

const rawReferences = (html: string): string[] => {
  const attributes = [
    ...html.matchAll(ATTRIBUTE_REGEX),
    ...html.matchAll(CSS_URL_REGEX),
    ...html.matchAll(CSS_IMPORT_REGEX),
  ].map((match) => match[1] ?? match[2] ?? match[3] ?? '')
  // srcset is a comma-separated candidate list, each entry `<url> [descriptor]`
  const candidates = [...html.matchAll(SRCSET_REGEX)].flatMap((match) =>
    (match[1] ?? match[2]).split(',').map((candidate) => candidate.trim().split(/\s+/)[0])
  )
  return [...attributes, ...candidates]
}

/** Workspace files an HTML file points to with relative URLs. Absolute and anchor URLs are ignored. */
export const findSiblingReferences = (
  html: string,
  htmlPath: string,
  files: AgentWorkspaceFile[]
): string[] => {
  const known = new Set(files.map((file) => file.path))
  const folder = parentOf(htmlPath)
  const found = new Set<string>()
  for (const candidate of rawReferences(html)) {
    const raw = candidate.trim()
    if (!raw || EXTERNAL_REGEX.test(raw)) continue
    let reference = raw.split('#')[0].split('?')[0]
    try {
      reference = decodeURI(reference)
    } catch {
      // keep the raw text
    }
    const resolved = resolveRelative(folder, reference)
    if (resolved && resolved !== htmlPath && known.has(resolved)) found.add(resolved)
  }
  return [...found]
}

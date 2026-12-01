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

import jsYaml from 'js-yaml'
import endsWith from 'lodash/endsWith'
import includes from 'lodash/includes'
import isNumber from 'lodash/isNumber'
import isString from 'lodash/isString'
import some from 'lodash/some'
import { DateTime } from 'luxon'
import { matchPath } from 'react-router'

import { history } from '@/hooks/appLevel/useHistoryStack'
import { router, findRouteObject } from '@/hooks/useVueRouter'
import { getRouter } from '@/routerInstance'
import { appInfoStore } from '@/store/appInfo'
import { getDateFormat } from '@/utils/dateFormatPreference'
import toaster from '@/utils/toaster'

export const FILE_DATE_FORMAT = 'yyyy-MM-dd_HH:mm:ss'

export type DateStyle = 'default' | 'day' | 'relative' | 'file'

export type DatePart = 'date' | 'time' | 'full'

type DateInput = string | Date | null | undefined

export interface FormatOptions {
  part?: DatePart
  zone?: string
  label?: string
  placeholder?: string
}

const SYSTEM_CREATED_BY = 'System'

export const capitalize = (string: string): string => {
  return string.charAt(0).toUpperCase() + string.slice(1)
}

export const parseDate = (dateString?: string | null): DateTime => {
  const isDevMode = import.meta.env.MODE === 'development'
  const currentZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const serverZone = isDevMode ? currentZone : 'utc'

  return DateTime.fromISO(dateString, { zone: serverZone }).setZone(currentZone)
}

const toDateTime = (value: DateInput): DateTime | null => {
  if (!value) return null
  const dt = value instanceof Date ? DateTime.fromJSDate(value) : parseDate(value)

  return dt.isValid ? dt : null
}

const getPattern = (part: DatePart): string => {
  const { datePattern, timePattern } = getDateFormat()
  if (part === 'date') return datePattern
  if (part === 'time') return timePattern

  return `${datePattern}, ${timePattern}`
}

export const formatWithPreference = (
  value: DateInput,
  { part = 'full', zone, label, placeholder = '-' }: FormatOptions = {}
): string => {
  const parsed = toDateTime(value)
  if (!parsed) return placeholder

  const zoned = zone ? parsed.setZone(zone) : parsed
  const dt = zoned.isValid ? zoned : parsed
  const formatted = dt.setLocale('en').toFormat(getPattern(part))

  return label ? `${formatted} ${label}` : formatted
}

export const getZoneAbbreviation = (iso: string): string =>
  toDateTime(iso)?.setLocale('en').offsetNameShort ?? ''

export const formatDateWithPattern = (
  iso: string | null | undefined,
  luxonPattern: string
): string => {
  const dt = toDateTime(iso)

  return dt ? dt.setLocale('en').toFormat(luxonPattern) : '-'
}

export const formatDate = (dateString?: string | null): string => formatWithPreference(dateString)

const getRelativeLabel = (absMinutes: number, isFuture: boolean): string => {
  if (absMinutes < 1) return 'just now'
  if (absMinutes < 60) return isFuture ? `in ${absMinutes} min` : `${absMinutes} min ago`
  const hours = Math.round(absMinutes / 60)
  if (hours < 48)
    return isFuture ? `in ${hours} ${hours === 1 ? 'hour' : 'hours'}` : `${hours}h ago`
  const days = Math.round(hours / 24)
  return isFuture ? `in ${days} ${days === 1 ? 'day' : 'days'}` : `${days} days ago`
}

export const formatScheduleDate = (date: Date | string | null | undefined): string => {
  const dt = toDateTime(date)
  if (!dt) return '—'
  const totalMinutes = Math.round((dt.toMillis() - DateTime.now().toMillis()) / 60000)
  const relative = getRelativeLabel(Math.abs(totalMinutes), totalMinutes > 0)

  return `${formatWithPreference(date, { placeholder: '—' })} (${relative})`
}

export const formatDateTime = (
  dateString?: string | null,
  style: DateStyle = 'default'
): string => {
  const dt = toDateTime(dateString)
  if (!dt) return '-'

  switch (style) {
    case 'day':
      return formatWithPreference(dateString, { part: 'date' })
    case 'file':
      return dt.toFormat(FILE_DATE_FORMAT)
    case 'relative':
      return dt.toRelative() ?? '-'
    default:
      return formatWithPreference(dateString)
  }
}

export const truncateInput = (input?: string, maxLength?: number, default_input = '-'): string => {
  if (!input) {
    return default_input
  }
  if (!maxLength) {
    return input
  }
  return input.length > maxLength ? `${input.slice(0, maxLength)}...` : input
}

export const isElementTruncated = (element: HTMLElement | null, onlyWidth?: boolean): boolean => {
  if (!element) return false
  if (element.scrollWidth > element.clientWidth) return true

  return !onlyWidth && element.scrollHeight > element.clientHeight
}

export const humanize = (string: string): string => {
  // Special case for xray to display as X-ray
  if (string.toLowerCase() === 'xray') {
    return 'X-ray'
  }

  // Special case for google to display as Google Docs
  if (string.toLowerCase() === 'google') {
    return 'Google Docs'
  }
  if (string.toLowerCase() === 'git_faq') {
    return 'Git FAQ'
  }

  // Special case for sharepoint to display as SharePoint
  if (string.toLowerCase() === 'sharepoint') {
    return 'SharePoint'
  }

  // Special case for svn to display as SVN
  if (string.toLowerCase() === 'svn') {
    return 'SVN'
  }

  // Special case for xwiki to display as xWiki
  if (string.toLowerCase() === 'xwiki') {
    return 'xWiki'
  }

  const words = string.split('_')

  return words
    .map((word, _index) => {
      return capitalize(word)
    })
    .join(' ')
}

export const copyToClipboard = (message: string, notification?: string): void => {
  if (navigator.clipboard) {
    navigator.clipboard
      .writeText(message)
      .then(() => {
        toaster.info(notification ?? 'Message copied to clipboard')
      })
      .catch((err) => {
        toaster.error('Could not copy text')
        console.error(err)
      })
  }
}

export const copyTextToClipboard = async (text: string): Promise<boolean> => {
  if (!navigator.clipboard) return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch (err) {
    console.error(err)
    return false
  }
}

interface CreatedBy {
  name?: string
  username?: string
  user_id?: string
  id?: string
}

export const createdBy = (createdBy?: CreatedBy | null, fallbackToId = false): string => {
  if (!createdBy) return SYSTEM_CREATED_BY

  if (!createdBy.name && !createdBy.username) {
    return fallbackToId ? createdBy.user_id || createdBy.id || SYSTEM_CREATED_BY : SYSTEM_CREATED_BY
  }

  return (
    createdBy.name || createdBy.username || createdBy.user_id || createdBy.id || SYSTEM_CREATED_BY
  )
}

export const fileToBase64 = (file: File): Promise<string | ArrayBuffer | null> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve(reader.result)
    reader.onerror = (error) => reject(error)
  })
}

export const useCloned = <T>(obj: T): T => {
  return JSON.parse(JSON.stringify(obj))
}

export const cleanObject = <T extends Record<string, any>>(obj: T): Partial<T> => {
  // Remove null, undefined, empty string and empty array values
  return Object.keys(obj).reduce((acc, key) => {
    if (obj[key] === null || obj[key] === undefined || obj[key] === '') return acc
    if (Array.isArray(obj[key]) && obj[key].length === 0) return acc

    // @ts-expect-error: Type 'Partial<T>' is generic and can only be indexed for reading.ts(2862)
    acc[key] = obj[key]
    return acc
  }, {} as Partial<T>)
}

export const sleep = async (ms: number): Promise<void> => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export const preprocessYamlConfig = (yamlConfig: string): string => {
  try {
    const yamlObject = jsYaml.load(yamlConfig)
    // Perform any necessary manipulations on the yamlObject here
    return jsYaml.dump(yamlObject)
  } catch (error) {
    console.error('Error parsing YAML:', error)
    return yamlConfig // Fallback to original if parsing fails
  }
}

export const pluralize = (
  count: number | null,
  word: string,
  customPlural: string | null = null
): string => {
  if (count === 1) return word
  if (customPlural) return customPlural

  if (endsWith(word, 'y') && !includes(['a', 'e', 'i', 'o', 'u'], word[word.length - 2])) {
    return word.slice(0, -1) + 'ies'
  }

  if (some(['s', 'x', 'z', 'sh', 'ch'], (suffix) => endsWith(word, suffix))) {
    return word + 'es'
  }

  return word + 's'
}

interface RouteLocation {
  name: string
  params?: Record<string, any>
  query?: Record<string, any>
}

type AllowedRoute = string | RouteLocation

/**
 * Navigates back to the last allowed route or falls back to parent route. Examples:
 * await navigateBack('home', 'profile', 'settings')
 * await navigateBack({ name: 'dashboard', params{ id: 1 } }, 'setting')
 *
 * If no history exists, it will navigate to parent route by removing the last path segment
 * e.g., /assistants/123/edit -> /assistants/123 -> /assistants
 */
export const navigateBack = async (...allowedRoutesArgs: AllowedRoute[]): Promise<void> => {
  if (!allowedRoutesArgs.length) {
    router.push({ name: 'root' })
    return
  }
  const allowedRoutes: RouteLocation[] = allowedRoutesArgs.map((route) =>
    isString(route) ? { name: route } : route
  )
  const allowedRouteNames = allowedRoutes
    .map((route) => route.name)
    .filter((name) => name !== getRouter().state.matches.at(-1)?.route.id)

  const prevRoute = history.stack.findLast((item: any) => allowedRouteNames.includes(item.name))
  if (prevRoute) {
    const { name, params, query } = prevRoute
    router.push({ name, params, query })
    return
  }

  // If no history found, try to navigate to parent route by path parameters
  const currentRoute = getRouter().state.matches.at(-1)
  const currentParams = currentRoute?.params ?? {}

  for (const allowedRouteName of allowedRouteNames.toReversed()) {
    const allowedRouteObject = findRouteObject(allowedRouteName)
    if (allowedRouteObject) {
      // Check if current route is a sub path of the route object
      const match = matchPath(
        { path: allowedRouteObject.path!, end: false },
        currentRoute?.pathname ?? ''
      )

      // Skip sibling routes that only match by capturing a segment into a param the current
      // route does not own (e.g. /assistants/:id prefix-matches /assistants/:projectName/:slug
      // by treating {projectName} as :id). Navigating there would resolve a different page and
      // fail to load. A genuine ancestor's captured params must also belong to the current route.
      const isAncestor =
        match !== null &&
        Object.entries(match.params).every(([key, value]) => currentParams[key] === value)

      if (isAncestor && match.pathname && match.pathname !== currentRoute?.pathname) {
        getRouter().navigate(match.pathname)
        return
      }
    }
  }

  router.push({ name: allowedRouteNames[0] })
}

export const getRootPath = (): string => {
  const { host } = window.location
  const protocol = import.meta.env.MODE === 'development' ? 'http' : 'https'
  let suffix = import.meta.env.VITE_SUFFIX?.length ? `${import.meta.env.VITE_SUFFIX}` : ''
  if (suffix && !host.endsWith('/') && !suffix.startsWith('/')) suffix = '/' + suffix

  return `${protocol}://${host}${suffix}`
}

export const isNumberValue = (num: any): boolean => {
  return isNumber(num)
}

export type CountValue = number | string | null

export const formatCompactCount = (value?: CountValue): string => {
  return Intl.NumberFormat('en-US', {
    notation: 'compact',
    compactDisplay: 'short',
  })
    .format(Number(value) || 0)
    .toLocaleLowerCase()
}

export const formatMetricCount = (value?: CountValue): string => {
  return Intl.NumberFormat('en-US', {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(Number(value) || 0)
}

export const formatExactCount = (value?: CountValue): string => {
  return (Number(value) || 0).toLocaleString('en-US')
}

// 308px matches CHAT_SIDEBAR_DEFAULT_WIDTH in
// src/pages/chat/components/ChatSidebar/chatSidebarWidth.ts — keep in sync.
export const getSidebarMaxWidthClass = (): string => {
  if (!appInfoStore.sidebarExpanded && !appInfoStore.navigationExpanded) return 'max-w-navbar'
  if (appInfoStore.sidebarExpanded && !appInfoStore.navigationExpanded)
    return 'max-w-[calc(theme(spacing.navbar)+var(--chat-sidebar-width,308px))]'
  if (!appInfoStore.sidebarExpanded && appInfoStore.navigationExpanded)
    return 'max-w-navbar-expanded'
  if (appInfoStore.sidebarExpanded && appInfoStore.navigationExpanded)
    return 'max-w-[calc(theme(spacing.navbar-expanded)+var(--chat-sidebar-width,308px))]'

  return ''
}

export const getSidebarOffsetClass = (): string => {
  if (!appInfoStore.sidebarExpanded && !appInfoStore.navigationExpanded) return 'left-navbar'
  if (appInfoStore.sidebarExpanded && !appInfoStore.navigationExpanded)
    return 'left-[calc(theme(spacing.navbar)+var(--chat-sidebar-width,308px))]'
  if (!appInfoStore.sidebarExpanded && appInfoStore.navigationExpanded)
    return 'left-navbar-expanded'
  if (appInfoStore.sidebarExpanded && appInfoStore.navigationExpanded)
    return 'left-[calc(theme(spacing.navbar-expanded)+var(--chat-sidebar-width,308px))]'

  return ''
}

// Re-export generateThemes for backwards compatibility
export { generateThemes } from './themeHelpers'

export const findLeadingTabLine = (text: string): number => {
  const lines = text.split('\n')
  const idx = lines.findIndex((line) => /^[ \t]*\t/.test(line))
  return idx === -1 ? 0 : idx + 1
}

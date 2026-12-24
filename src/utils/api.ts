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

import { saveAs } from 'file-saver'
import escapeHtml from 'lodash/escape'

import { ENV, HTTP_STATUS } from '@/constants'
import { isConfluenceConnectRequired } from '@/utils/confluenceAuth'
import { isGitLabConnectRequired } from '@/utils/gitlabAuth'
import { HttpError } from '@/utils/handleMultipartError'
import { isJiraConnectRequired } from '@/utils/jiraAuth'
import { isMCPAuthRequiredErrorPayload } from '@/utils/mcpAuth'
import { isOAuthConnectRequired } from '@/utils/oauthConnectAggregate'
import { savePostLoginRedirect } from '@/utils/postLoginRedirect'
import toaster from '@/utils/toaster'
import { getIsLocalAuth, getMode } from '@/utils/utils'

export const ABORT_ERROR = 'AbortError'
export const DEFAULT_ERROR_MESSAGE = 'Oops! Something went wrong'
// Must match `raise_access_denied` in the backend (routers/utils.py).
const ACCESS_DENIED_MESSAGE = 'Access denied'

export interface StreamOptions {
  errorToast?: boolean
}

export type StreamHttpError = Record<string, any> & { status: number }
type JsonPrimitive = string | number | boolean | null

/**
 * True for any run error payload the caller renders as an in-chat auth/connect gate — MCP
 * `authentication_required` or a provider OAuth connect-required (`gitlab_auth_required` /
 * `jira_auth_required` / `confluence_auth_required`). For these we suppress the generic
 * "Failed to generate answer" toast and the session-expired redirect so the gate renders instead.
 */
const isAuthGatePayload = (payload: unknown): boolean =>
  isMCPAuthRequiredErrorPayload(payload) ||
  isOAuthConnectRequired(payload) ||
  isGitLabConnectRequired(payload) ||
  isJiraConnectRequired(payload) ||
  isConfluenceConnectRequired(payload)

export function parseContentDispositionFilename(header: string | null): string | undefined {
  let result: string | undefined

  if (header) {
    const rfc5987Match = header.match(/filename\*=(?:UTF-8''|utf-8'')([^;]+)/i)
    if (rfc5987Match) {
      try {
        result = decodeURIComponent(rfc5987Match[1].trim())
      } catch {
        // fall through to plain filename
      }
    }

    if (!result) {
      const plainMatch = header.match(/filename="?([^";]+)"?/i)
      if (plainMatch) {
        result = plainMatch[1].trim()
      }
    }
  }

  return result
}

export function sanitizeFileName(name: string | undefined): string | undefined {
  const result = name
    ? name
        // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are stripped from file names
        .replace(/[\x00-\x1f\x7f/\\]/g, '_')
        .replace(/^[.\s]+/, '')
        .trim()
    : ''
  return result || undefined
}

/**
 * Checks a file name the server sent for a hosted download. Unlike `sanitizeFileName` it keeps a
 * leading dot (`.dashboard.html`) and rejects an unsafe name instead of rewriting it.
 */
export function hostedDownloadFileName(name: string | null | undefined): string | undefined {
  const result = name?.trim() ?? ''
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching control characters is intended
  const unsafe = !result || result === '.' || result === '..' || /[/\\\x00-\x1f\x7f]/.test(result)
  return unsafe ? undefined : result
}

// Mirrors codemie/src/codemie/rest_api/routers/files.py:91. Uploads and legacy (pre-workspace)
// artifacts are stored as `{uuid4()}_{basename}` so a flat storage namespace cannot collide; only
// the leading prefix is removed, so a uuid in the middle of a real name survives untouched.
const UUID_FILENAME_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i

export function stripUuidPrefix(name: string): string {
  return name.replace(UUID_FILENAME_PREFIX, '') || name
}

// Story D1: the back end names workspace artifacts `artifacts/<turn-id>/<name>`; show the last segment only.
export function artifactFileName(name: string | undefined): string | undefined {
  return sanitizeFileName(stripUuidPrefix(name?.slice(name.lastIndexOf('/') + 1) ?? ''))
}

const DEV_USER_ID = 'dev-codemie-user'

/**
 * Request headers owned by this client. Callers may add any other header, but not these: the
 * request identity comes from the session cookie or `authHeaders()` (`user-id` in local dev), and
 * browsers drop `Cookie`/`Host` silently. Failing loudly keeps a caller from quietly changing who
 * the request is made as.
 */
const RESERVED_REQUEST_HEADERS = new Set(['authorization', 'cookie', 'host', 'user-id'])

interface RequestOptions extends RequestInit {
  params?: Record<string, any>
  skipErrorHandling?: boolean
  responseType?: any
  queryParamArrayHandling?: 'compact' | 'separate'
}

export interface ErrorBody {
  error: {
    message: string
    details?: string | object | null
    help?: string | null
  }
}

interface ResponseWithParsedError extends Response {
  parsedError?: {
    message: string
    details?: string | object | null
    help?: string | null
  }
}

const formatDetails = (details: string, literal: boolean): string =>
  literal ? escapeHtml(details.trim()) : details.replaceAll('<br>', '').trim()

/**
 * `literal` keeps the backend's message, details and help character for character: only the `<br>` and
 * `<i>` layout is ours. Use `literal` where the text can carry names the user typed (contract and field names).
 */
export function formatErrorMessage(body: ErrorBody, includeHelp = true, literal = false): string {
  try {
    const { message, details, help } = body.error
    const text = literal ? escapeHtml : (value: string) => value
    let strDetails: string

    if (details !== null && typeof details === 'object') {
      strDetails = JSON.stringify(details)
    } else {
      strDetails = details ?? ''
    }

    let formattedError = text(message)

    if (strDetails) {
      const shown = formatDetails(strDetails, literal)
      formattedError += `<br> ${shown}`
    }

    if (includeHelp && help) {
      formattedError += `<br><i>${text(help)}</i>`
    }

    return formattedError
  } catch (error) {
    console.error('Error handling issue:', error)
    return DEFAULT_ERROR_MESSAGE
  }
}

class API {
  BASE_URL: string

  REDIRECT_RESPONSE: string

  redirectHandler: (response: Response) => void

  constructor() {
    this.BASE_URL = globalThis.window?._env_?.VITE_API_URL || import.meta.env.VITE_API_URL // nosonar
    this.REDIRECT_RESPONSE = 'opaqueredirect'
    this.redirectHandler = () => {
      console.log('api.redirectHandler is not set')
    }
  }

  get(url: string, options?: RequestOptions): Promise<Response> {
    return this.makeRequest(url, 'GET', undefined, options)
  }

  post(url: string, body?: any, options?: RequestOptions): Promise<Response> {
    return this.makeRequest(url, 'POST', body, options)
  }

  patch(url: string, body?: any, options?: RequestOptions): Promise<Response> {
    return this.makeRequest(url, 'PATCH', body, options)
  }

  put(url: string, body?: any, options?: RequestOptions): Promise<Response> {
    return this.makeRequest(url, 'PUT', body, options)
  }

  delete(url: string, body?: any, options?: RequestOptions): Promise<Response> {
    return this.makeRequest(url, 'DELETE', body, options)
  }

  /**
   * PUTs raw bytes (a `File` or `Blob`) as the request body, without JSON encoding.
   * Defaults to `application/octet-stream`; callers may send another `Content-Type` in
   * `options.headers`. Redirects are never followed, so the bytes cannot be replayed to another
   * destination; a redirect is reported as an error.
   */
  async putBinary(url: string, body: Blob, options: RequestOptions = {}): Promise<Response> {
    if (options.signal?.aborted) throw new DOMException('Canceled', ABORT_ERROR)
    const response = await fetch(`${this.BASE_URL}/${url}`, {
      method: 'PUT',
      body,
      signal: options.signal,
      redirect: 'manual',
      headers: this.buildHeaders({ 'Content-Type': 'application/octet-stream' }, options.headers),
      ...(getIsLocalAuth() && { credentials: 'include' as RequestCredentials }),
    })
    if (
      response.type === this.REDIRECT_RESPONSE ||
      (response.status >= 300 && response.status < 400)
    ) {
      // An expired single sign-on session answers with a redirect, as for any other request.
      if (response.type === this.REDIRECT_RESPONSE) this.redirectHandler(response)
      throw new Error('The upload was redirected. Reload the page and try again.')
    }
    if (!response.ok) {
      if (response.status === HTTP_STATUS.UNAUTHORIZED && getIsLocalAuth())
        this.handleSessionExpired(url)
      const failed = response.clone() as ResponseWithParsedError
      const error = await this.parseErrorBody(response)
      failed.parsedError = error.error
      if (!options.skipErrorHandling) this.handleError(error)
      throw failed
    }
    return response
  }

  /**
   * Caller headers merged over `defaults` (a caller value replaces a default of any casing), with
   * the client's own auth headers last. Throws for the reserved identity headers.
   */
  private buildHeaders(defaults: Record<string, string>, input?: HeadersInit) {
    const headers = new Headers(defaults)
    new Headers(input).forEach((value, name) => {
      if (RESERVED_REQUEST_HEADERS.has(name)) {
        throw new Error(`The "${name}" request header is managed by the API client`)
      }
      headers.set(name, value)
    })
    Object.entries(this.authHeaders()).forEach(([name, value]) => headers.set(name, value))
    return Object.fromEntries(headers.entries())
  }

  private fetchMultipart(method: 'POST' | 'PUT', url: string, body: FormData): Promise<Response> {
    const requestOptions: RequestInit = {
      method,
      headers: {
        ...this.authHeaders(),
      },
      body,
      redirect: 'manual',
      ...(getIsLocalAuth() && { credentials: 'include' as RequestCredentials }),
    }

    return new Promise((resolve, reject) => {
      fetch(`${this.BASE_URL}/${url}`, requestOptions)
        .then(async (response) => {
          if (!response.ok) {
            const errorData = await this.parseErrorBody(response.clone())
            const err = new HttpError(response)
            err.parsedError = errorData.error
            reject(err)
          } else {
            resolve(response)
          }
        })
        .catch((error) => {
          reject(error instanceof Error ? error : new Error(String(error)))
        })
    })
  }

  postMultipart(url: string, body: FormData): Promise<Response> {
    return this.fetchMultipart('POST', url, body)
  }

  putMultipart(url: string, body: FormData): Promise<Response> {
    return this.fetchMultipart('PUT', url, body)
  }

  private async buildStreamError(
    response: Response,
    errorToast: boolean
  ): Promise<StreamHttpError | JsonPrimitive> {
    const responseValue = await response.body!.getReader().read()
    const rawResponse = new TextDecoder('utf-8').decode(responseValue.value)
    let parsedResponse: unknown

    try {
      parsedResponse = JSON.parse(rawResponse)
    } catch (error) {
      if (errorToast) toaster.error('Failed to generate answer')
      return Object.assign(error as Error, { status: response.status })
    }

    if (errorToast && !isAuthGatePayload(parsedResponse)) {
      toaster.error('Failed to generate answer')
    }

    // A primitive JSON body cannot carry a field, so it is thrown unchanged
    if (parsedResponse === null || typeof parsedResponse !== 'object') {
      return parsedResponse as JsonPrimitive
    }
    return Object.assign(parsedResponse, { status: response.status })
  }

  async stream(
    url: string,
    body: any,
    abortController: AbortController | null = null,
    method: string = 'POST',
    options: StreamOptions = {}
  ): Promise<ReadableStreamDefaultReader<string> | Response> {
    const { errorToast = true } = options
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...this.authHeaders(),
    }

    const requestOptions: RequestInit = {
      method,
      headers,
      ...(method !== 'GET' && body !== undefined && { body: JSON.stringify(body) }),
      redirect: 'manual',
      ...(getIsLocalAuth() && { credentials: 'include' as RequestCredentials }),
    }

    if (abortController) {
      requestOptions.signal = abortController.signal
    }

    const response = await fetch(`${this.BASE_URL}/${url}`, requestOptions)
    if (!response.ok) {
      throw await this.buildStreamError(response, errorToast)
    }

    const contentType = response.headers.get('Content-Type')
    if (contentType !== 'application/x-ndjson') {
      return response
    }

    return response.body!.pipeThrough(new TextDecoderStream()).getReader()
  }

  /**
   * Stream a file to disk. `type` is the MIME type to fall back to when the response carries no
   * `Content-Type` header — the header wins, so a caller's guess never overrides the server.
   */
  async downloadFileStream(
    url: string,
    type?: string,
    fileName?: string,
    onSuccessHeaders?: (headers: Headers) => void
  ): Promise<boolean> {
    try {
      const headers: HeadersInit = {
        ...this.authHeaders(),
      }

      const requestOptions: RequestInit = {
        method: 'GET',
        headers,
        ...(getIsLocalAuth() && { credentials: 'include' as RequestCredentials }),
      }
      const response = await fetch(`${this.BASE_URL}/${url}`, requestOptions)

      if (!response.ok) {
        const body = await response.json()
        this.handleError(body)
        return false
      }

      onSuccessHeaders?.(response.headers)

      const reader = response.body!.getReader()
      const stream = new ReadableStream({
        start(controller) {
          const push = () => {
            reader.read().then(({ done, value }) => {
              if (done) {
                controller.close()
                return
              }
              controller.enqueue(value)
              push()
            })
          }
          push()
        },
      })

      // `new Response(stream).blob()` yields an empty-type blob, which leaves the saved file
      // with no MIME and makes the OS pick an opener by extension alone. Construct the blob
      // with the Content-Type from the same response that supplies Content-Disposition.
      const contentType = response.headers.get('content-type') ?? type ?? ''
      const blob = new Blob([await new Response(stream).arrayBuffer()], { type: contentType })

      if (!fileName) {
        const contentDisposition = response.headers.get('content-disposition')
        fileName = sanitizeFileName(parseContentDispositionFilename(contentDisposition))
      }

      saveAs(blob, fileName ?? 'download')

      return true
    } catch (error) {
      console.error('File Download failed', error)
      toaster.error(error as string)
      return false
    }
  }

  /**
   * POST a JSON body and save the response as a file. Unlike `downloadFileStream` it throws on
   * failure (the rejection carries `parsedError`) and shows no toast, so the caller renders the error.
   */
  async downloadPost(
    url: string,
    body: unknown,
    fileName: string,
    options: { signal?: AbortSignal } = {}
  ): Promise<void> {
    const response = await fetch(`${this.BASE_URL}/${url}`, {
      method: 'POST',
      body: JSON.stringify(body),
      signal: options.signal,
      headers: { 'Content-Type': 'application/json', ...this.authHeaders() },
      ...(getIsLocalAuth() && { credentials: 'include' as RequestCredentials }),
    })

    if (!response.ok) {
      const failed = response.clone() as ResponseWithParsedError
      failed.parsedError = (await this.parseErrorBody(response)).error
      throw failed
    }

    saveAs(await response.blob(), fileName)
  }

  private joinUrl(url: string): string {
    const baseSlash = this.BASE_URL.endsWith('/')
    const urlSlash = url.startsWith('/')
    if (baseSlash && urlSlash) return this.BASE_URL + url.slice(1)
    if (!baseSlash && !urlSlash) return `${this.BASE_URL}/${url}`
    return this.BASE_URL + url
  }

  makeRequest(
    url: string,
    method: string,
    body?: any,
    options: RequestOptions = {}
  ): Promise<Response> {
    const { skipErrorHandling, params, queryParamArrayHandling = 'separate' } = options

    // Build URL with query parameters if provided
    let fullUrl = this.joinUrl(url)
    if (params) {
      const searchParams = new URLSearchParams()
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          if (Array.isArray(value)) {
            if (queryParamArrayHandling === 'compact') {
              // Compact mode: join array values with comma
              searchParams.append(key, value.join(','))
            } else {
              // Separate mode (default): add multiple query params
              value.forEach((item) => {
                searchParams.append(key, String(item))
              })
            }
          } else {
            searchParams.append(key, String(value))
          }
        }
      })
      const queryString = searchParams.toString()
      if (queryString) {
        fullUrl += `?${queryString}`
      }
    }

    return new Promise((resolve, reject) => {
      const requestOptions: RequestInit = {
        method,
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }, options.headers),
        body: JSON.stringify(body),
        redirect: 'manual',
        ...(getIsLocalAuth() && { credentials: 'include' }),
        signal: options?.signal,
      }

      fetch(fullUrl, requestOptions)
        .then(async (response) => {
          if (response.type === this.REDIRECT_RESPONSE) {
            this.redirectHandler(response)
            return reject(response)
          }

          if (response.ok) {
            return resolve(response)
          }

          if (response.status === HTTP_STATUS.UNAUTHORIZED && getIsLocalAuth()) {
            let authRequiredBody: unknown = null
            try {
              authRequiredBody = await response.clone().json()
            } catch {
              // Body isn't JSON — fall through to session-expired handling below.
            }

            const isBrokerAuthRequired =
              (authRequiredBody as Record<string, Record<string, unknown>> | null)?.error
                ?.login_url != null
            // Backend permission failures (e.g. an assistant no longer shared with the user) are
            // also 401 "Access denied" — the session is fine, so show the error instead of
            // bouncing a logged-in user to sign-in (which loops back to the same page).
            const isAccessDenied =
              (authRequiredBody as Record<string, Record<string, unknown>> | null)?.error
                ?.message === ACCESS_DENIED_MESSAGE
            if (!isAuthGatePayload(authRequiredBody) && !isBrokerAuthRequired && !isAccessDenied) {
              this.handleSessionExpired(url)
              return reject(response) // NOSONAR - callers use instanceof Response to detect API errors
            }
            // MCP authentication_required 401, a provider OAuth connect-required, or broker auth:
            // fall through so the caller receives a ResponseWithParsedError and renders the gate.
          }

          const responseClone = response.clone() as ResponseWithParsedError
          const errorData = await this.parseErrorBody(response)
          if (!skipErrorHandling) {
            this.handleError?.(errorData)
          }
          responseClone.parsedError = errorData.error
          return reject(responseClone) // NOSONAR - callers use instanceof Response to detect API errors
        })
        .catch((error) => {
          reject(error instanceof Error ? error : new Error(String(error)))
        })
    })
  }

  private handleSessionExpired(url: string): void {
    const isUserEndpoint = url === 'v1/user'
    const base = import.meta.env.BASE_URL.slice(0, -1)
    const isAuthPage = window.location.pathname.startsWith(base + '/auth/')

    if (!isUserEndpoint) {
      sessionStorage.setItem('sessionExpired', 'true')
    }

    if (!isAuthPage) {
      savePostLoginRedirect()
      window.location.assign('/auth/sign-in')
    }
  }

  private async parseErrorBody(response: Response): Promise<ErrorBody> {
    try {
      const contentType = response.headers.get('content-type')
      if (contentType?.includes('application/json')) {
        return await response.json()
      }
      if (contentType?.includes('text/plain')) {
        const text = await response.text()
        return { error: { message: text } }
      }
      return { error: { message: 'Unknown error' } }
    } catch (e) {
      return { error: { message: (e as Error).message } }
    }
  }

  /**
   * If dev, send 'user-id' header for auth
   * In prod we use Keycloak
   */
  authHeaders(): Record<string, string> {
    return getMode() === ENV.LOCAL && !getIsLocalAuth() ? { 'user-id': DEV_USER_ID } : {}
  }

  handleError(body: ErrorBody, includeHelp = true, literal = false): void {
    toaster.error(formatErrorMessage(body, includeHelp, literal))
  }
}

export default new API()

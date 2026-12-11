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

import { FC, useState } from 'react'

import ChevronRightSvg from '@/assets/icons/chevron-right.svg?react'
import TextBlock from '@/components/markdown/TextBlock'
import { cn } from '@/utils/utils'

// A thought from the CodeMie gateway is an HTTP exchange: the request line and headers (or the status) are what one
// decides on; the body is often large and stays folded until asked for
export const GATEWAY_AUTHOR_PREFIX = 'Gateway'

const sizeLabel = (chars: number) => {
  if (chars < 1024) return `${chars} B`
  const digits = chars < 10240 ? 1 : 0
  return `${(chars / 1024).toFixed(digits)} KB`
}

const contentType = (head: string) =>
  head
    .split('\n')
    .find((line) => line.toLowerCase().startsWith('content-type:'))
    ?.slice('content-type:'.length)
    .split(';')[0]
    .trim()

const headerValue = (head: string, name: string) =>
  head
    .split('\n')
    .find((line) => line.toLowerCase().startsWith(`${name}:`))
    ?.slice(name.length + 1)
    .trim()

// Bytes shown as text come back as replacement characters
const isBinary = (text: string) => (text.match(/\uFFFD/g)?.length ?? 0) > text.length / 20

// A form upload as its parts (the gateway sends this itself now; older exchanges hold the raw form)
const formParts = (body: string, head: string) => {
  const boundary = /boundary="?([^";]+)"?/.exec(headerValue(head, 'content-type') ?? '')?.[1]
  // The gateway's own list of the parts carries no boundary: shown as it is
  if (!boundary || !body.includes(`--${boundary}`)) return null
  return body
    .split(`--${boundary}`)
    .slice(1)
    .filter((part) => !part.startsWith('--'))
    .map((part) => {
      const [partHead, ...rest] = part.trimStart().split(/\r?\n\r?\n/)
      const data = rest.join('\n\n').trim()
      const name = /\bname="([^"]*)"/.exec(partHead)?.[1] ?? 'part'
      const filename = /filename="([^"]*)"/.exec(partHead)?.[1]
      const type = /content-type:\s*([^\s;]+)/i.exec(partHead)?.[1]
      return filename
        ? `${name}: ${filename} · ${type ?? 'file'} · ${sizeLabel(data.length)}`
        : `${name}: ${data.slice(0, 2000)}`
    })
    .join('\n')
}

const shownBody = (body: string, head: string) => {
  if (headerValue(head, 'content-type')?.startsWith('multipart/form-data')) {
    return formParts(body, head) ?? body
  }
  return isBinary(body) ? `<binary, ${sizeLabel(body.length)}>` : body
}

interface HttpExchangeProps {
  text: string
  /** Opens the body at first (a small body worth reading at once); folded by default */
  defaultBodyOpen?: boolean
  /** The whole body's size in bytes as the gateway measured it; else measured from the text */
  bodyBytes?: number
}

const HttpExchange: FC<HttpExchangeProps> = ({ text, defaultBodyOpen = false, bodyBytes }) => {
  const [isBodyOpen, setIsBodyOpen] = useState(defaultBodyOpen)
  // HTTP's own separator: the first blank line ends the head
  const split = text.indexOf('\n\n')
  const head = split === -1 ? text : text.slice(0, split)
  const body = split === -1 ? '' : text.slice(split + 2).trim()
  // The body's size as sent: a form upload comes as the list of its parts
  const sentLength = Number(headerValue(head, 'content-length'))
  const label = ['Body', contentType(head), sizeLabel(bodyBytes ?? (sentLength || body.length))]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="flex flex-col gap-2">
      <TextBlock className="break-all" text={head} />
      {body && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={isBodyOpen}
            onClick={() => setIsBodyOpen(!isBodyOpen)}
            className="flex items-center gap-1 self-start text-xs text-text-quaternary hover:text-text-primary"
          >
            <ChevronRightSvg
              aria-hidden="true"
              className={cn('size-3.5 transition duration-200', isBodyOpen && 'rotate-90')}
            />
            {label}
          </button>
          {isBodyOpen && (
            <pre className="whitespace-pre-wrap break-all text-xs bg-surface-base-primary p-2 rounded border max-h-96 overflow-auto">
              {shownBody(body, head)}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}

export default HttpExchange

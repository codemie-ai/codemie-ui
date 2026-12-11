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

import { FC } from 'react'

import {
  approvalHttpText,
  BODY_NOT_SEEN,
  gitPushChanges,
  isBodyNotSeen,
} from '@/utils/codeminionCards'

import HttpExchange from './HttpExchange'

/** A body up to this size is shown open; a larger one stays folded behind its type and size */
const OPEN_BODY_LIMIT = 2048

/** The whole body's size the gateway measured (`body_bytes`), when it sent one */
const bodyBytesOf = (request: unknown): number | undefined => {
  const bytes = (request as { body_bytes?: unknown } | null | undefined)?.body_bytes
  return typeof bytes === 'number' ? bytes : undefined
}

/**
 * A complete body the gateway measured but did not send (binary, or a push, or a deny before it
 * read the body): its type and exact size. A partial body has no size and says so on its own line.
 */
const unsentBodyLabel = (request: unknown): string | null => {
  const sent = (request ?? {}) as {
    body?: unknown
    body_binary?: unknown
    headers?: Record<string, unknown>
  }
  const bytes = bodyBytesOf(request)
  if (bytes === undefined || (typeof sent.body === 'string' && sent.body)) return null
  const type = Object.entries(sent.headers ?? {}).find(
    ([name]) => name.toLowerCase() === 'content-type'
  )?.[1]
  const size = `${sent.body_binary ? 'binary, ' : ''}${bytes} bytes`
  return ['Body', typeof type === 'string' ? type.split(';')[0].trim() : null, size]
    .filter(Boolean)
    .join(' · ')
}

interface ApprovalRequestProps {
  /** `git_push` or `http_write`, from the approval's metadata */
  kind?: string
  scope: unknown
  /** The gateway's copy of the request (headers, body), when it sends one */
  request?: unknown
  integrationName?: string
}

/** What a gateway approval card asks the user to allow, in readable form, never the raw scope */
const ApprovalRequest: FC<ApprovalRequestProps> = ({ kind, scope, request, integrationName }) => {
  const push = kind === 'http_write' ? null : gitPushChanges(scope)

  if (push) {
    return (
      <div className="flex flex-col gap-2 text-sm" data-testid="approval-git-push">
        <div>
          Repository: <span className="font-medium">{push.repo}</span>
        </div>
        {!!push.updates.length && (
          <table className="text-left">
            <thead className="text-text-quaternary text-xs">
              <tr>
                <th className="pr-4 font-medium">Branch</th>
                <th className="font-medium">New commit</th>
              </tr>
            </thead>
            <tbody>
              {push.updates.map((update) => (
                <tr key={update.ref}>
                  <td className="pr-4 break-all">{update.ref}</td>
                  <td>
                    <code title={update.sha}>{update.shortSha}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {push.deletes.map((ref) => (
          <div key={ref} role="alert" className="text-error">
            Deletes branch <span className="font-medium">{ref}</span>
          </div>
        ))}
      </div>
    )
  }

  const text = approvalHttpText(scope, request)
  const split = text.indexOf('\n\n')
  const bodyLength = split === -1 ? 0 : text.length - split - 2
  const unsentBody = unsentBodyLabel(request)
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="approval-http-write">
      {integrationName && (
        <div>
          Integration: <span className="font-medium">{integrationName}</span>
        </div>
      )}
      <HttpExchange
        text={text}
        defaultBodyOpen={bodyLength <= OPEN_BODY_LIMIT}
        bodyBytes={bodyBytesOf(request)}
      />
      {unsentBody && <div className="text-xs text-text-quaternary">{unsentBody}</div>}
      {/* No size here: the gateway did not send the body, so there is nothing to measure */}
      {isBodyNotSeen(request) && (
        <div className="text-xs text-text-quaternary">{BODY_NOT_SEEN}</div>
      )}
    </div>
  )
}

export default ApprovalRequest

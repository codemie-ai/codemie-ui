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

import { useEffect, useState } from 'react'

import { hostedApplicationsStore } from '@/store/hostedApplications'
import type { SharedWithUser } from '@/types/entity/sharing'
import { cn } from '@/utils/utils'

const REMINDER =
  "People with download access can download this version's full original upload, including files the live site does not serve."

type Loaded =
  | { state: 'loading' }
  | { state: 'refused' }
  | { state: 'loaded'; people: { id: string; name: string }[] }

/**
 * Reminds whoever makes a version live who can download its original upload. Never blocks the
 * action: while loading it shows nothing, and when the list is refused (the person may not see
 * who the application is shared with) it states the rule without names.
 */
const DownloadReminder = ({
  appId,
  textClassName = 'text-text-tertiary',
}: {
  appId: string
  textClassName?: string
}) => {
  const [result, setResult] = useState<Loaded>({ state: 'loading' })

  useEffect(() => {
    let current = true
    setResult({ state: 'loading' })
    hostedApplicationsStore.sharing
      .loadSharedWith(appId)
      .then((users: SharedWithUser[]) => {
        if (current)
          setResult({
            state: 'loaded',
            people: users.filter((user) => user.can_download).map(({ id, name }) => ({ id, name })),
          })
      })
      .catch(() => current && setResult({ state: 'refused' }))
    return () => {
      current = false
    }
  }, [appId])

  if (result.state === 'loading' || (result.state === 'loaded' && result.people.length === 0))
    return null

  return (
    <div className={cn('mt-3 flex flex-col gap-2 text-sm', textClassName)}>
      <p>{REMINDER}</p>
      {result.state === 'loaded' && (
        <>
          <p>The following users will have access to downloading:</p>
          <ul
            aria-label="Users with download access"
            className="pl-5 max-h-40 overflow-y-auto show-scroll"
          >
            {result.people.map(({ id, name }) => (
              <li key={id} className="list-disc break-words">
                {name}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

export default DownloadReminder

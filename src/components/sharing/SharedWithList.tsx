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
import UserAvatar from '@/components/Avatar/UserAvatar'
import Button from '@/components/Button/Button'
import Select from '@/components/form/Select/Select'
import { ButtonType } from '@/constants'
import { SharedWithUser } from '@/types/entity/sharing'

interface SharedWithListProps {
  users: SharedWithUser[]
  /** When set, rows render in the editable (popup) layout with a Remove button. */
  onRemove?: (userId: string) => void
  /** People with a request in flight; their controls are disabled. */
  busyIds?: ReadonlySet<string>
  viaLinkNote?: string
  /** When set, each person added by name gets a view-only / view-and-download select. */
  accessActions?: {
    allowDownload: (user: SharedWithUser) => void
    stopDownload: (user: SharedWithUser) => void
  }
}

const VIEW_ONLY = 'view'
const VIEW_AND_DOWNLOAD = 'download'
const ACCESS_OPTIONS = [
  { label: 'View only', value: VIEW_ONLY },
  { label: 'View and download', value: VIEW_AND_DOWNLOAD },
]

const ViaLinkBadge = () => <span className="text-xs text-text-quaternary shrink-0">via link</span>

const SharedWithList = ({
  users,
  onRemove,
  busyIds,
  viaLinkNote,
  accessActions,
}: SharedWithListProps) => {
  if (!onRemove) {
    return (
      <div className="flex flex-col gap-2">
        {users.map((user) => (
          <div key={user.id} className="flex items-center gap-2 p-2 -mx-2 rounded-lg w-full">
            <UserAvatar src={user.picture} name={user.name} size="sm" />
            <div className="flex flex-col flex-1 min-w-0">
              <p className="text-xs text-text-primary overflow-ellipsis overflow-hidden truncate">
                {user.name}
              </p>
              <p className="text-xs text-text-secondary overflow-ellipsis overflow-hidden truncate">
                {user.email}
              </p>
            </div>
            {user.grant_source === 'link' && <ViaLinkBadge />}
          </div>
        ))}
      </div>
    )
  }

  const hasLinkGrants = users.some((u) => u.grant_source === 'link')

  return (
    <div>
      <p className="text-xs text-text-quaternary mb-2">People With Access</p>
      <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto show-scroll pr-2 -mr-2">
        {users.map((user) => (
          <li key={user.id} className="flex items-center gap-3">
            <UserAvatar src={user.picture} name={user.name} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user.name}</p>
              <p className="text-xs text-text-secondary truncate">{user.email}</p>
            </div>
            {user.grant_source === 'link' && <ViaLinkBadge />}
            {accessActions && user.grant_source !== 'link' && (
              <Select
                className="w-44"
                ariaLabel={`Access for ${user.name}`}
                a11yCombobox
                options={ACCESS_OPTIONS}
                value={user.can_download ? VIEW_AND_DOWNLOAD : VIEW_ONLY}
                disabled={busyIds?.has(user.id)}
                onChangeValue={(value) => {
                  if (!value || value === (user.can_download ? VIEW_AND_DOWNLOAD : VIEW_ONLY))
                    return
                  if (value === VIEW_AND_DOWNLOAD) accessActions.allowDownload(user)
                  else accessActions.stopDownload(user)
                }}
              />
            )}
            <Button
              variant={ButtonType.BASE}
              onClick={() => onRemove(user.id)}
              disabled={busyIds?.has(user.id)}
              aria-label={`Remove ${user.name}`}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {hasLinkGrants && viaLinkNote && (
        <p className="text-xs text-text-quaternary mt-2">{viaLinkNote}</p>
      )}
    </div>
  )
}

export default SharedWithList

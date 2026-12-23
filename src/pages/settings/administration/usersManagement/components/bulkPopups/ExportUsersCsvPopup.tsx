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
import { FC, useEffect, useState } from 'react'

import { Checkbox } from '@/components/form/Checkbox'
import Input from '@/components/form/Input/Input'
import Popup from '@/components/Popup'
import { UsersManagementFilters } from '@/pages/settings/administration/usersManagement/constants'
import { describeFilters } from '@/pages/settings/administration/usersManagement/utils/describeFilters'
import { buildExportFileName } from '@/pages/settings/administration/usersManagement/utils/exportFileName'
import { userStore } from '@/store/user'
import { UserExportField, UserListItem } from '@/types/entity/user'

interface ExportUsersCsvPopupProps {
  selectedUsers: UserListItem[]
  filters: UsersManagementFilters
  isOpen: boolean
  onClose: () => void
}

const FIELD_OPTIONS: { value: UserExportField; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'email', label: 'Email' },
  { value: 'user_type', label: 'User Type' },
  { value: 'projects', label: 'Projects' },
]

const ALL_FIELDS = FIELD_OPTIONS.map((option) => option.value)
const GENERIC_ERROR = 'Failed to export users. Try again.'

const ExportUsersCsvPopup: FC<ExportUsersCsvPopupProps> = ({
  selectedUsers,
  filters,
  isOpen,
  onClose,
}) => {
  const [fileName, setFileName] = useState('')
  const [fields, setFields] = useState<UserExportField[]>(ALL_FIELDS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setFileName('')
    setFields(ALL_FIELDS)
    setError(null)
  }, [isOpen])

  const filterLines = describeFilters(filters)

  const toggleField = (field: UserExportField, checked: boolean) =>
    setFields(ALL_FIELDS.filter((f) => (f === field ? checked : fields.includes(f))))

  const handleSubmit = async () => {
    if (busy || fields.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await userStore.exportUsersCsv(
        selectedUsers.map((user) => user.id),
        fields,
        buildExportFileName(fileName)
      )
      onClose()
    } catch (e: any) {
      setError(e?.parsedError?.message || GENERIC_ERROR)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popup
      header="Export Selected as CSV"
      className="w-[500px]"
      submitText="Export"
      visible={isOpen}
      onHide={onClose}
      onSubmit={handleSubmit}
      submitDisabled={fields.length === 0}
      busy={busy}
      busyHint="Preparing the export..."
      withBorderBottom={false}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-primary">
          Export {selectedUsers.length} selected user(s) to a CSV file
        </p>

        <div className="text-sm text-text-quaternary">
          <p>Current filters</p>
          {filterLines.length === 0 ? (
            <p>No filters</p>
          ) : (
            <ul>
              {filterLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        <Input
          label="File name"
          placeholder="users-export"
          value={fileName}
          disabled={busy}
          onChange={(e) => setFileName(e.target.value)}
        />

        <div className="flex flex-col gap-2">
          {FIELD_OPTIONS.map(({ value, label }) => (
            <Checkbox
              key={value}
              label={label}
              checked={fields.includes(value)}
              disabled={busy}
              onChange={(checked) => toggleField(value, checked)}
            />
          ))}
        </div>

        {error && (
          <p role="alert" className="text-sm text-failed-secondary">
            {error}
          </p>
        )}
      </div>
    </Popup>
  )
}

export default ExportUsersCsvPopup

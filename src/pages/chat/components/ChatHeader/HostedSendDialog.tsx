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
import { Link } from 'react-router'

import Button from '@/components/Button'
import Input from '@/components/form/Input'
import Select from '@/components/form/Select'
import Textarea from '@/components/form/Textarea'
import Popup from '@/components/Popup'
import ProjectSelector from '@/components/ProjectSelector'
import { hostedRoutes } from '@/pages/applications/hosted/hostedRoutes'
import type { HostedApplication } from '@/types/entity/hostedApplication'
import type { HostedSendFailure } from '@/types/entity/hostedSend'

import FileChecklist from './FileChecklist'
import { useHostedSend } from './useHostedSend'

import type { SendTarget } from './workspaceTree'

interface HostedSendDialogProps {
  target: SendTarget
  conversationId: string
  onClose: () => void
}

interface ApplicationPickerProps {
  apps: HostedApplication[] | null
  error: string | null
  fieldError?: string
  value: string
  disabled: boolean
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  onChange: (value: string) => void
}

const ApplicationPicker: FC<ApplicationPickerProps> = ({
  apps,
  error,
  fieldError,
  value,
  disabled,
  hasMore,
  loadingMore,
  onLoadMore,
  onChange,
}) => {
  const alert = error && (
    <p role="alert" className="text-failed-secondary break-words">
      {error}
    </p>
  )
  if (!apps) return alert || <p className="text-sm text-text-quaternary">Loading...</p>
  if (apps.length === 0 && !hasMore) {
    return (
      <p className="text-sm text-text-quaternary">You do not manage any hosted applications yet.</p>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <Select
        id="hosted-send-app"
        label="Application"
        value={value}
        required
        disabled={disabled}
        error={fieldError}
        options={apps.map((app) => ({ label: app.name, value: app.id }))}
        onChangeValue={(next) => onChange(String(next ?? ''))}
      />
      {alert}
      {hasMore && (
        <Button
          variant="secondary"
          className="self-start"
          onClick={onLoadMore}
          disabled={disabled || loadingMore}
          isLoading={loadingMore}
          data-testid="hosted-send-load-more-apps"
        >
          Load more applications
        </Button>
      )}
    </div>
  )
}

interface SendFailureProps {
  failure: HostedSendFailure
  onClose: () => void
}

const SendFailure: FC<SendFailureProps> = ({ failure, onClose }) => (
  <div role="alert" className="text-failed-secondary break-words">
    <p>{failure.message}</p>
    {failure.createdAppId && (
      <p>
        The application was created.{' '}
        <Link
          className="underline"
          to={hostedRoutes.details(failure.createdAppId)}
          onClick={onClose}
        >
          Open it
        </Link>
      </p>
    )}
  </div>
)

const HostedSendDialog: FC<HostedSendDialogProps> = ({
  target: initialTarget,
  conversationId,
  onClose,
}) => {
  const hosted = useHostedSend(initialTarget, conversationId, onClose)
  const { target, mode, errors, busy } = hosted

  const widened = hosted.folderScope !== hosted.pageFolder
  let scopeLabel = 'Send the folder instead'
  if (widened) {
    scopeLabel = hosted.folderScope
      ? `Send the folder ${hosted.folderScope} instead`
      : 'Send the whole workspace instead'
  }
  const heading = target.kind === 'root' ? 'the workspace' : target.path

  return (
    <Popup
      visible
      header="Send to hosted applications"
      headerDescription={`Pack ${heading} into a hosted application.`}
      limitWidth
      fullScreenOnMobile
      busy={busy}
      onHide={onClose}
      dismissableMask={false}
      footerContent={
        <div className="flex justify-end gap-3">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={busy}
            data-testid="hosted-send-cancel"
          >
            Cancel
          </Button>
          <Button
            disabled={!hosted.canConfirm}
            isLoading={busy}
            onClick={hosted.send}
            data-testid="hosted-send-confirm"
          >
            Send
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4" data-testid="hosted-send-dialog">
        {hosted.isMultiFile && (
          <FileChecklist
            target={target}
            excluded={hosted.excluded}
            selectedCount={hosted.selectedPaths.length}
            packableCount={hosted.packableCount}
            disabled={busy}
            onToggle={hosted.toggle}
          />
        )}

        <Select
          id="hosted-send-mode"
          label="Send as"
          value={mode}
          disabled={busy}
          options={[
            { label: 'New application', value: 'new_app' },
            { label: 'New version', value: 'new_version' },
          ]}
          onChangeValue={(value) =>
            hosted.setMode(value === 'new_version' ? 'new_version' : 'new_app')
          }
        />

        {mode === 'new_app' ? (
          <>
            <Input
              id="hosted-send-name"
              label="Application name"
              maxLength={120}
              required
              value={hosted.effectiveName}
              disabled={busy}
              error={errors.name}
              onChange={(event) => {
                hosted.setName(event.target.value)
                hosted.clearError('name')
              }}
            />
            <Textarea
              id="hosted-send-description"
              label="Description"
              maxLength={2000}
              rows={4}
              required
              value={hosted.description}
              disabled={busy}
              hint="Help people understand what this application does."
              error={errors.description}
              onChange={(event) => {
                hosted.setDescription(event.target.value)
                hosted.clearError('description')
              }}
            />
            <ProjectSelector
              value={hosted.project}
              disabled={busy}
              selectDefault={false}
              fullWidth
              error={errors.project}
              onChange={(value) => {
                hosted.setProject(Array.isArray(value) ? value[0] ?? '' : value)
                hosted.clearError('project')
              }}
            />
          </>
        ) : (
          <ApplicationPicker
            apps={hosted.apps}
            error={hosted.appsError}
            fieldError={errors.appId}
            value={hosted.appId}
            disabled={busy}
            hasMore={hosted.hasMoreApps}
            loadingMore={hosted.appsLoading}
            onLoadMore={hosted.loadMoreApps}
            onChange={(value) => {
              hosted.setAppId(value)
              hosted.clearError('appId')
            }}
          />
        )}

        {target.kind === 'file' && hosted.references.length > 0 && (
          <output
            className="block rounded-lg border border-border-structural px-4 py-3 text-sm"
            data-testid="hosted-send-references-warning"
          >
            <p className="mb-2">
              This page references other workspace files that will not be sent:
            </p>
            <ul className="mb-2 list-disc pl-5">
              {hosted.references.map((path) => (
                <li key={path} className="break-all">
                  {path}
                </li>
              ))}
            </ul>
            {widened && (
              <p className="mb-2" data-testid="hosted-send-broader-scope">
                Some of these files are outside the page&apos;s folder, so{' '}
                {hosted.folderScope ? `the folder ${hosted.folderScope}` : 'the whole workspace'}{' '}
                will be offered instead.
              </p>
            )}
            <Button variant="secondary" onClick={hosted.sendFolderInstead} disabled={busy}>
              {scopeLabel}
            </Button>
          </output>
        )}

        {hosted.checkingReferences && (
          <p className="text-sm text-text-quaternary" data-testid="hosted-send-references-checking">
            Checking the page for files it depends on...
          </p>
        )}
        {hosted.referencesCheckFailed && (
          <p
            className="text-sm text-text-quaternary"
            data-testid="hosted-send-references-unchecked"
          >
            Could not check this page for files it depends on. Files stored next to it will not be
            sent.
          </p>
        )}

        {hosted.failure && <SendFailure failure={hosted.failure} onClose={onClose} />}
      </div>
    </Popup>
  )
}

export default HostedSendDialog

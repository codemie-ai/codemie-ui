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

import React from 'react'

import Button from '@/components/Button'
import { ButtonSize, ButtonType } from '@/constants'
import type { StopKind } from '@/utils/workflowStopPayload'

interface WorkflowResumeBannerProps {
  stopKind: StopKind
  signedIn: boolean
  onResume: () => void
  disabled?: boolean
}

const NOTES: Record<StopKind, string> = {
  user_token: 'This run is waiting for you to sign in.',
  mcp: 'This run is waiting for MCP sign-in.',
}

const SIGNED_IN_NOTE = 'Signed in. Resume the run.'

const WorkflowResumeBanner: React.FC<WorkflowResumeBannerProps> = ({
  stopKind,
  signedIn,
  onResume,
  disabled = false,
}) => (
  <div
    className="flex items-center justify-between gap-4 px-6 py-3 border-b border-border-structural bg-surface-base-secondary text-sm"
    data-testid="workflow-resume-banner"
  >
    <span>{signedIn ? SIGNED_IN_NOTE : NOTES[stopKind]}</span>
    <Button
      type={ButtonType.PRIMARY}
      size={ButtonSize.SMALL}
      onClick={onResume}
      disabled={disabled}
    >
      Resume
    </Button>
  </div>
)

export default WorkflowResumeBanner

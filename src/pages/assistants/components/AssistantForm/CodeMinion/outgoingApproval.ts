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

import { ToolCallPolicy } from '@/components/ToolCallPolicyDropdown/ToolCallPolicyDropdown'

export const OUTGOING_REQUESTS_LABEL = 'Outgoing requests:'
export const OUTGOING_APPROVAL_HEADING = 'Approval of outgoing requests'
export const OUTGOING_APPROVAL_LINE =
  'Which requests the agent makes to connected systems and public hosts run on their own and which wait for your approval.'

export const OUTGOING_APPROVAL_SUBTITLES: Record<ToolCallPolicy, string> = {
  [ToolCallPolicy.ASK_FOR_APPROVAL]: 'Every request waits for your approval.',
  [ToolCallPolicy.APPROVE_FOR_ME]:
    'Safe requests (reading) run on their own; changes wait for your approval.',
  [ToolCallPolicy.AUTO_APPROVE]: 'Requests run without confirmation.',
}

export const OUTGOING_APPROVAL_DETAILS_HEADLINE = 'APPROVAL OF OUTGOING REQUESTS'
export const OUTGOING_APPROVAL_DETAILS_PROPERTY = 'Outgoing requests'

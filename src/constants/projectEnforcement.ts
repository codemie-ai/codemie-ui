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

export const ENFORCE_HINT_ENABLED =
  "Disabled: members draw from the shared project budget, unless a member has an individual override, which is always enforced. Enabled: enforce each member's configured allocation limit."

export const ENFORCE_HINT_BUDGET_OFF =
  'Budget management is off. This stored setting stays in effect and cannot be changed here.'

export interface EnforceConfirmCopy {
  header: string
  /** First paragraph of the explanation. */
  message: string
  /** Second paragraph of the explanation. */
  details: string
  confirmText: string
}

export const ENFORCE_CONFIRM_OFF: EnforceConfirmCopy = {
  header: 'Turn off member spend limit enforcement?',
  message: 'Members will no longer be capped one by one and can draw on the full project budget.',
  details:
    'The project budget cap still applies, spend is still tracked per member, and members with their own fixed limit stay capped.',
  confirmText: 'Turn off enforcement',
}

export const ENFORCE_CONFIRM_ON: EnforceConfirmCopy = {
  header: 'Turn on member spend limit enforcement?',
  message:
    'Each member will be capped at their own limit: their share of the project budget, or their fixed limit if they have one.',
  details: 'Members who are already over their limit will be blocked right away.',
  confirmText: 'Turn on enforcement',
}

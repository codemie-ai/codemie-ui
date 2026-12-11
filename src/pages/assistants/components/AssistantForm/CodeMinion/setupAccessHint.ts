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

import {
  SETUP_HINT_HOSTS_ONLY,
  SETUP_HINT_INHERITED,
  SETUP_HINT_INTEGRATIONS_ONLY,
  SETUP_HINT_NO_ACCESS,
  SETUP_WRITES_DENIED,
} from './accessCopy'

/** Setup has its own access while it holds integrations or public hosts of its own. */
export const isSetupSeparate = (
  setupIntegrations: readonly string[] | null,
  hosts: readonly string[]
): boolean => setupIntegrations !== null || hosts.length > 0

const leadingSentence = (hasIntegrations: boolean, hasHosts: boolean): string => {
  if (hasIntegrations && hasHosts) return ''
  if (hasIntegrations) return SETUP_HINT_INTEGRATIONS_ONLY
  if (hasHosts) return SETUP_HINT_HOSTS_ONLY
  return SETUP_HINT_NO_ACCESS
}

/**
 * What setup can reach, by its integrations and public hosts; always ends with the write rule.
 * `null` integrations are inherited from the agent: the setup is not left without them.
 */
export const getSetupAccessHint = (
  integrations: readonly string[] | null,
  hosts: readonly string[]
): string =>
  [
    integrations === null
      ? SETUP_HINT_INHERITED
      : leadingSentence(integrations.length > 0, hosts.length > 0),
    SETUP_WRITES_DENIED,
  ]
    .filter(Boolean)
    .join(' ')

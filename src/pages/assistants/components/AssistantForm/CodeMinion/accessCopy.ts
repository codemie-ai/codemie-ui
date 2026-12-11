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

export const AGENT_ACCESS_TITLE = 'Agent access'
export const AGENT_ACCESS_DESCRIPTION =
  'Credentials, reachable public hosts and approval of outgoing requests for the agent.'

export const SETUP_ACCESS_TITLE = 'Setup access'
export const SETUP_ACCESS_DESCRIPTION =
  'Integrations and public hosts for preparing the workspace, and the setup script.'

export const SETUP_HINT_NO_ACCESS =
  'Setup has no network access: nothing will be cloned and no packages will install.'
export const SETUP_HINT_INTEGRATIONS_ONLY = 'Public packages may need a public host.'
export const SETUP_HINT_HOSTS_ONLY = 'Private repositories and packages need an integration.'
export const SETUP_HINT_INHERITED =
  "Setup keeps using the agent's integrations, read-only, until it gets integrations of its own."
export const SETUP_WRITES_DENIED = 'Writes are always denied during setup.'

export const SETUP_SWITCH_LABEL = 'Separate setup integrations'
export const SETUP_SWITCH_HINT =
  "By default setup uses the agent's integrations, read-only: the gateway refuses writes during " +
  "setup. Choose separate ones to keep the agent's tokens out of setup, or to give setup access " +
  'the agent does not have, such as a private package registry.'
export const SETUP_INTEGRATIONS_HINT =
  'Used only during setup, before the agent starts, and never passed to the agent. Prefer ' +
  'read-only tokens.'

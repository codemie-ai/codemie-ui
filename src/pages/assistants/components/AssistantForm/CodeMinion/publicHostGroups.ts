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

/** Most public host groups one phase can allow */
export const MAX_CODEMINION_PUBLIC_HOSTS = 20

export const PUBLIC_HOSTS_SETUP_MAX_MESSAGE = `At most ${MAX_CODEMINION_PUBLIC_HOSTS} public hosts are allowed for Setup`
export const PUBLIC_HOSTS_WORK_MAX_MESSAGE = `At most ${MAX_CODEMINION_PUBLIC_HOSTS} public hosts are allowed for Work`

export const CODEMINION_PUBLIC_HOSTS_ERROR =
  'The server refused a public host. Check the public hosts and save again.'

export const PUBLIC_HOSTS_EMPTY = 'No public hosts configured'
export const PUBLIC_HOSTS_UNAVAILABLE = 'No longer available'
export const PUBLIC_HOSTS_ERROR_LINE = 'The public hosts could not be loaded.'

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

import { USER_TYPE_EXTERNAL } from '@/constants'

/**
 * The one rule for whether hosted favorites exist for this user: the hosted applications flag is
 * on, the account is internal, and hosting is not known to be unavailable. Capabilities that have
 * not loaded yet count as available, so nothing flickers away while they load.
 */
export const isHostedFavoritesAvailable = (
  hostedFlagOn: boolean,
  userType: string | undefined,
  capabilities: { view?: boolean } | null | undefined
): boolean => hostedFlagOn && userType !== USER_TYPE_EXTERNAL && capabilities?.view !== false

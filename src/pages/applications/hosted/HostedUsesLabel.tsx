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

import { formatCompactCount } from '@/utils/helpers'

interface Props {
  /** Unique-user count; callers pass it only for a published app. `null` means "no count". */
  count: number | null | undefined
}

/** "N total use(s)" for the details header. Zero is a count; null shows nothing. */
const HostedUsesLabel = ({ count }: Props) => {
  if (count === null || count === undefined) return null
  return <span>{formatCompactCount(count) + (count !== 1 ? ' total uses' : ' total use')}</span>
}

export default HostedUsesLabel

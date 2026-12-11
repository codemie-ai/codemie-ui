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

interface UnavailableIntegrationProps {
  id: string
  message: string
}

/** A setting id that cannot be resolved, in the look of an unavailable MCP server row. */
const UnavailableIntegration: FC<UnavailableIntegrationProps> = ({ id, message }) => (
  <div className="flex flex-1 items-center gap-3 min-w-0 p-3 rounded-lg border bg-failed-secondary/10 border-border-error">
    <div className="flex-shrink-0 w-8 h-8 rounded border border-border-error bg-failed-secondary/10 flex items-center justify-center text-text-error text-xs font-bold">
      !
    </div>
    <div className="flex-1 min-w-0">
      <span className="font-ui-mono font-medium text-base text-text-error truncate block">
        {id}
      </span>
      <span className="font-ui-mono text-sm text-text-error">{message}</span>
    </div>
  </div>
)

export default UnavailableIntegration

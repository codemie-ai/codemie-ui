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
import { useState } from 'react'

import ExpandSvg from '@/assets/icons/expand.svg?react'
import AceEditor from '@/components/AceEditor/AceEditor'
import Button from '@/components/Button'
import ExpandedYamlFrame from '@/components/ExpandedYaml/ExpandedYamlFrame'
import ExpandedYamlShell from '@/components/ExpandedYaml/ExpandedYamlShell'

const LABEL = 'Setup script'

interface SetupScriptFieldProps {
  value: string
  onChange: (value: string) => void
  error?: string
}

/** The setup script as shell code: the editor the workflow YAML uses, expandable to a large view */
const SetupScriptField = ({ value, onChange, error }: SetupScriptFieldProps) => {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-text-tertiary">{LABEL}</span>
        <Button
          variant="secondary"
          className="!px-2"
          aria-label="Expand"
          data-tooltip-id="react-tooltip"
          data-tooltip-content="Expand"
          onClick={() => setExpanded(true)}
        >
          <ExpandSvg /> Expand
        </Button>
      </div>
      <div className="h-48 rounded-lg overflow-hidden border border-border-structural">
        <AceEditor
          name="codeminion_setup_script"
          value={value}
          onChange={onChange}
          lang="sh"
          placeholder="npm ci"
        />
      </div>
      <span className="text-xs text-text-quaternary">
        Runs once after the clone, before the agent starts.
      </span>
      {error && <span className="text-xs text-text-error">{error}</span>}

      <ExpandedYamlShell visible={expanded} onCollapse={() => setExpanded(false)} label={LABEL}>
        <ExpandedYamlFrame title="sh">
          <AceEditor
            name="codeminion_setup_script_expanded"
            value={value}
            onChange={onChange}
            lang="sh"
          />
        </ExpandedYamlFrame>
      </ExpandedYamlShell>
    </div>
  )
}

export default SetupScriptField

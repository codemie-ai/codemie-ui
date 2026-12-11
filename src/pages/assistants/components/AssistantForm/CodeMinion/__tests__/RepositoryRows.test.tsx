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

import { cleanup, render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { afterEach, describe, expect, it } from 'vitest'

import { toCodeminionFormValue } from '@/store/utils/assistants'

import RepositoryRows from '../RepositoryRows'

import type { CodeMinionSectionValues } from '../CodeMinionSection'

const Harness = ({ count }: { count: number }) => {
  const { control } = useForm<CodeMinionSectionValues>({
    defaultValues: {
      codeminion: {
        ...toCodeminionFormValue(),
        repositories: Array.from({ length: count }, (_, i) => ({ url: `https://g/r${i}.git` })),
      },
      tool_call_policy: 'ask_for_approval',
    },
  })
  return <RepositoryRows control={control} />
}

describe('RepositoryRows', () => {
  afterEach(cleanup)

  it('renders no header with zero repositories', () => {
    render(<Harness count={0} />)
    expect(screen.queryByText('Repository URL')).toBeNull()
    expect(screen.queryByText('Branch')).toBeNull()
    expect(screen.queryByText('Name')).toBeNull()
  })

  it('renders exactly one header with several rows, as plain text, not labels', () => {
    render(<Harness count={3} />)
    for (const text of ['Repository URL', 'Branch', 'Name']) {
      const cells = screen.getAllByText(text)
      expect(cells).toHaveLength(1)
      expect(cells[0].tagName).not.toBe('LABEL')
    }
  })

  it('names the inputs by aria-label and keeps the placeholders', () => {
    render(<Harness count={2} />)
    expect(screen.getByLabelText('Repository 1 URL')).toHaveAttribute(
      'placeholder',
      'https://gitlab.example.com/group/app.git'
    )
    expect(screen.getByLabelText('Repository 1 branch')).toHaveAttribute(
      'placeholder',
      'Default branch'
    )
    expect(screen.getByLabelText('Repository 2 name')).toHaveAttribute('placeholder', 'Folder name')
  })

  it('gives the Remove button no top margin', () => {
    render(<Harness count={1} />)
    expect(screen.getByRole('button', { name: 'Remove repository 1' }).className).not.toContain(
      'mt-6'
    )
  })
})

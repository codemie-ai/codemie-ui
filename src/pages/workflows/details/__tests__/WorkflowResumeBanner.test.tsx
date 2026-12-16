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

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import WorkflowResumeBanner from '../WorkflowResumeBanner'

describe('WorkflowResumeBanner', () => {
  it('shows the token note and calls onResume', () => {
    const onResume = vi.fn()
    render(<WorkflowResumeBanner stopKind="user_token" signedIn={false} onResume={onResume} />)

    expect(screen.getByText(/waiting for you to sign in/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /resume/i }))
    expect(onResume).toHaveBeenCalledOnce()
  })

  it('shows the MCP note', () => {
    render(<WorkflowResumeBanner stopKind="mcp" signedIn={false} onResume={vi.fn()} />)
    expect(screen.getByText(/waiting for MCP sign-in/i)).toBeInTheDocument()
  })

  it('flips to the signed-in text and keeps Resume enabled', () => {
    render(<WorkflowResumeBanner stopKind="mcp" signedIn onResume={vi.fn()} />)

    expect(screen.getByText('Signed in. Resume the run.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /resume/i })).toBeEnabled()
  })

  it('disables Resume while a resume runs', () => {
    render(<WorkflowResumeBanner stopKind="mcp" signedIn={false} onResume={vi.fn()} disabled />)
    expect(screen.getByRole('button', { name: /resume/i })).toBeDisabled()
  })
})

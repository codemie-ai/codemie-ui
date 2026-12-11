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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import ApprovalRequest from '../ApprovalRequest'

const httpScope = {
  binding_kind: 'http_write',
  method: 'POST',
  url: 'https://jira.example.com/rest/api/2/issue',
}

describe('ApprovalRequest', () => {
  it('shows a git push as its repository and a branch → new commit table, the full SHA on hover', () => {
    render(
      <ApprovalRequest
        kind="git_push"
        scope={{ repo: 'grp/app', refs: { 'refs/heads/fix-build': 'abc1234def5678' } }}
      />
    )

    expect(screen.getByText('grp/app')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Branch' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'fix-build' })).toBeInTheDocument()
    expect(screen.getByText('abc1234')).toHaveAttribute('title', 'abc1234def5678')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('calls out each deleted branch as a warning', () => {
    render(
      <ApprovalRequest
        kind="git_push"
        scope={{ repo: 'grp/app', refs: {}, deletes: ['refs/heads/old'] }}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Deletes branch old')
    expect(screen.getByRole('alert')).toHaveClass('text-error')
  })

  it('shows an http write as its request line and integration, with a small JSON body open', () => {
    render(
      <ApprovalRequest
        kind="http_write"
        scope={httpScope}
        integrationName="Team Jira"
        request={{
          headers: { 'Content-Type': 'application/json' },
          body: '{"fields":{"summary":"Fix"}}',
        }}
      />
    )

    expect(screen.getByText('Team Jira')).toBeInTheDocument()
    expect(
      screen.getByText(/POST https:\/\/jira\.example\.com\/rest\/api\/2\/issue/)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Body · application\/json/ })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByText(/"summary": "Fix"/)).toBeInTheDocument()
  })

  it('folds a large body behind its type and size and marks one the gateway cut off', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(5000) })
    render(
      <ApprovalRequest
        kind="http_write"
        scope={httpScope}
        request={{ body, body_truncated: true }}
      />
    )

    const toggle = screen.getByRole('button', { name: /Body/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(screen.getByText(/cut off by the gateway/)).toBeInTheDocument()
  })

  it('says the body is not shown, with no size, when the gateway saw only part of it', () => {
    render(
      <ApprovalRequest
        kind="http_write"
        scope={httpScope}
        request={{ headers: { 'content-type': 'application/json' }, body_truncated: true }}
      />
    )

    expect(screen.getByText('Body not shown: the gateway saw only part of it')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Body/ })).not.toBeInTheDocument()
  })

  it('shows a binary body as its type and exact size, with nothing to open', () => {
    render(
      <ApprovalRequest
        kind="http_write"
        scope={{ method: 'POST', url: 'https://git.example.com/grp/app.git/git-receive-pack' }}
        request={{
          headers: { 'content-type': 'application/x-git-receive-pack-request' },
          body_binary: true,
          body_bytes: 2048,
        }}
      />
    )

    expect(
      screen.getByText('Body · application/x-git-receive-pack-request · binary, 2048 bytes')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Body/ })).not.toBeInTheDocument()
  })

  it('shows the size of a body the gateway did not send', () => {
    render(
      <ApprovalRequest
        kind="http_write"
        scope={httpScope}
        request={{ headers: { 'content-type': 'application/json' }, body_bytes: 15 }}
      />
    )

    expect(screen.getByText('Body · application/json · 15 bytes')).toBeInTheDocument()
  })

  it('labels a text body with the size of the whole body as sent', () => {
    render(
      <ApprovalRequest
        kind="http_write"
        scope={httpScope}
        request={{
          headers: { 'content-type': 'application/json' },
          body: '{"a":"é"}',
          body_bytes: 12,
        }}
      />
    )

    expect(
      screen.getByRole('button', { name: 'Body · application/json · 12 B' })
    ).toBeInTheDocument()
  })

  it('says only that the body is not shown for a partial binary push', () => {
    render(
      <ApprovalRequest
        kind="http_write"
        scope={httpScope}
        request={{ body_binary: true, body_truncated: true }}
      />
    )

    expect(screen.getByText('Body not shown: the gateway saw only part of it')).toBeInTheDocument()
    expect(screen.queryByText(/binary/)).not.toBeInTheDocument()
  })

  it('never shows the raw scope as JSON', () => {
    const { container } = render(<ApprovalRequest kind="http_write" scope={httpScope} />)

    expect(container.textContent).not.toContain('binding_kind')
    expect(screen.queryByRole('button', { name: /Body/ })).not.toBeInTheDocument()
  })
})

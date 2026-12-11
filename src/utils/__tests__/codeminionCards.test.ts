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

import { describe, expect, it } from 'vitest'

import { A2UI_PROTOCOL_VERSION } from '@/a2ui/config'
import {
  approvalHttpText,
  displayUrl,
  gatewayRecordRequest,
  gitPushChanges,
  buildCodeMinionAnswer,
  findQuestionHeaders,
  formatApprovalScope,
} from '@/utils/codeminionCards'

describe('buildCodeMinionAnswer', () => {
  it('gives the picks of a single question, comma-separated', () => {
    expect(buildCodeMinionAnswer(['Repo'], { answers: [['A', 'B']] })).toBe('A, B')
  })

  it('gives one "Header: answer" line per question when there are several', () => {
    expect(buildCodeMinionAnswer(['Repo', 'Branch'], { answers: [['A'], 'main'] })).toBe(
      'Repo: A\nBranch: main'
    )
  })

  it('gives an empty text when the data model holds no answers', () => {
    expect(buildCodeMinionAnswer(['Repo'], null)).toBe('')
  })
})

describe('findQuestionHeaders', () => {
  it('reads each question label of the surface by its answer index', () => {
    const version = A2UI_PROTOCOL_VERSION
    const envelopes = [
      { version, createSurface: { surfaceId: 'q-1', catalogId: 'c' } },
      {
        version,
        updateComponents: {
          surfaceId: 'q-1',
          components: [
            { id: 'q1', component: 'TextField', label: 'Branch', value: { path: '/answers/1' } },
            { id: 'q0', component: 'ChoicePicker', label: 'Repo', value: { path: '/answers/0' } },
          ],
        },
      },
      {
        version,
        updateComponents: {
          surfaceId: 'other',
          components: [{ id: 'x', label: 'Other', value: { path: '/answers/0' } }],
        },
      },
    ]
    expect(findQuestionHeaders(envelopes, 'q-1')).toEqual(['Repo', 'Branch'])
  })

  it('ignores an answer index past any real card, so a huge one allocates nothing', () => {
    const envelopes = [
      {
        version: A2UI_PROTOCOL_VERSION,
        updateComponents: {
          surfaceId: 'q-1',
          components: [
            { id: 'q0', label: 'Repo', value: { path: '/answers/0' } },
            { id: 'qx', label: 'Huge', value: { path: '/answers/999999999' } },
          ],
        },
      },
    ]
    expect(findQuestionHeaders(envelopes, 'q-1')).toEqual(['Repo'])
  })
})

describe('formatApprovalScope', () => {
  it('names the repository, the branch and a short SHA of a git push', () => {
    const text = formatApprovalScope({ repo: 'grp/app', refs: { 'refs/heads/x': 'abcdef1234' } })
    expect(text).toContain('grp/app')
    expect(text).toContain('Branch: x')
    expect(text).toContain('abcdef1')
    expect(text).not.toContain('abcdef12')
    expect(text).not.toContain('refs/heads')
  })

  it('names the method and the URL of an http write', () => {
    const text = formatApprovalScope({
      binding_kind: 'http_write',
      method: 'POST',
      url: 'https://jira.example.com/rest/api/2/issue',
    })
    expect(text).toContain('POST')
    expect(text).toContain('https://jira.example.com/rest/api/2/issue')
  })

  it('shows an http write URL as the gateway does: no userinfo, query names only', () => {
    const text = formatApprovalScope({
      binding_kind: 'http_write',
      method: 'POST',
      url: 'https://user:pw@jira.example.com/rest?a=***&b=2',
    })
    expect(text).toContain('URL: https://jira.example.com/rest?a&b')
    expect(text).not.toContain('pw')
  })

  it('gives null for a scope it cannot read', () => {
    expect(formatApprovalScope(null)).toBeNull()
    expect(formatApprovalScope('not a scope')).toBeNull()
  })
})

describe('approvalHttpText', () => {
  const scope = {
    binding_kind: 'http_write',
    method: 'POST',
    url: 'https://jira.example.com/rest/api/2/issue',
  }

  it('is the request line alone when the gateway sent no request', () => {
    expect(approvalHttpText(scope, null)).toBe('POST https://jira.example.com/rest/api/2/issue')
  })

  it('adds the headers and a pretty-printed JSON body after a blank line', () => {
    const text = approvalHttpText(scope, {
      headers: { 'Content-Type': 'application/json' },
      body: '{"fields":{"summary":"Fix the build"}}',
    })

    expect(text).toBe(
      [
        'POST https://jira.example.com/rest/api/2/issue',
        'Content-Type: application/json',
        '',
        '{\n  "fields": {\n    "summary": "Fix the build"\n  }\n}',
      ].join('\n')
    )
  })

  it('keeps a body that is not JSON as it is and marks one the gateway cut off', () => {
    const text = approvalHttpText(scope, { body: 'name=value', body_truncated: true })

    expect(text).toBe(
      'POST https://jira.example.com/rest/api/2/issue\n\nname=value\n… (cut off by the gateway)'
    )
  })

  it('is the head alone when the gateway saw only part of the body and sent none', () => {
    const text = approvalHttpText(scope, {
      headers: { 'content-type': 'application/json' },
      body_truncated: true,
    })

    expect(text).toBe(
      'POST https://jira.example.com/rest/api/2/issue\ncontent-type: application/json'
    )
  })

  it('takes the method and URL from the request when the scope has none', () => {
    expect(approvalHttpText({}, { method: 'PUT', url: 'https://x/y' })).toBe('PUT https://x/y')
  })
})

describe('gitPushChanges', () => {
  it('lists each branch with its new commit and the deleted branches apart', () => {
    expect(
      gitPushChanges({
        repo: 'grp/app',
        refs: { 'refs/heads/fix-build': 'abc1234def5678', 'refs/tags/v1': 'fff0000' },
        deletes: ['refs/heads/old'],
      })
    ).toEqual({
      repo: 'grp/app',
      updates: [
        { ref: 'fix-build', sha: 'abc1234def5678', shortSha: 'abc1234' },
        { ref: 'refs/tags/v1', sha: 'fff0000', shortSha: 'fff0000' },
      ],
      deletes: ['old'],
    })
  })

  it('is null for a scope that is not a git push', () => {
    expect(gitPushChanges({ method: 'POST', url: 'https://x' })).toBeNull()
    expect(gitPushChanges('nope')).toBeNull()
  })
})

describe('displayUrl', () => {
  it('drops userinfo and query values, keeping the names, as the gateway preview does', () => {
    expect(
      displayUrl('https://bot:s3cret@git.example.com/a/b.git/info/refs?service=git-upload-pack&x')
    ).toBe('https://git.example.com/a/b.git/info/refs?service&x')
  })

  it('drops all of a userinfo whose password holds an @', () => {
    expect(displayUrl('https://u:p@ss@host.example/path?q=1')).toBe('https://host.example/path?q')
  })

  it('leaves a URL with neither as it is', () => {
    expect(displayUrl('http://gitlab.local/api/v4/projects/a%2Fb/issues')).toBe(
      'http://gitlab.local/api/v4/projects/a%2Fb/issues'
    )
  })
})

describe('gatewayRecordRequest', () => {
  it('reads the request line and reason from the record message', () => {
    expect(
      gatewayRecordRequest({
        message: '`POST http://h/a.git/git-receive-pack — approval_required`',
      })
    ).toEqual({
      method: 'POST',
      url: 'http://h/a.git/git-receive-pack',
      reason: 'approval_required',
    })
    expect(gatewayRecordRequest({ message: '`GET http://h/x?service=y`' })).toEqual({
      method: 'GET',
      url: 'http://h/x?service=y',
    })
  })

  it('prefers the request the gateway sends in metadata', () => {
    expect(
      gatewayRecordRequest({
        message: '`GET http://h/x`',
        metadata: { request: { method: 'PUT', url: 'http://h/y' } },
      })
    ).toEqual({ method: 'PUT', url: 'http://h/y' })
  })

  it('is null for a message that is not a request line', () => {
    expect(gatewayRecordRequest({ message: 'push allowed' })).toBeNull()
  })
})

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
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { INDEX_TYPES, SHAREPOINT_AUTH_TYPES } from '@/constants/dataSources'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { dataSourceStore } from '@/store/dataSources'
import { userStore } from '@/store/user'
import { dataSourceNameId } from '@/utils/ariaIds'

import DataSourceActions from '../DataSourceActions'

vi.mock('@/assets/icons/navigation-more.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/delete.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/edit.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/info.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/copy.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/assets/icons/copy-link.svg?react', () => ({ default: () => <span /> }))
vi.mock('@/components/ConfirmationModal', () => ({ default: () => null }))
const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('@/hooks/useVueRouter', () => ({ useVueRouter: () => ({ push: pushMock }) }))
vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: vi.fn().mockReturnValue([true, true]),
}))
vi.mock('valtio', async (orig) => {
  const actual = await orig<typeof import('valtio')>()
  return {
    ...actual,
    useSnapshot: (store: any) => store,
  }
})
vi.mock('@/store/dataSources', () => ({ dataSourceStore: { updateKBIndex: vi.fn() } }))
vi.mock('@/store/user', () => ({ userStore: { user: { isAdmin: false } } }))
vi.mock('@/utils/utils', async (orig) => ({ ...(await orig<object>()), copyToClipboard: vi.fn() }))
vi.mock('../DataSourceDeleteModal', () => ({ default: () => null }))
vi.mock('../SharePointReindexAuthPopup', () => ({
  default: ({ onSuccess }: { onSuccess: (token: string) => void }) => (
    <button onClick={() => onSuccess('token-123')}>SP Reauth Success</button>
  ),
}))

const makeItem = (overrides: Record<string, unknown> = {}) => ({
  id: 'ds-1',
  repo_name: 'my-repo',
  full_name: 'org/my-repo',
  index_type: 'git',
  status: 'indexed',
  ...overrides,
})

describe('DataSourceActions accessibility (contextId pattern)', () => {
  it('More Options button references the datasource name element via aria-labelledby', () => {
    render(
      <div>
        <span id={dataSourceNameId('ds-1')}>my-repo</span>
        <DataSourceActions item={makeItem() as any} />
      </div>
    )
    const btn = screen.getByRole('button', { name: 'More options my-repo' })
    expect(btn).toBeInTheDocument()
    expect(btn).not.toHaveAttribute('aria-label')
    const parts = btn.getAttribute('aria-labelledby')!.split(/\s+/)
    expect(document.getElementById(parts[1])).toHaveTextContent('my-repo')
  })
})

describe('DataSourceActions clone menu item', () => {
  const openMenu = async () => {
    await userEvent.setup().click(screen.getByRole('button', { name: /More options/ }))
  }

  beforeEach(() => {
    pushMock.mockClear()
    userStore.user = { isAdmin: false, applications: ['proj-a'] }
  })

  it('shows Clone and navigates to the clone path with the source id', async () => {
    render(<DataSourceActions item={makeItem() as any} />)
    await openMenu()

    await userEvent.setup().click(await screen.findByText('Clone'))
    expect(pushMock).toHaveBeenCalledWith('/data-sources/ds-1/clone')
  })

  it('hides Clone for Bedrock sources', async () => {
    render(<DataSourceActions item={makeItem({ index_type: 'bedrock_kb' }) as any} />)
    await openMenu()

    await screen.findByText('Copy ID')
    expect(screen.queryByText('Clone')).not.toBeInTheDocument()
  })

  it('hides Clone when the user has no creatable project', async () => {
    userStore.user = { isAdmin: false, applications: [] }
    render(<DataSourceActions item={makeItem() as any} />)
    await openMenu()

    await screen.findByText('Copy ID')
    expect(screen.queryByText('Clone')).not.toBeInTheDocument()
  })
})

describe('DataSourceActions SharePoint reauth fallback', () => {
  beforeEach(() => {
    vi.mocked(dataSourceStore.updateKBIndex).mockClear()
  })

  it('writes back INTEGRATION when sharepoint.auth_type is missing and PKCE is unavailable', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([false, true])
    render(<DataSourceActions item={makeItem({ sharepoint: {} }) as any} />)

    fireEvent.click(screen.getByText('SP Reauth Success'))

    expect(dataSourceStore.updateKBIndex).toHaveBeenCalledWith(
      INDEX_TYPES.SHAREPOINT,
      expect.objectContaining({ auth_type: SHAREPOINT_AUTH_TYPES.INTEGRATION }),
      true
    )
  })

  it('writes back OAUTH_CODEMIE when sharepoint.auth_type is missing and PKCE is available', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([true, true])
    render(<DataSourceActions item={makeItem({ sharepoint: {} }) as any} />)

    fireEvent.click(screen.getByText('SP Reauth Success'))

    expect(dataSourceStore.updateKBIndex).toHaveBeenCalledWith(
      INDEX_TYPES.SHAREPOINT,
      expect.objectContaining({ auth_type: SHAREPOINT_AUTH_TYPES.OAUTH_CODEMIE }),
      true
    )
  })

  it('writes back INTEGRATION when sharepoint.auth_type is missing and the flag is enabled but not yet loaded', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([true, false])
    render(<DataSourceActions item={makeItem({ sharepoint: {} }) as any} />)

    fireEvent.click(screen.getByText('SP Reauth Success'))

    expect(dataSourceStore.updateKBIndex).toHaveBeenCalledWith(
      INDEX_TYPES.SHAREPOINT,
      expect.objectContaining({ auth_type: SHAREPOINT_AUTH_TYPES.INTEGRATION }),
      true
    )
  })
})

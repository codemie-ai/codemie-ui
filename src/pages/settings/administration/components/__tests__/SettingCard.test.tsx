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

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SettingDeclaration } from '@/types/entity/customerConfiguration'

import SettingCard from '../SettingCard'

const declaration = (
  value: Record<string, string>,
  overrides: Partial<SettingDeclaration> = {}
): SettingDeclaration => ({
  component_id: 'chatDisclaimer',
  label: 'Chat disclaimer',
  description: null,
  overridden: false,
  value,
  fields: [
    {
      name: 'text',
      type: 'textarea',
      label: 'Disclaimer text',
      description: null,
      required: false,
      max_length: 1000,
      pattern: null,
      pattern_message: null,
      markup: 'markdown',
    },
  ],
  ...overrides,
})

describe('SettingCard', () => {
  afterEach(cleanup)

  it('keeps the admin edit when an unrelated refetch hands back an equal value', () => {
    const { rerender } = render(
      <SettingCard setting={declaration({ text: 'stored' })} onSave={vi.fn()} onReset={vi.fn()} />
    )

    const textarea = screen.getByLabelText('Disclaimer text')
    fireEvent.change(textarea, { target: { value: 'my unsaved edit' } })

    // saving another card refetches the list, producing a new object with identical content
    rerender(
      <SettingCard setting={declaration({ text: 'stored' })} onSave={vi.fn()} onReset={vi.fn()} />
    )

    expect(screen.getByLabelText('Disclaimer text')).toHaveValue('my unsaved edit')
  })

  it('adopts the stored value when it actually changed', () => {
    const { rerender } = render(
      <SettingCard setting={declaration({ text: 'stored' })} onSave={vi.fn()} onReset={vi.fn()} />
    )

    fireEvent.change(screen.getByLabelText('Disclaimer text'), {
      target: { value: 'my unsaved edit' },
    })
    rerender(
      <SettingCard
        setting={declaration({ text: 'saved by someone else' })}
        onSave={vi.fn()}
        onReset={vi.fn()}
      />
    )

    expect(screen.getByLabelText('Disclaimer text')).toHaveValue('saved by someone else')
  })

  it('shows the admin their own saved value after a save', () => {
    const { rerender } = render(
      <SettingCard setting={declaration({ text: 'stored' })} onSave={vi.fn()} onReset={vi.fn()} />
    )

    fireEvent.change(screen.getByLabelText('Disclaimer text'), { target: { value: 'newly typed' } })
    // the save round-trips and the refetch returns exactly what was typed
    rerender(
      <SettingCard
        setting={declaration({ text: 'newly typed' })}
        onSave={vi.fn()}
        onReset={vi.fn()}
      />
    )

    expect(screen.getByLabelText('Disclaimer text')).toHaveValue('newly typed')
  })

  describe('link and plain-text rendering', () => {
    it('renders a valid internal link via react-router Link with plain-text label', () => {
      render(
        <MemoryRouter>
          <SettingCard
            setting={declaration(
              { text: '' },
              {
                label: 'CodeMinions',
                description: 'Enable CodeMinions for the platform',
                link: {
                  label: 'Configure CodeMinions',
                  path: '/settings/administration/codeminions',
                },
              }
            )}
            onSave={vi.fn()}
            onReset={vi.fn()}
          />
        </MemoryRouter>
      )

      const link = screen.getByRole('link', { name: 'Configure CodeMinions' })
      expect(link).toHaveAttribute('href', '/settings/administration/codeminions')
    })

    it('renders label, description, and link label as plain text without HTML injection', () => {
      const { container } = render(
        <MemoryRouter>
          <SettingCard
            setting={declaration(
              { text: '' },
              {
                label: '<b>Bold Label</b>',
                description: '<img src=x onerror=alert(1)>Plain description',
                link: {
                  label: '<script>alert(1)</script>Open settings',
                  path: '/settings/administration/codeminions',
                },
              }
            )}
            onSave={vi.fn()}
            onReset={vi.fn()}
          />
        </MemoryRouter>
      )

      expect(screen.getByText('<b>Bold Label</b>')).toBeInTheDocument()
      expect(screen.getByText('<img src=x onerror=alert(1)>Plain description')).toBeInTheDocument()
      const link = screen.getByRole('link', { name: '<script>alert(1)</script>Open settings' })
      expect(link).toHaveAttribute('href', '/settings/administration/codeminions')
      expect(container.querySelector('b')).toBeNull()
      expect(container.querySelector('img')).toBeNull()
      expect(container.querySelector('script')).toBeNull()
    })

    it('renders no link when link is null or omitted', () => {
      const { rerender } = render(
        <MemoryRouter>
          <SettingCard
            setting={declaration({ text: '' }, { link: null })}
            onSave={vi.fn()}
            onReset={vi.fn()}
          />
        </MemoryRouter>
      )

      expect(screen.queryByRole('link')).not.toBeInTheDocument()

      rerender(
        <MemoryRouter>
          <SettingCard setting={declaration({ text: '' })} onSave={vi.fn()} onReset={vi.fn()} />
        </MemoryRouter>
      )

      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })

    it.each([
      '//evil.com',
      String.raw`/\evil.com`,
      'javascript:alert(1)',
      'https://evil.com',
      '/ok\u0000',
      '/ok\nnext',
      '/ok\u001fctrl',
      '/ok\u007fdel',
      'relative/path',
    ])('omits unsafe CWE-601 path %j', (unsafePath) => {
      render(
        <MemoryRouter>
          <SettingCard
            setting={declaration(
              { text: '' },
              {
                link: {
                  label: 'Suspicious link',
                  path: unsafePath,
                },
              }
            )}
            onSave={vi.fn()}
            onReset={vi.fn()}
          />
        </MemoryRouter>
      )

      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })
  })
})

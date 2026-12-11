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
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PublicHostGroup } from '@/types/entity/codeminion'

import {
  PUBLIC_HOSTS_EMPTY,
  PUBLIC_HOSTS_ERROR_LINE,
  PUBLIC_HOSTS_UNAVAILABLE,
} from '../publicHostGroups'
import PublicHostGroupsPicker, { splitPhaseValue } from '../PublicHostGroupsPicker'

import type { CodeMinionSectionValues } from '../CodeMinionSection'

// The real select is a PrimeReact overlay; the stand-in exposes the value and options it gets.
vi.mock('@/components/form/MultiSelect', () => ({
  default: ({
    label,
    value,
    options,
    max,
    onChange,
  }: {
    label: string
    value: string[]
    options: { label: string; value: string; hint: string }[]
    max: number
    onChange: (e: { value: string[] }) => void
  }) => (
    <div data-testid={`select-${label}`} data-max={max}>
      <span data-testid={`value-${label}`}>{value.join(',')}</span>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange({ value: [...value, o.value] })}
        >
          {`${label}: ${o.label} (${o.hint})`}
        </button>
      ))}
    </div>
  ),
}))

const groups: PublicHostGroup[] = [
  { id: 'npm', label: 'npm', hosts: ['registry.npmjs.org', 'yarnpkg.com'], available: true },
  { id: 'pypi', label: 'PyPI', hosts: ['pypi.org'], available: true },
  { id: 'old', label: 'Old', hosts: ['old.example.com'], available: false },
]

const baseState = () => ({ groups, loading: false, error: false })
let state = baseState()

let latest: CodeMinionSectionValues

const Harness = ({ setup = [], work = [] }: { setup?: string[]; work?: string[] }) => {
  const { control, watch } = useForm<CodeMinionSectionValues>({
    defaultValues: { codeminion: { public_hosts: { setup, work } } } as never,
  })
  latest = watch()
  return (
    <>
      <PublicHostGroupsPicker control={control} phase="setup" {...state} />
      <PublicHostGroupsPicker control={control} phase="work" {...state} />
    </>
  )
}

describe('splitPhaseValue', () => {
  it('splits ids into available groups and orphans', () => {
    expect(splitPhaseValue(['npm', 'old', 'gone'], groups)).toEqual({
      selected: ['npm'],
      orphans: ['old', 'gone'],
    })
  })
})

describe('PublicHostGroupsPicker', () => {
  beforeEach(() => {
    state = baseState()
  })
  afterEach(cleanup)

  it('lists group labels with hosts as hint for Setup and Work', () => {
    render(<Harness />)

    for (const phase of ['Setup public hosts (no credentials)', 'Public hosts (no credentials)']) {
      expect(
        screen.getByRole('button', {
          name: `${phase}: npm (registry.npmjs.org, yarnpkg.com)`,
        })
      ).toBeInTheDocument()
      expect(screen.getByTestId(`select-${phase}`)).toHaveAttribute('data-max', '20')
    }
    // an unavailable group is not offered
    expect(screen.queryByRole('button', { name: /Old/ })).not.toBeInTheDocument()
  })

  it('selecting a group updates the phase value', async () => {
    render(<Harness />)

    await userEvent.click(
      screen.getByRole('button', { name: /^Public hosts \(no credentials\): PyPI/ })
    )

    expect(latest.codeminion.public_hosts).toEqual({ setup: [], work: ['pypi'] })
  })

  it('shows a stored id neutrally before the load', () => {
    state = { ...baseState(), groups: [], loading: true }
    render(<Harness setup={['npm']} />)

    expect(screen.getByText('npm')).toBeInTheDocument()
    expect(screen.queryByText(PUBLIC_HOSTS_UNAVAILABLE)).not.toBeInTheDocument()
    expect(
      screen.queryByTestId('select-Setup public hosts (no credentials)')
    ).not.toBeInTheDocument()
  })

  it('shows an unavailable group as a removable entry', () => {
    render(<Harness setup={['old']} />)

    expect(screen.getByText(PUBLIC_HOSTS_UNAVAILABLE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove old' })).toBeInTheDocument()
  })

  it('selecting a group while an orphan exists keeps the orphan', async () => {
    render(<Harness setup={['old']} />)

    await userEvent.click(
      screen.getByRole('button', { name: /^Setup public hosts \(no credentials\): npm/ })
    )

    expect(latest.codeminion.public_hosts.setup).toEqual(['old', 'npm'])
  })

  it('keeps ids visible with an error line when the fetch fails', () => {
    state = { ...baseState(), groups: [], error: true }
    render(<Harness work={['npm']} />)

    expect(screen.getByText('npm')).toBeInTheDocument()
    expect(screen.getAllByText(PUBLIC_HOSTS_ERROR_LINE).length).toBeGreaterThan(0)
  })

  it('Remove drops only that id', async () => {
    render(<Harness setup={['npm', 'old', 'gone']} />)

    await userEvent.click(screen.getByRole('button', { name: 'Remove old' }))

    expect(latest.codeminion.public_hosts.setup).toEqual(['npm', 'gone'])
  })

  it('renders an orphan id neither as a chip nor loses it (MultiSelect option-less value)', () => {
    render(<Harness setup={['npm', 'gone']} />)

    // the select is handed only the resolvable id; the orphan stays as its own entry
    expect(screen.getByTestId('value-Setup public hosts (no credentials)')).toHaveTextContent(
      /^npm$/
    )
    expect(screen.getByText('gone')).toBeInTheDocument()
    expect(latest.codeminion.public_hosts.setup).toEqual(['npm', 'gone'])
  })

  it('shows the empty state with no groups and no stored ids', () => {
    state = { ...baseState(), groups: [] }
    render(<Harness />)

    expect(screen.getAllByText(PUBLIC_HOSTS_EMPTY)).toHaveLength(2)
  })

  it('has no role=group div', () => {
    const { container } = render(<Harness />)

    expect(container.querySelector('div[role="group"]')).toBeNull()
  })
})

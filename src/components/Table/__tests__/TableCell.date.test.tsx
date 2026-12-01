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

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DefinitionTypes } from '@/types/table'
import { setDateFormat } from '@/utils/dateFormatPreference'

import { DateContent, TableCellContent } from '../TableCell'

const definition = { key: 'createdAt', type: DefinitionTypes.Date }

const renderDateCell = (createdAt: string | null) =>
  render(<TableCellContent index={0} definition={definition} value={{ createdAt }} />)

describe('Table date value', () => {
  afterEach(() => {
    cleanup()
    setDateFormat('mdy-slash')
  })

  it('renders date and time as one text node with no second line', () => {
    const { container } = renderDateCell('2026-06-17T18:25:42Z')

    expect(container.textContent).toBe('06/17/2026, 18:25')
    expect(container.querySelectorAll('span')).toHaveLength(1)
  })

  it('renders a dash for an unparseable string', () => {
    const { container } = renderDateCell('not a date')

    expect(container.textContent).toBe('-')
  })

  it('renders the given placeholder for an empty value', () => {
    const { container } = render(<DateContent rawDate={null} placeholder="—" />)

    expect(container.textContent).toBe('—')
  })

  it('follows the chosen date format preference', () => {
    setDateFormat('dmy-dot')
    const { container } = renderDateCell('2026-06-17T18:25:42Z')

    expect(container.textContent).toBe('17.06.2026, 18:25')
  })
})

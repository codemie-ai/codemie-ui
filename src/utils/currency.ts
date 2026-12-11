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

import { ABSENT_VALUE_MARKER } from '@/constants'

/**
 * Formats a number as USD with thousands separators and always exactly two decimals (EPMCDME-16899).
 * Sub-cent amounts round like any other value (0.0067 -> `$0.01`, 0.0017 -> `$0.00`). An absent
 * figure is never formatted here - see `formatSpend`, which renders it as the absent marker.
 */
export const formatCurrency = (value: number): string =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/**
 * Formats a possibly-absent spend value.
 * `null`/`undefined` mean "no data" and render as `ABSENT_VALUE_MARKER`; `0` is real spend and
 * renders as `$0.00`.
 */
export const formatSpend = (value: number | null | undefined): string =>
  value == null ? ABSENT_VALUE_MARKER : formatCurrency(value)

// Mutually exclusive: pending -> a final cost is coming; unavailable -> none will arrive for
// this record. Either way the amount is not shown (see `formatMoneySpent`). Rendering the wrong
// one promises a human a figure that will never arrive.
const formatMoneySpentSuffix = ({
  pending,
  unavailable,
}: {
  pending?: boolean | null
  unavailable?: boolean | null
}): string => {
  if (pending) return ' (awaiting final cost)'
  if (unavailable) return ' (final cost unavailable)'
  return ''
}

/**
 * Flagged (pending/unavailable) money never shows an amount; an absent amount is not zero.
 * `showPendingAmount` lets a running total show what is already recorded, still marked pending.
 */
export const formatMoneySpent = (
  amount: number | null | undefined,
  flags: { pending?: boolean | null; unavailable?: boolean | null },
  { showPendingAmount = false }: { showPendingAmount?: boolean } = {}
): string => {
  const suffix = formatMoneySpentSuffix(flags)
  if (amount == null || flags.unavailable) return `${ABSENT_VALUE_MARKER}${suffix}`
  if (flags.pending && !showPendingAmount) return `${ABSENT_VALUE_MARKER}${suffix}`
  return `$${amount.toFixed(4)}${suffix}`
}

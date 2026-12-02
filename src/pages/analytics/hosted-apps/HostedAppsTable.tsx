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

import { FC } from 'react'
import { Link } from 'react-router'

import { hostedRoutes } from '@/pages/applications/hosted/hostedRoutes'
import type { HostedUsageListItem } from '@/types/analytics'

import { UaColumn, UaTable } from '../components/usage-attribution/tables/UaTable'
import { formatNumber } from '../components/usage-attribution/utils'

export type HostedSortKey = 'opens' | 'unique_users'

export interface HostedSort {
  key: HostedSortKey
  order: 'desc'
}

interface Props {
  rows: HostedUsageListItem[]
  sort: HostedSort
  onSort: (key: HostedSortKey) => void
  pagination: {
    page: number
    perPage: number
    totalCount: number
    onChange: (page: number, perPage?: number) => void
  }
}

const SORTABLE: ReadonlyArray<string> = ['opens', 'unique_users']

const figure = (value: number | null) => (value === null ? '—' : formatNumber(value))

const COLUMNS: UaColumn<HostedUsageListItem>[] = [
  {
    key: 'name',
    label: 'Application',
    render: (r) =>
      r.manageable ? (
        <Link
          to={hostedRoutes.details(r.app_id)}
          className="min-w-[160px] font-semibold text-text-primary hover:underline"
        >
          {r.name ?? 'Private application'}
        </Link>
      ) : (
        <span className="min-w-[160px] font-semibold text-text-primary">
          {r.name ?? 'Private application'}
        </span>
      ),
  },
  { key: 'project', label: 'Project', render: (r) => r.project ?? '—' },
  { key: 'owner', label: 'Owner', render: (r) => r.owner ?? '—' },
  { key: 'opens', label: 'Opens', numeric: true, render: (r) => figure(r.opens) },
  {
    key: 'unique_users',
    label: 'Unique users',
    numeric: true,
    render: (r) => figure(r.unique_users),
  },
].map((c) => ({ ...c, sortable: SORTABLE.includes(c.key) }))

const HostedAppsTable: FC<Props> = ({ rows, sort, onSort, pagination }) => (
  <UaTable
    ariaLabel="Hosted applications usage"
    columns={COLUMNS}
    rows={rows}
    idKey="app_id"
    sort={{ sortKey: sort.key, sortOrder: sort.order }}
    onSort={(key) => onSort(key as HostedSortKey)}
    pagination={pagination}
  />
)

export default HostedAppsTable

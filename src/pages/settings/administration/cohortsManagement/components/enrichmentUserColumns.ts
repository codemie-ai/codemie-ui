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
import { EnrichmentUser } from '@/store/cohorts'
import { ColumnDefinition, DefinitionTypes } from '@/types/table'

export type EnrichmentUserRow = EnrichmentUser & { name: string }

/**
 * Adds the `name` column value: the Enrichment first and last name joined, or the platform display
 * name for a user Enrichment has no name for.
 */
export const toEnrichmentUserRow = (user: EnrichmentUser): EnrichmentUserRow => ({
  ...user,
  name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || user.name || '',
})

/** Row keys: `name` comes from toEnrichmentUserRow; the rest are EnrichmentUser fields. */
export const enrichmentUserColumns: ColumnDefinition[] = [
  { label: 'Name', key: 'name', type: DefinitionTypes.String },
  { label: 'Email', key: 'email', type: DefinitionTypes.String },
  { label: 'Country', key: 'country', type: DefinitionTypes.String },
  { label: 'Job title', key: 'job_title', type: DefinitionTypes.String },
  { label: 'Primary skill', key: 'primary_skill', type: DefinitionTypes.String },
  { label: 'Job title group', key: 'job_title_group', type: DefinitionTypes.String },
]

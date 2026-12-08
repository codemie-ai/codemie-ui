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
import { SettingCredentialValue } from '@/types/entity/setting'

/** The git hosts a Git integration can name (`credential_values` key `provider`) */
export type GitProvider = 'gitlab' | 'github'

export const GIT_PROVIDER_OPTIONS: { value: GitProvider; label: string }[] = [
  { value: 'gitlab', label: 'GitLab' },
  { value: 'github', label: 'GitHub' },
]

/** The provider a URL implies: GitHub when it says so, else GitLab (self-hosted GitLab included) */
export const gitProviderFromUrl = (url: unknown): GitProvider =>
  typeof url === 'string' && /github/i.test(url) ? 'github' : 'gitlab'

/**
 * The provider the form should switch to as the URL changes, or null to leave it. It follows the
 * URL only while the provider is empty or still the one it picked last (`picked`); a provider the
 * user chose, or one the integration was saved with, stays.
 */
export const autoGitProvider = ({
  url,
  provider,
  picked,
}: {
  url: unknown
  provider: unknown
  picked?: string
}): GitProvider | null => {
  const saved = typeof provider === 'string' ? provider : undefined
  if (saved && saved !== picked) return null
  const next = gitProviderFromUrl(url)
  return next === provider ? null : next
}

/** A Git integration's provider for display: the saved one, else the one its URL implies */
export const gitProviderLabel = (values: SettingCredentialValue[]): string => {
  const saved = values.find((cv) => cv.key === 'provider')?.value
  const url = values.find((cv) => cv.key === 'url')?.value
  const provider = saved === 'github' || saved === 'gitlab' ? saved : gitProviderFromUrl(url)
  return GIT_PROVIDER_OPTIONS.find((o) => o.value === provider)!.label
}

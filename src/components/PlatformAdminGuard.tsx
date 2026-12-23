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

import { FC, ReactNode } from 'react'
import { useSnapshot } from 'valtio'

import { userStore } from '@/store/user'
import { notFoundError } from '@/utils/notFoundError'

interface PlatformAdminGuardProps {
  children: ReactNode
}

/**
 * Throws 404 unless the user is a platform admin (`isAdmin`); maintainers are refused too.
 * Renders nothing until the user is loaded.
 */
export const PlatformAdminGuard: FC<PlatformAdminGuardProps> = ({ children }) => {
  const { user } = useSnapshot(userStore)
  if (!user) return null
  if (!user.isAdmin) throw notFoundError()
  return children
}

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

import { useEffect, useState } from 'react'

import { codeminionsClient } from '@/store/codeminions'
import type { PublicHostGroup } from '@/types/entity/codeminion'

interface PublicHostGroupsState {
  groups: PublicHostGroup[]
  loading: boolean
  error: boolean
}

const INITIAL: PublicHostGroupsState = { groups: [], loading: true, error: false }

/** Fetches the public host groups, scoped to the assistant when given; the state is local. */
export const usePublicHostGroups = (assistantId?: string): PublicHostGroupsState => {
  const [state, setState] = useState<PublicHostGroupsState>(INITIAL)

  useEffect(() => {
    let active = true
    codeminionsClient
      .listPublicHostGroups(assistantId)
      .then((groups) => active && setState({ groups, loading: false, error: false }))
      .catch(() => active && setState({ groups: [], loading: false, error: true }))
    return () => {
      active = false
    }
  }, [assistantId])

  return state
}

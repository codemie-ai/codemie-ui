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

import type { Environment } from 'vitest/runtime'
import { builtinEnvironments } from 'vitest/runtime'

/** jsdom with Node's AbortController: React Router passes its signal to Node's Request, which rejects jsdom's. */
const integrationEnvironment: Environment = {
  name: 'jsdom-integration',
  viteEnvironment: 'client',
  async setup(global, options) {
    const { AbortController, AbortSignal } = global
    const { teardown } = await builtinEnvironments.jsdom.setup(global, options)
    Object.assign(global, { AbortController, AbortSignal })
    return { teardown }
  },
}

export default integrationEnvironment

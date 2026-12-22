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

import { afterEach } from 'vitest'

import Stream from '@/utils/stream'

const startedStreams = new Set<Stream>()
const { start } = Stream.prototype

Stream.prototype.start = function (this: Stream) {
  startedStreams.add(this)
  start.call(this)
}

/** For tests that leave a turn in progress: its stream would keep typing in the test files that follow. */
export const finishStreamsAfterEach = () =>
  afterEach(() => {
    startedStreams.forEach((stream) => stream.finish())
    startedStreams.clear()
  })

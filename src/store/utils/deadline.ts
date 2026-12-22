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

/** The rejection `withDeadline` raises when the deadline passes first; it carries no status */
export class DeadlineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeadlineError'
  }
}

/** Runs `run` with a signal aborted after `ms`; rejects then with a status-less timeout error, whatever `run` does later */
export const withDeadline = <T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms: number,
  message: string
): Promise<T> => {
  const controller = new AbortController()
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort()
      reject(new DeadlineError(message))
    }, ms)
    run(controller.signal)
      .then(resolve, reject)
      .finally(() => clearTimeout(timer))
  })
}

/** A history read (headers and body), or the wait for the config before one, that takes longer rejects, so a stall cannot hold a chat */
export const HISTORY_READ_TIMEOUT_MS = 30_000

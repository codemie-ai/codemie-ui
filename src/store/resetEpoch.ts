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

/**
 * `reset_epoch` rises when a chat's history was emptied (Clear in any tab). A higher value than the
 * one last seen means the server's history now wins: the action registered here runs once. The
 * first value seen for a chat is its baseline, not a change. A plain module: it imports no store.
 */
interface EpochRecord {
  seen: number | null
  /** Clears of this tab in progress; the tab only records the epoch until the last one's reload is done */
  holds: number
  /** One of the finished holds failed; remembered until the count is zero */
  holdFailed: boolean
  /** Send and decide streams of this tab that feed the chat */
  streaming: number
  /** A higher epoch arrived while the action had to wait */
  pending: boolean
  /** Sends that wait for the Clear in progress to end */
  waiters: Array<() => void>
}

const records = new Map<string, EpochRecord>()
let action: ((chatId: string) => void) | null = null
const cleanupListeners: Array<(chatId: string) => void> = []

const recordOf = (chatId: string): EpochRecord => {
  let record = records.get(chatId)
  if (!record) {
    record = { seen: null, holds: 0, holdFailed: false, streaming: 0, pending: false, waiters: [] }
    records.set(chatId, record)
  }
  return record
}

const isHigher = (record: EpochRecord, epoch: number | null | undefined): epoch is number => {
  if (typeof epoch !== 'number') return false
  const higher = record.seen !== null && epoch > record.seen
  if (record.seen === null || higher) record.seen = epoch
  return higher
}

const runIfPending = (chatId: string) => {
  const record = records.get(chatId)
  if (!record?.pending || record.holds > 0 || record.streaming > 0) return
  record.pending = false
  cleanupListeners.forEach((cleanup) => cleanup(chatId))
  action?.(chatId)
}

export const resetEpoch = {
  /** What to do when the epoch rose: the store registers its "server's history wins" action */
  onChange(run: (chatId: string) => void) {
    action = run
  },

  /** Registers a per-chat cleanup callback that runs alongside `onChange` when the epoch rises. */
  onCleanup(run: (chatId: string) => void) {
    cleanupListeners.push(run)
  },

  /** An epoch of the conversation state (state read, stream snapshot or event) */
  observeState(chatId: string, epoch: number | null | undefined) {
    const record = recordOf(chatId)
    if (!isHigher(record, epoch)) return
    record.pending = true
    // Later, so the state read that brought it finishes attaching its stream first
    queueMicrotask(() => runIfPending(chatId))
  },

  /**
   * An epoch of a history read. True when it is higher and the caller drops the cached history so
   * the response replaces it; the read itself is the reload. While a stream feeds the chat the
   * change waits.
   */
  observeHistory(chatId: string, epoch: number | null | undefined): boolean {
    const record = recordOf(chatId)
    if (!isHigher(record, epoch)) return false
    if (record.streaming > 0) {
      record.pending = true
      return false
    }
    record.pending = false
    return true
  },

  /** Clear holds around its DELETE and its own reload; the result releases it */
  hold(chatId: string): (failed: boolean) => void {
    const record = recordOf(chatId)
    record.holds += 1
    let done = false
    return (failed) => {
      if (done) return
      done = true
      record.holdFailed ||= failed
      record.holds -= 1
      if (record.holds > 0) return
      record.waiters.splice(0).forEach((resume) => resume())
      const anyFailed = record.holdFailed
      record.holdFailed = false
      if (anyFailed) runIfPending(chatId)
      else record.pending = false
    }
  },

  /**
   * Resolves once the Clear in progress for the chat has ended (at once when none runs). A send that
   * starts meanwhile would have its new turn emptied by the Clear's own history reset.
   */
  whenReleased(chatId: string): Promise<void> {
    const record = records.get(chatId)
    if (!record || record.holds === 0) return Promise.resolve()
    return new Promise((resolve) => {
      record.waiters.push(resolve)
    })
  },

  streamStarted(chatId: string) {
    recordOf(chatId).streaming += 1
  },

  streamEnded(chatId: string) {
    const record = recordOf(chatId)
    record.streaming = Math.max(0, record.streaming - 1)
    runIfPending(chatId)
  },

  /** Test seam */
  reset() {
    records.clear()
  },
}

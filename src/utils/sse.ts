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

/** One dispatched Server-Sent Event */
export interface SseEvent {
  /** `message` when the event names no type */
  event: string
  data: string
  /** The event's `id:` field, when it has one */
  id?: string
}

export interface SseHandlers {
  onEvent: (event: SseEvent) => void
  /** A `retry:` field: the reconnection delay the server asks for, in ms */
  onRetry?: (ms: number) => void
  /** Called for every chunk the body delivers, comments and retry hints included */
  onActivity?: () => void
}

/**
 * Reads a `text/event-stream` body to its end, as the SSE spec's event stream interpretation does:
 * comments (`: keep-alive`) are skipped, `data:` lines join with a newline, a blank line dispatches,
 * and an event with no data is dropped. A body that ends mid-event drops that event.
 */
export const readSse = async (
  body: ReadableStream<BufferSource>,
  { onEvent, onRetry, onActivity }: SseHandlers
): Promise<void> => {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let type = ''
  let data: string[] = []
  let id: string | undefined

  const dispatch = () => {
    if (data.length) onEvent({ event: type || 'message', data: data.join('\n'), id })
    type = ''
    data = []
    id = undefined
  }

  const line = (raw: string) => {
    if (raw === '') {
      dispatch()
      return
    }
    if (raw.startsWith(':')) return
    const colon = raw.indexOf(':')
    const field = colon < 0 ? raw : raw.slice(0, colon)
    let value = colon < 0 ? '' : raw.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') type = value
    else if (field === 'data') data.push(value)
    else if (field === 'id' && !value.includes('\0')) id = value
    else if (field === 'retry' && /^\d+$/.test(value)) onRetry?.(Number(value))
  }

  // Sequential by design: each chunk continues the previous one's partial line
  while (true) {
    // biome-ignore lint/performance/noAwaitInLoops: each chunk continues the previous one's partial line
    const { done, value } = await reader.read()
    if (done) break
    onActivity?.()
    buffer += value
    const lines = buffer.split(/\r\n|\r|\n/)
    buffer = lines.pop() ?? ''
    lines.forEach(line)
  }
}

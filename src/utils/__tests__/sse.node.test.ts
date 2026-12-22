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

import { describe, expect, it, vi } from 'vitest'

import { readSse, type SseEvent } from '@/utils/sse'

/** A body that sends these chunks one by one */
const body = (...chunks: string[]) =>
  new ReadableStream<BufferSource>({
    start(controller) {
      const encoder = new TextEncoder()
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)))
      controller.close()
    },
  })

const read = async (...chunks: string[]) => {
  const events: SseEvent[] = []
  const onRetry = vi.fn()
  await readSse(body(...chunks), { onEvent: (event) => events.push(event), onRetry })
  return { events, onRetry }
}

describe('readSse', () => {
  it('dispatches one event per blank line with its type, data and id', async () => {
    const { events } = await read(
      'event: decision\ndata: {"a":1}\n\n',
      'event: turn_frames\ndata: {"b":2}\nid: cur-1\n\n'
    )

    expect(events).toEqual([
      { event: 'decision', data: '{"a":1}', id: undefined },
      { event: 'turn_frames', data: '{"b":2}', id: 'cur-1' },
    ])
  })

  it('skips keep-alive comments and reports the retry delay', async () => {
    const { events, onRetry } = await read('retry: 3000\n\n: keep-alive\n\n: keep-alive\n\n')

    expect(events).toEqual([])
    expect(onRetry).toHaveBeenCalledWith(3000)
  })

  it('reports activity once per chunk, comments included', async () => {
    const onActivity = vi.fn()
    await readSse(body(': keep-alive\n\n', 'retry: 1\n\n', 'data: x\n\n'), {
      onEvent: vi.fn(),
      onActivity,
    })

    expect(onActivity).toHaveBeenCalledTimes(3)
  })

  it('joins a line split across chunks and multi-line data', async () => {
    const { events } = await read('event: conversation_st', 'ate\ndata: a\nda', 'ta: b\n\n')

    expect(events).toEqual([{ event: 'conversation_state', data: 'a\nb', id: undefined }])
  })

  it('names an event with no type message and drops an event cut by the end of the body', async () => {
    const { events } = await read('data: x\n\n', 'event: decision\ndata: cut')

    expect(events).toEqual([{ event: 'message', data: 'x', id: undefined }])
  })
})

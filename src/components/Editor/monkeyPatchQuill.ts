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

import QuillImageDropAndPaste from 'quill-image-drop-and-paste'

const FILE_KIND = 'file'

/**
 * Patches Quill's image paste handler to only process clipboard data that contains files.
 * This prevents Quill from intercepting text paste events while still allowing image pastes.
 */
export function monkeyPatchQuill(): void {
  const originalHandlePaste = QuillImageDropAndPaste.prototype.handlePaste

  QuillImageDropAndPaste.prototype.handlePaste = function (e: ClipboardEvent) {
    try {
      if (!e.clipboardData?.items) return

      const items = Array.from(e.clipboardData?.items || [])
      const onlyFiles = items.every((item) => item.kind === FILE_KIND)
      if (onlyFiles) originalHandlePaste.call(this, e)
    } catch (err) {
      console.error('Error in patched QuillImageDropAndPaste.handlePaste:', err)
      originalHandlePaste.call(this, e)
    }
  }
}

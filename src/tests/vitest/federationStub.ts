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

const notAvailable = () => Promise.reject(new Error('Module federation is not available in tests'))

export const __federation_method_setRemote = () => {}
export const __federation_method_getRemote = notAvailable
export const __federation_method_unwrapDefault = (module: unknown) => Promise.resolve(module)
export const __federation_method_ensure = notAvailable
export const __federation_method_wrapDefault = (module: unknown) => Promise.resolve(module)

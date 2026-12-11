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

import { useSyncExternalStore } from 'react'

import { areBrandGradientsEnabled, subscribeToBrandStyles } from '@/utils/brand'

/**
 * False when the brand sets effects.gradients to "none". The value is read again when a brand stylesheet
 * finishes loading, also when it loads between the first read and the subscription, so a screen that opened
 * before a late stylesheet arrived still follows the brand.
 */
export const useBrandGradientsEnabled = (): boolean =>
  useSyncExternalStore(subscribeToBrandStyles, areBrandGradientsEnabled)

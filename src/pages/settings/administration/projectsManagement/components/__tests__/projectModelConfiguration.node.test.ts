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

import { describe, expect, it } from 'vitest'

import { ModelOption } from '@/types/entity/configuration'
import {
  DEFAULT_PROJECT_MODEL_SETTINGS,
  ProjectModelSettings,
} from '@/types/entity/projectModelSettings'

import {
  describeRouterAvailability,
  getChecklistModels,
  getConfigurableModels,
  getHiddenModelNames,
  getNewModelsPolicy,
  getRouterModels,
  isModelAvailable,
  restrictsHiddenModels,
  routersFirst,
  selectionToSettings,
  settingsToSelection,
} from '../projectModelConfiguration'

const model = (value: string, extra: Partial<ModelOption> = {}): ModelOption => ({
  value,
  label: value,
  isDefault: false,
  ...extra,
})

const MODELS = [model('a'), model('b'), model('premium', { isPremium: true })]
const settings = (extra: Partial<ProjectModelSettings> = {}): ProjectModelSettings => ({
  ...DEFAULT_PROJECT_MODEL_SETTINGS,
  ...extra,
})

describe('projectModelConfiguration', () => {
  it('includes regular models and routers in the default-model candidates', () => {
    const models = [...MODELS, model('router', { isRouter: true })]

    expect(getConfigurableModels(models).map((m) => m.value)).toEqual([
      'a',
      'b',
      'premium',
      'router',
    ])
    expect(getRouterModels(models).map((m) => m.value)).toEqual(['router'])
  })

  it('shows each model ID once when the model and router catalogs overlap', () => {
    const router = model('router', { isRouter: true, label: 'Router' })
    const models = [...MODELS, model('router'), MODELS[0], router, router]

    expect(getConfigurableModels(models)).toEqual([...MODELS, router])
  })

  it('includes routers in the checklist alongside regular models', () => {
    const models = [...MODELS, model('router', { isRouter: true })]

    expect(getChecklistModels(models).map((m) => m.value)).toEqual(['a', 'b', 'premium', 'router'])
  })

  it('keeps only the first checklist entry when a model and router share the same value', () => {
    const models = [model('shared'), model('shared', { isRouter: true })]

    expect(getChecklistModels(models)).toEqual([model('shared')])
  })

  it('lists routers first and keeps the order within each group', () => {
    const [a, b] = MODELS
    const router1 = model('router1', { isRouter: true })
    const router2 = model('router2', { isRouter: true })
    const input = [a, router1, b, router2]

    expect(routersFirst(input)).toEqual([router1, router2, a, b])
    expect(input).toEqual([a, router1, b, router2])
  })

  it('keeps the order when there are no routers', () => {
    expect(routersFirst(MODELS)).toEqual(MODELS)
  })

  it('maps the list mode to the new-models policy', () => {
    expect(getNewModelsPolicy('allow_list')).toBe('disable')
    expect(getNewModelsPolicy('deny_list')).toBe('enable')
    expect(getNewModelsPolicy('all')).toBe('enable')
  })

  it.each([
    [settings(), { a: 'enabled', b: 'enabled', premium: 'enabled' }],
    [
      settings({ mode: 'allow_list', models: ['a'] }),
      { a: 'enabled', b: 'disabled', premium: 'disabled' },
    ],
    [
      settings({ mode: 'deny_list', models: ['a'] }),
      { a: 'disabled', b: 'enabled', premium: 'enabled' },
    ],
  ])('derives the checklist from stored settings (%#)', (stored, expected) => {
    expect(settingsToSelection(stored, MODELS)).toEqual(expected)
  })

  it('stores an allow list when new models should stay hidden', () => {
    const result = selectionToSettings(settings(), { a: 'enabled', b: 'disabled' }, 'disable')

    expect(result).toMatchObject({ mode: 'allow_list', models: ['a'] })
  })

  it('stores a deny list, or no list at all, when new models should appear', () => {
    expect(
      selectionToSettings(settings(), { a: 'enabled', b: 'disabled' }, 'enable')
    ).toMatchObject({ mode: 'deny_list', models: ['b'] })
    expect(selectionToSettings(settings(), { a: 'enabled' }, 'enable')).toMatchObject({
      mode: 'all',
      models: [],
    })
  })

  it('keeps other fields from the base settings', () => {
    const base = settings({ default_model: 'a', hide_premium_models: true })

    const result = selectionToSettings(base, { a: 'enabled' }, 'enable')

    expect(result.default_model).toBe('a')
    expect(result.hide_premium_models).toBe(true)
  })

  it('treats premium models as unavailable while premium hiding is on', () => {
    const selection = { a: 'enabled', premium: 'enabled' } as const

    expect(isModelAvailable(MODELS[0], selection, true)).toBe(true)
    expect(isModelAvailable(MODELS[2], selection, true)).toBe(false)
    expect(isModelAvailable(MODELS[2], selection, false)).toBe(true)
    expect(isModelAvailable(MODELS[1], { b: 'disabled' }, false)).toBe(false)
  })

  it('describes router availability the way the backend decides it', () => {
    expect(describeRouterAvailability(false, {}, false)).toMatch(/off/)
    expect(describeRouterAvailability(true, { a: 'enabled' }, false)).toMatch(
      /offered in model pickers/
    )
    expect(describeRouterAvailability(true, { a: 'disabled' }, false)).toMatch(
      /only when every model/
    )
    expect(describeRouterAvailability(true, { a: 'enabled' }, true)).toMatch(
      /only when every model/
    )
  })
  describe('disabled models', () => {
    const catalog: ModelOption[] = [
      { label: 'On', value: 'on', isDefault: true },
      { label: 'Enabled', value: 'enabled', isDefault: false, status: 'enabled' },
      { label: 'Old', value: 'old', isDefault: false, status: 'deprecated' },
      { label: 'Off', value: 'off', isDefault: false, status: 'disabled' },
      {
        label: 'Off router',
        value: 'off-router',
        isDefault: false,
        isRouter: true,
        status: 'disabled',
      },
    ] as ModelOption[]
    const base = DEFAULT_PROJECT_MODEL_SETTINGS

    it('lists only enabled, status-less and deprecated entries', () => {
      expect(getChecklistModels(catalog).map((m) => m.value)).toEqual(['on', 'enabled', 'old'])
      expect(getHiddenModelNames(catalog)).toEqual(['off', 'off-router'])
    })

    it('leaves hidden names out when saving from all models', () => {
      const saved = selectionToSettings(base, { on: 'disabled', old: 'enabled' }, 'disable', [
        'off',
      ])
      expect(saved.mode).toBe('allow_list')
      expect(saved.models).toEqual(['old'])
    })

    it('does not re-add a hidden name the deny list denied', () => {
      const deny = { ...base, mode: 'deny_list' as const, models: ['off'] }
      expect(selectionToSettings(deny, { on: 'enabled' }, 'disable', ['off']).models).toEqual([
        'on',
      ])
    })

    it('keeps a denied hidden name when saving with the enable policy', () => {
      const deny = { ...base, mode: 'deny_list' as const, models: ['off', 'on'] }
      const saved = selectionToSettings(deny, { on: 'disabled', old: 'enabled' }, 'enable', ['off'])
      expect(saved.mode).toBe('deny_list')
      expect(saved.models).toEqual(['on', 'off'])
    })

    it('keeps the stored hidden name in an allow list', () => {
      const allow = { ...base, mode: 'allow_list' as const, models: ['off', 'on'] }
      expect(selectionToSettings(allow, { on: 'enabled' }, 'disable', ['off']).models).toEqual([
        'off',
        'on',
      ])
    })

    it('restricts hidden models only for an allow list lacking one', () => {
      expect(restrictsHiddenModels(base, ['off'])).toBe(false)
      expect(restrictsHiddenModels({ ...base, mode: 'allow_list', models: ['on'] }, ['off'])).toBe(
        true
      )
      expect(restrictsHiddenModels({ ...base, mode: 'allow_list', models: ['off'] }, ['off'])).toBe(
        false
      )
    })
  })
})

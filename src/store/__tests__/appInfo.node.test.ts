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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockGet = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
  },
}))

vi.mock('@/configs/releaseNotes.json', () => ({
  default: [
    {
      version: '2.46.0',
      date: '2026-09-01',
      sections: [
        { code: 'highlights', items: [] },
        { code: 'features', items: [] },
        { code: 'fixes', items: [] },
      ],
    },
    {
      version: '2.45.0',
      date: '2026-08-28',
      sections: [
        { code: 'highlights', items: [] },
        { code: 'features', items: [] },
        { code: 'fixes', items: [] },
      ],
    },
    {
      version: '2.44.0',
      date: '2026-08-19',
      sections: [
        {
          code: 'highlights',
          items: [
            {
              title: 'Highlight item',
              description: 'A highlight.',
              issues: [
                {
                  key: 'EPMCDME-55555',
                  type: 'STORY',
                  link: 'https://jiraeu.epam.com/browse/EPMCDME-55555',
                },
              ],
            },
          ],
        },
        {
          code: 'features',
          items: [],
        },
        {
          code: 'fixes',
          items: [],
        },
      ],
    },
    {
      version: '2.43.0',
      date: '2026-08-01',
      issues: [
        {
          key: 'EPMCDME-11111',
          title: 'Fix A',
          link: 'https://jiraeu.epam.com/browse/EPMCDME-11111',
          type: 'BUG',
        },
        {
          key: 'EPMCDME-22222',
          title: 'New feature',
          link: 'https://jiraeu.epam.com/browse/EPMCDME-22222',
          type: 'STORY',
        },
      ],
    },
  ],
}))

// Import after mock so the store picks up the mocked api
const { appInfoStore, DEFAULT_FILE_DATASOURCE_MAX_UPLOAD_COUNT } = await import('@/store/appInfo')
const { getConfigItemSettings } = await import('@/utils/settings')

const okResponse = (data: unknown) => ({
  json: () => Promise.resolve(data),
})

describe('appInfoStore.loadAppInfo file datasource upload limit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.fileDatasourceMaxUploadCount = DEFAULT_FILE_DATASOURCE_MAX_UPLOAD_COUNT
  })

  it('stores a positive integer limit advertised by v1/info', async () => {
    mockGet.mockResolvedValue(
      okResponse({
        message: 'Codemie',
        version: '1.2.3',
        description: 'Test instance',
        fileDatasourceMaxUploadCount: 25,
      })
    )

    await appInfoStore.loadAppInfo()

    expect(appInfoStore.fileDatasourceMaxUploadCount).toBe(25)
  })

  it.each([undefined, '25', 10.5, 0, -1, Number.POSITIVE_INFINITY])(
    'falls back to 10 when v1/info provides %p',
    async (fileDatasourceMaxUploadCount) => {
      mockGet.mockResolvedValue(
        okResponse({
          message: 'Codemie',
          version: '1.2.3',
          description: 'Test instance',
          fileDatasourceMaxUploadCount,
        })
      )

      await appInfoStore.loadAppInfo()

      expect(appInfoStore.fileDatasourceMaxUploadCount).toBe(10)
    }
  )
})

describe('appInfoStore.loadAppInfo IDP managed flag', () => {
  const info = (extra: Record<string, unknown> = {}) =>
    okResponse({ message: 'Codemie', version: '1.2.3', description: 'Test', ...extra })

  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.idpManagedEnabled = false
    appInfoStore.isAppInfoLoaded = false
  })

  it('starts with the app info not loaded, so the default flag is not mistaken for a fact', () => {
    expect(appInfoStore.isAppInfoLoaded).toBe(false)
  })

  it.each([true, false])(
    'stores idpManagedEnabled=%s from v1/info and marks it loaded',
    async (flag) => {
      appInfoStore.idpManagedEnabled = !flag
      mockGet.mockResolvedValue(info({ idpManagedEnabled: flag }))

      await appInfoStore.loadAppInfo()

      expect(appInfoStore.idpManagedEnabled).toBe(flag)
      expect(appInfoStore.isAppInfoLoaded).toBe(true)
    }
  )

  it('treats a v1/info without the flag (older backend) as not IDP managed, but loaded', async () => {
    mockGet.mockResolvedValue(info())

    await appInfoStore.loadAppInfo()

    expect(appInfoStore.idpManagedEnabled).toBe(false)
    expect(appInfoStore.isAppInfoLoaded).toBe(true)
  })

  it('stays not loaded when v1/info fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGet.mockRejectedValue(new Error('network'))

    await appInfoStore.loadAppInfo()

    expect(appInfoStore.isAppInfoLoaded).toBe(false)
    expect(appInfoStore.idpManagedEnabled).toBe(false)
    consoleError.mockRestore()
  })
})

describe('appInfoStore.loadReleaseNotes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.appReleases = []
  })

  it('uses deployedAt from endpoint when version matches', async () => {
    mockGet.mockResolvedValue(
      okResponse({ deployments: [{ version: '2.46.0', deployedAt: '2026-09-01T10:00:00Z' }] })
    )

    await appInfoStore.loadReleaseNotes()

    const release = appInfoStore.appReleases.find((r) => r.version === '2.46.0')
    expect(release?.date).toBe('2026-09-01T10:00:00Z')
  })

  it('keeps JSON date as fallback when deployments array is empty', async () => {
    mockGet.mockResolvedValue(okResponse({ deployments: [] }))

    await appInfoStore.loadReleaseNotes()

    const release = appInfoStore.appReleases.find((r) => r.version === '2.46.0')
    expect(release?.date).toBe('2026-09-01')
  })

  it('overrides only versions present in deployments, leaves others unchanged', async () => {
    mockGet.mockResolvedValue(
      okResponse({ deployments: [{ version: '2.46.0', deployedAt: '2026-09-01T10:00:00Z' }] })
    )

    await appInfoStore.loadReleaseNotes()

    const v246 = appInfoStore.appReleases.find((r) => r.version === '2.46.0')
    const v245 = appInfoStore.appReleases.find((r) => r.version === '2.45.0')
    expect(v246?.date).toBe('2026-09-01T10:00:00Z')
    expect(v245?.date).toBe('2026-08-28')
  })

  it('keeps JSON dates on network error (graceful degradation)', async () => {
    mockGet.mockRejectedValue(new Error('network down'))

    await appInfoStore.loadReleaseNotes()

    const release = appInfoStore.appReleases.find((r) => r.version === '2.46.0')
    expect(release?.date).toBe('2026-09-01')
  })
})

describe('appInfoStore.fetchToolConfigs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.toolFieldDefaults = {}
    appInfoStore.toolFieldPlaceholders = {}
  })

  it('populates toolFieldDefaults with credType.field keys for standard url fields', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { jiraconfig: { url: { default: 'https://jira.mycompany.com/' } } },
        { confluenceconfig: { url: { default: 'https://confluence.mycompany.com/' } } },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults).toEqual({
      'jira.url': 'https://jira.mycompany.com/',
      'confluence.url': 'https://confluence.mycompany.com/',
    })
  })

  it('reads base_url field for keycloak and xray', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { keycloakconfig: { base_url: { default: 'https://keycloak.mycompany.com' } } },
        { xrayconfig: { base_url: { default: 'https://xray.mycompany.com' } } },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['keycloak.base_url']).toBe(
      'https://keycloak.mycompany.com'
    )
    expect(appInfoStore.toolFieldDefaults['xray.base_url']).toBe('https://xray.mycompany.com')
  })

  it('reads the oauth_authority default for the email tool', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { emailtoolconfig: { oauth_authority: { default: 'https://login.microsoftonline.com' } } },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['email.oauth_authority']).toBe(
      'https://login.microsoftonline.com'
    )
  })

  it('does not store an empty oauth_authority default for the email tool', async () => {
    mockGet.mockResolvedValue(
      okResponse([{ emailtoolconfig: { oauth_authority: { default: '' } } }])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['email.oauth_authority']).toBeUndefined()
  })

  it('extracts boolean fields: cloud and use_bearer', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { jiraconfig: { cloud: { default: true } } },
        { confluenceconfig: { cloud: { default: true } } },
        { xwikiconfig: { use_bearer: { default: true } } },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.cloud']).toBe(true)
    expect(appInfoStore.toolFieldDefaults['confluence.cloud']).toBe(true)
    expect(appInfoStore.toolFieldDefaults['xwiki.use_bearer']).toBe(true)
  })

  it('stores boolean false as a configured value', async () => {
    mockGet.mockResolvedValue(okResponse([{ jiraconfig: { cloud: { default: false } } }]))

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.cloud']).toBe(false)
  })

  it('extracts string auth_type fields', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { genericgitconfig: { auth_type: { default: 'pat' } } },
        { emailtoolconfig: { auth_type: { default: 'oauth_azure' } } },
        { genericazuredevopsconfig: { auth_type: { default: 'pat' } } },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['git.auth_type']).toBe('pat')
    expect(appInfoStore.toolFieldDefaults['email.auth_type']).toBe('oauth_azure')
    expect(appInfoStore.toolFieldDefaults['azuredevops.auth_type']).toBe('pat')
  })

  it('populates toolFieldPlaceholders with credType.field keys', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { jiraconfig: { url: { placeholder: 'https://jira.example.com/' } } },
        {
          keycloakconfig: {
            base_url: { placeholder: 'https://keycloak.example.com/auth' },
          },
        },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldPlaceholders['jira.url']).toBe('https://jira.example.com/')
    expect(appInfoStore.toolFieldPlaceholders['keycloak.base_url']).toBe(
      'https://keycloak.example.com/auth'
    )
  })

  it('does not add placeholder entry when field has no placeholder', async () => {
    mockGet.mockResolvedValue(
      okResponse([{ jiraconfig: { url: { default: 'https://jira.mycompany.com/' } } }])
    )

    await appInfoStore.fetchToolConfigs()

    expect(Object.keys(appInfoStore.toolFieldPlaceholders)).toHaveLength(0)
  })

  it('skips fields where default is empty string', async () => {
    mockGet.mockResolvedValue(okResponse([{ jiraconfig: { url: { default: '' } } }]))

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.url']).toBeUndefined()
  })

  it('skips fields where default is null', async () => {
    mockGet.mockResolvedValue(okResponse([{ jiraconfig: { url: { default: null } } }]))

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.url']).toBeUndefined()
  })

  it('skips unknown config class names', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { unknownconfig: { url: { default: 'https://unknown.example.com' } } },
        { jiraconfig: { url: { default: 'https://jira.mycompany.com/' } } },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(Object.keys(appInfoStore.toolFieldDefaults)).toEqual(['jira.url'])
  })

  it('leaves both stores empty on network error', async () => {
    mockGet.mockRejectedValue(new Error('network down'))

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults).toEqual({})
    expect(appInfoStore.toolFieldPlaceholders).toEqual({})
  })

  it('leaves both stores empty when response is not an array', async () => {
    mockGet.mockResolvedValue(okResponse(null))

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults).toEqual({})
    expect(appInfoStore.toolFieldPlaceholders).toEqual({})
  })

  it('skips empty entry objects without discarding subsequent valid entries', async () => {
    mockGet.mockResolvedValue(
      okResponse([{}, { jiraconfig: { url: { default: 'https://jira.mycompany.com/' } } }])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.url']).toBe('https://jira.mycompany.com/')
  })

  it('skips null elements without discarding subsequent valid entries', async () => {
    mockGet.mockResolvedValue(
      okResponse([null, { jiraconfig: { url: { default: 'https://jira.mycompany.com/' } } }])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.url']).toBe('https://jira.mycompany.com/')
  })

  it('extracts multiple fields from the same config entry', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        {
          jiraconfig: {
            url: {
              default: 'https://jira.mycompany.com/',
              placeholder: 'https://jira.example.com/',
            },
            cloud: { default: true },
          },
        },
      ])
    )

    await appInfoStore.fetchToolConfigs()

    expect(appInfoStore.toolFieldDefaults['jira.url']).toBe('https://jira.mycompany.com/')
    expect(appInfoStore.toolFieldDefaults['jira.cloud']).toBe(true)
    expect(appInfoStore.toolFieldPlaceholders['jira.url']).toBe('https://jira.example.com/')
  })
})

describe('appInfoStore.loadReleaseNotes', () => {
  it('normalizes legacy releases and keeps sectioned releases intact', async () => {
    await appInfoStore.loadReleaseNotes()

    expect(appInfoStore.appReleases).toHaveLength(4)

    const sectionedRelease = appInfoStore.appReleases.find((r) => r.version === '2.44.0')!
    expect(sectionedRelease.sections).toHaveLength(3)
    expect(sectionedRelease.sections[0].items[0].title).toBe('Highlight item')

    const legacyRelease = appInfoStore.appReleases.find((r) => r.version === '2.43.0')!
    expect(legacyRelease.sections).toHaveLength(3)

    const features = legacyRelease.sections.find((section) => section.code === 'features')!
    expect(features.items).toHaveLength(1)
    expect(features.items[0].issues[0].key).toBe('EPMCDME-22222')

    const fixes = legacyRelease.sections.find((section) => section.code === 'fixes')!
    expect(fixes.items).toHaveLength(1)
    expect(fixes.items[0].issues[0].key).toBe('EPMCDME-11111')
  })
})

describe('appInfoStore.getLLMModels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.llmModels = []
  })

  it('maps is_premium, cost and capability fields from the API response', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        {
          base_name: 'claude-opus-4-1',
          label: 'Claude Opus 4.1',
          default: false,
          provider: 'anthropic',
          is_premium: true,
          multimodal: true,
          supports_image_generation: false,
          default_for_categories: ['reasoning'],
          cost: { input: 0.000015, output: 0.000075 },
          features: { tools: true },
        },
        {
          base_name: 'gpt-4o',
          label: 'GPT-4o',
          default: true,
          provider: 'azure_openai',
          features: { tools: true },
        },
      ])
    )

    const models = await appInfoStore.getLLMModels()

    expect(models[0]).toEqual({
      value: 'claude-opus-4-1',
      label: 'Claude Opus 4.1',
      isDefault: false,
      provider: 'anthropic',
      isPremium: true,
      multimodal: true,
      supportsImageGeneration: false,
      supportsTools: true,
      defaultForCategories: ['reasoning'],
      cost: { input: 0.000015, output: 0.000075 },
      cliOnly: false,
      status: 'enabled',
    })
    expect(models[1].isPremium).toBeUndefined()
    expect(models[1].cost).toBeUndefined()
  })

  it('maps effort and temperature capability fields from features, and leaves them undefined when features is absent', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        {
          base_name: 'claude-opus-4-1',
          label: 'Claude Opus 4.1',
          default: false,
          provider: 'anthropic',
          features: { effort: ['low', 'high'], temperature: false },
        },
        {
          base_name: 'gpt-4o',
          label: 'GPT-4o',
          default: true,
          provider: 'azure_openai',
        },
      ])
    )

    const models = await appInfoStore.getLLMModels()

    expect(models[0].effortLevels).toEqual(['low', 'high'])
    expect(models[0].temperatureSupported).toBe(false)
    expect(models[1].effortLevels).toBeUndefined()
    expect(models[1].temperatureSupported).toBeUndefined()
  })
})

describe('appInfoStore.getLLMModels routers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.llmModels = []
    appInfoStore.llmRouters = []
  })

  it('splits router entries into llmRouters and excludes them from llmModels', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        {
          base_name: 'gpt-4o',
          label: 'GPT-4o',
          default: true,
          provider: 'azure_openai',
          features: { tools: true },
        },
        {
          base_name: 'smart-router',
          status: 'deprecated',
          label: 'Smart Router',
          is_router: true,
          provider: 'azure_openai',
          is_premium: true,
          multimodal: false,
          supports_tools: true,
          router_type: 'switchyard',
          strategy: 'classifier',
          classifier_model: 'gpt-5-mini',
          tiers: {
            simple: { model: 'gpt-5-mini', label: 'GPT-5 mini' },
            medium: { model: 'gpt-5', label: 'GPT-5' },
            complex: { model: 'gpt-5', label: 'GPT-5' },
            reasoning: { model: 'gpt-5-pro', label: 'GPT-5 Pro' },
          },
        },
      ])
    )

    await appInfoStore.getLLMModels()

    expect(appInfoStore.llmModels).toHaveLength(1)
    expect(appInfoStore.llmModels[0].value).toBe('gpt-4o')

    expect(appInfoStore.llmRouters).toHaveLength(1)
    expect(appInfoStore.llmRouters[0]).toEqual({
      value: 'smart-router',
      status: 'deprecated',
      label: 'Smart Router',
      provider: 'azure_openai',
      isPremium: true,
      multimodal: false,
      supportsTools: true,
      routerType: 'switchyard',
      strategy: 'classifier',
      classifierModel: 'gpt-5-mini',
      tiers: {
        simple: { model: 'gpt-5-mini', label: 'GPT-5 mini' },
        medium: { model: 'gpt-5', label: 'GPT-5' },
        complex: { model: 'gpt-5', label: 'GPT-5' },
        reasoning: { model: 'gpt-5-pro', label: 'GPT-5 Pro' },
      },
      cliOnly: false,
    })
  })

  it('returns an empty llmRouters array when the response has no router entries', async () => {
    mockGet.mockResolvedValue(okResponse([{ base_name: 'gpt-4o', label: 'GPT-4o', default: true }]))

    await appInfoStore.getLLMModels()

    expect(appInfoStore.llmRouters).toEqual([])
  })
})

describe('appInfoStore customer config refetch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.configs = []
    appInfoStore.isConfigFetched = false
  })

  it('serves the cached config on a second fetch', async () => {
    mockGet.mockResolvedValue(
      okResponse([{ id: 'chatDisclaimer', settings: { enabled: true, text: 'hi' } }])
    )

    await appInfoStore.fetchCustomerConfig()
    await appInfoStore.fetchCustomerConfig()

    expect(mockGet).toHaveBeenCalledTimes(1)
  })

  it('refresh bypasses the fetched flag so a saved change is visible without a reload', async () => {
    mockGet.mockResolvedValue(
      okResponse([{ id: 'chatDisclaimer', settings: { enabled: true, text: 'first' } }])
    )
    await appInfoStore.fetchCustomerConfig()

    mockGet.mockResolvedValue(
      okResponse([{ id: 'chatDisclaimer', settings: { enabled: true, text: 'second' } }])
    )
    await appInfoStore.refreshCustomerConfig()

    expect('refetchCustomerConfig' in appInfoStore).toBe(false)
    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(getConfigItemSettings(appInfoStore.configs, 'chatDisclaimer')).toMatchObject({
      enabled: true,
      text: 'second',
    })
  })

  it('reports no disclaimer settings when the component is absent from config', async () => {
    mockGet.mockResolvedValue(okResponse([]))

    await appInfoStore.fetchCustomerConfig()

    expect(getConfigItemSettings(appInfoStore.configs, 'chatDisclaimer')).toBeNull()
  })
})

describe('appInfoStore.isReleasePopupDisabled', () => {
  afterEach(() => {
    localStorage.removeItem('disable-release-popup')
  })

  it('returns false when the key is absent', () => {
    expect(appInfoStore.isReleasePopupDisabled()).toBe(false)
  })

  it('returns true when the key is "True"', () => {
    localStorage.setItem('disable-release-popup', 'True')
    expect(appInfoStore.isReleasePopupDisabled()).toBe(true)
  })

  it('returns false when the key holds an unrelated value', () => {
    localStorage.setItem('disable-release-popup', 'False')
    expect(appInfoStore.isReleasePopupDisabled()).toBe(false)
  })
})

describe('appInfoStore.getLLMModels deployment aliases', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([undefined, 'project'])(
    'retains deployment names for %s model lists',
    async (projectId) => {
      mockGet.mockResolvedValue(
        okResponse([
          {
            base_name: 'model',
            deployment_name: 'deployment-alias',
            label: 'Model',
            default: true,
          },
        ])
      )
      const models = await appInfoStore.getLLMModels(projectId)

      expect(models).toEqual([
        expect.objectContaining({ value: 'model', deploymentName: 'deployment-alias' }),
      ])
      expect(mockGet).toHaveBeenCalledWith(
        projectId ? 'v1/llm_models?project_id=project' : 'v1/llm_models'
      )
    }
  )
})

describe('appInfoStore.getAudioModels', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.sttModels = []
    appInfoStore.sttModelsLoaded = false
    appInfoStore.selectedSttModel = ''
    localStorage.removeItem('codemie-stt-model')
  })

  it('maps base_name and label from the API and defaults the selection to the first model', async () => {
    mockGet.mockResolvedValue(
      okResponse([{ base_name: 'whisper', label: 'Whisper' }, { base_name: 'whisper-azure' }])
    )

    const models = await appInfoStore.getAudioModels()

    expect(models).toEqual([
      { value: 'whisper', label: 'Whisper', isDefault: false },
      { value: 'whisper-azure', label: 'whisper-azure', isDefault: false },
    ])
    expect(appInfoStore.selectedSttModel).toBe('whisper')
  })

  it('replaces a stored selection that the API no longer returns', async () => {
    appInfoStore.setSelectedSttModel('removed-model')
    mockGet.mockResolvedValue(okResponse([{ base_name: 'whisper', label: 'Whisper' }]))

    await appInfoStore.getAudioModels()

    expect(appInfoStore.selectedSttModel).toBe('whisper')
  })

  it('requests the models without the global error toast', async () => {
    mockGet.mockResolvedValue(okResponse([{ base_name: 'whisper', label: 'Whisper' }]))

    await appInfoStore.getAudioModels()

    expect(mockGet).toHaveBeenCalledWith('v1/audio_transcription_models', {
      skipErrorHandling: true,
    })
  })

  it('does not refetch when the API returned no models', async () => {
    mockGet.mockResolvedValue(okResponse([]))
    await appInfoStore.getAudioModels()
    mockGet.mockClear()

    await appInfoStore.getAudioModels()

    expect(mockGet).not.toHaveBeenCalled()
  })

  it('shares one request between concurrent calls', async () => {
    mockGet.mockResolvedValue(okResponse([{ base_name: 'whisper', label: 'Whisper' }]))

    await Promise.all([appInfoStore.getAudioModels(), appInfoStore.getAudioModels()])

    expect(mockGet).toHaveBeenCalledTimes(1)
  })

  it('returns an empty list and retries on the next call when the request fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGet.mockRejectedValueOnce(new Error('boom'))

    expect(await appInfoStore.getAudioModels()).toEqual([])
    expect(appInfoStore.sttModelsLoaded).toBe(false)

    mockGet.mockResolvedValue(okResponse([{ base_name: 'whisper', label: 'Whisper' }]))
    await appInfoStore.getAudioModels()

    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(appInfoStore.sttModels).toHaveLength(1)
    consoleError.mockRestore()
  })

  it('does not refetch once models are already loaded', async () => {
    mockGet.mockResolvedValue(okResponse([{ base_name: 'whisper', label: 'Whisper' }]))
    await appInfoStore.getAudioModels()
    mockGet.mockClear()

    await appInfoStore.getAudioModels()

    expect(mockGet).not.toHaveBeenCalled()
  })

  it('leaves an already selected model untouched', async () => {
    appInfoStore.setSelectedSttModel('whisper-azure')
    mockGet.mockResolvedValue(
      okResponse([
        { base_name: 'whisper', label: 'Whisper' },
        { base_name: 'whisper-azure', label: 'Whisper Azure' },
      ])
    )

    await appInfoStore.getAudioModels()

    expect(appInfoStore.selectedSttModel).toBe('whisper-azure')
  })
})

describe('appInfoStore.setSelectedSttModel', () => {
  afterEach(() => {
    localStorage.removeItem('codemie-stt-model')
  })

  it('persists the choice to localStorage', () => {
    appInfoStore.setSelectedSttModel('whisper-azure')

    expect(appInfoStore.selectedSttModel).toBe('whisper-azure')
    expect(localStorage.getItem('codemie-stt-model')).toBe('whisper-azure')
  })

  it('works when passed around as a bare callback', () => {
    const { setSelectedSttModel } = appInfoStore

    setSelectedSttModel('whisper')

    expect(appInfoStore.selectedSttModel).toBe('whisper')
    expect(localStorage.getItem('codemie-stt-model')).toBe('whisper')
  })
})

describe('appInfoStore.fetchAdminLLMCatalog', () => {
  it("asks for the list without the admin's own cohort limit and leaves the web lists alone", async () => {
    vi.clearAllMocks()
    appInfoStore.llmModels = []
    mockGet.mockResolvedValue(
      okResponse([
        { base_name: 'gpt', label: 'GPT' },
        { base_name: 'auto', label: 'Auto', is_router: true },
      ])
    )

    const { models, routers } = await appInfoStore.fetchAdminLLMCatalog(true)

    expect(mockGet).toHaveBeenCalledWith('v1/llm_models', {
      params: { include_all: true, apply_cohort_limit: false },
      skipErrorHandling: true,
    })
    expect(models.map((m) => m.value)).toEqual(['gpt'])
    expect(routers.map((r) => r.value)).toEqual(['auto'])
    expect(appInfoStore.llmModels).toEqual([])
  })
})

describe('appInfoStore.getLLMCatalog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.llmModels = []
    appInfoStore.llmRouters = []
    appInfoStore.llmCatalogModels = []
    appInfoStore.llmCatalogRouters = []
  })

  it('requests include_all, keeps hidden models out and marks CLI-only routers, leaving the web lists alone', async () => {
    mockGet.mockResolvedValue(
      okResponse([
        { base_name: 'gpt-4o', label: 'GPT-4o', default: true },
        { base_name: 'gpt-cli', label: 'GPT CLI', forbidden_for_web: true },
        {
          base_name: 'nano-banana',
          label: 'Nano Banana',
          forbidden_for_web: true,
          supports_image_generation: true,
        },
        { base_name: 'cli-router', label: 'CLI Router', is_router: true, forbidden_for_web: true },
        { base_name: 'web-router', label: 'Web Router', is_router: true, forbidden_for_web: false },
      ])
    )

    const { models, routers } = await appInfoStore.getLLMCatalog()

    expect(mockGet.mock.calls[0][0]).toBe('v1/llm_models?include_all=true')
    // Hidden models include image-generation ones the web uses elsewhere, so none is listed.
    expect(models.map((m) => [m.value, m.cliOnly])).toEqual([['gpt-4o', false]])
    expect(routers.map((r) => [r.value, r.cliOnly])).toEqual([
      ['cli-router', true],
      ['web-router', false],
    ])
    expect(appInfoStore.llmCatalogModels).toHaveLength(1)
    expect(appInfoStore.llmModels).toEqual([])
    expect(appInfoStore.llmRouters).toEqual([])
  })
})

describe('appInfoStore shared customer config request', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.configs = []
    appInfoStore.isConfigFetched = false
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('is not aborted when it is slow: callers wait and get the late config', async () => {
    vi.useFakeTimers()
    let resolve!: (v: unknown) => void
    mockGet.mockReturnValueOnce(
      new Promise((r) => {
        resolve = r
      })
    )

    const pending = appInfoStore.fetchCustomerConfig()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(mockGet.mock.calls[0][1]).toBeUndefined()
    expect(appInfoStore.isConfigFetched).toBe(false)

    const items = [{ id: 'passwordMinLength', settings: { enabled: true, value: 12 } }]
    resolve(okResponse(items))
    await expect(pending).resolves.toEqual(items)
    expect(appInfoStore.isConfigFetched).toBe(true)
  })
})

describe('appInfoStore fetchPasswordMinLength', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    appInfoStore.configs = []
    appInfoStore.isConfigFetched = false
    appInfoStore.passwordMinLength = { status: 'loading', value: null }
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const configWith = (value: unknown) => [
    { id: 'passwordMinLength', settings: { enabled: true, value } },
  ]

  it.each([12, 14])('publishes ready for %s', async (n) => {
    mockGet.mockResolvedValue(okResponse(configWith(n)))

    await appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'ready', value: n })
  })

  it.each([[undefined], [0], [-1], [1.5], ['12']])('publishes absent for %s', async (v) => {
    mockGet.mockResolvedValue(okResponse(configWith(v)))

    await appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'absent', value: null })
  })

  it('publishes absent when the item is missing', async () => {
    mockGet.mockResolvedValue(okResponse([]))

    await appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.passwordMinLength.status).toBe('absent')
  })

  it.each([
    ['the request rejects', () => mockGet.mockRejectedValue(new Error('boom'))],
    ['the payload is not a list', () => mockGet.mockResolvedValue(okResponse({}))],
  ])('publishes error when %s', async (_label, arrange) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    arrange()

    await appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'error', value: null })
  })

  it.each([
    [
      'the item is disabled',
      [{ id: 'passwordMinLength', settings: { enabled: false, value: 12 } }],
    ],
    ['the item has no settings', [{ id: 'passwordMinLength' }]],
  ])('publishes absent when %s', async (_label, items) => {
    mockGet.mockResolvedValue(okResponse(items))

    await appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'absent', value: null })
  })

  it('resets to loading and ignores an attempt that is still in flight', async () => {
    mockGet.mockResolvedValueOnce(okResponse(configWith(12)))
    await appInfoStore.fetchPasswordMinLength()
    let resolveLate!: (v: unknown) => void
    mockGet.mockReturnValueOnce(
      new Promise((r) => {
        resolveLate = r
      })
    )
    const late = appInfoStore.fetchPasswordMinLength()

    appInfoStore.resetPasswordMinLength()
    resolveLate(okResponse(configWith(14)))
    await late

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'loading', value: null })
  })

  it('sends the request without the shared error toast, since Sign Up shows its own error', async () => {
    mockGet.mockResolvedValue(okResponse(configWith(12)))

    await appInfoStore.fetchPasswordMinLength()

    expect(mockGet).toHaveBeenCalledWith(
      'v1/config',
      expect.objectContaining({ skipErrorHandling: true })
    )
  })

  it('aborts the request in flight when it is reset, without logging an error', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGet.mockImplementationOnce(
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () =>
            reject(new DOMException('Canceled', 'AbortError'))
          )
        })
    )
    const pending = appInfoStore.fetchPasswordMinLength()

    appInfoStore.resetPasswordMinLength()
    await pending

    expect(mockGet.mock.calls[0][1].signal.aborted).toBe(true)
    expect(consoleError).not.toHaveBeenCalled()
    expect(appInfoStore.passwordMinLength).toEqual({ status: 'loading', value: null })
  })

  it('aborts the earlier request when a new attempt starts', async () => {
    mockGet.mockReturnValueOnce(new Promise(() => {}))
    mockGet.mockResolvedValueOnce(okResponse(configWith(12)))

    appInfoStore.fetchPasswordMinLength()
    await appInfoStore.fetchPasswordMinLength()

    expect(mockGet.mock.calls[0][1].signal.aborted).toBe(true)
    expect(mockGet.mock.calls[1][1].signal.aborted).toBe(false)
  })

  it('goes back to loading and hides the old number while a new attempt is in flight', async () => {
    mockGet.mockResolvedValueOnce(okResponse(configWith(12)))
    await appInfoStore.fetchPasswordMinLength()
    mockGet.mockReturnValueOnce(new Promise(() => {}))

    appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'loading', value: null })
  })

  it('publishes error and aborts its own request at 10 s when the request never settles', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockGet.mockReturnValue(new Promise(() => {}))

    const pending = appInfoStore.fetchPasswordMinLength()
    await vi.advanceTimersByTimeAsync(10_000)
    await pending

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'error', value: null })
    expect(mockGet.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('sends a fresh request on every call, even while an earlier one is stalled', async () => {
    mockGet.mockReturnValueOnce(new Promise(() => {}))
    mockGet.mockResolvedValueOnce(okResponse(configWith(12)))

    appInfoStore.fetchPasswordMinLength()
    await appInfoStore.fetchPasswordMinLength()

    expect(mockGet).toHaveBeenCalledTimes(2)
    expect(appInfoStore.passwordMinLength).toEqual({ status: 'ready', value: 12 })
  })

  it('does not let an older attempt replace the result of a newer one', async () => {
    let resolveFirst!: (v: unknown) => void
    mockGet.mockReturnValueOnce(
      new Promise((r) => {
        resolveFirst = r
      })
    )
    mockGet.mockResolvedValueOnce(okResponse(configWith(12)))

    const first = appInfoStore.fetchPasswordMinLength()
    await appInfoStore.fetchPasswordMinLength()
    resolveFirst(okResponse(configWith(14)))
    await first

    expect(appInfoStore.passwordMinLength).toEqual({ status: 'ready', value: 12 })
  })

  it('leaves the shared config untouched so other callers are unaffected', async () => {
    mockGet.mockResolvedValue(okResponse(configWith(12)))

    await appInfoStore.fetchPasswordMinLength()

    expect(appInfoStore.configs).toEqual([])
    expect(appInfoStore.isConfigFetched).toBe(false)
  })
})

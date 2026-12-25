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

export { AssistantType } from './assistants'
export { MONTHLY_QUOTA_COPY } from './codeminionQuota'
export { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from './uploadLimits'

export const APP_VERSION = '0.4.6'

export const USER_ID = 'codemie-user-id'

export const ENV = {
  LOCAL: 'local',
  PROD: 'prod',
} as const

export const ROLE_ASSISTANT = 'Assistant'
export const ROLE_USER = 'User'

export const AUTHOR_USER = 'user'
export const AUTHOR_OPERATOR = 'operator'

export const USER_TYPE_EXTERNAL = 'external'
export const USER_TYPE_SERVICE_ACCOUNT = 'service_account'

/** Bulk "View analytics" puts one `users` query key per member in the URL; keep it below URL limits. */
export const MAX_BULK_ANALYTICS_USERS = 100

/** Most users the bulk "set project budget as default" request accepts at once. */
export const MAX_DEFAULT_PROJECT_USERS = 100

export const INDEX_VALIDATION_REGEX_PATTERN = {
  beginsWith: /^(?![_-])/,
  containsChars: /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/,
} as const

export const INDEX_ERROR_MSGS = {
  beginsWithSpecialChars: "Index name can't begin with '_' or '-'",
  containsSpecialChars: "Index name can contain only latin letters, numbers and symbols '-', '_'",
  fileTypeNotSupported: 'Binary extensions are not supported',
  isDotOrDotDot: "Index name cannot be '.' or '..'",
} as const

export const SYSTEM_PROMPT_VARIABLES = ['current_user', 'date'] as const

export const TEXT_EMBEDDING_ADA = 'ada'

export const MIN_TOP_K = 1
export const MAX_TOP_K = 20

export const ABILITIES = {
  READ: 'read',
  WRITE: 'write',
  DELETE: 'delete',
} as const

export const ABILITY_KEY = 'user_abilities'

export const DOCUMENT_SOURCE_KEY = '###SOURCE DOCUMENT###'
export const MARKDOWN_ENABLED_AUTHORS: readonly string[] = [
  'Codemie Thoughts',
  'Browser Take Screenshot',
]
// Generic thoughts saved under any brand name end with this suffix.
export const GENERIC_THOUGHT_SUFFIX = ' Thoughts'
export const THEME_KEY = 'app-theme'
export const DATE_FORMAT_KEY = 'app-date-format'
export const APPEARANCE_KEY = 'app-appearance'
export const DARK_THEME_KEY = 'codemieDark'
export const LIGHT_THEME_KEY = 'codemieLight'
export const CUSTOM_THEME_KEY = 'codemieCustom'

export enum AssistantTab {
  ALL = 'all',
  USER = 'user',
  TEMPLATES = 'templates',
  MARKETPLACE = 'marketplace',
  FAVORITES = 'favorites',
}

export enum SettingsTab {
  PROFILE = 'profile',
  ADMINISTRATION = 'administration',
  ACTIVITY_EVENTS = 'activity_events',
  BUDGETS_MANAGEMENT = 'budgets_management',
  COST_CENTERS_MANAGEMENT = 'cost_centers_management',
  COHORTS_MANAGEMENT = 'cohorts_management',
  CODEMINIONS = 'codeminions',
  PROJECTS_MANAGEMENT = 'projects_management',
  CUSTOMER_CONFIGURATION = 'customer_configuration',
  USERS_MANAGEMENT = 'users_management',
  CATEGORIES_MANAGEMENT = 'categories_management',
  MCP_MANAGEMENT = 'mcp_management',
  PROVIDERS_MANAGEMENT = 'providers_management',
  MODELS_MANAGEMENT = 'models_management',
  AI_ADOPTION_CONFIG = 'ai_adoption_config',
  ANALYTICS = 'analytics',
  AWS_ASSISTANTS = 'aws_assistants',
  AWS_WORKFLOWS = 'aws_workflows',
  AWS_DATA_SOURCES = 'aws_data_sources',
  AWS_GUARDRAILS = 'aws_guardrails',
  AWS_AGENTCORE_RUNTIMES = 'aws_agentcore_runtimes',
  TEAMS_BOT_INTEGRATION = 'teams_bot_integration',
  MARKETPLACE_MANAGEMENT_OVERVIEW = 'marketplace-management-overview',
  MARKETPLACE_MANAGEMENT_ASSISTANTS = 'marketplace-management-assistants',
  MARKETPLACE_MANAGEMENT_CLEANUP = 'marketplace-management-cleanup',
}

export enum ButtonSize {
  SMALL = 'small',
  MEDIUM = 'medium',
  LARGE = 'large',
}

export enum ButtonType {
  BASE = 'base',
  PRIMARY = 'primary',
  ACTION = 'action',
  SECONDARY = 'secondary',
  TERTIARY = 'tertiary',
  DELETE = 'delete',
  MAGICAL = 'magical',
}

export const DECIMAL_PAGINATION_OPTIONS = [
  { value: '10', label: '10 items' },
  { value: '20', label: '20 items' },
  { value: '50', label: '50 items' },
  { value: '100', label: '100 items' },
]

export const DEFAULT_PAGINATION_OPTIONS = [
  { value: '12', label: '12 items' },
  { value: '24', label: '24 items' },
  { value: '45', label: '45 items' },
  { value: '90', label: '90 items' },
]

export const CHECKER_STATUSES = {
  UNDEFINED: 'undefined',
  IN_PROGRESS: 'in-progress',
  FAILED: 'failed',
  SUCCESS: 'success',
  WARNING: 'warning',
} as const

export type CheckerStatus = (typeof CHECKER_STATUSES)[keyof typeof CHECKER_STATUSES]

export { INDEX_TYPES } from '@/constants/dataSources'
export { FEATURE_FLAGS, type FeatureFlag } from '@/constants/featureFlags'
export {
  WORKSPACE_FILE_REFUSED_TEXT,
  WORKSPACE_OLD_RUNTIME_TEXT,
  workspaceRecordRefusalText,
  workspaceSendRefusalText,
  workspaceSizeLimitText,
  workspaceSyncLimitText,
} from '@/constants/workspaceRefusals'

export enum InfoWarningType {
  WARNING = 'warning',
  INFO = 'info',
  ERROR = 'error',
}

export const SHARED = 'shared'
export const NOT_SHARED = 'not_shared'
export const GLOBAL = 'global'
export const CREATED_BY = 'created_by'
export const CATEGORIES = 'categories'

// Sensitive value masking
export const SENSITIVE_VALUE_MASK = '********'

/**
 * The one marker every analytics surface uses for "no figure exists", so `-` always means the same
 * thing wherever it appears.
 */
export const ABSENT_VALUE_MARKER = '-'

export const HTTP_STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
} as const

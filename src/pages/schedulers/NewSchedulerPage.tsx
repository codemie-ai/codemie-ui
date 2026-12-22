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

import { useRef } from 'react'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import PageLayout from '@/components/Layouts/Layout'
import Sidebar from '@/components/Sidebar'
import { ButtonType } from '@/constants'
import { SCHEDULERS } from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import { integrationsStore } from '@/store/integrations'
import { userStore } from '@/store/user'
import { navigateBack } from '@/utils/helpers'
import {
  IntegrationScope,
  parseMemberFormScope,
  parseProjectCapableFormScope,
} from '@/utils/integrationScope'
import toaster from '@/utils/toaster'
import { canUseProjectScope } from '@/utils/user'

import SettingsForm, { SettingsFormRef } from '../integrations/components/SettingsForm/SettingsForm'
import { getErrorMessage } from '../integrations/utils/getErrorMessage'

const NewSchedulerPage = () => {
  const formRef = useRef<SettingsFormRef>(null)
  const {
    currentRoute: {
      value: { query },
    },
  } = useVueRouter()
  const { user } = useSnapshot(userStore)

  const scope = canUseProjectScope(user)
    ? parseProjectCapableFormScope(query.scope)
    : parseMemberFormScope()

  const createScheduler = async (values: Record<string, unknown>, formScope: IntegrationScope) => {
    try {
      await integrationsStore.createSetting(formScope, values)
      toaster.info('Scheduler created successfully')
      navigateBack(SCHEDULERS)
    } catch (error: any) {
      toaster.error(getErrorMessage(error))
    }
  }

  const onBack = () => {
    navigateBack(SCHEDULERS)
  }

  return (
    <div className="flex h-full">
      <Sidebar title="Schedulers" description="Manage your schedulers" />
      <PageLayout
        showBack
        limitWidth
        title="New Scheduler"
        onBack={onBack}
        rightContent={
          <div className="flex justify-end items-center gap-4 max-w-xl mx-auto">
            <Button type={ButtonType.SECONDARY} onClick={onBack}>
              Cancel
            </Button>
            <Button type={ButtonType.PRIMARY} onClick={() => formRef.current?.submit()}>
              Save
            </Button>
          </div>
        }
      >
        {/* The initial scope depends on the profile, so wait for it before mounting the form. */}
        {user && (
          <SettingsForm
            ref={formRef}
            onSubmit={createScheduler}
            showScope
            scope={scope}
            settingType={scope}
            credentialType="scheduler"
            hideType={true}
            hideActions={true}
            onCredentialValuesChange={() => {}}
            onCredentialTypeChange={() => {}}
          />
        )}
      </PageLayout>
    </div>
  )
}

export default NewSchedulerPage

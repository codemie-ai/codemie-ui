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

import { FC, ReactNode } from 'react'

import InfoWarning from '@/components/InfoWarning'
import StatusBadge, { StatusEnum } from '@/components/StatusBadge'
import { InfoWarningType } from '@/constants'
import { COHORTS_MANAGEMENT_MODELS } from '@/constants/routes'
import { useVueRouter } from '@/hooks/useVueRouter'
import { Cohort } from '@/store/cohorts'

import { COHORT_ATTRIBUTES, CohortAttribute } from './cohortAttributes'
import { AttributeValue } from './components/TooltipValue'

const NOT_AVAILABLE = '-'
const PENDING = '...'

// The backend sends "Mixed" itself; null means no member has a value.
const attributeValue = (cohort: Cohort, key: CohortAttribute): ReactNode => {
  if (cohort.status === 'Creating') return PENDING
  const text = cohort.attributes[key] || NOT_AVAILABLE
  return <AttributeValue cohort={cohort} attribute={key} text={text} />
}

const memberCount = (cohort: Cohort): ReactNode => {
  if (cohort.status === 'Creating')
    return <span className="text-text-quaternary">Being resolved</span>
  if (cohort.status === 'Failed') return NOT_AVAILABLE
  return cohort.member_count == null ? NOT_AVAILABLE : cohort.member_count.toLocaleString()
}

interface ModelsValueProps {
  cohort: Cohort
}

const ModelsValue: FC<ModelsValueProps> = ({ cohort }) => {
  if (cohort.status === 'Creating') return PENDING
  if (cohort.status === 'Failed') return NOT_AVAILABLE
  if (!cohort.models?.length) return 'No restriction'
  const defaultModel = cohort.default_model
  const others = cohort.models.filter((model) => model !== defaultModel)
  const ordered = defaultModel ? [defaultModel, ...others] : others
  return ordered.map((model, index) => (
    <span key={model}>
      {index > 0 && ', '}
      {model}
      {model === defaultModel && (
        <span className="ml-1 inline-block align-middle">
          <StatusBadge status={StatusEnum.NotStarted} text="Default" showDot={false} />
        </span>
      )}
    </span>
  ))
}

interface FieldProps {
  label: string
  value: ReactNode
}

const Field: FC<FieldProps> = ({ label, value }) => (
  <div className="min-w-0">
    <div className="mb-1 text-xs text-text-quaternary">{label}</div>
    <div className="break-words text-sm leading-5 text-text-primary">{value}</div>
  </div>
)

interface CardProps {
  id: string
  title: string
  children: ReactNode
}

const Card: FC<CardProps> = ({ id, title, children }) => (
  <section aria-labelledby={id}>
    <h2 id={id} className="mb-3 text-sm font-semibold text-text-primary">
      {title}
    </h2>
    <div className="rounded-lg border border-border-structural bg-surface-base-secondary p-4">
      {children}
    </div>
  </section>
)

const RulesInfo: FC = () => (
  <div className="flex gap-2 rounded-md border border-in-progress-secondary bg-in-progress-tertiary p-3 text-sm text-text-primary">
    <div className="flex flex-col gap-2">
      <p className="font-semibold">How allowed models are applied</p>
      <ol className="list-decimal pl-5">
        <li>Models disabled on the platform are never allowed.</li>
        <li>
          In a project, the person&apos;s own model override decides. Without one, the project
          allowed-models list decides.
        </li>
        <li>The cohort models list decides everywhere else, and in projects that have neither.</li>
      </ol>
      <ul className="list-disc pl-5">
        <li>
          A person in several cohorts may use only the intersection: the models allowed in every one
          of their cohorts.
        </li>
        <li>A cohort with no models assigned places no restriction on that person.</li>
      </ul>
      <p className="font-semibold">Example</p>
      <ul className="list-disc pl-5">
        <li>Cohort A allows Haiku and Sonnet. Cohort B allows Sonnet and Opus.</li>
        <li>A person in both cohorts may use: Sonnet.</li>
      </ul>
    </div>
  </div>
)

interface CohortOverviewSectionProps {
  cohort: Cohort
}

const CohortOverviewSection: FC<CohortOverviewSectionProps> = ({ cohort }) => {
  const router = useVueRouter()

  return (
    <div className="flex flex-col gap-6 pt-5 pb-8">
      {cohort.status === 'Failed' && (
        <InfoWarning
          type={InfoWarningType.ERROR}
          header="Creation failed"
          message={`${
            cohort.failure_reason ?? 'The members could not be resolved'
          }. No limit applies to anyone because of this cohort.`}
        />
      )}
      {cohort.status === 'Creating' && (
        <InfoWarning
          type={InfoWarningType.INFO}
          header="Cohort is being created"
          message="The members are being resolved. No limit applies yet. This page updates when the cohort is ready."
        />
      )}

      <Card id="cohort-card" title="Cohort">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-x-5 gap-y-4">
          <Field label="Name" value={cohort.name} />
          <Field
            label="Type"
            value={
              <StatusBadge
                status={StatusEnum.NotStarted}
                text={cohort.type === 'predefined' ? 'Predefined' : 'Custom'}
                showDot={false}
              />
            }
          />
          <Field label="ID" value={cohort.id} />
          <Field label="Members" value={memberCount(cohort)} />
          {COHORT_ATTRIBUTES.map(({ key, label }) => (
            <Field key={key} label={label} value={attributeValue(cohort, key)} />
          ))}
        </div>
        {cohort.type === 'predefined' && (
          <p className="mt-4 text-sm text-text-quaternary">
            Members follow Enrichment automatically. This cohort cannot be edited or deleted; its
            models can be assigned and cleared on the Models tab.
          </p>
        )}
      </Card>

      <Card id="rules-card" title="Rules summary">
        <div className="mb-4">
          <Field
            label="Models"
            value={
              <>
                <ModelsValue cohort={cohort} />{' '}
                <button
                  type="button"
                  className="text-xs text-text-accent-status hover:text-text-accent-status-hover"
                  onClick={() =>
                    router.push({
                      name: COHORTS_MANAGEMENT_MODELS,
                      params: { cohortId: cohort.id },
                    })
                  }
                >
                  Open Models
                </button>
              </>
            }
          />
        </div>
        <RulesInfo />
      </Card>
    </div>
  )
}

export default CohortOverviewSection

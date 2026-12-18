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

import { MultiSelect as PrimeMultiselect } from 'primereact/multiselect'
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import AIFieldSvg from '@/assets/icons/ai-field.svg?react'
import InfoBox from '@/components/form/InfoBox'
import MultiSelect from '@/components/form/MultiSelect'
import { useIsTruncated } from '@/hooks/useIsTruncated'
import { assistantsStore } from '@/store/assistants'

const MAX_CATEGORIES = 3

interface MarketplaceCategoriesProps {
  value?: string[]
  onChange: (categoryIds: string[]) => void
  isAIGenerated?: boolean
  error?: string
  required?: boolean
  /** False when the caller loads the category list itself. */
  loadOnMount?: boolean
}

interface CategoryOptionProps {
  label: string
  description: string
}

const CategoryOption = ({ label, description }: CategoryOptionProps) => {
  const optionEl = useRef<HTMLParagraphElement>(null)
  const isTruncated = useIsTruncated(optionEl)

  return (
    <div className="flex flex-col">
      <div className="text-sm font-medium">{label}</div>
      {description && (
        <p
          ref={optionEl}
          data-tooltip-id="react-tooltip"
          data-tooltip-class-name="max-w-2xl"
          data-tooltip-content={isTruncated ? description : ''}
          className="text-xs text-text-quaternary mt-0.5 truncate"
        >
          {description}
        </p>
      )}
    </div>
  )
}

const MarketplaceCategories = forwardRef<PrimeMultiselect, MarketplaceCategoriesProps>(
  (
    {
      value,
      onChange,
      isAIGenerated = false,
      error: externalError,
      required = false,
      loadOnMount = true,
    },
    ref
  ) => {
    const [isLoading, setIsLoading] = useState(loadOnMount)
    const [internalError, setInternalError] = useState('')
    const { assistantCategories, getAssistantCategories } = useSnapshot(assistantsStore)

    const categoryOptions = useMemo(() => {
      return assistantCategories.map((cat) => ({
        label: cat.name,
        value: cat.id,
        description: cat.description,
      }))
    }, [assistantCategories])

    type Option = (typeof categoryOptions)[0]

    const handleChange = (categoryIds: string[]) => {
      if (categoryIds?.length > MAX_CATEGORIES)
        setInternalError(`You can select maximum ${MAX_CATEGORIES} categories`)
      else {
        setInternalError('')
        onChange(categoryIds)
      }
    }

    useEffect(() => {
      if (!loadOnMount) return
      const fetchData = async () => {
        try {
          await getAssistantCategories()
        } catch {
          console.error('Failed to load categories')
        } finally {
          setIsLoading(false)
        }
      }

      fetchData()
    }, [])

    return (
      <div className="flex flex-col gap-y-3">
        {isAIGenerated && (
          <div className="text-xs pb-2 text-text-quaternary flex items-center gap-2">
            Categories:
            <AIFieldSvg className="w-4 h-4" />
          </div>
        )}
        <MultiSelect
          showCheckbox
          ref={ref}
          scrollHeight="215px"
          onFilter={() => {}}
          label={isAIGenerated ? undefined : 'Categories'}
          placeholder="Categories"
          options={categoryOptions}
          value={value ?? []}
          error={externalError || internalError}
          required={required}
          loading={isLoading}
          onChange={(e) => handleChange(e.value)}
          renderOption={(option) => <CategoryOption {...(option as Option)} />}
        />
        <InfoBox>Choose up to 3 categories that describe your assistant&apos;s use case.</InfoBox>
      </div>
    )
  }
)

export default MarketplaceCategories

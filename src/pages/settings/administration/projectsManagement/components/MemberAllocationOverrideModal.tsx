// Copyright 2026 EPAM Systems, Inc. ("EPAM")
// Licensed under the Apache License, Version 2.0

import { FC, useCallback, useEffect, useMemo, useState } from 'react'

import Button from '@/components/Button'
import Input from '@/components/form/Input'
import Popup from '@/components/Popup'
import { ButtonSize, ButtonType } from '@/constants'
import { BudgetCategory } from '@/types/entity/budget'
import {
  MemberAllocationOverridePayload,
  ProjectBudget,
  ProjectBudgetMemberAllocation,
} from '@/types/entity/projectBudget'

import {
  getNonNegativeLimitErrors,
  parseBudgetNumber,
  SOFT_EXCEEDS_HARD_MESSAGE,
} from '../../components/projectsManagement/budgetNumber'
import BudgetOverrideCategoryCard, {
  formatBudgetMoney,
  BudgetOverrideField,
} from '../../components/projectsManagement/BudgetOverrideCategoryCard'
import BudgetOverrideCategoryTable from '../../components/projectsManagement/BudgetOverrideCategoryTable'

export interface MemberAllocationOverrideUpdate {
  budgetId: string
  userId: string
  payload: MemberAllocationOverridePayload
  removeOverride?: boolean
}

interface MemberAllocationOverrideModalProps {
  visible: boolean
  userId: string | null
  userName: string | null
  budgets: ProjectBudget[]
  userAllocationsByCategory: Record<string, ProjectBudgetMemberAllocation> | null
  initialCategory?: BudgetCategory | null
  dismissLabel?: string
  onHide: () => void
  onSubmit: (updates: MemberAllocationOverrideUpdate[]) => Promise<void>
}

type LimitField = 'max' | 'soft'
type Draft = Record<BudgetCategory, { max: string; soft: string }>
type Errors = Record<BudgetCategory, { max?: string; soft?: string }>
type Touched = Record<BudgetCategory, { max: boolean; soft: boolean }>

const CATEGORIES: BudgetCategory[] = ['platform', 'cli', 'premium_models']

const CATEGORY_LABELS: Record<BudgetCategory, string> = {
  platform: 'Platform',
  cli: 'CLI',
  premium_models: 'Premium Models',
}

const formatResetNote = (cleared: BudgetCategory[]): string => {
  const names = CATEGORIES.filter((category) => cleared.includes(category)).map(
    (category) => CATEGORY_LABELS[category]
  )
  const list =
    names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return `${list} will return to the project allocation when you save. Final limits are confirmed after saving.`
}

const normalizeNumber = parseBudgetNumber

const emptyDraft = (): Draft =>
  Object.fromEntries(CATEGORIES.map((category) => [category, { max: '', soft: '' }])) as Draft

const emptyTouched = (): Touched =>
  Object.fromEntries(
    CATEGORIES.map((category) => [category, { max: false, soft: false }])
  ) as Touched

const MemberAllocationOverrideModal: FC<MemberAllocationOverrideModalProps> = ({
  visible,
  userId,
  userName,
  budgets,
  userAllocationsByCategory,
  initialCategory: _initialCategory,
  dismissLabel = 'Cancel',
  onHide,
  onSubmit,
}) => {
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [initialDraft, setInitialDraft] = useState<Draft>(emptyDraft)
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Errors>({} as Errors)
  const [touched, setTouched] = useState<Touched>(emptyTouched)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [clearedCategories, setClearedCategories] = useState<BudgetCategory[]>([])
  const [resetActive, setResetActive] = useState(false)
  const [resetSnapshot, setResetSnapshot] = useState<{
    draft: Draft
    touched: Touched
    cleared: BudgetCategory[]
  } | null>(null)

  const budgetByCategory = useMemo(
    () => new Map(budgets.map((budget) => [budget.budget_category, budget])),
    [budgets]
  )

  const getAvailableCapacity = useCallback(
    (category: BudgetCategory, field: BudgetOverrideField) => {
      const budget = budgetByCategory.get(category)
      if (!budget) return null
      const reserved = budget.member_allocations
        .filter((item) => item.allocation_mode === 'fixed' && item.user_id !== userId)
        .reduce(
          (total, item) =>
            total + (field === 'max' ? item.allocated_max_budget : item.allocated_soft_budget),
          0
        )
      return Math.max(0, (field === 'max' ? budget.max_budget : budget.soft_budget) - reserved)
    },
    [budgetByCategory, userId]
  )

  const initialValues = useMemo(() => {
    const values = emptyDraft()
    CATEGORIES.forEach((category) => {
      const budget = budgetByCategory.get(category)
      const allocation = userAllocationsByCategory?.[category]
      const max = allocation?.allocated_max_budget ?? budget?.max_budget ?? 0
      const maxAvailable = getAvailableCapacity(category, 'max')
      values[category] = {
        max: String(maxAvailable == null ? max : Math.min(max, maxAvailable)),
        soft: String(allocation?.allocated_soft_budget ?? budget?.soft_budget ?? 0),
      }
    })
    return values
  }, [budgetByCategory, userAllocationsByCategory, getAvailableCapacity])

  useEffect(() => {
    if (!visible || !userId) return
    setDraft(initialValues)
    setInitialDraft(initialValues)
    setReason('')
    setErrors({} as Errors)
    setTouched(emptyTouched())
    setClearedCategories([])
    setResetActive(false)
    setResetSnapshot(null)
    // Initialize when the modal opens or switches user. A budget refresh after
    // an inline category reset must not discard edits in other categories.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, visible])

  const getChangedCategories = (values: Draft = draft) =>
    CATEGORIES.filter(
      (category) =>
        clearedCategories.includes(category) ||
        normalizeNumber(values[category].max) !== normalizeNumber(initialDraft[category].max) ||
        normalizeNumber(values[category].soft) !== normalizeNumber(initialDraft[category].soft)
    )

  const changedCategories = useMemo(
    () => getChangedCategories(),
    [draft, initialDraft, clearedCategories]
  )
  const isDirty = changedCategories.length > 0
  const hasValidationErrors = Object.values(errors).some(
    (categoryErrors) => categoryErrors && Object.values(categoryErrors).some(Boolean)
  )
  const isSavedFixed = (category: BudgetCategory) =>
    userAllocationsByCategory?.[category]?.allocation_mode === 'fixed'

  const hasSavedOverride = CATEGORIES.some(
    (category) => budgetByCategory.has(category) && isSavedFixed(category)
  )
  const hasNothingToReset = !resetActive && !hasSavedOverride && !isDirty

  const getAllocationState = (category: BudgetCategory) => {
    if (clearedCategories.includes(category)) return 'pending-project' as const
    return isSavedFixed(category) ? ('override' as const) : ('project' as const)
  }

  const getValidationErrors = (nextDraft: Draft, onlyTouched = false) => {
    const nextErrors = {} as Errors
    getChangedCategories(nextDraft).forEach((category) => {
      if (clearedCategories.includes(category)) return
      if (onlyTouched && !touched[category].max && !touched[category].soft) {
        return
      }
      const hard = normalizeNumber(nextDraft[category].max)
      const soft = normalizeNumber(nextDraft[category].soft)
      const categoryErrors: { max?: string; soft?: string } = getNonNegativeLimitErrors(hard, soft)
      if (!categoryErrors.soft && hard != null && soft != null && soft > hard) {
        categoryErrors.soft = SOFT_EXCEEDS_HARD_MESSAGE
      }
      const maxAvailable = getAvailableCapacity(category, 'max')
      if (!categoryErrors.max && hard != null && maxAvailable != null && hard > maxAvailable) {
        categoryErrors.max = `Maximum available: ${formatBudgetMoney(maxAvailable)}`
      }
      const softAvailable = getAvailableCapacity(category, 'soft')
      if (!categoryErrors.soft && soft != null && softAvailable != null && soft > softAvailable) {
        categoryErrors.soft = `Maximum available: ${formatBudgetMoney(softAvailable)}`
      }
      if (Object.keys(categoryErrors).length) nextErrors[category] = categoryErrors
    })
    return nextErrors
  }

  useEffect(() => {
    setErrors(getValidationErrors(draft, true))
    // Validation intentionally follows the edited draft and existing budget capacity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, touched, budgets, userAllocationsByCategory, userId, clearedCategories])

  const validate = () => {
    const nextErrors = getValidationErrors(draft)
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const updateField = (category: BudgetCategory, field: LimitField, value: string) => {
    setDraft((current) => ({ ...current, [category]: { ...current[category], [field]: value } }))
    setTouched((current) => ({
      ...current,
      [category]: { ...current[category], [field]: true },
    }))
    setClearedCategories((current) => current.filter((item) => item !== category))
  }

  const revertField = (category: BudgetCategory, field: LimitField) => {
    setDraft((current) => ({
      ...current,
      [category]: { ...current[category], [field]: initialDraft[category][field] },
    }))
    setTouched((current) => ({
      ...current,
      [category]: { ...current[category], [field]: false },
    }))
    setErrors((current) => ({
      ...current,
      [category]: { ...current[category], [field]: undefined },
    }))
    setClearedCategories((current) => current.filter((item) => item !== category))
  }

  const handleSubmit = async () => {
    if (!userId || !isDirty || !validate()) return
    setIsSubmitting(true)
    try {
      const updates = changedCategories.flatMap((category) => {
        const budget = budgetByCategory.get(category)
        if (!budget) return []
        const values = draft[category]
        return [
          {
            budgetId: budget.budget_id,
            userId,
            payload: {
              allocated_max_budget: normalizeNumber(values.max) ?? 0,
              allocated_soft_budget: normalizeNumber(values.soft) ?? 0,
              override_reason: reason.trim() || null,
            },
            removeOverride: clearedCategories.includes(category),
          },
        ]
      })
      await onSubmit(updates)
      setResetActive(false)
      setResetSnapshot(null)
      onHide()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleProjectAllocation = () => {
    if (resetActive) {
      if (resetSnapshot) {
        setDraft(resetSnapshot.draft)
        setTouched(resetSnapshot.touched)
        setClearedCategories(resetSnapshot.cleared)
      }
      setErrors({} as Errors)
      setResetSnapshot(null)
      setResetActive(false)
      return
    }
    setResetSnapshot({ draft, touched, cleared: clearedCategories })
    const nextDraft = emptyDraft()
    const nextCleared: BudgetCategory[] = []
    CATEGORIES.forEach((category) => {
      const budget = budgetByCategory.get(category)
      if (budget && isSavedFixed(category)) {
        nextDraft[category] = { max: String(budget.max_budget), soft: String(budget.soft_budget) }
        nextCleared.push(category)
      } else {
        nextDraft[category] = { ...initialDraft[category] }
      }
    })
    setDraft(nextDraft)
    setClearedCategories(nextCleared)
    setTouched(emptyTouched())
    setErrors({} as Errors)
    setResetActive(true)
  }

  return (
    <Popup
      visible={visible}
      onHide={onHide}
      header={`Budget Override — ${userName || userId || ''}`}
      footerContent={
        <div className="flex w-full items-center justify-between gap-3">
          <div>
            <Button
              size={ButtonSize.SMALL}
              variant={ButtonType.SECONDARY}
              onClick={handleToggleProjectAllocation}
              disabled={isSubmitting || hasNothingToReset}
            >
              {resetActive ? 'Undo' : 'Use project allocation'}
            </Button>
          </div>
          <div className="flex gap-3">
            <Button
              size={ButtonSize.SMALL}
              variant={ButtonType.SECONDARY}
              onClick={onHide}
              disabled={isSubmitting}
            >
              {dismissLabel}
            </Button>
            <Button
              size={ButtonSize.SMALL}
              variant={ButtonType.PRIMARY}
              onClick={handleSubmit}
              disabled={isSubmitting || !isDirty || hasValidationErrors}
            >
              {isSubmitting ? 'Saving…' : 'Save Override'}
            </Button>
          </div>
        </div>
      }
      limitWidth
      className="w-full !max-w-3xl"
      bodyClassName="max-h-[70vh] overflow-y-auto"
      withBorderBottom={false}
    >
      <div className="space-y-4">
        <BudgetOverrideCategoryTable hasActionRow={false}>
          {CATEGORIES.filter((category) => budgetByCategory.has(category)).map((category) => {
            const categoryErrors = errors[category] ?? {}
            const maxDirty =
              normalizeNumber(draft[category].max) !== normalizeNumber(initialDraft[category].max)
            const softDirty =
              normalizeNumber(draft[category].soft) !== normalizeNumber(initialDraft[category].soft)

            return (
              <BudgetOverrideCategoryCard
                key={category}
                category={category}
                maxValue={draft[category].max}
                softValue={draft[category].soft}
                maxAvailable={getAvailableCapacity(category, 'max')}
                softAvailable={getAvailableCapacity(category, 'soft')}
                maxError={categoryErrors.max}
                softError={categoryErrors.soft}
                maxDirty={maxDirty}
                softDirty={softDirty}
                maxId={`${category}-max-budget`}
                softId={`${category}-soft-budget`}
                onMaxChange={(value) => updateField(category, 'max', value)}
                onSoftChange={(value) => updateField(category, 'soft', value)}
                onRevert={(field) => revertField(category, field)}
                allocationState={getAllocationState(category)}
                hasActionRow={false}
              />
            )
          })}
        </BudgetOverrideCategoryTable>
        {clearedCategories.length > 0 && (
          <p className="text-xs text-text-quaternary">{formatResetNote(clearedCategories)}</p>
        )}
        <Input
          id="override_reason"
          label="Override reason"
          placeholder="Reason for this override (optional)"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
    </Popup>
  )
}

export default MemberAllocationOverrideModal

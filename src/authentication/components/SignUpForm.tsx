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

import { yupResolver } from '@hookform/resolvers/yup'
import React, { useEffect, useState, useMemo } from 'react'
import { useForm, Controller, UseFormSetError } from 'react-hook-form'
import { Tooltip } from 'react-tooltip'

import CheckSvg from '@/assets/icons/check.svg?react'
import CrossSvg from '@/assets/icons/cross.svg?react'
import InfoSvg from '@/assets/icons/info.svg?react'
import Button from '@/components/Button'
import Input from '@/components/form/Input/Input'
import { PASSWORD_REQUIREMENT_LABELS, passwordMinLengthLabel } from '@/constants/validation'
import { PasswordMinLengthState } from '@/store/appInfo'
import { SignUpFormData } from '@/types/auth'
import { createSignUpSchema, validatePassword } from '@/utils/validation'

import PasswordToggleButton from './PasswordToggleButton'

interface SignUpFormProps {
  onSubmit: (
    data: SignUpFormData,
    setError: UseFormSetError<SignUpFormData>
  ) => void | Promise<void>
  isLoading?: boolean
  minLength: number | null
  status: PasswordMinLengthState['status']
}

const SignUpForm: React.FC<SignUpFormProps> = ({
  onSubmit,
  isLoading = false,
  minLength,
  status,
}) => {
  const [showPassword, setShowPassword] = useState(false)

  const schema = useMemo(() => createSignUpSchema({ minLength }), [minLength])

  const {
    control,
    handleSubmit,
    watch,
    getValues,
    setError,
    trigger,
    formState: { errors, isValid },
  } = useForm<SignUpFormData>({
    resolver: yupResolver(schema),
    mode: 'onChange',
    defaultValues: {
      username: '',
      email: '',
      password: '',
    },
  })

  // A typed password is revalidated whenever the minimum arrives, changes or becomes unknown again,
  // so a length error from the previous minimum never lingers
  useEffect(() => {
    if (getValues('password')) trigger('password')
  }, [minLength, trigger, getValues])

  const password = watch('password')
  const passwordValidation = useMemo(
    () => validatePassword(password, { minLength }),
    [password, minLength]
  )

  return (
    <form
      onSubmit={handleSubmit((data) => onSubmit(data, setError))}
      className="flex flex-col gap-6 w-[400px]"
      autoComplete="new-password"
    >
      {/* Username Input */}
      <Controller
        name="username"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            type="text"
            placeholder="Username"
            disabled={isLoading}
            autoComplete="off"
            error={errors.username?.message}
            errorClassName="!text-xs !text-error"
            aria-label="Username"
            aria-required="true"
            aria-invalid={!!errors.username}
          />
        )}
      />

      {/* Email Input */}
      <Controller
        name="email"
        control={control}
        render={({ field }) => (
          <Input
            {...field}
            type="email"
            placeholder="Email"
            disabled={isLoading}
            autoComplete="new-password"
            error={errors.email?.message}
            errorClassName="!text-xs !text-error"
            aria-label="Email address"
            aria-required="true"
            aria-invalid={!!errors.email}
          />
        )}
      />

      {/* Password Input */}
      <div className="relative">
        <Controller
          name="password"
          control={control}
          render={({ field }) => (
            <Input
              {...field}
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              disabled={isLoading}
              autoComplete="new-password"
              error={errors.password?.message}
              errorClassName="!text-xs !text-error"
              aria-label="Password"
              aria-required="true"
              aria-invalid={!!errors.password}
              aria-describedby="password-requirements"
            >
              <PasswordToggleButton
                showPassword={showPassword}
                onToggle={() => setShowPassword(!showPassword)}
                disabled={isLoading}
                className="right-12"
              />

              {/* Info icon */}
              <div
                data-tooltip-id="password-rules-tooltip"
                className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center cursor-help z-10"
                role="button"
                tabIndex={0}
                aria-label="Show password requirements"
              >
                <InfoSvg className="w-4 h-4 text-text-quaternary hover:text-text-primary transition" />
              </div>

              <Tooltip
                id="password-rules-tooltip"
                place="right"
                offset={22}
                openEvents={{ mouseover: true }}
                className="z-[10000] !bg-surface-base-secondary border border-border-structural !text-text-primary !px-4 !py-3 !rounded-lg !opacity-100 !transition-none"
                clickable
                role="tooltip"
              >
                <div className="w-56" id="password-requirements">
                  <p className="text-sm font-medium text-text-primary mb-3">
                    Password must contain:
                  </p>
                  <ul className="space-y-2">
                    <li className="flex items-center gap-2">
                      {passwordValidation.hasNumber ? (
                        <CheckSvg
                          className="w-4 h-4 text-success-primary flex-shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <CrossSvg
                          className="w-4 h-4 text-failed-secondary flex-shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm text-text-quaternary">
                        {PASSWORD_REQUIREMENT_LABELS.NUMBER}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {passwordValidation.hasUppercase ? (
                        <CheckSvg
                          className="w-4 h-4 text-success-primary flex-shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <CrossSvg
                          className="w-4 h-4 text-failed-secondary flex-shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm text-text-quaternary">
                        {PASSWORD_REQUIREMENT_LABELS.UPPERCASE}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {passwordValidation.hasLowercase ? (
                        <CheckSvg
                          className="w-4 h-4 text-success-primary flex-shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <CrossSvg
                          className="w-4 h-4 text-failed-secondary flex-shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm text-text-quaternary">
                        {PASSWORD_REQUIREMENT_LABELS.LOWERCASE}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      {passwordValidation.hasMinLength ? (
                        <CheckSvg
                          className="w-4 h-4 text-success-primary flex-shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <CrossSvg
                          className="w-4 h-4 text-failed-secondary flex-shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm text-text-quaternary">
                        {status === 'ready' && minLength !== null
                          ? passwordMinLengthLabel(minLength)
                          : PASSWORD_REQUIREMENT_LABELS.MIN_LENGTH}
                      </span>
                    </li>
                  </ul>
                </div>
              </Tooltip>
            </Input>
          )}
        />
      </div>

      <Button
        buttonType="submit"
        className="w-fit ml-auto"
        isLoading={isLoading}
        disabled={!isValid || isLoading || status !== 'ready'}
        aria-label="Create account"
      >
        Sign Up
      </Button>
    </form>
  )
}

export default SignUpForm

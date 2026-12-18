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

import * as Yup from 'yup'

import {
  passwordMinLengthMessage,
  VALIDATION_CONSTRAINTS,
  VALIDATION_MESSAGES,
  VALIDATION_PATTERNS,
} from '@/constants/validation'
import { PasswordValidationResult } from '@/types/auth'

/**
 * Length in Unicode code points, the way the backend counts it (Python len), so an emoji is one
 * character here too instead of two UTF-16 units.
 */
export const codePointLength = (value: string): number => Array.from(value).length

/**
 * Validates password against all requirements
 * @param password - Password string to validate
 * @param options.minLength - Backend-configured minimum length; null while unknown (rule unmet)
 * @returns Validation result with individual checks and met count
 */
export const validatePassword = (
  password: string,
  { minLength }: { minLength: number | null }
): PasswordValidationResult => {
  const isEmpty = !password || password.length === 0

  // If empty, show all as not met (neutral state)
  if (isEmpty) {
    return {
      hasNumber: false,
      hasUppercase: false,
      hasLowercase: false,
      hasMinLength: false,
      metCount: 0,
      total: VALIDATION_CONSTRAINTS.PASSWORD_REQUIREMENTS_TOTAL,
    }
  }

  // Validate password against all requirements
  const hasNumber = VALIDATION_PATTERNS.PASSWORD_NUMBER.test(password)
  const hasUppercase = VALIDATION_PATTERNS.PASSWORD_UPPERCASE.test(password)
  const hasLowercase = VALIDATION_PATTERNS.PASSWORD_LOWERCASE.test(password)
  const hasMinLength = minLength !== null && codePointLength(password) >= minLength

  const metCount = [hasNumber, hasUppercase, hasLowercase, hasMinLength].filter(Boolean).length

  return {
    hasNumber,
    hasUppercase,
    hasLowercase,
    hasMinLength,
    metCount,
    total: VALIDATION_CONSTRAINTS.PASSWORD_REQUIREMENTS_TOTAL,
  }
}

/**
 * Sign Up schema. The length rule applies only once the backend minimum is known; until then
 * the form keeps submit blocked through its own status.
 */
export const createSignUpSchema = ({ minLength }: { minLength: number | null }) => {
  const base = Yup.string()
  const withLength =
    minLength === null
      ? base
      : base.test(
          'min-code-points',
          passwordMinLengthMessage(minLength),
          (value) => codePointLength(value ?? '') >= minLength
        )

  return Yup.object().shape({
    username: Yup.string()
      .trim()
      .required(VALIDATION_MESSAGES.NAME_REQUIRED)
      .min(VALIDATION_CONSTRAINTS.USERNAME_MIN_LENGTH, VALIDATION_MESSAGES.USERNAME_MIN_LENGTH)
      .max(VALIDATION_CONSTRAINTS.USERNAME_MAX_LENGTH, VALIDATION_MESSAGES.USERNAME_MAX_LENGTH)
      .matches(VALIDATION_PATTERNS.NAME_ALLOWED_CHARS, VALIDATION_MESSAGES.NAME_INVALID_CHARS),
    email: Yup.string()
      .max(254, VALIDATION_MESSAGES.EMAIL_INVALID)
      .matches(VALIDATION_PATTERNS.EMAIL, VALIDATION_MESSAGES.EMAIL_INVALID)
      .required(VALIDATION_MESSAGES.EMAIL_REQUIRED),
    password: withLength
      .matches(VALIDATION_PATTERNS.PASSWORD_NUMBER, VALIDATION_MESSAGES.PASSWORD_NUMBER)
      .matches(VALIDATION_PATTERNS.PASSWORD_UPPERCASE, VALIDATION_MESSAGES.PASSWORD_UPPERCASE)
      .matches(VALIDATION_PATTERNS.PASSWORD_LOWERCASE, VALIDATION_MESSAGES.PASSWORD_LOWERCASE)
      .required(VALIDATION_MESSAGES.PASSWORD_REQUIRED),
  })
}

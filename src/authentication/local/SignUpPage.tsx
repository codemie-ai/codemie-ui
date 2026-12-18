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

import React, { useEffect, useState } from 'react'
import { UseFormSetError } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { useSnapshot } from 'valtio'

import Button from '@/components/Button'
import StandaloneLayout from '@/components/Layouts/StandaloneLayout'
import { appInfoStore } from '@/store/appInfo'
import { authStore } from '@/store/auth'
import { SignUpFormData } from '@/types/auth'
import toaster from '@/utils/toaster'
import { cn } from '@/utils/utils'
import { ValidationError } from '@/utils/validationError'

import SignUpForm from '../components/SignUpForm'

const RETRY_MESSAGES = {
  loading: 'Loading the password requirements...',
  error: 'Could not load the password requirements. Check your connection and try again.',
  absent: 'The password setting is not available right now. Try again later.',
} as const

const SignUpPage: React.FC = () => {
  const navigate = useNavigate()
  const { loading } = useSnapshot(authStore)
  const appInfo = useSnapshot(appInfoStore)
  const { status, value: minLength } = appInfo.passwordMinLength

  // Keeps the Retry block on screen while its own attempt is in flight
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    appInfoStore.fetchPasswordMinLength()
    return () => appInfoStore.resetPasswordMinLength()
  }, [])

  useEffect(() => {
    if (status !== 'loading') setRetrying(false)
  }, [status])

  const handleSignUp = async (data: SignUpFormData, setError: UseFormSetError<SignUpFormData>) => {
    try {
      await authStore.register({
        email: data.email,
        username: data.username,
        password: data.password,
      })
      navigate('/')
    } catch (e) {
      if (e instanceof ValidationError) {
        const items = e.fieldErrors
          .map(({ msg }) => `<li class="mt-1.5">${msg.charAt(0).toUpperCase() + msg.slice(1)}</li>`)
          .join('')
        toaster.error(`Validation error<br><ul>${items}</ul>`)
        e.fieldErrors.forEach(({ field, msg }) => {
          setError(field as keyof SignUpFormData, { message: msg })
        })
      } else if (e instanceof Error) {
        toaster.error(e.message)
      }
    }
  }

  return (
    <StandaloneLayout
      headerContent={
        <div className="flex items-center gap-3">
          <span className="text-base leading-6 text-text-quaternary">Already have an account?</span>
          <Button
            type="secondary"
            size="medium"
            className="with-content"
            onClick={() => navigate('/auth/sign-in')}
          >
            Sign In
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-semibold text-text-primary mb-2">Sign Up</h1>
          <p className="text-sm text-text-quaternary">Create an account to get started.</p>
        </div>

        {status !== 'ready' && (
          <div className="mb-6 flex w-[400px] flex-col items-start gap-3">
            {/* One region stays mounted through every state, so only its text changes */}
            <p
              className={cn(
                'text-sm',
                status === 'loading' ? 'text-text-quaternary' : 'text-failed-secondary'
              )}
              aria-live={status === 'loading' ? 'polite' : 'assertive'}
              aria-atomic="true"
            >
              {RETRY_MESSAGES[status]}
            </p>
            {/* aria-disabled, not disabled, keeps keyboard focus on Retry while its request runs */}
            {(status !== 'loading' || retrying) && (
              <Button
                type="secondary"
                size="medium"
                className={cn(status === 'loading' && 'opacity-50 cursor-not-allowed')}
                aria-disabled={status === 'loading' || undefined}
                onClick={() => {
                  if (status === 'loading') return
                  setRetrying(true)
                  appInfoStore.fetchPasswordMinLength()
                }}
              >
                Retry
              </Button>
            )}
          </div>
        )}

        <SignUpForm
          onSubmit={handleSignUp}
          isLoading={loading}
          minLength={minLength}
          status={status}
        />
      </div>
    </StandaloneLayout>
  )
}

export default SignUpPage

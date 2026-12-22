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

import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'

import { appInfoStore } from '@/store/appInfo'
import { authStore } from '@/store/auth'
import { mockAPI, navigate } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'
import toaster from '@/utils/toaster'
import { ValidationError } from '@/utils/validationError'

const TEST_USERNAME = 'John Doe'
const TEST_EMAIL = 'test@example.com'

// Mixed-case password with a digit of the given length
const makePassword = (length: number) => 'Aa1'.padEnd(length, 'x')

const TEST_VALID_PASSWORD = makePassword(13)

const lengthItem = (value: unknown) => [
  { id: 'passwordMinLength', settings: { enabled: true, value } },
]

const configResponse = (items: unknown) => new Response(JSON.stringify(items), { status: 200 })

type FetchMock = Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>

const requestUrl = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

let restoreFetch: (() => void) | null = null

/**
 * Answers v1/config through the real HTTP client (api -> fetch) with a controllable response,
 * so a test sees the init (including the abort signal) that reaches the network boundary.
 * Every other request keeps the shared fetch mock's own answer. The shared mock is already a
 * vi.fn, so its implementation is swapped and put back in afterEach instead of using spyOn.
 */
const stubConfigFetch = (impl: (init?: RequestInit) => Promise<Response>) => {
  const handler = vi.fn(impl)
  const fetchMock = globalThis.fetch as unknown as FetchMock
  const original = fetchMock.getMockImplementation()
  fetchMock.mockImplementation((input, init) => {
    return requestUrl(input).endsWith('/v1/config') ? handler(init) : original!(input, init)
  })
  restoreFetch = () => fetchMock.mockImplementation(original!)
  return handler
}

const paste = async (
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  text: string
) => {
  await user.click(field)
  await user.paste(text)
}

const getCreateButton = () => screen.getByRole('button', { name: 'Create account' })

const showRequirements = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.hover(screen.getByRole('button', { name: 'Show password requirements' }))
}

describe('SignUpPage — Integration', () => {
  beforeEach(() => {
    mockAPI('GET', 'v1/config', lengthItem(12))
  })

  afterEach(() => {
    restoreFetch?.()
    restoreFetch = null
    vi.restoreAllMocks()
  })

  const fillAndSubmit = async () => {
    const user = userEvent.setup()
    renderPage('/auth/sign-up')

    await paste(user, screen.getByLabelText('Username'), TEST_USERNAME)
    await paste(user, screen.getByLabelText('Email address'), TEST_EMAIL)
    await user.type(screen.getByLabelText('Password'), TEST_VALID_PASSWORD)

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create account' })).not.toBeDisabled()
    )

    await user.click(screen.getByRole('button', { name: 'Create account' }))
  }

  it('renders sign up page with all required elements', () => {
    renderPage('/auth/sign-up')

    expect(screen.getByLabelText('Username')).toBeInTheDocument()
    expect(screen.getByLabelText('Email address')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sign Up' })).toBeInTheDocument()
    expect(screen.getByText('Create an account to get started.')).toBeInTheDocument()
  })

  it('navigates to /auth/sign-in when "Sign In" header button is clicked', async () => {
    const user = userEvent.setup()
    renderPage('/auth/sign-up')

    await user.click(screen.getByRole('button', { name: 'Sign In' }))

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('/auth/sign-in')
    })
  })

  it('navigates to / on successful registration', async () => {
    mockAPI('POST', 'v1/local-auth/register', {})

    await fillAndSubmit()

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('/')
    })
  })

  it('shows error toast when register API fails with a generic error', async () => {
    mockAPI('POST', 'v1/local-auth/register', { error: { message: 'Email already in use' } }, 401)

    await fillAndSubmit()

    await waitFor(() => {
      expect(toaster.error).toHaveBeenCalledWith('Email already in use')
    })
  })

  it('shows validation error toast and sets field errors on API validation failure', async () => {
    mockAPI(
      'POST',
      'v1/local-auth/register',
      {
        error: {
          details: [
            { loc: ['body', 'email'], msg: 'email already registered' },
            { loc: ['body', 'username'], msg: 'username already taken' },
          ],
        },
      },
      422
    )

    await fillAndSubmit()

    await waitFor(() => {
      expect(toaster.error).toHaveBeenCalledWith(
        expect.stringContaining('Email already registered')
      )
    })

    await waitFor(() => {
      expect(screen.getByText('email already registered')).toBeInTheDocument()
    })
  })

  describe('backend password minimum length', () => {
    const fillAll = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
      await paste(user, screen.getByLabelText('Username'), TEST_USERNAME)
      await paste(user, screen.getByLabelText('Email address'), TEST_EMAIL)
      await user.type(screen.getByLabelText('Password'), value)
    }

    it('shows the configured minimum and submits a password of exactly that length', async () => {
      const register = vi.spyOn(authStore, 'register').mockResolvedValue(undefined as never)
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      await fillAll(user, makePassword(12))
      await showRequirements(user)

      expect(await screen.findByText('Min. 12 characters')).toBeInTheDocument()
      await waitFor(() => expect(getCreateButton()).not.toBeDisabled())
      await user.click(getCreateButton())
      await waitFor(() => expect(register).toHaveBeenCalledTimes(1))
    })

    it('rejects 13 characters when the minimum is 14 and never calls register', async () => {
      mockAPI('GET', 'v1/config', lengthItem(14))
      const register = vi.spyOn(authStore, 'register').mockResolvedValue(undefined as never)
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      await fillAll(user, makePassword(13))
      await showRequirements(user)

      expect(await screen.findByText('Min. 14 characters')).toBeInTheDocument()
      expect(getCreateButton()).toBeDisabled()
      await user.click(getCreateButton())
      expect(register).not.toHaveBeenCalled()
    })

    it('keeps Sign Up disabled and shows no number while the config is loading', async () => {
      stubConfigFetch(() => new Promise<Response>(() => {}))
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      await fillAll(user, TEST_VALID_PASSWORD)
      await showRequirements(user)

      expect(getCreateButton()).toBeDisabled()
      const row = await screen.findByText('Minimum length')
      expect(row.textContent).not.toMatch(/\d/)
      // The first attempt says why the button is disabled, without offering Retry yet
      expect(screen.getByText('Loading the password requirements...')).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    })

    it('cancels the request and shows no error when the visitor leaves while it is pending', async () => {
      const config = stubConfigFetch(() => new Promise<Response>(() => {}))
      const page = renderPage('/auth/sign-up')
      await waitFor(() => expect(config).toHaveBeenCalledTimes(1))

      page.unmount()

      expect(config.mock.calls[0][0]?.signal?.aborted).toBe(true)
      expect(toaster.error).not.toHaveBeenCalled()
    })

    it('shows an error with Retry on a failed request and recovers on a successful Retry', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      let resolveRetry!: (value: Response) => void
      const config = stubConfigFetch(() => Promise.reject(new Error('network down')))
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      await fillAll(user, TEST_VALID_PASSWORD)
      expect(await screen.findByText(/Could not load the password requirements/)).toBeVisible()
      expect(getCreateButton()).toBeDisabled()

      config.mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            resolveRetry = resolve
          })
      )
      await user.click(screen.getByRole('button', { name: 'Retry' }))
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Retry' })).toHaveAttribute(
          'aria-disabled',
          'true'
        )
      )
      // Loading is a polite status, only a failure is announced assertively
      expect(screen.getByText('Loading the password requirements...')).toHaveAttribute(
        'aria-live',
        'polite'
      )

      await act(async () => {
        resolveRetry(configResponse(lengthItem(12)))
      })

      await waitFor(() => expect(getCreateButton()).not.toBeDisabled())
      expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    })

    it('keeps keyboard focus on Retry while it loads and when the request fails again', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      let failRetry!: () => void
      const config = stubConfigFetch(() => Promise.reject(new Error('network down')))
      const user = userEvent.setup()
      renderPage('/auth/sign-up')
      const retry = await screen.findByRole('button', { name: 'Retry' })

      config.mockImplementation(
        () =>
          new Promise<Response>((_resolve, reject) => {
            failRetry = () => reject(new Error('network down'))
          })
      )
      retry.focus()
      await user.keyboard('{Enter}')
      await waitFor(() => expect(retry).toHaveAttribute('aria-disabled', 'true'))
      expect(retry).toHaveFocus()

      // Pressing it again while loading sends nothing
      await user.keyboard('{Enter}')
      expect(config).toHaveBeenCalledTimes(2)

      await act(async () => {
        failRetry()
      })
      await waitFor(() => expect(retry).not.toHaveAttribute('aria-disabled'))
      expect(screen.getByRole('button', { name: 'Retry' })).toBe(retry)
      expect(retry).toHaveFocus()
    })

    it.each([
      ['the item is missing', []],
      ['the value is a string', lengthItem('12')],
    ])('shows the unavailable message with Retry when %s', async (_label, items) => {
      mockAPI('GET', 'v1/config', items)
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      await fillAll(user, TEST_VALID_PASSWORD)

      expect(await screen.findByText(/password setting is not available/)).toBeVisible()
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
      expect(getCreateButton()).toBeDisabled()
    })

    it('recovers with Retry when the first request stalls, and ignores its late result', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        let resolveFirst!: (value: Response) => void
        const config = stubConfigFetch(
          () =>
            new Promise<Response>((resolve) => {
              resolveFirst = resolve
            })
        )
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
        renderPage('/auth/sign-up')
        await waitFor(() => expect(config).toHaveBeenCalledTimes(1))

        await act(async () => {
          await vi.advanceTimersByTimeAsync(10_000)
        })
        expect(await screen.findByText(/Could not load the password requirements/)).toBeVisible()
        expect(config.mock.calls[0][0]?.signal?.aborted).toBe(true)

        config.mockImplementation(() => Promise.resolve(configResponse(lengthItem(12))))
        await user.click(screen.getByRole('button', { name: 'Retry' }))
        await waitFor(() => expect(config).toHaveBeenCalledTimes(2))
        await waitFor(() =>
          expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
        )

        // The stalled attempt finally answers with a different minimum
        await act(async () => {
          resolveFirst(configResponse(lengthItem(14)))
        })
        await showRequirements(user)
        expect(await screen.findByText('Min. 12 characters')).toBeInTheDocument()
        expect(screen.queryByText('Min. 14 characters')).not.toBeInTheDocument()
      } finally {
        vi.useRealTimers()
      }
    })

    it('refetches the minimum when Sign Up is opened again in the same tab', async () => {
      const user = userEvent.setup()
      const first = renderPage('/auth/sign-up')
      await fillAll(user, makePassword(12))
      await waitFor(() => expect(getCreateButton()).not.toBeDisabled())
      first.unmount()
      // Leaving the page drops the old minimum, so the next visit cannot render it before refetching
      expect(appInfoStore.passwordMinLength).toEqual({ status: 'loading', value: null })

      // The server minimum was raised while the tab stayed open
      let resolveFresh!: (value: Response) => void
      const config = stubConfigFetch(
        () =>
          new Promise<Response>((resolve) => {
            resolveFresh = resolve
          })
      )
      renderPage('/auth/sign-up')
      await waitFor(() => expect(config).toHaveBeenCalledTimes(1))
      await fillAll(user, makePassword(12))
      await showRequirements(user)

      // Until the fresh response arrives the old number is hidden and submit is blocked
      expect((await screen.findByText('Minimum length')).textContent).not.toMatch(/\d/)
      expect(getCreateButton()).toBeDisabled()

      await act(async () => {
        resolveFresh(configResponse(lengthItem(14)))
      })

      expect(await screen.findByText('Min. 14 characters')).toBeInTheDocument()
      expect(getCreateButton()).toBeDisabled()
    })

    it('keeps Sign Up disabled for 11 code points with an emoji at minimum 12 and sends nothing', async () => {
      const register = vi.spyOn(authStore, 'register').mockResolvedValue(undefined as never)
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      // 12 UTF-16 units but 11 code points: the server would reject it
      await fillAll(user, `${makePassword(10)}😀`)
      await showRequirements(user)

      expect(await screen.findByText('Min. 12 characters')).toBeInTheDocument()
      expect(getCreateButton()).toBeDisabled()
      await user.click(getCreateButton())
      expect(register).not.toHaveBeenCalled()
    })

    it('enables Sign Up at exactly 12 code points when one is an emoji', async () => {
      const user = userEvent.setup()
      renderPage('/auth/sign-up')

      await fillAll(user, `${makePassword(11)}😀`)

      await waitFor(() => expect(getCreateButton()).not.toBeDisabled())
    })

    it.each([
      ['password', 'Password'],
      ['email', 'Email address'],
    ] as const)(
      're-enables Sign Up after a 422 on %s once that field is edited',
      async (field, label) => {
        vi.spyOn(authStore, 'register').mockRejectedValueOnce(
          new ValidationError([{ field, msg: 'rejected by server' }])
        )
        const user = userEvent.setup()
        renderPage('/auth/sign-up')

        await fillAll(user, makePassword(12))
        await waitFor(() => expect(getCreateButton()).not.toBeDisabled())
        await user.click(getCreateButton())
        await waitFor(() => expect(getCreateButton()).toBeDisabled())

        await user.type(screen.getByLabelText(label), 'z')

        await waitFor(() => expect(getCreateButton()).not.toBeDisabled())
      }
    )
  })
})

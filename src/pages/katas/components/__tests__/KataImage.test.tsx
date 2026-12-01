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

import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { generateAssistantAvatarDataUrl } from '@/utils/assistantAvatar'

import KataImage from '../KataImage'

vi.mock('@/assets/images/ai-avatar.png', () => ({
  default: 'ai-avatar.png',
}))

vi.mock('@/hooks/useFeatureFlags', () => ({
  useFeatureFlag: vi.fn(() => [false]),
}))

vi.mock('@/utils/assistantAvatar', () => ({
  generateAssistantAvatarDataUrl: vi.fn(() => 'generated-url'),
}))

describe('KataImage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useFeatureFlag).mockReturnValue([false] as any)
  })

  it('shows the default image when the kata has no image', () => {
    render(<KataImage src={null} name="Kata" className="" />)

    expect(screen.getByAltText('Kata')).toHaveAttribute('src', 'ai-avatar.png')
  })

  it('shows generated initials when the generated avatars flag is enabled', () => {
    vi.mocked(useFeatureFlag).mockReturnValue([true] as any)

    render(<KataImage src={null} name="Kata Title" className="" />)

    expect(generateAssistantAvatarDataUrl).toHaveBeenCalledWith('Kata Title')
    expect(screen.getByAltText('Kata Title')).toHaveAttribute('src', 'generated-url')
  })

  it('uses the bundled copy of a known AI/Run asset', () => {
    render(
      <KataImage
        src="https://epam-gen-ai-run.github.io/ai-run-install/docs/assets/ai/ai-run-codemie-logo-dark_bg.svg"
        name="Kata"
        className=""
      />
    )

    const src = screen.getByAltText('Kata').getAttribute('src') ?? ''
    expect(src).not.toContain('github.io')
    expect(src).toContain('ai-run-codemie-logo-dark_bg')
  })

  it('switches to the fallback image when the image fails to load', () => {
    render(<KataImage src="https://example.com/missing.png" name="Kata" className="" />)

    fireEvent.error(screen.getByAltText('Kata'))

    expect(screen.getByAltText('Kata')).toHaveAttribute('src', 'ai-avatar.png')
  })
})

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

import { useState } from 'react'

import aiAvatarImage from '@/assets/images/ai-avatar.png'
import { useFeatureFlag } from '@/hooks/useFeatureFlags'
import { generateAssistantAvatarDataUrl } from '@/utils/assistantAvatar'
import { resolveIconUrl } from '@/utils/iconUrl'

interface KataImageProps {
  src?: string | null
  name: string
  className: string
}

const KataImage = ({ src, name, className }: KataImageProps) => {
  const [isGeneratedAvatarsEnabled] = useFeatureFlag('features:generatedAssistantIcons')
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const fallbackSrc = isGeneratedAvatarsEnabled
    ? generateAssistantAvatarDataUrl(name)
    : aiAvatarImage
  const resolvedSrc = resolveIconUrl(src)
  const displaySrc = resolvedSrc && resolvedSrc !== failedSrc ? resolvedSrc : fallbackSrc

  return (
    <img
      src={displaySrc}
      alt={name}
      className={className}
      onError={() => setFailedSrc(resolvedSrc ?? null)}
    />
  )
}

export default KataImage

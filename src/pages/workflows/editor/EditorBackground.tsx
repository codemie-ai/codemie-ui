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

import { Background } from '@xyflow/react'

import gradientLight from '@/assets/images/gradient-light.png'
import gradientDark from '@/assets/images/gradient.png'
import GradientImage from '@/components/GradientImage'
import { useBrandGradientTint } from '@/hooks/useBrandGradientTint'
import { useGradientsEnabled } from '@/hooks/useGradientsEnabled'

const GLOW_POSITION = 'absolute bottom-0 left-[-100px] pointer-events-none select-none'

interface EditorBackgroundProps {
  isFullscreen: boolean
}

const EditorBackground = ({ isFullscreen }: EditorBackgroundProps) => {
  const gradientsEnabled = useGradientsEnabled()
  const tint = useBrandGradientTint()

  return (
    <>
      <Background className="!bg-surface-base-primary" />

      {isFullscreen && gradientsEnabled && (
        <>
          <GradientImage
            src={gradientDark}
            minWidth="min-w-[450px]"
            themeClass="codemieLight:hidden"
            tint={tint}
            className={GLOW_POSITION}
          />
          <GradientImage
            src={gradientLight}
            minWidth="min-w-[450px]"
            themeClass="codemieDark:hidden"
            tint={tint}
            className={GLOW_POSITION}
          />
        </>
      )}
    </>
  )
}

export default EditorBackground

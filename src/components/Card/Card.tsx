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

import { classNames } from 'primereact/utils'
import { useRef, useMemo } from 'react'

import CardGradientSvg from '@/assets/images/card-gradient.svg?react'
import WhiteCardGradientSvg from '@/assets/images/white-card-gradient.svg?react'
import Tooltip from '@/components/Tooltip'
import { useGradientsEnabled } from '@/hooks/useGradientsEnabled'
import { useIsTruncated } from '@/hooks/useIsTruncated'
import { useTheme } from '@/hooks/useTheme'
import { truncateInput } from '@/utils/helpers'

import type { ReactNode } from 'react'

export interface CardProps {
  title: string
  titleId?: string
  subtitle?: string
  subtitleAddon?: ReactNode
  description: string
  label?: string
  avatar: React.ReactNode
  actions?: React.ReactNode
  status?: React.ReactNode
  preview?: React.ReactNode
  topRight?: React.ReactNode
  ariaLabel?: string
  ariaDescribedBy?: string
  onClick: (e) => void
  id: string
}

const Card: React.FC<CardProps> = ({
  title,
  titleId,
  subtitle,
  subtitleAddon,
  description,
  label = null,
  avatar,
  actions = null,
  status = null,
  topRight = null,
  preview = null,
  ariaLabel,
  ariaDescribedBy,
  id,
  onClick,
}) => {
  const titleEl = useRef<HTMLParagraphElement>(null)
  const descriptionEl = useRef<HTMLParagraphElement>(null)
  const { isDark } = useTheme()

  const isTitleTruncated = useIsTruncated(titleEl)
  const isDescriptionTruncated = useIsTruncated(descriptionEl)

  const tooltipClass = useMemo(() => {
    return 'tooltip-target-' + id
  }, [id])

  const isCardGradientEnabled = useGradientsEnabled()

  return (
    <>
      <Tooltip target={'.' + tooltipClass} position="left" showDelay={100} />
      <div // NOSONAR - the card holds its own buttons (menu, actions), so it cannot be a native <button>
        role="button"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(event) => {
          // Enter or Space on the card itself opens it; keys on its inner controls stay theirs.
          if (event.target !== event.currentTarget) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onClick(event)
        }}
        className={classNames(
          'rounded-xl flex flex-col w-full bg-surface-specific-card border-border-structural border-1 cursor-pointer transition group',
          preview ? 'h-full' : 'h-card'
        )}
      >
        {preview && (
          <div className="aspect-card-cover overflow-hidden rounded-t-xl border-b border-border-structural">
            {preview}
          </div>
        )}
        <div className="relative">
          {isCardGradientEnabled && (
            <div className="rounded-xl absolute top-0 right-0 opacity-0 group-hover:opacity-100 transition duration-300 overflow-hidden">
              {isDark ? <CardGradientSvg /> : <WhiteCardGradientSvg />}
            </div>
          )}
          {topRight && <div className="absolute top-2 right-2 z-10 flex gap-1">{topRight}</div>}
        </div>

        <div
          className={classNames(
            'body flex flex-col justify-between p-4 max-sm:p-3',
            preview ? 'min-h-card flex-1' : 'h-card'
          )}
        >
          {/* Phones: compact rows, and the title wraps to two lines instead of truncating early. */}
          <div className="flex flex-row gap-4 min-h-[88px] max-sm:gap-3 max-sm:min-h-0">
            {avatar}
            <div className="flex flex-row items-center gap-3 basis-full overflow-hidden">
              <div className="flex flex-col flex-1 min-w-0">
                <h3
                  className={classNames(
                    'w-full text-base font-semibold mb-0 flex justify-between gap-2',
                    topRight && 'pr-14'
                  )}
                >
                  <div
                    id={titleId}
                    ref={titleEl}
                    data-pr-tooltip={isTitleTruncated ? title : ''}
                    data-pr-position="bottom"
                    className={classNames(
                      'font-semibold whitespace-nowrap text-ellipsis truncate z-[1]',
                      'max-sm:whitespace-normal max-sm:line-clamp-2 max-sm:break-words',
                      tooltipClass
                    )}
                  >
                    {title}
                  </div>

                  {label && (
                    <div className="text-xs font-semibold bg-text-accent-status bg-opacity-card-tag text-text-inverse px-2 py-1 rounded-lg z-[1]">
                      {label}
                    </div>
                  )}
                </h3>

                {(subtitle || subtitleAddon) && (
                  <div className="text-xs text-text-quaternary z-[1] flex items-center gap-1.5 min-w-0">
                    {subtitle && <span className="truncate min-w-0">{subtitle}</span>}
                    {subtitleAddon && <span className="shrink-0">{subtitleAddon}</span>}
                  </div>
                )}

                <p
                  ref={descriptionEl}
                  data-pr-tooltip={isDescriptionTruncated ? truncateInput(description, 1000) : ''}
                  data-pr-position="left"
                  className={classNames(
                    'z-[1] text-xs mb-0 mt-4 line-clamp-2 text-text-tertiary h-8 overflow-hidden text-ellipsis max-sm:mt-2 max-sm:h-auto',
                    tooltipClass
                  )}
                >
                  {description}
                </p>
              </div>
            </div>
          </div>

          {/* On narrow cards the status wraps below the actions; children drop their full-height sizing
              so the first line stays one row tall. Preview cards pick one row or two from the card's
              own width, never from their content, so cards side by side keep the same number of rows. */}
          <div
            className={classNames(
              'mt-3 max-sm:mt-2',
              preview
                ? '[container-type:inline-size]'
                : 'flex items-center h-7 max-lg:flex-wrap max-lg:h-auto max-lg:gap-y-2 max-lg:[&>*]:h-auto'
            )}
          >
            {preview ? (
              <div className="flex flex-col items-start gap-y-2 [@container(min-width:21rem)]:flex-row [@container(min-width:21rem)]:items-center [@container(min-width:21rem)]:justify-between">
                <div className="flex h-7 items-center">{actions}</div>
                <div className="flex h-7 items-center text-xs gap-3">{status}</div>
              </div>
            ) : (
              <>
                {actions}

                {status && (
                  <div className="flex flex-row ml-auto items-center text-xs gap-3">{status}</div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default Card

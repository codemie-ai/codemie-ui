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

import {
  useFloating,
  offset,
  flip,
  shift,
  autoPlacement,
  useDismiss,
  useInteractions,
  useClick,
  useMergeRefs,
  FloatingPortal,
  FloatingFocusManager,
  Alignment,
  Placement,
} from '@floating-ui/react'
import React, { memo, MouseEventHandler, useId, useRef, useState } from 'react'
import { Link } from 'react-router'

import InfoSvg from '@/assets/icons/info.svg?react'
import NavigationMoreSvg from '@/assets/icons/navigation-more.svg?react'
import { useFocusReturn } from '@/hooks/useFocusReturn'
import { cn } from '@/utils/utils'

export interface NavigationItem {
  title: string
  tooltip?: string
  /** Shows an info icon after the title whose tooltip explains why the item is unavailable. */
  infoTooltip?: string
  onClick?: MouseEventHandler<HTMLButtonElement>
  href?: string
  divider?: false
  /**
   * Selector hook for the menu item. Row actions that change externally
   * visible state (approve publishes to every user) must be addressable by a
   * stable id rather than by their copy — review-e2e-coverage-spec §3.
   */
  testId?: string
  icon?: React.ReactNode
  disabled?: boolean
  hidden?: boolean
}

export interface NavigationDivider {
  title: string
  divider: true
}

export type NavigationMenuItem = NavigationItem | NavigationDivider

export const isNavigationDivider = (item: NavigationMenuItem): item is NavigationDivider =>
  (item as NavigationDivider).divider === true

/**
 * Prefer `contextId` when an entity name exists in the DOM; use `data-tooltip-content` for
 * action-only menus with no named entity.
 */
interface NavigationMoreProps {
  children?: React.ReactNode
  items?: Array<NavigationMenuItem>
  hideOnClickInside?: boolean
  customIcon?: React.ReactNode
  childrenFirst?: boolean
  renderInRoot?: boolean
  alignment?: Alignment | null
  autoAlignment?: boolean
  /** When set, uses `flip` with this as the preferred placement instead of `autoPlacement`. */
  placement?: Placement
  onClick?: MouseEventHandler<Element>
  onOpenChange?: (open: boolean) => void
  className?: string
  buttonClassName?: string
  menuClassName?: string
  'data-tooltip-content'?: string
  contextId?: string
  /** Selector hook for the trigger button (e.g. `pending-row-actions-{id}`). */
  triggerTestId?: string
}

const NavigationMore: React.FC<NavigationMoreProps> = ({
  children,
  childrenFirst,
  items,
  hideOnClickInside = false,
  customIcon = null,
  renderInRoot,
  alignment = 'end',
  autoAlignment,
  placement,
  className,
  buttonClassName,
  menuClassName,
  onClick,
  onOpenChange,
  'data-tooltip-content': dataTooltipContent,
  contextId,
  triggerTestId,
}) => {
  const [show, setShow] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const id = useId()
  const menuId = `nav-more-menu-${id}`
  const buttonId = `nav-more-btn-${id}`

  useFocusReturn(triggerRef, show)

  const handleOpenChange = (value: boolean) => {
    setShow(value)
    onOpenChange?.(value)
  }

  const visibleItems = items?.filter((item) => isNavigationDivider(item) || !item.hidden)
  const hasMenuContent =
    Boolean(children) || (visibleItems?.some((item) => !isNavigationDivider(item)) ?? false)
  const hasIcons =
    visibleItems?.some((item) => !isNavigationDivider(item) && Boolean(item.icon)) ?? false

  const { refs, floatingStyles, context } = useFloating({
    open: show,
    placement,
    // Keep every action visible when a trigger is near a viewport edge, including on desktop.
    middleware: placement
      ? [offset(4), flip(), shift({ padding: 8 })]
      : [offset(4), autoPlacement({ alignment, autoAlignment }), shift({ padding: 8 })],
    onOpenChange: handleOpenChange,
    strategy: renderInRoot ? 'fixed' : 'absolute',
  })

  const dismiss = useDismiss(context, { ancestorScroll: true })
  const click = useClick(context, { enabled: hasMenuContent })

  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    {
      reference: { onClick },
    },
  ])

  const mergedTriggerRef = useMergeRefs([triggerRef, refs.setReference])

  const handleClickInside = () => {
    if (!hideOnClickInside) return
    handleOpenChange(false)
  }

  const menu = (
    <FloatingFocusManager context={context} modal={false} initialFocus={0}>
      <div
        ref={refs.setFloating}
        className="z-50"
        style={floatingStyles}
        onClick={handleClickInside}
        {...getFloatingProps()}
      >
        <div
          id={menuId}
          className={cn(
            'z-50 flex w-max max-w-[calc(100vw-1rem)] flex-col rounded-lg border border-border-structural bg-surface-base-secondary px-2 py-2',
            hasIcons && 'min-w-44',
            menuClassName
          )}
          role="menu"
          aria-label="Options"
        >
          {childrenFirst && children}
          {visibleItems && visibleItems.length > 0 && (
            <ul role="none">
              {visibleItems.map((item) => {
                if (isNavigationDivider(item)) {
                  return (
                    <li key={item.title} role="none">
                      <hr className="my-1 border-t border-border-structural" />
                    </li>
                  )
                }

                const itemClassName = cn(
                  'flex items-center gap-3 px-1 py-2 text-xs w-full font-medium rounded-md outline-none text-text-primary leading-4 tracking-tight disabled:opacity-50 disabled:cursor-not-allowed',
                  !item.disabled &&
                    'hover:bg-surface-specific-dropdown-hover hover:text-text-accent',
                  'hover:no-underline',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                  item.href && item.disabled && 'pointer-events-none opacity-50'
                )

                const itemContent = (
                  <>
                    {item.icon && (
                      <span
                        className="flex size-5 shrink-0 items-center justify-center"
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    )}
                    <span className="min-w-0 grow truncate text-left">{item.title}</span>
                    {item.infoTooltip && (
                      <span
                        className="pointer-events-auto flex shrink-0 items-center"
                        data-tooltip-id="react-tooltip"
                        data-tooltip-content={item.infoTooltip}
                      >
                        <InfoSvg className="size-4 text-text-quaternary" aria-hidden="true" />
                        <span className="sr-only">{item.infoTooltip}</span>
                      </span>
                    )}
                  </>
                )

                if (item.href) {
                  return (
                    <li key={item.title} role="none">
                      <Link
                        to={item.href}
                        role="menuitem"
                        tabIndex={item.disabled ? -1 : undefined}
                        className={itemClassName}
                        aria-disabled={item.disabled}
                        aria-label={item.title}
                        data-testid={item.testId}
                        data-tooltip-id="react-tooltip"
                        data-tooltip-content={item.tooltip}
                        onClick={(e) => {
                          if (item.disabled) {
                            e.preventDefault()
                            e.stopPropagation()
                            return
                          }
                          item.onClick?.(e as never)
                          if (hideOnClickInside) handleOpenChange(false)
                        }}
                      >
                        {itemContent}
                      </Link>
                    </li>
                  )
                }

                return (
                  <li key={item.title} role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className={itemClassName}
                      onClick={(e) => {
                        if (!item.disabled) item.onClick?.(e)
                        if (hideOnClickInside) handleOpenChange(false)
                      }}
                      disabled={item.disabled}
                      aria-label={item.title}
                      data-testid={item.testId}
                      data-tooltip-id="react-tooltip"
                      data-tooltip-content={item.tooltip}
                    >
                      {itemContent}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {!childrenFirst && children}
        </div>
      </div>
    </FloatingFocusManager>
  )

  return (
    <div className={cn('flex items-center relative', className)}>
      <button
        type="button"
        id={buttonId}
        ref={mergedTriggerRef}
        disabled={!hasMenuContent}
        className={cn(
          'm-1 p-1 rounded-md border border-transparent hover:bg-surface-specific-dropdown-hover transition',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          buttonClassName
        )}
        {...getReferenceProps()}
        aria-label={contextId ? undefined : dataTooltipContent || 'More options'}
        aria-labelledby={contextId ? `${buttonId} ${contextId}` : undefined}
        aria-haspopup="menu"
        aria-expanded={show}
        aria-controls={show ? menuId : undefined}
        data-testid={triggerTestId}
        data-tooltip-id="react-tooltip"
        data-tooltip-content={dataTooltipContent}
        data-tooltip-hidden={show}
      >
        {contextId && <span className="sr-only">More options</span>}
        {customIcon || <NavigationMoreSvg />}
      </button>

      {show && (renderInRoot ? <FloatingPortal>{menu}</FloatingPortal> : menu)}
    </div>
  )
}

export default memo(NavigationMore)

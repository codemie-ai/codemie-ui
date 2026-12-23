// Copyright 2026 EPAM Systems, Inc. ("EPAM")
// Licensed under the Apache License, Version 2.0

import { FC, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'

import Button from '@/components/Button'
import Popup from '@/components/Popup'
import { ButtonType } from '@/constants'

export interface NavigationGuard {
  visible: boolean
  stay: () => void
  leave: () => void
  allowNavigation: () => void
}

export const useNavigationGuard = (hasChanges: boolean): NavigationGuard => {
  const allowedRef = useRef(false)
  const [visible, setVisible] = useState(false)

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasChanges &&
      !allowedRef.current &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search ||
        currentLocation.hash !== nextLocation.hash)
  )

  useEffect(() => {
    if (blocker.state === 'blocked') setVisible(true)
  }, [blocker.state])

  useEffect(() => {
    if (!hasChanges) return () => undefined

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasChanges])

  return {
    visible,
    stay: () => {
      setVisible(false)
      blocker.reset?.()
    },
    leave: () => {
      setVisible(false)
      blocker.proceed?.()
    },
    allowNavigation: () => {
      allowedRef.current = true
    },
  }
}

interface NavigationGuardPopupProps {
  guard: NavigationGuard
  message: string
  onDiscard?: () => void
  onApply?: () => Promise<boolean>
  applyDisabled?: boolean
}

const NavigationGuardPopup: FC<NavigationGuardPopupProps> = ({
  guard,
  message,
  onDiscard,
  onApply,
  applyDisabled = false,
}) => {
  const discardAndLeave = () => {
    onDiscard?.()
    guard.leave()
  }

  const applyAndLeave = async () => {
    if (await onApply?.()) guard.leave()
    else guard.stay()
  }

  return (
    <Popup
      visible={guard.visible}
      header="Unsaved changes"
      onHide={guard.stay}
      limitWidth
      hideClose
      footerContent={
        <div className="flex justify-end gap-2">
          <Button variant={ButtonType.BASE} onClick={guard.stay}>
            Cancel
          </Button>
          <Button variant={ButtonType.SECONDARY} onClick={discardAndLeave}>
            Discard changes
          </Button>
          {onApply && (
            <Button variant={ButtonType.PRIMARY} onClick={applyAndLeave} disabled={applyDisabled}>
              Apply changes
            </Button>
          )}
        </div>
      }
    >
      <p className="mb-2 text-sm text-text-quaternary">{message}</p>
    </Popup>
  )
}

export default NavigationGuardPopup

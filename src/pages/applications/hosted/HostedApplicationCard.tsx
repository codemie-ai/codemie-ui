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

import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import NotSharedSvg from '@/assets/icons/shared-no.svg?react'
import SharedSvg from '@/assets/icons/shared-yes.svg?react'
import Button from '@/components/Button'
import Card from '@/components/Card'
import FavoriteButton from '@/components/FavoriteButton/FavoriteButton'
import RemoveFavoriteConfirmPopup from '@/components/FavoriteButton/RemoveFavoriteConfirmPopup'
import MarketplaceUsesLabel from '@/components/MarketplaceUsesLabel'
import type { NavigationMenuItem } from '@/components/NavigationMore/NavigationMore'
import NavigationMore from '@/components/NavigationMore/NavigationMore'
import { userStore } from '@/store/user'
import type { HostedApplication } from '@/types/entity/hostedApplication'
import { isProjectMember } from '@/utils/entity'
import { cn } from '@/utils/utils'
import HostedApplicationCover from './HostedApplicationCover'
import { canOpen, isCreator, isManager, isSuspended, suspensionRefuses } from './hostedAccess'
import { hostedOriginState, hostedRoutes } from './hostedRoutes'
import { UseHostedFavoriteResult, useHostedFavorite } from './useHostedFavorite'

interface Props {
  application: HostedApplication
  menuItems?: NavigationMenuItem[]
  /** Called after the app is removed from favorites, so a favorites list can refresh. */
  onFavoriteChanged?(): void
}

// One status line in the style of the assistant and skill cards: an icon and plain text.
const StatusItem = ({ icon, children }: { icon: ReactNode; children: string }) => (
  <span className="flex flex-row items-center gap-3 whitespace-nowrap text-xs">
    {icon}
    {children}
  </span>
)

/**
 * What a manager does next with an application that has nothing live. The list carries no version
 * list: an accepted version is auto-selected, so a selected one that is still allowed to run
 * (`artifact_kind` is set from it) can be activated; with nothing selected there is no ready version.
 */
const nextStepLabel = (app: HostedApplication) => {
  if (!app.selected_version_id) return 'Upload version'
  if (app.artifact_kind && !suspensionRefuses(app, 'activate')) return 'Activate version'
  return 'Manage'
}

const NO_ACTIVE_VERSION = 'No active version yet'

/** A state pinned to the cover; a solid fill keeps it readable over any uploaded image. */
const CoverBadge = ({
  id,
  tone,
  children,
}: {
  id?: string
  tone: 'neutral' | 'error'
  children: string
}) => (
  <span
    id={id}
    className={cn(
      'absolute right-2 top-2 whitespace-nowrap rounded-full border bg-surface-base-primary px-2.5 py-1 text-xs font-medium shadow-sm',
      tone === 'error'
        ? 'border-failed-secondary text-failed-secondary'
        : 'border-border-structural text-text-secondary'
    )}
  >
    {children}
  </span>
)

interface CardTopRightProps {
  favorite: UseHostedFavoriteResult
  menuItems?: NavigationMenuItem[]
  contextId: string
}

/** The star and the overflow menu; a click on either must not open the card. */
const CardTopRight = ({ favorite, menuItems, contextId }: CardTopRightProps) => {
  if (!favorite.showStar && !menuItems?.length) return null
  return (
    <div
      role="none"
      className="flex items-center gap-0.5"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {favorite.showStar && (
        <FavoriteButton
          isFavorited={favorite.isFavorited}
          loading={favorite.loading}
          onToggle={favorite.toggle}
        />
      )}
      {menuItems?.length ? (
        <NavigationMore
          renderInRoot
          placement="bottom-end"
          hideOnClickInside
          contextId={contextId}
          onClick={(event) => event.stopPropagation()}
          items={menuItems}
        />
      ) : null}
    </div>
  )
}

const HostedApplicationCard = ({ application: app, menuItems, onFavoriteChanged }: Props) => {
  const navigate = useNavigate()
  const favorite = useHostedFavorite(app, onFavoriteChanged)
  const location = useLocation()
  const openable = canOpen(app)
  const suspended = isSuspended(app)
  const titleId = 'app-title-' + app.id
  const noVersionId = titleId + '-no-version'
  // As on assistant cards, project sharing is shown to the creator and project members only.
  const seesSharing =
    isCreator(app, userStore.user?.userId) || isProjectMember(app, userStore.user?.projects)
  // A published app is recognised by its uses count alone, as on assistant cards.
  const status = app.is_global
    ? app.unique_users_count != null && <MarketplaceUsesLabel count={app.unique_users_count} />
    : seesSharing && (
        <StatusItem icon={app.shared ? <SharedSvg /> : <NotSharedSvg />}>
          {app.shared ? 'Shared with project' : 'Not shared with project'}
        </StatusItem>
      )
  // What keeps the app from running sits on its cover; suspension outranks a missing version.
  let coverBadge: ReactNode = null
  if (suspended) coverBadge = <CoverBadge tone="error">Suspended</CoverBadge>
  else if (!openable)
    coverBadge = (
      <CoverBadge id={noVersionId} tone="neutral">
        {NO_ACTIVE_VERSION}
      </CoverBadge>
    )
  return (
    <article aria-labelledby={titleId} className="min-w-0">
      <Card
        id={app.id}
        titleId={titleId}
        ariaLabel={openable ? 'Open ' + app.name : app.name}
        ariaDescribedBy={openable ? undefined : noVersionId}
        title={app.name}
        subtitle={
          isCreator(app, userStore.user?.userId)
            ? 'Created by you'
            : 'by ' + app.publisher.display_name
        }
        description={app.description}
        // The cover above already identifies the app; a constant icon here would say nothing.
        avatar={null}
        preview={
          <div className="relative size-full">
            <HostedApplicationCover application={app} />
            {coverBadge}
          </div>
        }
        topRight={<CardTopRight favorite={favorite} menuItems={menuItems} contextId={titleId} />}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a,button,[role="menu"]')) return
          // An app that can run opens in the viewer; one that cannot falls back to its details.
          // The viewer's back arrow returns to this page.
          if (openable)
            navigate(hostedRoutes.view(app.id), {
              state: hostedOriginState(location.pathname + location.search),
            })
          else navigate(hostedRoutes.details(app.id))
        }}
        actions={
          !openable && isManager(app) ? (
            <Button
              size="small"
              variant="secondary"
              onClick={() => navigate(hostedRoutes.details(app.id))}
            >
              {nextStepLabel(app)}
            </Button>
          ) : null
        }
        status={status}
      />
      {favorite.showRemove && (
        <RemoveFavoriteConfirmPopup
          visible
          entityName={app.name}
          onCancel={favorite.cancelRemove}
          onConfirm={favorite.confirmRemove}
        />
      )}
    </article>
  )
}

export default HostedApplicationCard

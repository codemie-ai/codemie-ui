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

import React, { useEffect, useRef } from 'react'

import Pagination from '@/components/Pagination'
import { HOSTED_DEFAULT_PER_PAGE } from '@/constants/favorites'
import { hostedApplicationsStore } from '@/store/hostedApplications'
import { FavoriteItem } from '@/types/entity/favorites'
import type { HostedApplication } from '@/types/entity/hostedApplication'
import toaster from '@/utils/toaster'

import HostedApplicationCard from './HostedApplicationCard'
import { useHostedCardActions } from './useHostedCardActions'

const GRID_CLASS = 'grid grid-cols-1 gap-4 card-grid-2:grid-cols-2 card-grid-3:grid-cols-3'

interface HostedFavoritesGridProps {
  items: readonly FavoriteItem[]
  onRefresh: () => void
  pagination: { page: number; totalPages: number; perPage: number }
  onPageChange: (page: number, perPage?: number) => void
}

const HostedFavoritesGrid: React.FC<HostedFavoritesGridProps> = ({
  items,
  onRefresh,
  pagination,
  onPageChange,
}) => {
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    hostedApplicationsStore.ensureCapabilities()
    return () => {
      mounted.current = false
    }
  }, [])

  const actions = useHostedCardActions({
    isCurrent: () => mounted.current,
    onChanged: onRefresh,
    onError: toaster.error,
  })

  return (
    <>
      <div className={GRID_CLASS}>
        {items.map((item) => {
          const app = item as unknown as HostedApplication
          return (
            <HostedApplicationCard
              key={item.id}
              application={app}
              menuItems={actions.menuItems(app)}
              onFavoriteChanged={onRefresh}
            />
          )
        })}
      </div>
      {actions.dialogs}
      {(pagination.totalPages > 1 || pagination.perPage !== HOSTED_DEFAULT_PER_PAGE) && (
        <Pagination
          alwaysShowPerPage
          className="mt-6"
          currentPage={pagination.page}
          totalPages={pagination.totalPages}
          perPage={pagination.perPage}
          setPage={onPageChange}
        />
      )}
    </>
  )
}

export default HostedFavoritesGrid

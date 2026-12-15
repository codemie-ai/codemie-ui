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

import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router'

import Button from '@/components/Button'
import PageLayout from '@/components/Layouts/Layout'
import Spinner from '@/components/Spinner'
import { useFavoritesPaging } from '@/hooks/useFavorites'
import { ResourceType } from '@/types/entity/favorites'

import ApplicationsSidebar from '../ApplicationsSidebar'
import HostedFavoritesFilters, {
  hasHostedFavoritesFilters,
  readHostedFavoritesSearch,
} from './HostedFavoritesFilters'
import HostedFavoritesGrid from './HostedFavoritesGrid'

const HostedApplicationFavoritesPage = () => {
  const [search] = useSearchParams()
  const filters = useMemo(() => readHostedFavoritesSearch(search), [search])
  const hostedPaging = useFavoritesPaging(ResourceType.HOSTED_APP, filters)
  const filtered = hasHostedFavoritesFilters(filters)

  useEffect(() => {
    hostedPaging.loadPage(0, hostedPaging.perPage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filters)])

  return (
    <div className="flex h-full min-w-0">
      <ApplicationsSidebar activeCollection="favorites">
        <HostedFavoritesFilters />
      </ApplicationsSidebar>
      <PageLayout title="Favorites" subtitle="Hosted applications you starred.">
        <div className="flex min-w-0 flex-col gap-5 py-4">
          {hostedPaging.loadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 rounded-lg border border-failed-secondary bg-failed-tertiary px-4 py-3 text-sm text-failed-secondary"
            >
              <span className="min-w-0 flex-1 break-words">Couldn&apos;t load your favorites.</span>
              <Button
                variant="tertiary"
                size="small"
                onClick={() => hostedPaging.loadPage(hostedPaging.page)}
              >
                Retry
              </Button>
            </div>
          )}
          {(!hostedPaging.ready || (hostedPaging.loading && !hostedPaging.items.length)) && (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          )}
          {hostedPaging.ready &&
            !hostedPaging.loading &&
            !hostedPaging.loadError &&
            hostedPaging.items.length === 0 && (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border-structural px-6 py-16 text-center">
                {filtered ? (
                  <>
                    <h2 className="text-base font-semibold">No matching favorites</h2>
                    <p className="max-w-md text-sm text-text-tertiary">
                      Try another name, or clear the filters.
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="text-base font-semibold">No favorites yet</h2>
                    <p className="max-w-md text-sm text-text-tertiary">
                      Star an application from any Applications tab to see it here.
                    </p>
                  </>
                )}
              </div>
            )}
          {hostedPaging.ready && hostedPaging.items.length > 0 && (
            <HostedFavoritesGrid
              items={hostedPaging.items}
              onRefresh={() => hostedPaging.loadPage(hostedPaging.page)}
              pagination={hostedPaging.pagination}
              onPageChange={hostedPaging.loadPage}
            />
          )}
        </div>
      </PageLayout>
    </div>
  )
}
export default HostedApplicationFavoritesPage

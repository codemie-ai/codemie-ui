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

import { User } from '@/types/entity/user'

/**
 * Whether the current user can open User Management — platform admins, maintainers and
 * auditors. Project admins without one of these platform roles don't get a link there, since
 * the page isn't otherwise surfaced to them.
 */
export const canAccessUsersTab = (user: User | null | undefined): boolean =>
  !!(user?.isAdmin || user?.isMaintainer || user?.isAuditor)

/**
 * Whether the current user can follow the cost-center link to Project Management and use its
 * cost-center filter — platform admins, maintainers and auditors. Read-only: it does not grant
 * any cost-center write access, and callers check the cost-centers feature flag themselves.
 */
export const canFilterProjectsByCostCenter = (user: User | null | undefined): boolean =>
  !!(user?.isAdmin || user?.isMaintainer || user?.isAuditor)

/**
 * Whether the user may see the per-project AI Attribution (CLI analytics) setting on at least one
 * project. Mirrors the backend read scope: platform admins and maintainers see it everywhere, a
 * project admin only on the projects they administer. Auditors and plain members never see it.
 */
export const canViewAiAttribution = (user: User | null | undefined): boolean =>
  !!(user?.isAdmin || user?.isMaintainer || (user?.applicationsAdmin?.length ?? 0) > 0)

/**
 * Whether the current user can see the CodeMinions administration entry in Settings navigation —
 * platform admins, maintainers, project admins, and auditors. Plain members without any of these
 * roles do not see it. Callers check the CodeMinions feature flag separately.
 */
export const canAccessCodeMinionsAdminNav = (user: User | null | undefined): boolean =>
  !!(
    user?.isAdmin ||
    user?.isMaintainer ||
    user?.isAuditor ||
    (user?.applicationsAdmin?.length ?? 0) > 0
  )

import { createBrowserRouter } from "react-router"

import Layout from "@/components/Layout"

import LegacyRouteRedirect from "@/components/LegacyRouteRedirect"

import { legacyFrontendRoutes } from "@/lib/models/navigation"

import AuthenticationPage, {
  RequireSession,
} from "@/components/AuthenticationPage"

import {
  RequireGlobalRole,
  RequirePermission,
  RequireVehicleAccess,
} from "@/components/AuthorizationGuards"

import ChangePasswordPage, {
  ForgotPasswordPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from "@/features/auth/AuthPages"

import MembersPage from "@/features/access/MembersPage"

import InvitationPage from "@/features/access/InvitationPages"

import SharingPage from "@/features/access/SharingPage"

import HelpPage from "@/features/garage/HelpPage"

import AdminCatalogPage from "@/features/admin/AdminCatalogPage"

import Dashboard, {
  NotFound,
  Plans,
  Profile,
  Records,
  Reports,
  Settings,
  VehicleDetail,
  Vehicles,
} from "@/features/garage/pages"

export const router = createBrowserRouter([
  ...legacyFrontendRoutes.map(([path]) => ({
    path,
    Component: LegacyRouteRedirect,
  })),

  { path: "/login", Component: AuthenticationPage },

  { path: "/register", Component: AuthenticationPage },

  { path: "/verify-email", Component: VerifyEmailPage },

  { path: "/forgot-password", Component: ForgotPasswordPage },

  { path: "/reset-password", Component: ResetPasswordPage },

  { path: "/invitations/:id", Component: InvitationPage },

  {
    Component: RequireSession,

    children: [
      {
        path: "/",

        Component: Layout,

        children: [
          { index: true, Component: Dashboard },

          { path: "vehicles", Component: Vehicles },

          {
            Component: RequireVehicleAccess,

            children: [{ path: "vehicles/:id", Component: VehicleDetail }],
          },

          {
            element: <RequireVehicleAccess permission="vehicle.member.read" />,

            children: [
              { path: "vehicles/:id/members", Component: MembersPage },
            ],
          },

          {
            path: "fuel",

            element: (
              <RequirePermission permission="fuel.read">
                <Records key="fuel" kind="fuel" />
              </RequirePermission>
            ),
          },

          {
            path: "maintenance",

            element: (
              <RequirePermission permission="maintenance.read">
                <Records key="service" kind="service" />
              </RequirePermission>
            ),
          },

          {
            path: "maintenance-plans",

            element: (
              <RequirePermission permission="maintenance_plan.read">
                <Plans key="plans" />
              </RequirePermission>
            ),
          },

          {
            path: "reminders",

            element: (
              <RequirePermission permission="reminder.read">
                <Plans key="reminders" reminders />
              </RequirePermission>
            ),
          },

          { path: "history", element: <Records key="history" /> },

          { path: "reports", Component: Reports },

          { path: "profile", Component: Profile },

          { path: "profile/change-password", Component: ChangePasswordPage },

          { path: "sharing", Component: SharingPage },

          {
            path: "admin/catalog",
            element: (
              <RequireGlobalRole roles={["SystemAdmin", "Admin"]}>
                <AdminCatalogPage />
              </RequireGlobalRole>
            ),
          },

          { path: "help", Component: HelpPage },

          { path: "settings", Component: Settings },

          { path: "*", Component: NotFound },
        ],
      },
    ],
  },
])

import type { ReactNode } from "react"
import { Alert, Box, Button, CircularProgress } from "@mui/material"
import { Link, Outlet, useParams } from "react-router"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export function RequireVehicleAccess({
  permission = "vehicle.read",
}: {
  permission?: string
}) {
  const { id } = useParams()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const {
    permissionsLoading,
    permissionsError,
    refreshPermissions,
    canAccessVehicle,
    can,
  } = useGarage()
  if (permissionsLoading)
    return (
      <Box role="status" aria-label="Đang kiểm tra quyền truy cập">
        <CircularProgress size={24} />
      </Box>
    )
  if (permissionsError)
    return (
      <Alert
        severity="error"
        action={
          <Button onClick={() => void refreshPermissions()}>{t("common.retry")}</Button>
        }
      >
        {isEn ? "Could not check permissions." : "Không thể kiểm tra quyền truy cập."}
      </Alert>
    )
  if (!id || !canAccessVehicle(id))
    return (
      <Box className="panel">
        <Alert severity="warning">
          {isEn
            ? "This vehicle is no longer available or you do not have access."
            : "Phương tiện không còn khả dụng hoặc bạn không có quyền truy cập."}
        </Alert>
        <Button component={Link} to="/vehicles" sx={{ mt: 2 }}>
          {t("vehicleDetail.backToList")}
        </Button>
      </Box>
    )
  if (!can(permission, id))
    return (
      <Alert severity="info">
        {isEn
          ? "You do not have permission to view this section."
          : "Bạn không có quyền mở mục này trên phương tiện."}
      </Alert>
    )
  return <Outlet />
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string
  children: ReactNode
}) {
  const { can } = useGarage()
  const { locale } = usePreferences()
  return can(permission) ? (
    children
  ) : (
    <Alert severity="info">
      {locale === "en"
        ? "This section is not available with your current permissions."
        : "Mục này chưa khả dụng với quyền truy cập hiện tại."}
    </Alert>
  )
}

export function RequireGlobalRole({
  roles,
  children,
}: {
  roles: string[]
  children: ReactNode
}) {
  const {
    permissionsLoading,
    permissionsError,
    refreshPermissions,
    globalRoles,
  } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  if (permissionsLoading)
    return (
      <Box role="status" aria-label="Đang kiểm tra quyền truy cập">
        <CircularProgress size={24} />
      </Box>
    )
  if (permissionsError)
    return (
      <Alert
        severity="error"
        action={
          <Button onClick={() => void refreshPermissions()}>
            {t("common.retry")}
          </Button>
        }
      >
        {isEn
          ? "Could not check permissions."
          : "Không thể kiểm tra quyền truy cập."}
      </Alert>
    )
  if (!globalRoles.some((role) => roles.includes(role)))
    return (
      <Box className="panel">
        <Alert severity="info">
          {isEn
            ? "This section is restricted to system administrators."
            : "Mục này chỉ dành cho quản trị viên hệ thống."}
        </Alert>
        <Button component={Link} to="/" sx={{ mt: 2 }}>
          {t("nav.overview")}
        </Button>
      </Box>
    )
  return <>{children}</>
}

export default function Permission({
  permission,
  vehicleId,
  children,
}: {
  permission: string
  vehicleId?: string
  children: ReactNode
}) {
  const { can } = useGarage()
  return can(permission, vehicleId) ? children : null
}

import { useEffect, type ReactNode } from "react"
import { Alert, Box, Button, CircularProgress, Typography } from "@mui/material"
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline"
import ShieldOutlined from "@mui/icons-material/ShieldOutlined"
import { Navigate, Outlet, useLocation } from "react-router"
import { LoginForm } from "@/components/Dialogs"
import PreferenceToggles from "@/components/PreferenceToggles"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import { sessionReturnPath } from "@/lib/models/session"
import { useGarage } from "@/lib/state/store"
function SessionStatus() {
  const { sessionStatus, retrySession } = useGarage()
  const { t, themeMode } = usePreferences()
  return (
    <Box component="main" className="session-screen">
      <Box className="session-status" role="status" aria-live="polite">
        <Box
          component="img"
          src={`${import.meta.env.BASE_URL}brand/brand-logo-${themeMode}.svg`}
          alt="iCareX"
          sx={{ width: 140, height: "auto" }}
        />
        {sessionStatus === "error" ? (
          <>
            <Alert severity="error">{t("auth.sessionError")}</Alert>
            <Button variant="contained" onClick={retrySession}>
              {t("auth.retryConnection")}
            </Button>
          </>
        ) : (
          <>
            <CircularProgress size={28} />
            <Typography color="text.secondary">
              {t("auth.checkingSession")}
            </Typography>
          </>
        )}
      </Box>
    </Box>
  )
}

export function RequireSession() {
  const { sessionStatus, authUser } = useGarage()
  const location = useLocation()
  if (sessionStatus === "checking" || sessionStatus === "error")
    return <SessionStatus />
  if (sessionStatus !== "authenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: sessionReturnPath(
            `${location.pathname}${location.search}${location.hash}`,
          ),
        }}
      />
    )
  }
  if (!authUser?.emailVerified || authUser.accountStatus !== "Active")
    return <Navigate to="/verify-email" replace />
  return <Outlet />
}

export default function AuthenticationPage() {
  const { sessionStatus, authUser } = useGarage()
  const { t, locale } = usePreferences()
  const location = useLocation()
  useEffect(() => {
    document.title = `${t("auth.loginTitle")} | iCareX`
    document.documentElement.lang = locale
  }, [locale, t])
  if (sessionStatus === "checking" || sessionStatus === "error")
    return <SessionStatus />
  if (sessionStatus === "authenticated") {
    const state = location.state as { from?: unknown } | null
    return (
      <Navigate
        to={
          authUser?.emailVerified && authUser.accountStatus === "Active"
            ? sessionReturnPath(state?.from)
            : "/verify-email"
        }
        replace
      />
    )
  }
  return (
    <AuthShell>
      <LoginForm
        key={location.pathname}
        initialMode={location.pathname === "/register" ? "register" : "login"}
      />
    </AuthShell>
  )
}

export function AuthShell({ children }: { children: ReactNode }) {
  const { t } = usePreferences()
  return (
    <Box component="main" className="authentication-page">
      <Box component="aside" className="auth-story">
        <Box className="auth-brand">
          <Box
            component="img"
            src={`${import.meta.env.BASE_URL}brand/brand-logo-dark.svg`}
            alt="iCareX"
          />
        </Box>
        <Box className="auth-story-copy">
          <Typography className="auth-eyebrow">{t("auth.eyebrow")}</Typography>
          <Typography component="h1" className="auth-story-title">
            {t("auth.storyTitleLine1")}
            <br />
            {t("auth.storyTitleLine2")}
          </Typography>
          <Typography className="auth-story-description">
            {t("auth.storyDescription")}
          </Typography>
          <Box className="auth-benefits">
            {[t("auth.benefit1"), t("auth.benefit2"), t("auth.benefit3")].map(
              (label) => (
                <Box key={label}>
                  <CheckCircleOutline fontSize="small" />
                  <Typography variant="body2">{label}</Typography>
                </Box>
              ),
            )}
          </Box>
        </Box>
        <Box className="auth-story-footer">
          <ShieldOutlined fontSize="small" />
          <Typography variant="caption">{t("auth.storyFooter")}</Typography>
        </Box>
      </Box>
      <Box className="auth-card-wrap">
        <Box sx={{ width: "100%", maxWidth: 460, display: "flex", justifyContent: "flex-end" }}>
          <PreferenceToggles />
        </Box>
        <Box className="auth-card">{children}</Box>
        <Typography
          variant="caption"
          color="text.secondary"
          className="auth-page-footer"
        >
          © {new Date().getFullYear()} Nguyễn Thanh Tùng · iCareX · {t("auth.pageFooter")}
        </Typography>
      </Box>
    </Box>
  )
}

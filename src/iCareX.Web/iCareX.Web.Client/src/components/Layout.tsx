import { useEffect, useState } from "react"

import {
  Alert,
  Avatar,
  Box,
  Breadcrumbs,
  Button,
  Drawer,
  IconButton,
  Link,
  Menu,
  MenuItem,
  Skeleton,
  Typography,
  useMediaQuery,
} from "@mui/material"

import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded"

import KeyboardArrowDownRounded from "@mui/icons-material/KeyboardArrowDownRounded"

import MenuRounded from "@mui/icons-material/MenuRounded"

import ShieldOutlined from "@mui/icons-material/ShieldOutlined"

import LogoutRounded from "@mui/icons-material/LogoutRounded"

import {
  Link as RouterLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router"

import { navigationTitle } from "@/lib/models/appNavigation"

import { useGarage } from "@/lib/state/store"

import AppSidebar from "@/components/AppSidebar"

import NotificationCenter from "@/components/NotificationCenter"
import PreferenceToggles from "@/components/PreferenceToggles"
import Dialogs from "@/components/Dialogs"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { TranslationKey } from "@/lib/i18n/vi"

const routeTitleKey = (pathname: string): TranslationKey | null => {
  if (/^\/vehicles\/[^/]+\/members/.test(pathname)) return "nav.members"
  if (/^\/vehicles\/[^/]+/.test(pathname)) return "nav.vehicleDetail"
  if (pathname === "/") return "nav.overview"
  if (pathname.startsWith("/vehicles")) return "nav.vehicles"
  if (pathname.startsWith("/fuel")) return "nav.fuel"
  if (pathname.startsWith("/maintenance-plans")) return "nav.plans"
  if (pathname.startsWith("/maintenance")) return "nav.services"
  if (pathname.startsWith("/reports")) return "nav.reports"
  if (pathname.startsWith("/history")) return "nav.history"
  if (pathname.startsWith("/sharing")) return "nav.sharing"
  if (pathname.startsWith("/admin/catalog")) return "nav.catalog"
  if (pathname.startsWith("/help")) return "nav.help"
  if (pathname.startsWith("/settings")) return "nav.settings"
  if (pathname.startsWith("/profile/change-password")) return "nav.changePassword"
  if (pathname.startsWith("/profile")) return "nav.profile"
  if (pathname.startsWith("/reminders")) return "nav.reminders"
  return null
}

const assetBase = import.meta.env.BASE_URL

export default function Layout() {
  const { session, loading, error, refetch, logout } = useGarage()
  const { t, locale, themeMode } = usePreferences()

  const location = useLocation()

  const navigate = useNavigate()

  const [mobile, setMobile] = useState(false)

  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null)

  const titleKey = routeTitleKey(location.pathname)
  const current = titleKey ? t(titleKey) : navigationTitle(location.pathname)

  const desktop = useMediaQuery("(min-width:1101px)")

  const tablet = useMediaQuery("(min-width:761px) and (max-width:1100px)")

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("icarex.sidebar.collapsed") === "true"
    } catch {
      return false
    }
  })

  const rail = tablet || (desktop && collapsed)

  const toggleSidebar = () => {
    setCollapsed((value) => {
      try {
        localStorage.setItem("icarex.sidebar.collapsed", String(!value))
      } catch {
        /* UI preference is optional. */
      }

      return !value
    })
  }

  useEffect(() => {
    document.title = `${current} | iCareX`

    document.documentElement.lang = locale

    window.scrollTo(0, 0)

    setMobile(false)
  }, [current, locale, location.pathname])

  if (!session) return null

  const initials = session.name

    .trim()

    .split(/\s+/)

    .slice(-2)

    .map((n) => n[0])

    .join("")

  return (
    <Box className="app-shell" data-sidebar-collapsed={rail}>
      <a className="skip-link" href="#main-content">
        {t("common.skipToContent")}
      </a>
      <AppSidebar
        rail={rail}
        collapsed={collapsed}
        onToggle={desktop ? toggleSidebar : undefined}
      />
      <Drawer
        open={mobile}
        onClose={() => setMobile(false)}
        className="mobile-drawer"
      >
        <AppSidebar onClose={() => setMobile(false)} />
      </Drawer>
      <Box className="main-shell">
        <Box component="header" className="topbar">
          <Box className="topbar-context">
            <IconButton
              className="mobile-menu"
              aria-label={t("common.openNav")}
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <MenuRounded />
            </IconButton>
            <Box
              component="img"
              className="topbar-mobile-logo"
              src={`${assetBase}brand/brand-logo-${themeMode}.svg`}
              alt="iCareX"
            />
            <Breadcrumbs
              className="topbar-breadcrumb"
              sx={{ display: { xs: "none", sm: "flex" } }}
              aria-label="Breadcrumb"
              separator="/"
            >
              <Link
                component={RouterLink}
                to="/"
                underline="hover"
                color="text.secondary"
                variant="body2"
              >
                {t("common.home")}
              </Link>
              <Typography variant="body2" color="text.primary" fontWeight={600}>
                {current}
              </Typography>
            </Breadcrumbs>
          </Box>
          <Box className="topbar-actions">
            <PreferenceToggles />
            <NotificationCenter />
            <Button
              className="topbar-account"
              color="inherit"
              aria-label={`Tài khoản ${session.name}`}
              aria-haspopup="menu"
              aria-expanded={!!accountAnchor}
              onClick={(e) => setAccountAnchor(e.currentTarget)}
            >
              <Avatar
                className="topbar-avatar"
                src={session?.avatarUrl ?? undefined}
              >
                {initials}
              </Avatar>
              <Typography className="topbar-user-name" variant="body2">
                {session.name}
              </Typography>
              <KeyboardArrowDownRounded fontSize="small" />
            </Button>
            <Menu
              anchorEl={accountAnchor}
              open={!!accountAnchor}
              onClose={() => setAccountAnchor(null)}
            >
              <MenuItem
                onClick={() => {
                  setAccountAnchor(null)

                  navigate("/profile")
                }}
                sx={{ gap: 1 }}
              >
                <PersonOutlineRounded fontSize="small" />
                {t("nav.profile")}
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setAccountAnchor(null)

                  navigate("/profile/change-password")
                }}
                sx={{ gap: 1 }}
              >
                <ShieldOutlined fontSize="small" />
                {t("nav.changePassword")}
              </MenuItem>
              <MenuItem
                onClick={async () => {
                  setAccountAnchor(null)

                  await logout()
                }}
                sx={{ gap: 1 }}
              >
                <LogoutRounded fontSize="small" />
                {t("nav.logout")}
              </MenuItem>
            </Menu>
          </Box>
        </Box>
        <Box
          component="main"
          className="page-content"
          id="main-content"
          tabIndex={-1}
        >
          {loading ? (
            <Box
              role="status"
              aria-label="Đang tải dữ liệu"
              className="loading-content"
            >
              <Typography variant="body2" color="text.secondary">
                {t("common.loadingData")}
              </Typography>
              <Skeleton width="45%" height={44} />
              <Box className="detail-metrics">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} variant="rounded" height={140} />
                ))}
              </Box>
              <Skeleton variant="rounded" height={320} />
            </Box>
          ) : error ? (
            <Box className="panel">
              <Alert
                severity="error"
                action={<Button onClick={refetch}>{t("common.retry")}</Button>}
              >
                {t("common.loadError")}
              </Alert>
            </Box>
          ) : (
            <Outlet />
          )}
          <Box component="footer" className="footer">
            <Box>© {new Date().getFullYear()} Nguyễn Thanh Tùng · iCareX</Box>
            <Box>{t("common.footerTagline")}</Box>
          </Box>
        </Box>
      </Box>
      <Dialogs />
    </Box>
  )
}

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

import Dialogs from "@/components/Dialogs"

const assetBase = import.meta.env.BASE_URL

export default function Layout() {
  const { session, loading, error, refetch, logout } = useGarage()

  const location = useLocation()

  const navigate = useNavigate()

  const [mobile, setMobile] = useState(false)

  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null)

  const current = navigationTitle(location.pathname)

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

    document.documentElement.lang = "vi"

    window.scrollTo(0, 0)

    setMobile(false)
  }, [current, location.pathname])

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
        Đến nội dung chính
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
              aria-label="Mở điều hướng"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <MenuRounded />
            </IconButton>
            <Box
              component="img"
              className="topbar-mobile-logo"
              src={`${assetBase}brand/brand-logo-light.svg`}
              alt="iCareX"
            />
            <Breadcrumbs
              className="topbar-breadcrumb"
              sx={{ display: { xs: "none", sm: "flex" } }}
              aria-label="Điều hướng vị trí"
              separator="/"
            >
              <Link
                component={RouterLink}
                to="/"
                underline="hover"
                color="text.secondary"
                variant="body2"
              >
                Không gian cá nhân
              </Link>
              <Typography variant="body2" color="text.primary" fontWeight={600}>
                {current}
              </Typography>
            </Breadcrumbs>
          </Box>
          <Box className="topbar-actions">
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
                Hồ sơ cá nhân
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setAccountAnchor(null)

                  navigate("/profile/change-password")
                }}
                sx={{ gap: 1 }}
              >
                <ShieldOutlined fontSize="small" />
                Đổi mật khẩu
              </MenuItem>
              <MenuItem
                onClick={async () => {
                  setAccountAnchor(null)

                  await logout()
                }}
                sx={{ gap: 1 }}
              >
                <LogoutRounded fontSize="small" />
                Đăng xuất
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
                Đang tải dữ liệu xe của bạn…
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
                action={<Button onClick={refetch}>Thử lại</Button>}
              >
                Không tải được dữ liệu. Vui lòng kiểm tra kết nối và thử lại.
              </Alert>
            </Box>
          ) : (
            <Outlet />
          )}
          <Box component="footer" className="footer">
            <Box>© {new Date().getFullYear()} iCareX</Box>
            <Box>Chủ động chăm xe, an tâm mỗi hành trình.</Box>
          </Box>
        </Box>
      </Box>
      <Dialogs />
    </Box>
  )
}

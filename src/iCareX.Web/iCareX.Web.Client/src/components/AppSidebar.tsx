import { useEffect, useState } from "react"
import {
  Avatar,
  Box,
  Button,
  Collapse,
  IconButton,
  ListItemButton,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material"
import GridViewOutlined from "@mui/icons-material/GridViewOutlined"
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined"
import LocalGasStationOutlined from "@mui/icons-material/LocalGasStationOutlined"
import BuildOutlined from "@mui/icons-material/BuildOutlined"
import EventNoteOutlined from "@mui/icons-material/EventNoteOutlined"
import HistoryOutlined from "@mui/icons-material/HistoryOutlined"
import InsertChartOutlined from "@mui/icons-material/InsertChartOutlined"
import PeopleOutlineRounded from "@mui/icons-material/PeopleOutlineRounded"
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded"
import SettingsOutlined from "@mui/icons-material/SettingsOutlined"
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded"
import CloseRounded from "@mui/icons-material/CloseRounded"
import { useLocation, useNavigate } from "react-router"
import {
  overview,
  systemNavigation,
  visibleNavigation,
  type NavigationItem,
} from "@/lib/models/appNavigation"
import { matchesFrontendPath } from "@/lib/models/navigation"
import { useGarage } from "@/lib/state/store"
import useInvitationInbox from "@/lib/state/useInvitationInbox"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { TranslationKey } from "@/lib/i18n/vi"

const navItemKeys: Record<string, TranslationKey> = {
  overview: "nav.overview",
  vehicles: "nav.vehicles",
  fuel: "nav.fuel",
  maintenance: "nav.maintenance",
  plans: "nav.plans",
  services: "nav.services",
  reports: "nav.reports",
  history: "nav.history",
  sharing: "nav.sharing",
  help: "nav.help",
  settings: "nav.settings",
}
const navGroupKeys: Record<string, TranslationKey> = {
  vehicles: "nav.group.vehicles",
  analysis: "nav.group.analysis",
  sharing: "nav.group.sharing",
}

const icons = {
  overview: <GridViewOutlined />,
  vehicles: <DirectionsCarOutlined />,
  fuel: <LocalGasStationOutlined />,
  maintenance: <BuildOutlined />,
  plans: <EventNoteOutlined />,
  history: <HistoryOutlined />,
  reports: <InsertChartOutlined />,
  sharing: <PeopleOutlineRounded />,
  help: <HelpOutlineRounded />,
  settings: <SettingsOutlined />,
}
export default function AppSidebar({
  rail = false,
  collapsed = false,
  onToggle,
  onClose,
}: {
  rail?: boolean
  collapsed?: boolean
  onToggle?: () => void
  onClose?: () => void
}) {
  const { can, session } = useGarage()
  const { t, themeMode } = usePreferences()
  const invitations = useInvitationInbox()
  const location = useLocation()
  const navigate = useNavigate()
  const groups = visibleNavigation(can)
  const children =
    groups.flatMap((g) => g.items).find((i) => i.id === "maintenance")
      ?.children ?? []
  const childActive = children.some(
    (i) => i.to && matchesFrontendPath(location.pathname, i.to),
  )
  const [expanded, setExpanded] = useState(!onClose || childActive)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (childActive) setExpanded(true)
    setAnchor(null)
  }, [location.pathname, childActive])
  const go = (to: string) => {
    navigate(to)
    setAnchor(null)
    onClose?.()
  }
  const submenuId = `maintenance-navigation${onClose ? "-mobile" : ""}`
  const itemLabel = (item: NavigationItem) =>
    navItemKeys[item.id] ? t(navItemKeys[item.id]) : item.label
  const renderItem = (item: NavigationItem, nested = false) => {
    const selected =
      !!item.to && matchesFrontendPath(location.pathname, item.to)
    const parent = !!item.children
    const label = itemLabel(item)
    return (
      <Box key={item.id}>
        <Tooltip title={rail ? label : ""} placement="right">
          <ListItemButton
            className={`nav-item${nested ? " nav-item-child" : ""}`}
            selected={selected || (rail && parent && childActive)}
            aria-label={label}
            aria-current={selected ? "page" : undefined}
            aria-expanded={parent ? (rail ? !!anchor : expanded) : undefined}
            aria-controls={parent ? submenuId : undefined}
            aria-haspopup={parent && rail ? "menu" : undefined}
            onClick={(event) =>
              parent
                ? rail
                  ? setAnchor(event.currentTarget)
                  : setExpanded((value) => !value)
                : go(item.to!)
            }
          >
            <Box className="nav-item-icon">
              {icons[(item.icon as keyof typeof icons)]}
            </Box>
            <ListItemText className="nav-item-label" primary={label} />
            {item.id === "sharing" && !!invitations.data?.length && (
              <Box className="nav-count">{invitations.data.length}</Box>
            )}
            {parent && !rail && (
              <ExpandMoreRounded
                className={`nav-parent-arrow${expanded ? " is-expanded" : ""}`}
              />
            )}
          </ListItemButton>
        </Tooltip>
        {parent && !rail && (
          <Collapse in={expanded} id={submenuId}>
            <Box className="nav-submenu">
              {item.children!.map((child) => renderItem(child, true))}
            </Box>
          </Collapse>
        )}
      </Box>
    )
  }
  return (
    <Box
      component="aside"
      className={`sidebar${rail ? " is-rail" : ""}`}
      aria-label="Điều hướng ứng dụng"
    >
      <Box className="sidebar-brand-row">
        <Button
          className="sidebar-brand"
          aria-label="iCareX — Tổng quan"
          onClick={() => go("/")}
        >
          <Box
            component="img"
            src={`${import.meta.env.BASE_URL}brand/brand-${
              rail ? "symbol" : "logo"
            }-${themeMode}.svg`}
            alt="iCareX"
            className={rail ? "sidebar-symbol" : "sidebar-logo"}
          />
        </Button>
        {onClose ? (
          <IconButton
            className="sidebar-close"
            aria-label={t("common.closeNav")}
            color="inherit"
            onClick={onClose}
          >
            <CloseRounded />
          </IconButton>
        ) : (
          onToggle && (
            <Tooltip
              title={collapsed ? t("common.expandNav") : t("common.collapseNav")}
              placement="right"
            >
              <IconButton
                className="sidebar-toggle"
                aria-label={
                  collapsed ? t("common.expandNav") : t("common.collapseNav")
                }
                aria-expanded={!collapsed}
                onClick={onToggle}
                color="inherit"
              >
                {collapsed ? <ChevronRightRounded /> : <ChevronLeftRounded />}
              </IconButton>
            </Tooltip>
          )
        )}
      </Box>
      <Box
        className="sidebar-scroll"
        component="nav"
        aria-label="Chức năng chính"
      >
        {renderItem(overview)}
        {groups.map((group) => (
          <Box className="nav-group" key={group.id}>
            <Typography className="nav-section-label" component="div">
              {navGroupKeys[group.id] ? t(navGroupKeys[group.id]) : group.label}
            </Typography>
            {group.items.map((item) => renderItem(item))}
          </Box>
        ))}
      </Box>
      <Box className="sidebar-bottom" component="nav" aria-label="Hệ thống">
        {systemNavigation.map((item) => renderItem(item))}
        <Tooltip
          title={
            rail ? `${session?.name} · ${session?.email ?? t("common.account")}` : ""
          }
          placement="right"
        >
          <Box className="sidebar-workspace">
            <Avatar src={session?.avatarUrl ?? undefined}>
              {session?.name.slice(0, 1)}
            </Avatar>
            <Box className="workspace-label">
              <Typography variant="body2" fontWeight={600} noWrap>
                {session?.name}
              </Typography>
              <Typography variant="caption" noWrap>
                {session?.email ?? t("common.account")}
              </Typography>
            </Box>
          </Box>
        </Tooltip>
      </Box>
      <Menu
        id={submenuId}
        anchorEl={anchor}
        open={rail && !!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        {children.map((child) => (
          <MenuItem
            key={child.id}
            selected={
              !!child.to && matchesFrontendPath(location.pathname, child.to)
            }
            onClick={() => go(child.to!)}
          >
            {itemLabel(child)}
          </MenuItem>
        ))}
      </Menu>
    </Box>
  )
}

import ProfileAvatar from "@/components/ProfileAvatar"
import MaintenanceStatusChip from "@/components/MaintenanceStatusChip"
import ReportExportPreview from "@/components/ReportExportPreview"
import {
  MaintenanceHealthChart,
  MonthlyDistanceChart,
  MonthlyExpenseBarChart,
  VehicleCostBarChart,
} from "@/components/AnalyticsCharts"
import MaintenancePlansPage from "@/features/maintenance/MaintenancePlansPage"
import PlanCard from "@/features/maintenance/PlanCard"
import { matchesVehicleTab, fuelTypeLabels, type VehicleTab } from "@/lib/models/vehiclePresentation"
import { useEffect, useState, type ReactNode } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ActivityItemResponse } from "@shared/report-contracts"
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  Menu,
  MenuItem,
  Switch,
  Tab,
  Tabs,
  TablePagination,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import AddRounded from "@mui/icons-material/AddRounded"
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined"
import LocalGasStationOutlined from "@mui/icons-material/LocalGasStationOutlined"
import BuildOutlined from "@mui/icons-material/BuildOutlined"
import SpeedOutlined from "@mui/icons-material/SpeedOutlined"
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined"
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined"
import EditOutlined from "@mui/icons-material/EditOutlined"
import DeleteOutline from "@mui/icons-material/DeleteOutline"
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined"
import SearchRounded from "@mui/icons-material/SearchRounded"
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded"
import ShieldOutlined from "@mui/icons-material/ShieldOutlined"
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline"
import {
  Link as RouterLink,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  dateLabel,
  money,
  monthLabel,
  number,
  odoOf,
  odometerUnitLabel,
  distanceInKilometres,
  planNeedsAttention,
  today,
  type Entry,
  type Garage,
} from "@/lib/models/garage"
import {
  Empty,
  ExpenseChart,
  HistoryTable,
  MonthFilter,
  Reminder,
  VehicleCard,
  VehicleFilter,
} from "@/components/shared"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { Locale, ThemeMode } from "@/lib/i18n/formatters"
function Heading({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children?: ReactNode
}) {
  return (
    <Box className="page-heading">
      <Box>
        <Typography variant="h4" component="h1">
          {title}
        </Typography>
        <Typography
          className="section-subtitle"
          variant="body2"
          color="text.secondary"
          sx={{ mt: 0.7 }}
        >
          {subtitle}
        </Typography>
      </Box>
      {children}
    </Box>
  )
}
function Stat({
  title,
  value,
  icon,
  foot,
  tone = "",
  children,
}: {
  title: string
  value: string
  icon: ReactNode
  foot: ReactNode
  tone?: string
  children?: ReactNode
}) {
  return (
    <Box className="stat-card">
      <Box className="stat-head">
        <Typography variant="body2" color="text.secondary">
          {title}
        </Typography>
        <Box className={`icon-box ${tone}`}>{icon}</Box>
      </Box>
      <Box className="stat-value">
        {value}
        {children}
      </Box>
      <Box className="stat-foot">{foot}</Box>
    </Box>
  )
}
function AddRecordButton() {
  const { open, canCreateOdo } = useGarage()
  const { t, vehicleTypeLabel } = usePreferences()
  if (!canCreateOdo()) return null
  return (
    <Button
      variant="contained"
      startIcon={<SpeedOutlined />}
      onClick={() => open({ type: "entry", kind: "odo" })}
    >
      {t("dashboard.recordOdo")}
    </Button>
  )
}
function currentEntries(data: Garage, vehicle: string, month: string) {
  return data.entries.filter(
    (e) =>
      (vehicle === "all" || e.vehicleId === vehicle) &&
      (month === "all" || e.date.startsWith(month)),
  )
}
function driven(data: Garage, vehicle: string, month: string) {
  return data.vehicles
    .filter((v) => vehicle === "all" || v.id === vehicle)
    .reduce((sum, v) => {
      const entries = data.entries.filter(
        (e) =>
          e.vehicleId === v.id && (month === "all" || e.date.startsWith(month)),
      )
      if (!entries.length) return sum
      const before =
        month === "all"
          ? v.baseOdo
          : Math.max(
              v.baseOdo,
              ...data.entries
                .filter((e) => e.vehicleId === v.id && e.date < `${month}-01`)
                .map((e) => e.odo),
            )
      return sum + distanceInKilometres(Math.max(0, Math.max(...entries.map((e) => e.odo)) - before), v.odometerUnit)
    }, 0)
}

export default function Dashboard() {
  const { data, open, month, selectedVehicle, canCreateOdo } = useGarage()
  const { t, locale, fmtMonth, fmtDate, fmtNumber, fmtKm, fmtMoney, fmtDistance } = usePreferences()
  const navigate = useNavigate()
  if (!data) return null
  const activeMonth = month === "all" ? today().slice(0, 7) : month
  const entries = currentEntries(data, selectedVehicle, activeMonth)
  const vehicles = data.vehicles.filter(
    (v) => selectedVehicle === "all" || v.id === selectedVehicle,
  )
  const focusVehicle = vehicles.find((v) => !v.isArchived)
  const latestReading = focusVehicle
    ? [...data.entries]
        .filter((e) => e.vehicleId === focusVehicle.id)
        .sort((a, b) => b.date.localeCompare(a.date) || b.odo - a.odo)[0]
    : undefined
  const latest = [...entries]
    .sort((a, b) => b.date.localeCompare(a.date) || b.odo - a.odo)
    .slice(0, 5)
  const costEntries = entries.filter((e) => e.kind !== "odo")
  const monthCost = costEntries.reduce((sum, e) => sum + e.cost, 0)
  const attentionPlans = data.plans.filter(
    (p) =>
      (selectedVehicle === "all" || p.vehicleId === selectedVehicle) &&
      planNeedsAttention(p),
  )
  return (
    <Box className="route-fade dashboard-page">
      <Heading
        title={t("dashboard.title")}
        subtitle={`${fmtMonth(activeMonth)} · ${
          selectedVehicle === "all"
            ? t("dashboard.allVehicles")
            : (vehicles[0]?.name ?? t("dashboard.selectedVehicle"))
        }`}
      >
        {canCreateOdo() && (
          <Button
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => open({ type: "entry", kind: "odo" })}
          >
            {t("dashboard.recordOdo")}
          </Button>
        )}
      </Heading>
      <Box className="filters filter-panel dashboard-toolbar">
        <VehicleFilter />
        <MonthFilter all={false} />
        <Typography
          className="results-count"
          variant="body2"
          color="text.secondary"
        >
          {fmtDate(today())}
        </Typography>
      </Box>
      <Box className="detail-metrics overview-metrics">
        <Stat
          title={t("dashboard.statVehicles")}
          value={fmtNumber(vehicles.length, 0)}
          icon={<DirectionsCarOutlined />}
          foot={t("dashboard.activeVehicles", {
            count: vehicles.filter((v) => !v.isArchived).length,
          })}
        />
        <Stat
          title={t("dashboard.statDistance")}
          value={fmtKm(driven(data, selectedVehicle, activeMonth))}
          icon={<SpeedOutlined />}
          foot={t("dashboard.statDistanceFoot")}
        />
        <Stat
          title={t("dashboard.statMonthCost")}
          value={fmtMoney(monthCost)}
          icon={<AccountBalanceWalletOutlined />}
          tone="amber"
          foot={
            costEntries.length
              ? t("dashboard.statMonthCostFoot", { count: costEntries.length })
              : t("dashboard.statMonthCostEmpty")
          }
        />
      </Box>
      <Box className="analytics-grid section-space">
        <Box className="panel">
          <Box className="panel-header">
            <Box>
              <Typography variant="h6" component="h2">
                {t("reports.trend6Months")}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("reports.trendCaption")}
              </Typography>
            </Box>
            <Button
              size="small"
              onClick={() => navigate("/reports")}
              endIcon={<ArrowForwardRounded />}
            >
              {t("nav.reports")}
            </Button>
          </Box>
          <Box sx={{ height: 230 }}>
            <MonthlyExpenseBarChart
              entries={currentEntries(data, selectedVehicle, "all")}
              endMonth={activeMonth}
            />
          </Box>
        </Box>
        <Box className="panel">
          <Box className="panel-header">
            <Box>
              <Typography variant="h6" component="h2">
                {locale === "en" ? "Maintenance Health" : "Tình trạng bảo dưỡng"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {locale === "en"
                  ? "Distribution across active plans"
                  : "Phân bổ trạng thái các kế hoạch"}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ height: 230 }}>
            <MaintenanceHealthChart
              plans={data.plans.filter(
                (p) =>
                  selectedVehicle === "all" || p.vehicleId === selectedVehicle,
              )}
            />
          </Box>
        </Box>
      </Box>
      <Box className="dashboard-grid section-space">
        <Box className="panel">
          <Box className="panel-header">
            <Typography variant="h6" component="h2">
              {t("dashboard.myVehicles")}
            </Typography>
            <Button
              size="small"
              startIcon={<AddRounded />}
              onClick={() => open({ type: "vehicle" })}
            >
              {t("dashboard.addVehicle")}
            </Button>
          </Box>
          {vehicles.length ? (
            <Box className="vehicles-grid">
              {vehicles.slice(0, 4).map((v) => (
                <VehicleCard key={v.id} vehicle={v} />
              ))}
            </Box>
          ) : (
            <Empty
              title={t("dashboard.noVehicleTitle")}
              description={t("dashboard.noVehicleDesc")}
              action={
                <Button
                  variant="contained"
                  onClick={() => open({ type: "vehicle" })}
                >
                  {t("dashboard.addVehicle")}
                </Button>
              }
            />
          )}
          {vehicles.length > 4 && (
            <Button
              sx={{ mt: 2 }}
              onClick={() => navigate("/vehicles")}
              endIcon={<ArrowForwardRounded />}
            >
              {t("dashboard.viewAllVehicles")}
            </Button>
          )}
        </Box>
        <Box className="dashboard-right overview-side">
          <Box className="panel odometer-summary">
            <Typography variant="h6" component="h2">
              {t("dashboard.currentOdo")}
            </Typography>
            {focusVehicle ? (
              <>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1 }}
                >
                  {focusVehicle.name} · {focusVehicle.plate}
                </Typography>
                <Typography
                  variant="h5"
                  className="odometer-value"
                  sx={{ my: 2 }}
                >
                  {fmtDistance(
                    odoOf(focusVehicle, data.entries),
                    focusVehicle.odometerUnit,
                  )}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {latestReading
                    ? t("dashboard.updatedManual", {
                        date: fmtDate(latestReading.date),
                      })
                    : t("dashboard.initialOdo")}
                </Typography>
                {canCreateOdo(focusVehicle.id) && (
                  <Button
                    variant="outlined"
                    sx={{ mt: 2 }}
                    onClick={() =>
                      open({
                        type: "entry",
                        kind: "odo",
                        vehicleId: focusVehicle.id,
                      })
                    }
                  >
                    {t("dashboard.updateOdo")}
                  </Button>
                )}
              </>
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                {t("dashboard.addVehicleForOdo")}
              </Typography>
            )}
          </Box>
          <Box className="panel reminder-summary">
            <Box className="panel-header" sx={{ mb: 0 }}>
              <Typography variant="h6" component="h2">
                {t("dashboard.reminders")}
              </Typography>
              <Chip
                size="small"
                color={attentionPlans.length ? "warning" : "default"}
                label={t("dashboard.attentionCount", {
                  count: attentionPlans.length,
                })}
              />
            </Box>
            {attentionPlans.length ? (
              <Box className="reminder-compact-list">
                {attentionPlans.slice(0, 3).map((plan) => {
                  const v = data.vehicles.find((item) => item.id === plan.vehicleId)
                  const chipStatus =
                    plan.evaluation.status === "Overdue"
                      ? "overdue"
                      : plan.evaluation.status === "Due"
                        ? "due"
                        : plan.evaluation.status === "Soon"
                          ? "soon"
                          : "unknown"
                  return (
                    <Box key={plan.id} className="reminder-compact-row">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" noWrap>
                          {plan.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap>
                          {v?.name ?? t("filter.vehicle")}
                        </Typography>
                      </Box>
                      <MaintenanceStatusChip status={chipStatus} />
                    </Box>
                  )
                })}
              </Box>
            ) : (
              <Typography variant="body2" color="text.secondary">
                {t("dashboard.noAttention")}
              </Typography>
            )}
            <Button
              variant="outlined"
              fullWidth
              onClick={() => navigate("/maintenance-plans")}
              endIcon={<ArrowForwardRounded />}
            >
              {t("dashboard.viewPlans")}
            </Button>
          </Box>
        </Box>
      </Box>
      <Box className="panel activity-panel section-space">
        <Box className="panel-header">
          <Box>
            <Typography variant="h6" component="h2">
              {t("dashboard.recentActivity")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("dashboard.recordsInMonth", {
                month: fmtMonth(activeMonth),
              })}
            </Typography>
          </Box>
          <Button
            onClick={() => navigate("/history")}
            endIcon={<ArrowForwardRounded />}
          >
            {t("dashboard.viewHistory")}
          </Button>
        </Box>
        <HistoryTable entries={latest} editable={false} />
      </Box>
    </Box>
  )
}

export function Vehicles() {
  const { data, open, permissions } = useGarage()
  const { t, vehicleTypeLabel } = usePreferences()
  const [search, setSearch] = useState("")
  const [type, setType] = useState("all")
  const [group, setGroup] = useState<VehicleTab>("all")
  if (!data) return null
  const vehicles = data.vehicles.filter(
    (v) =>
      matchesVehicleTab(v, permissions?.vehicles.find((item) => item.vehicleId === v.id)?.role, group) &&
      (type === "all" || v.type === type) &&
      `${v.name} ${v.plate} ${v.vehicleBrandName} ${v.vehicleModelName}`.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <Box className="route-fade">
      <Heading
        title={t("vehicles.title")}
        subtitle={t("vehicles.subtitle")}
      >
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => open({ type: "vehicle" })}
        >
          {t("vehicles.add")}
        </Button>
      </Heading>
      <Tabs value={group} onChange={(_, value: VehicleTab) => setGroup(value)} variant="scrollable" scrollButtons="auto" aria-label={t("vehicles.title")} sx={{ mb: 2.5, borderBottom: 1, borderColor: "divider" }}>
        {([
          ["all", t("vehicles.tabAll")],
          ["owned", t("vehicles.tabOwned")],
          ["shared", t("vehicles.tabShared")],
          ["archived", t("vehicles.tabArchived")],
        ] as const).map(([value, label]) => (
          <Tab key={value} value={value} label={`${label} (${data.vehicles.filter((v) => matchesVehicleTab(v, permissions?.vehicles.find((item) => item.vehicleId === v.id)?.role, value)).length})`} />
        ))}
      </Tabs>
      <Box className="filters filter-panel">
        <TextField
          label={t("vehicles.searchLabel")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <SearchRounded
                  sx={{ mr: 1, fontSize: 18, color: "text.secondary" }}
                />
              ),
            },
          }}
        />
        <TextField
          select
          label={t("vehicles.typeLabel")}
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <MenuItem value="all">{t("vehicles.allTypes")}</MenuItem>
          {Array.from(new Set(data.vehicles.map((v) => v.type))).map((label) => <MenuItem key={label} value={label}>{vehicleTypeLabel(label)}</MenuItem>)}
        </TextField>
        <Typography
          className="results-count"
          variant="caption"
          color="text.secondary"
        >
          {t("vehicles.count", { count: vehicles.length })}
        </Typography>
      </Box>
      {vehicles.length ? (
        <Box
          className="vehicles-grid"
          sx={{
            gridTemplateColumns: {
              xs: "1fr",
              sm: "repeat(2, minmax(0, 1fr))",
              xl: "repeat(3, minmax(0, 1fr))",
            },
          }}
        >
          {vehicles.map((v) => (
            <VehicleCard key={v.id} vehicle={v} />
          ))}
        </Box>
      ) : (
        <Box className="panel">
          <Empty
            title={t("vehicles.notFound")}
            description={
              data.vehicles.length
                ? t("vehicles.tryOtherFilter")
                : t("vehicles.emptyAdd")
            }
            action={
              <Button
                variant="contained"
                onClick={() => open({ type: "vehicle" })}
              >
                {t("vehicles.add")}
              </Button>
            }
          />
        </Box>
      )}
    </Box>
  )
}

export function VehicleDetail() {
  const { id } = useParams()
  const { data, open, can, canCreateOdo, permissions, refetch, notify } =
    useGarage()
  const { t, fmtDistance, fmtMoney, fmtDate, fmtNumber, locale, vehicleTypeLabel } = usePreferences()
  const navigate = useNavigate()
  const [tab, setTab] = useState(0)
  const [restoring, setRestoring] = useState(false)
  if (!data) return null
  const vehicle = data.vehicles.find((v) => v.id === id)
  if (!vehicle)
    return (
      <Empty
        title={t("vehicleDetail.notFound")}
        description={t("vehicleDetail.notFoundDesc")}
        action={
          <Button onClick={() => navigate("/vehicles")}>
            {t("vehicleDetail.backToList")}
          </Button>
        }
      />
    )
  const entries = data.entries
    .filter((e) => e.vehicleId === id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.odo - a.odo)
  const plans = data.plans.filter((p) => p.vehicleId === id)
  return (
    <Box className="route-fade">
      <Button
        startIcon={<ArrowBackRounded />}
        size="small"
        onClick={() => navigate("/vehicles")}
        sx={{ mb: 2 }}
      >
        {t("vehicles.title")}
      </Button>
      <Heading
        title={vehicle.name}
        subtitle={`${vehicle.plate} · ${vehicleTypeLabel(vehicle.type)} · ${t("vehicleDetail.year", { year: vehicle.year ?? "—" })}`}
      >
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {can("vehicle.member.read", vehicle.id) && (
            <Button
              variant="outlined"
              onClick={() => navigate(`/vehicles/${vehicle.id}/members`)}
            >
              {t("vehicleDetail.members")}
            </Button>
          )}
          {can("vehicle.restore", vehicle.id) && (
            <Button
              variant="outlined"
              disabled={restoring}
              onClick={async () => {
                setRestoring(true)
                try {
                  await api.restoreVehicle(vehicle.id, vehicle.version)
                  await refetch()
                  notify("Đã khôi phục phương tiện.")
                } catch (error) {
                  notify(
                    error instanceof Error
                      ? error.message
                      : "Không thể khôi phục xe.",
                    "error",
                  )
                } finally {
                  setRestoring(false)
                }
              }}
            >
              {restoring ? t("vehicleDetail.restoring") : t("vehicleDetail.restore")}
            </Button>
          )}
          {can("vehicle.update", vehicle.id) && (
              <Button
                variant="outlined"
                startIcon={<EditOutlined />}
                onClick={() => open({ type: "vehicle", vehicle })}
              >
                {t("vehicles.editInfo")}
              </Button>
          )}
          {can("vehicle.archive", vehicle.id) && (
            <Tooltip title={t("vehicles.archive")}>
              <IconButton
                aria-label={t("vehicles.archive")}
                color="error"
                onClick={() =>
                  open({
                    type: "delete",
                    entity: "vehicle",
                    id: vehicle.id,
                    title: vehicle.name,
                  })
                }
              >
                <DeleteOutline />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Heading>
      <Box className="panel detail-identity">
        <Box
          component="img"
          className="detail-image"
          src={vehicle.image}
          alt={vehicle.name}
        />
        <Box className="detail-identity-copy">
          <Typography variant="caption" color="text.secondary">
            {(() => {
              const role = permissions?.vehicles.find(
                (access) => access.vehicleId === vehicle.id,
              )?.role
              return role ? t(`role.${role}` as Parameters<typeof t>[0]) || role : ""
            })()}
          </Typography>
          <Typography className="section-kicker">{t("vehicleDetail.profileKicker")}</Typography>
          <Typography variant="h5" component="h2">
            {vehicle.vehicleBrandName} {vehicle.vehicleModelName}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {vehicleTypeLabel(vehicle.type)} · {t("vehicleDetail.yearFull", { year: vehicle.year ?? "—" })}
          </Typography>
          <Chip
            className="vehicle-plate"
            label={vehicle.plate}
            variant="outlined"
          />
          <Typography variant="caption" color="text.secondary">
            {locale === "en" ? "Illustrative vehicle photo" : "Ảnh minh họa phương tiện"}
          </Typography>
        </Box>
        {canCreateOdo(vehicle.id) && (
          <Button
            variant="contained"
            startIcon={<SpeedOutlined />}
            disabled={vehicle.isArchived}
            onClick={() =>
              open({ type: "entry", kind: "odo", vehicleId: vehicle.id })
            }
          >
            {t("dashboard.updateOdo")}
          </Button>
        )}
      </Box>
      <Box className="detail-metrics" sx={{ mb: 3 }}>
        <Stat
          title={t("dashboard.currentOdo")}
          value={fmtDistance(odoOf(vehicle, data.entries), vehicle.odometerUnit)}
          icon={<SpeedOutlined />}
          foot={t("vehicleDetail.baseOdo", {
            value: fmtDistance(vehicle.baseOdo, vehicle.odometerUnit),
          })}
        />
        <Stat
          title={t("vehicleDetail.totalCost")}
          value={fmtMoney(entries.reduce((s, e) => s + e.cost, 0))}
          icon={<AccountBalanceWalletOutlined />}
          tone="green"
          foot={t("vehicleDetail.transactions", {
            count: entries.filter((e) => e.kind !== "odo").length,
          })}
        />
        <Stat
          title={t("vehicleDetail.maintenancePlans")}
          value={fmtNumber(plans.length, 0)}
          icon={<BuildOutlined />}
          tone="amber"
          foot={t("vehicleDetail.attentionItems", {
            count: plans.filter(planNeedsAttention).length,
          })}
        />
      </Box>
      <Box className="panel">
        <Box className="filters">
          {(["fuel", "service", "odo"] as const)
            .filter((kind) => kind === 'odo' ? canCreateOdo(vehicle.id) : can(`${kind === 'fuel' ? 'fuel' : 'maintenance'}.create`, vehicle.id))
            .map((kind) => (
              <Button
                key={kind}
                disabled={vehicle.isArchived}
                variant={kind === "fuel" ? "contained" : "outlined"}
                onClick={() =>
                  open({ type: "entry", kind, vehicleId: vehicle.id })
                }
                startIcon={
                  kind === "fuel" ? (
                    <LocalGasStationOutlined />
                  ) : kind === "service" ? (
                    <BuildOutlined />
                  ) : (
                    <SpeedOutlined />
                  )
                }
              >
                {kind === "fuel"
                  ? t("vehicleDetail.addFuel")
                  : kind === "service"
                    ? t("vehicleDetail.addService")
                    : t("dashboard.updateOdo")}
              </Button>
            ))}
        </Box>
        <Tabs
          className="detail-tabs"
          value={tab}
          onChange={(_, t: number) => setTab(t)}
          sx={{ mb: 2 }}
          variant="scrollable"
          scrollButtons="auto"
          aria-label={t("vehicleDetail.tabInfo")}
        >
          <Tab
            value={0}
            label={t("vehicleDetail.tabHistory")}
            id="vehicle-tab-0"
            aria-controls="vehicle-panel-0"
          />
          {can("maintenance_plan.read", vehicle.id) && (
            <Tab
              value={1}
              label={t("vehicleDetail.tabPlans")}
              id="vehicle-tab-1"
              aria-controls="vehicle-panel-1"
            />
          )}
          <Tab
            value={2}
            label={t("vehicleDetail.tabInfo")}
            id="vehicle-tab-2"
            aria-controls="vehicle-panel-2"
          />
        </Tabs>
        <Box
          role="tabpanel"
          id={`vehicle-panel-${tab}`}
          aria-labelledby={`vehicle-tab-${tab}`}
        >
          {tab === 0 && (
            <HistoryTable entries={entries} editable={!vehicle.isArchived} />
          )}
          {tab === 1 && can("maintenance_plan.read", vehicle.id) && <Box>
            {can("maintenance_plan.create", vehicle.id) && <Button variant="contained" sx={{ mb: 2 }} onClick={() => open({ type: "plan", vehicleId: vehicle.id })}>{t("vehicleDetail.createPlan")}</Button>}
            {plans.length ? <Box className="vehicles-grid">{plans.map(p => <PlanCard key={p.id} plan={p} />)}</Box> : <Empty description={t("vehicleDetail.noPlans")} />}
          </Box>}
          {tab === 2 && (
            <Box sx={{ py: 2 }}>
              {[
                [locale === "en" ? "Vehicle name" : "Tên phương tiện", vehicle.name],
                [locale === "en" ? "License plate" : "Biển số", vehicle.plate],
                [locale === "en" ? "Vehicle type" : "Loại phương tiện", vehicleTypeLabel(vehicle.type)],
                [
                  locale === "en" ? "Brand / Model" : "Hãng / dòng xe",
                  `${vehicle.vehicleBrandName} ${vehicle.vehicleModelName}`,
                ],
                [locale === "en" ? "Model year" : "Năm sản xuất", String(vehicle.year ?? "—")],
                [locale === "en" ? "Fuel type" : "Nhiên liệu", t(`fuel.${vehicle.fuelType}` as Parameters<typeof t>[0]) || fuelTypeLabels[vehicle.fuelType] || vehicle.fuelType],
                ["VIN", vehicle.vin ?? "—"],
                [locale === "en" ? "Registration ID" : "Số đăng ký", vehicle.registrationId ?? "—"],
                [locale === "en" ? "Purchase price" : "Giá mua", vehicle.purchasePrice == null ? "—" : fmtMoney(vehicle.purchasePrice)],
                [locale === "en" ? "Purchase date" : "Ngày mua", fmtDate(vehicle.purchaseDate ?? "")],
                [locale === "en" ? "Fuel capacity" : "Dung tích nhiên liệu", vehicle.fuelCapacity == null ? "—" : `${fmtNumber(vehicle.fuelCapacity)} US gal`],
                [locale === "en" ? "Notes" : "Ghi chú", vehicle.notes ?? "—"],
                [locale === "en" ? "Created at" : "Ngày tạo", vehicle.createdAtUtc ? new Date(vehicle.createdAtUtc).toLocaleString(locale === "en" ? "en-US" : "vi-VN") : "—"],
                [locale === "en" ? "Last updated" : "Cập nhật lần cuối", vehicle.updatedAtUtc ? new Date(vehicle.updatedAtUtc).toLocaleString(locale === "en" ? "en-US" : "vi-VN") : "—"],
              ].map(([label, value]) => (
                <Box className="preference-row" key={label}>
                  <Typography variant="body2" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography variant="body2">{value}</Typography>
                </Box>
              ))}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                {locale === "en"
                  ? "Odometer values are manually entered and derived from history. Vehicle photo is illustrative."
                  : "ODO được nhập thủ công và tính từ lịch sử. Ảnh phương tiện là ảnh minh họa từ Unsplash."}
              </Typography>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  )
}

function monthDateBounds(month: string): { from?: string; to?: string } {
  if (!month || month === "all" || !/^\d{4}-\d{2}$/.test(month)) return {}
  const [y, m] = month.split("-").map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, "0")}`,
  }
}

function mapActivityToEntry(item: ActivityItemResponse): Entry {
  return {
    id: item.id,
    vehicleId: item.vehicleId,
    kind: (item.kind as Entry["kind"]) || "odo",
    title: item.title,
    date: item.date,
    odo: item.odo,
    cost: item.cost,
    liters: item.liters,
    note: item.note,
    version: item.version,
    createdByUserId: item.createdByUserId,
    receiptUrl: item.receiptUrl ?? null,
    items: item.items?.map((x) => ({
      id: x.id,
      type: x.type === "Repair" ? "Repair" : "Maintenance",
      title: x.title,
      cost: x.cost,
      planId: x.planId ?? null,
    })),
  }
}

export function Records({ kind }: { kind?: Entry["kind"] }) {
  const { data, session, month, selectedVehicle, open, setMonth, can } = useGarage()
  const { t, fmtMoney, fmtVolume, fmtMonth, fmtDate, fmtNumber, volValue, volUnit, locale } =
    usePreferences()
  const [params] = useSearchParams()
  const [search, setSearch] = useState(params.get("q") ?? "")
  const [kindFilter, setKindFilter] = useState("all")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [includeArchived, setIncludeArchived] = useState(false)
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState(20)
  const [order, setOrder] = useState("desc")
  useEffect(() => {
    setSearch(params.get("q") ?? "")
  }, [params])
  useEffect(() => {
    setPage(0)
  }, [search, month, selectedVehicle, kind, kindFilter, fromDate, toDate, includeArchived, rows, order])

  const monthBounds = monthDateBounds(month)
  const effectiveFrom = fromDate || monthBounds.from
  const effectiveTo = toDate || monthBounds.to
  const dateRangeInvalid = !!(effectiveFrom && effectiveTo && effectiveFrom > effectiveTo)
  const effectiveKind = kind ?? kindFilter

  const activitiesQuery = useQuery({
    queryKey: [
      "activities",
      session?.id,
      selectedVehicle,
      effectiveFrom ?? "",
      effectiveTo ?? "",
      effectiveKind,
      search.trim(),
      includeArchived,
      order,
      page + 1,
      rows,
    ],
    queryFn: ({ signal }) =>
      api.activities(
        {
          vehicleId: selectedVehicle === "all" ? undefined : selectedVehicle,
          from: effectiveFrom,
          to: effectiveTo,
          kind: effectiveKind,
          q: search,
          includeArchived,
          order,
          page: page + 1,
          pageSize: rows,
        },
        signal,
      ),
    enabled: !!session && !dateRangeInvalid,
    placeholderData: keepPreviousData,
  })

  if (!data) return null
  const pageData = activitiesQuery.data
  const entries = (pageData?.items ?? []).map(mapActivityToEntry)
  const totalCount = pageData?.totalCount ?? 0
  const liters = pageData?.totalLiters ?? 0
  const cost = pageData?.totalCost ?? 0
  const displayVolTotal = volValue(liters)
  const periodFoot =
    fromDate || toDate
      ? `${fromDate ? fmtDate(fromDate) : "…"} → ${toDate ? fmtDate(toDate) : "…"}`
      : month === "all"
        ? t("records.allTime")
        : fmtMonth(month)
  return (
    <Box className="route-fade">
      <Heading
        title={
          kind === "fuel"
            ? t("records.fuelTitle")
            : kind === "service"
              ? t("records.serviceTitle")
              : t("records.historyTitle")
        }
        subtitle={
          kind === "fuel"
            ? t("records.fuelSubtitle")
            : kind === "service"
              ? t("records.serviceSubtitle")
              : t("records.historySubtitle")
        }
      >
        {!kind && <AddRecordButton />}
      </Heading>
      {kind && can(`${kind === 'fuel' ? 'fuel' : 'maintenance'}.create`) && (
        <Button variant="contained" sx={{ mb: 3 }} onClick={() => open({ type: 'entry', kind, vehicleId: selectedVehicle === 'all' ? undefined : selectedVehicle })}>
          {kind === 'fuel' ? t("records.addFuel") : t("records.addService")}
        </Button>
      )}
      {kind && !activitiesQuery.isError && (
        <Box className="detail-metrics" sx={{ mb: 3 }}>
          <Stat
            title={
              kind === "fuel"
                ? t("records.totalFuelCost")
                : t("records.totalServiceCost")
            }
            value={fmtMoney(cost)}
            icon={
              kind === "fuel" ? <LocalGasStationOutlined /> : <BuildOutlined />
            }
            foot={periodFoot}
          />
          <Stat
            title={
              kind === "fuel"
                ? t("records.fuelVolume")
                : t("records.serviceCount")
            }
            value={
              kind === "fuel" ? fmtVolume(liters) : fmtNumber(totalCount, 0)
            }
            icon={kind === "fuel" ? <SpeedOutlined /> : <CheckCircleOutline />}
            tone="green"
            foot={
              kind === "fuel"
                ? t("records.fuelEntriesCount", { count: totalCount })
                : t("records.validServicesOnly")
            }
          />
          <Stat
            title={
              kind === "fuel"
                ? t("records.avgUnitPrice")
                : t("records.avgServiceCost")
            }
            value={fmtMoney(
              kind === "fuel"
                ? displayVolTotal
                  ? cost / displayVolTotal
                  : 0
                : totalCount
                  ? cost / totalCount
                  : 0,
            )}
            icon={<AccountBalanceWalletOutlined />}
            tone="amber"
            foot={
              kind === "fuel"
                ? t("records.pricePerUnit", {
                    currency: locale === "en" ? "VND" : "VNĐ",
                    unit: volUnit,
                  })
                : t("records.pricePerService", {
                    currency: locale === "en" ? "VND" : "VNĐ",
                  })
            }
          />
        </Box>
      )}
      <Box className="panel activity-panel records-panel">
        <Box className="panel-header">
          <Box>
            <Typography variant="h6" component="h2">
              {kind === "fuel"
                ? t("records.panelFuel")
                : kind === "service"
                  ? t("records.panelService")
                  : t("records.panelAll")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("records.panelDesc")}
            </Typography>
          </Box>
          <Chip label={t("records.count", { count: totalCount })} size="small" />
        </Box>
        <Box className="filters records-filters">
          <VehicleFilter />
          <MonthFilter />
          <TextField
            type="date"
            label={t("filter.fromDate")}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ minWidth: 155 }}
          />
          <TextField
            type="date"
            label={t("filter.toDate")}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            sx={{ minWidth: 155 }}
          />
          {(fromDate || toDate) && (
            <Button
              size="small"
              onClick={() => {
                setFromDate("")
                setToDate("")
              }}
            >
              {t("filter.clearDates")}
            </Button>
          )}
          <TextField
            label={t("records.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <SearchRounded
                    sx={{ mr: 1, fontSize: 18, color: "text.secondary" }}
                  />
                ),
              },
            }}
          />
          {!kind && (
            <TextField
              select
              label={t("records.kindFilter")}
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
            >
              <MenuItem value="all">{t("records.allKinds")}</MenuItem>
              <MenuItem value="fuel">{t("kind.fuel")}</MenuItem>
              <MenuItem value="service">{t("kind.service")}</MenuItem>
              <MenuItem value="odo">{t("kind.odo")}</MenuItem>
            </TextField>
          )}
          <TextField
            select
            label={t("records.sort")}
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            sx={{ maxWidth: 165 }}
          >
            <MenuItem value="desc">{t("records.newestFirst")}</MenuItem>
            <MenuItem value="asc">{t("records.oldestFirst")}</MenuItem>
          </TextField>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={includeArchived}
                onChange={(_, checked) => setIncludeArchived(checked)}
              />
            }
            label={<Typography variant="body2">{t("filter.includeArchived")}</Typography>}
          />
        </Box>
        {dateRangeInvalid && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t("filter.invalidRange")}
          </Alert>
        )}
        {activitiesQuery.isError && (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            action={
              <Button size="small" onClick={() => void activitiesQuery.refetch()}>
                {t("common.retry")}
              </Button>
            }
          >
            {t("records.loadError")}
          </Alert>
        )}
        <HistoryTable entries={entries} />
        <TablePagination
          component="div"
          count={totalCount}
          page={Math.min(
            page,
            Math.max(0, Math.ceil(totalCount / rows) - 1),
          )}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={rows}
          rowsPerPageOptions={[10, 20, 50, 100]}
          onRowsPerPageChange={(e) => setRows(Number(e.target.value))}
          labelRowsPerPage={t("records.rowsPerPage")}
          labelDisplayedRows={({ from, to, count }) =>
            `${from}–${to} / ${count}`
          }
        />
      </Box>
      {kind === "service" && (
        <Alert severity="info" sx={{ mt: 3 }}>
          {locale === "en"
            ? "To complete a maintenance plan, link it when logging a service record. Linked costs are never double-counted."
            : "Muốn hoàn tất một kế hoạch? Chọn “Thực hiện” tại màn hình Kế hoạch bảo dưỡng. Bản ghi dịch vụ được liên kết và chi phí không bị tính trùng."}
        </Alert>
      )}
      {(month !== "all" || fromDate || toDate) && !totalCount && !activitiesQuery.isLoading && !activitiesQuery.isError && (
        <Button
          onClick={() => {
            setMonth("all")
            setFromDate("")
            setToDate("")
          }}
          sx={{ mt: 2 }}
        >
          {t("records.viewAllTime")}
        </Button>
      )}
    </Box>
  )
}

export function Plans({ reminders = false }: { reminders?: boolean }) {
  return <MaintenancePlansPage reminders={reminders} />
}

export function Reports() {
  const { data, session, selectedVehicle, month, notify } = useGarage()
  const {
    t,
    fmtMoney,
    fmtVolume,
    fmtKm,
    fmtNumber,
    fmtDate,
    fmtMonth,
    kmValue,
    distValue,
    volValue,
    entryTitleLabel,
    unitSystem,
    volUnit,
    locale,
  } = usePreferences()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [includeArchived, setIncludeArchived] = useState(false)

  const monthBounds = monthDateBounds(month)
  const effectiveFrom = fromDate || monthBounds.from
  const effectiveTo = toDate || monthBounds.to
  const dateRangeInvalid = !!(effectiveFrom && effectiveTo && effectiveFrom > effectiveTo)

  const summaryQuery = useQuery({
    queryKey: [
      "reports-summary",
      session?.id,
      selectedVehicle,
      effectiveFrom ?? "",
      effectiveTo ?? "",
      includeArchived,
    ],
    queryFn: ({ signal }) =>
      api.reportSummary(
        {
          vehicleId: selectedVehicle === "all" ? undefined : selectedVehicle,
          from: effectiveFrom,
          to: effectiveTo,
          includeArchived,
        },
        signal,
      ),
    enabled: !!session && !dateRangeInvalid,
    placeholderData: keepPreviousData,
  })

  if (!data) return null
  const isEn = locale === "en"
  const filteredVehicles = data.vehicles.filter(
    (v) =>
      (selectedVehicle === "all" || v.id === selectedVehicle) &&
      (includeArchived || !v.isArchived),
  )
  const allowedVehicleIds = new Set(filteredVehicles.map((v) => v.id))
  const entries = data.entries.filter((e) => {
    if (!allowedVehicleIds.has(e.vehicleId)) return false
    if (effectiveFrom && e.date < effectiveFrom) return false
    if (effectiveTo && e.date > effectiveTo) return false
    return true
  })

  const summary = summaryQuery.data
  const fuel = summary?.fuelCost ?? 0
  const service = summary?.serviceCost ?? 0
  const totalCost = summary?.totalCost ?? 0
  const totalLiters = summary?.totalLiters ?? 0
  const km = summary?.distanceKm ?? 0
  const transactionCount = summary?.transactionCount ?? 0
  const serviceCount = summary?.serviceCount ?? 0
  const displayDist = kmValue(km)
  const distUnitLabel = unitSystem === "us" ? "mi" : "km"
  const periodLabel =
    fromDate || toDate
      ? `${fromDate ? fmtDate(fromDate) : "…"} → ${toDate ? fmtDate(toDate) : "…"}`
      : month === "all"
        ? t("filter.allTime")
        : fmtMonth(month)
  const exportCsv = () => {
    const escape = (s: string) => `"${s.replace(/"/g, '""')}"`
    const lines = [
      isEn
        ? [
            "Date",
            "Vehicle",
            "Plate",
            "Type",
            "Description",
            `Odometer (${distUnitLabel})`,
            "Cost (VND)",
            `Fuel (${volUnit})`,
            "Receipt",
            "Notes",
          ]
        : [
            "Ngày",
            "Phương tiện",
            "Biển số",
            "Loại",
            "Nội dung",
            `ODO (${distUnitLabel})`,
            "Chi phí (VNĐ)",
            `Nhiên liệu (${volUnit})`,
            "Hóa đơn",
            "Ghi chú",
          ],
      ...[...entries]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((e) => {
          const v = data.vehicles.find((item) => item.id === e.vehicleId)
          return [
            fmtDate(e.date),
            v?.name ?? "",
            v?.plate ?? "",
            e.kind === "fuel"
              ? t("kind.fuel")
              : e.kind === "service"
                ? t("kind.service")
                : t("kind.odo"),
            entryTitleLabel(e.kind, e.title),
            String(distValue(e.odo, v?.odometerUnit)),
            String(e.cost),
            String(e.kind === "fuel" ? volValue(e.liters) : 0),
            e.receiptUrl ? `${window.location.origin}${e.receiptUrl}` : "",
            e.note,
          ]
        }),
    ]
    const content =
      "\uFEFF" + lines.map((line) => line.map(escape).join(",")).join("\r\n")
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8;" }),
    )
    const link = document.createElement("a")
    link.href = url
    link.download = `iCareX-${effectiveFrom || effectiveTo ? `${effectiveFrom ?? "start"}_${effectiveTo ?? "end"}` : month === "all" ? "all" : month}.csv`
    link.click()
    URL.revokeObjectURL(url)
    notify(`Đã xuất ${entries.length} bản ghi theo bộ lọc hiện tại.`)
  }
  return (
    <Box className="route-fade">
      <Heading
        title={t("reports.title")}
        subtitle={t("reports.subtitle")}
      >
        <Button
          variant="contained"
          startIcon={<FileDownloadOutlined />}
          disabled={dateRangeInvalid || summaryQuery.isError}
          onClick={() => setPreviewOpen(true)}
        >
          {isEn ? "Export Report" : "Xuất báo cáo"}
        </Button>
      </Heading>
      <Box className="filters filter-panel">
        <VehicleFilter />
        <MonthFilter />
        <TextField
          type="date"
          label={t("filter.fromDate")}
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ minWidth: 155 }}
        />
        <TextField
          type="date"
          label={t("filter.toDate")}
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{ minWidth: 155 }}
        />
        {(fromDate || toDate) && (
          <Button
            size="small"
            onClick={() => {
              setFromDate("")
              setToDate("")
            }}
          >
            {t("filter.clearDates")}
          </Button>
        )}
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={includeArchived}
              onChange={(_, checked) => setIncludeArchived(checked)}
            />
          }
          label={<Typography variant="body2">{t("filter.includeArchived")}</Typography>}
        />
        <Typography variant="caption" color="text.secondary">
          {t("reports.unitsLabel", {
            units: `${locale === "en" ? "VND" : "VNĐ"} · ${distUnitLabel} · ${volUnit}`,
          })}
        </Typography>
      </Box>
      {dateRangeInvalid && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t("filter.invalidRange")}
        </Alert>
      )}
      {summaryQuery.isError && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={
            <Button size="small" onClick={() => void summaryQuery.refetch()}>
              {t("common.retry")}
            </Button>
          }
        >
          {t("reports.loadError")}
        </Alert>
      )}
      {!summaryQuery.isError && (
      <>
      <Box className="stats-grid">
        <Stat
          title={t("reports.totalCost")}
          value={fmtMoney(totalCost)}
          icon={<AccountBalanceWalletOutlined />}
          foot={t("reports.transactions", {
            count: transactionCount,
          })}
        />
        <Stat
          title={t("reports.fuel")}
          value={fmtMoney(fuel)}
          icon={<LocalGasStationOutlined />}
          tone="green"
          foot={fmtVolume(totalLiters)}
        />
        <Stat
          title={t("reports.service")}
          value={fmtMoney(service)}
          icon={<BuildOutlined />}
          tone="amber"
          foot={t("reports.services", {
            count: serviceCount,
          })}
        />
        <Stat
          title={t("reports.costPerDistance", { unit: distUnitLabel })}
          value={
            displayDist > 0
              ? fmtMoney(Math.round(totalCost / displayDist))
              : "—"
          }
          icon={<SpeedOutlined />}
          foot={
            km
              ? t("reports.recordedDistance", { value: fmtKm(km) })
              : t("reports.needOdo")
          }
        />
      </Box>
      <Box className="dashboard-grid">
        <Box className="panel">
          <Box className="panel-header">
            <Typography variant="h6">{t("reports.trend6Months")}</Typography>
          </Box>
          <Box className="chart-summary">
            <Box className="chart-legend">
              <Box className="legend-dot" />
              {t("reports.fuel")}
            </Box>
            <Box className="chart-legend">
              <Box className="legend-dot green" />
              {t("kind.service")}
            </Box>
          </Box>
          <Box className="chart-wrap" sx={{ height: 300 }}>
            <ExpenseChart
              entries={currentEntries(data, selectedVehicle, "all")}
              endMonth={month}
            />
          </Box>
          <Typography variant="caption" color="text.secondary">
            {t("reports.trendCaption")}
          </Typography>
        </Box>
        <Box className="panel">
          <Typography variant="h6">{t("reports.breakdown")}</Typography>
          <Typography
            className="section-subtitle"
            variant="body2"
            color="text.secondary"
          >
            {t("reports.breakdownSubtitle")}
          </Typography>
          <Box sx={{ height: 240, pt: 2 }}>
            {fuel + service ? (
              <ExpenseChart entries={entries} doughnut />
            ) : (
              <Empty description={t("reports.noCost")} />
            )}
          </Box>
          <Box className="report-breakdown">
            {[
              { label: t("reports.fuel"), value: fuel, tone: "" },
              { label: t("reports.service"), value: service, tone: "green" },
            ].map((item) => (
              <Box className="breakdown-row" key={item.label}>
                <Box className="breakdown-row-label">
                  <Box className={`legend-dot ${item.tone}`} />
                  <Typography variant="body2" color="text.secondary">
                    {item.label}
                  </Typography>
                  <Typography variant="subtitle2" sx={{ ml: "auto" }}>
                    {fmtMoney(item.value)}
                  </Typography>
                </Box>
                <Box className="breakdown-track" aria-hidden="true">
                  <Box
                    className={`breakdown-fill ${item.tone}`}
                    sx={{
                      width: `${
                        fuel + service
                          ? (item.value / (fuel + service)) * 100
                          : 0
                      }%`,
                    }}
                  />
                </Box>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
      <Box className="analytics-grid-equal section-space">
        <Box className="panel">
          <Box className="panel-header">
            <Box>
              <Typography variant="h6">{t("reports.costByVehicle")}</Typography>
              <Typography variant="caption" color="text.secondary">
                {isEn
                  ? "Ranked spend comparison across vehicles"
                  : "So sánh chi phí giữa các phương tiện"}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ height: 260 }}>
            <VehicleCostBarChart
              vehicles={filteredVehicles}
              entries={entries}
            />
          </Box>
        </Box>
        <Box className="panel">
          <Box className="panel-header">
            <Box>
              <Typography variant="h6">
                {isEn ? "6-Month Distance Trend" : "Quãng đường vận hành 6 tháng"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {isEn
                  ? `Monthly distance logged (${distUnitLabel})`
                  : `Quãng đường ghi nhận theo tháng (${distUnitLabel})`}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ height: 260 }}>
            <MonthlyDistanceChart
              vehicles={filteredVehicles}
              entries={currentEntries(data, selectedVehicle, "all")}
              endMonth={month}
            />
          </Box>
        </Box>
      </Box>
      <Box className="panel section-space">
        <Typography variant="h6" sx={{ mb: 2 }}>
          {t("reports.costByVehicle")}
        </Typography>
        {(summary?.byVehicle ?? []).map((v) => (
          <Box className="preference-row" key={v.vehicleId}>
            <Box>
              <Typography variant="subtitle2">
                {v.vehicleName}
                {v.isArchived ? (
                  <Chip
                    size="small"
                    label={isEn ? "Archived" : "Lưu trữ"}
                    sx={{ ml: 1 }}
                  />
                ) : null}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {v.vehiclePlate}
              </Typography>
            </Box>
            <Box sx={{ textAlign: "right" }}>
              <Typography variant="subtitle2">{fmtMoney(v.totalCost)}</Typography>
              <Typography variant="caption" color="text.secondary">
                {t("reports.percentTotal", {
                  value: totalCost
                    ? fmtNumber((v.totalCost / totalCost) * 100, 1)
                    : "0",
                })}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
      </>
      )}
      <Alert severity="info" sx={{ mt: 3 }}>
        {t("reports.disclaimer")}
      </Alert>
      <ReportExportPreview
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        accountName={session?.name ?? data.profile.name}
        selectedVehicleLabel={
          selectedVehicle === "all"
            ? t("dashboard.allVehicles")
            : (filteredVehicles[0]?.name ?? t("dashboard.selectedVehicle"))
        }
        periodLabel={periodLabel}
        vehicles={filteredVehicles}
        entries={entries}
        fuelCost={fuel}
        serviceCost={service}
        totalLiters={totalLiters}
        distanceKm={km}
        onExportCsv={exportCsv}
      />
    </Box>
  )
}
const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Tên phải có ít nhất 2 ký tự.")
    .max(60, "Tối đa 60 ký tự."),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => !v || /^0[0-9]{9}$/.test(v),
      "Nhập số điện thoại Việt Nam gồm 10 chữ số.",
    ),
})

export function Profile() {
  const { data, session, updateProfile, pending, open, globalRoles } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: data?.profile.name ?? "",
      phone: data?.profile.phone ?? "",
    },
  })
  useEffect(() => {
    if (data) reset({ name: data.profile.name, phone: data.profile.phone })
  }, [data?.profile.name, data?.profile.phone, reset])
  if (!session)
    return (
      <Box className="route-fade">
        <Heading
          title={t("profile.title")}
          subtitle={t("profile.subtitle")}
        />
        <Box className="panel account-guest">
          <Empty
            title={isEn ? "Not signed in" : "Chưa đăng nhập"}
            description={
              isEn
                ? "Sign in to manage your profile and personal data."
                : "Đăng nhập để quản lý hồ sơ và dữ liệu cá nhân."
            }
            action={
              <Button
                variant="contained"
                onClick={() => open({ type: "login" })}
              >
                {t("auth.loginTitle")}
              </Button>
            }
          />
        </Box>
      </Box>
    )
  return (
    <Box className="route-fade">
      <Heading
        title={t("profile.title")}
        subtitle={t("profile.subtitle")}
      />
      <Box className="settings-layout">
        <Box className="settings-aside">
          <Box className="panel" sx={{ display: "grid", gap: 2 }}>
            <ProfileAvatar />
            <Box>
              <Typography variant="h6">{data?.profile.name}</Typography>
              <Chip
                label={globalRoles.join(" · ") || t("common.account")}
                size="small"
                color="primary"
                variant="outlined"
                sx={{ mt: 1 }}
              />
            </Box>
          </Box>
          <Box className="panel">
            <Box className="icon-box">
              <ShieldOutlined />
            </Box>
            <Typography variant="subtitle1" sx={{ mt: 2 }}>
              {isEn ? "Account details" : "Thông tin tài khoản"}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {isEn
                ? "Keep your contact info up to date and check the quick guide whenever needed."
                : "Cập nhật đầy đủ thông tin liên hệ và xem hướng dẫn khi cần."}
            </Typography>
            <Button
              onClick={() => open({ type: "help" })}
              endIcon={<ArrowForwardRounded />}
              sx={{ mt: 2 }}
            >
              {t("settings.helpButton")}
            </Button>
          </Box>
        </Box>
        <Box className="settings-stack">
          <Box className="panel">
            <Typography variant="h6" component="h2">
              {t("profile.security")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ my: 2 }}>
              {session.emailVerified
                ? isEn ? "Email verified" : "Email đã được xác thực"
                : isEn ? "Email not verified" : "Email chưa xác thực"}
            </Typography>
            <Button
              variant="outlined"
              component={RouterLink}
              to="/profile/change-password"
            >
              {t("nav.changePassword")}
            </Button>
          </Box>
          <Box
            component="form"
            className="panel"
            noValidate
            onSubmit={handleSubmit(async (values) => {
              await updateProfile(values)
            })}
          >
            <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
              {t("profile.personalInfo")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {isEn
                ? "Your display name and contact details."
                : "Tên hiển thị và thông tin liên hệ của bạn."}
            </Typography>
            <Box className="form-grid">
              <TextField
                label={`${t("auth.fullName")} *`}
                {...register("name")}
                error={!!errors.name}
                helperText={errors.name?.message}
              />
              <TextField
                label={t("auth.phone")}
                {...register("phone")}
                error={!!errors.phone}
                helperText={errors.phone?.message}
              />
              <TextField
                className="full"
                label={isEn ? "Login email" : "Email đăng nhập"}
                value={session.email}
                disabled
                helperText={
                  isEn
                    ? "Email cannot be changed after registration."
                    : "Email không thể thay đổi sau khi đăng ký."
                }
              />
            </Box>
            <Button
              variant="contained"
              type="submit"
              disabled={pending}
              sx={{ mt: 3 }}
            >
              {pending ? t("common.saving") : t("profile.save")}
            </Button>
          </Box>
          <Alert severity="info">
            {isEn
              ? "Profile info is saved to your account. Leave phone blank to remove it."
              : "Thông tin hồ sơ được lưu theo tài khoản của bạn. Để trống số điện thoại nếu bạn muốn xóa thông tin này."}
          </Alert>
        </Box>
      </Box>
    </Box>
  )
}

export function Settings() {
  const client = useQueryClient()
  const { session, notify, open, refetch } = useGarage()
  const {
    t,
    locale,
    setLocale,
    themeMode,
    setThemeMode,
    unitSystem,
    kmValue,
    toStorageKm,
    localizeText,
  } = usePreferences()
  const isEn = locale === "en"
  const settingsQuery = useQuery({
    queryKey: ["user-settings", session?.id],
    queryFn: ({ signal }) => api.settings(signal),
    enabled: !!session,
  })
  const deliveryStatusQuery = useQuery({
    queryKey: ["delivery-status", session?.id],
    queryFn: ({ signal }) => api.deliveryStatus(signal),
    enabled: !!session,
  })
  const [deliveryFeedback, setDeliveryFeedback] = useState<{
    severity: "success" | "error"
    text: string
  } | null>(null)
  const testEmailMutation = useMutation({
    mutationFn: () => api.sendTestEmail(),
    onSuccess: (res) => {
      setDeliveryFeedback({ severity: "success", text: res.message })
      notify(res.message)
      void deliveryStatusQuery.refetch()
    },
    onError: (err) => {
      setDeliveryFeedback({
        severity: "error",
        text:
          err instanceof Error
            ? err.message
            : isEn
              ? "Failed to send test email."
              : "Không thể gửi email kiểm tra.",
      })
    },
  })
  const testPushMutation = useMutation({
    mutationFn: () => api.sendTestPush(),
    onSuccess: (res) => {
      setDeliveryFeedback({ severity: "success", text: res.message })
      notify(res.message)
      void deliveryStatusQuery.refetch()
    },
    onError: (err) => {
      setDeliveryFeedback({
        severity: "error",
        text:
          err instanceof Error
            ? err.message
            : isEn
              ? "Failed to send test Web Push."
              : "Không thể gửi thông báo Web Push kiểm tra.",
      })
    },
  })
  const [days, setDays] = useState(30)
  const [km, setKm] = useState(500)
  const [staleOdoDays, setStaleOdoDays] = useState(30)
  const [reminders, setReminders] = useState(true)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!settingsQuery.data) return
    setDays(settingsQuery.data.thresholdDays)
    setKm(settingsQuery.data.thresholdKm)
    setStaleOdoDays(settingsQuery.data.staleOdoDays)
    setReminders(settingsQuery.data.remindersEnabled)
    setVersion(settingsQuery.data.version)
    setError("")
  }, [settingsQuery.data])

  const updateMutation = useMutation({
    mutationFn: () =>
      api.updateSettings({
        remindersEnabled: reminders,
        staleOdoDays,
        thresholdDays: days,
        thresholdKm: km,
        version,
      }),
    onSuccess: (updated) => {
      client.setQueryData(["user-settings", session?.id], updated)
      setVersion(updated.version)
      setError("")
      notify(
        isEn
          ? "Reminder & ODO settings saved."
          : "Đã lưu cài đặt nhắc bảo dưỡng và ngưỡng ODO cũ.",
      )
      void refetch()
    },
    onError: (err) => {
      setError(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not save settings. Please try again."
            : "Không thể lưu cài đặt. Vui lòng thử lại.",
      )
    },
  })

  const distUnit = unitSystem === "us" ? "mi" : "km"
  const saving = updateMutation.isPending
  return (
    <Box className="route-fade">
      <Heading title={t("settings.title")} subtitle={t("settings.subtitle")} />
      <Box className="settings-layout">
        <Box className="settings-stack">
          <Box className="panel">
            <Typography variant="h6" component="h2">
              {t("settings.appearanceTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2.5 }}>
              {t("settings.appearanceSubtitle")}
            </Typography>
            <Box className="form-grid">
              <TextField
                select
                label={t("settings.themeLabel")}
                value={themeMode}
                onChange={(e) => setThemeMode(e.target.value as ThemeMode)}
              >
                <MenuItem value="light">{t("settings.themeLight")}</MenuItem>
                <MenuItem value="dark">{t("settings.themeDark")}</MenuItem>
              </TextField>
              <TextField
                select
                label={t("settings.languageLabel")}
                value={locale}
                onChange={(e) => setLocale(e.target.value as Locale)}
              >
                <MenuItem value="vi">{t("settings.langVi")}</MenuItem>
                <MenuItem value="en">{t("settings.langEn")}</MenuItem>
              </TextField>
            </Box>
          </Box>
          <Box
            className="panel"
            component="form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              setError("")
              if (
                !Number.isInteger(staleOdoDays) ||
                staleOdoDays < 1 ||
                staleOdoDays > 365 ||
                !Number.isInteger(days) ||
                days < 1 ||
                days > 365 ||
                !Number.isFinite(km) ||
                km < 1 ||
                km > 100000
              ) {
                setError(
                  isEn
                    ? "Stale ODO days and reminder days must be 1–365; distance threshold must be 1–100,000 km."
                    : "Ngưỡng ODO cũ và số ngày nhắc phải từ 1–365; số km từ 1–100.000.",
                )
                return
              }
              updateMutation.mutate()
            }}
          >
            <Box className="section-heading">
              <Box className="icon-box amber">
                <NotificationsNoneOutlined />
              </Box>
              <Box>
                <Typography variant="h6" component="h2">
                  {t("settings.remindersTitle")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("settings.syncCaption")}
                </Typography>
              </Box>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {t("settings.remindersDesc")}
            </Typography>
            {settingsQuery.isError && (
              <Alert
                severity="error"
                sx={{ mt: 2 }}
                action={
                  <Button
                    size="small"
                    onClick={() => void settingsQuery.refetch()}
                  >
                    {t("common.retry")}
                  </Button>
                }
              >
                {t("settings.loadError")}
              </Alert>
            )}
            <FormControlLabel
              sx={{ my: 2 }}
              control={
                <Switch
                  checked={reminders}
                  disabled={settingsQuery.isLoading || saving}
                  onChange={(_, value) => setReminders(value)}
                />
              }
              label={
                <Typography variant="body2">
                  {t("settings.enableInApp")}
                </Typography>
              }
            />
            {error && (
              <Alert
                severity="error"
                sx={{ mb: 2 }}
                action={
                  <Button
                    size="small"
                    onClick={() => void settingsQuery.refetch()}
                  >
                    {t("common.reload")}
                  </Button>
                }
              >
                {localizeText(error)}
              </Alert>
            )}
            <Box className="form-grid">
              <TextField
                type="number"
                label={t("settings.staleOdoDays")}
                helperText={t("settings.staleOdoHelper")}
                value={staleOdoDays}
                disabled={settingsQuery.isLoading || saving}
                onChange={(e) => setStaleOdoDays(Number(e.target.value))}
              />
              <TextField
                type="number"
                label={t("settings.remindDays")}
                helperText="1–365"
                value={days}
                disabled={settingsQuery.isLoading || saving}
                onChange={(e) => setDays(Number(e.target.value))}
              />
              <TextField
                type="number"
                label={t("settings.remindDistance", { unit: distUnit })}
                helperText={unitSystem === "us" ? "Miles (US)" : "1–100.000 km"}
                value={Math.round(kmValue(km))}
                disabled={settingsQuery.isLoading || saving}
                onChange={(e) =>
                  setKm(Math.round(toStorageKm(Number(e.target.value))))
                }
              />
            </Box>
            <Button
              type="submit"
              variant="contained"
              disabled={!session || settingsQuery.isLoading || saving}
              sx={{ mt: 3 }}
            >
              {saving ? t("common.saving") : t("settings.save")}
            </Button>
          </Box>
          {session && (
            <Box className="panel">
              <Typography variant="h6" component="h2">
                {t("settings.deliveryTitle")}
              </Typography>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5, mb: 2 }}
              >
                {t("settings.deliverySubtitle")}
              </Typography>
              {deliveryFeedback && (
                <Alert
                  severity={deliveryFeedback.severity}
                  sx={{ mb: 2 }}
                  onClose={() => setDeliveryFeedback(null)}
                >
                  {localizeText(deliveryFeedback.text)}
                </Alert>
              )}
              {deliveryStatusQuery.data && (
                <Box sx={{ mb: 2 }}>
                  {[
                    {
                      label: t("settings.deliveryWorker"),
                      ok: deliveryStatusQuery.data.workerEnabled,
                      text: deliveryStatusQuery.data.workerEnabled
                        ? isEn
                          ? `Enabled (${deliveryStatusQuery.data.pollSeconds}s)`
                          : `Đang bật (${deliveryStatusQuery.data.pollSeconds}s)`
                        : isEn
                          ? "Disabled (run scripts/configure-delivery.ps1)"
                          : "Đang tắt (chạy scripts/configure-delivery.ps1)",
                    },
                    {
                      label: t("settings.deliverySmtp"),
                      ok: deliveryStatusQuery.data.smtpConfigured,
                      text: deliveryStatusQuery.data.smtpConfigured
                        ? isEn
                          ? "Configured"
                          : "Đã cấu hình"
                        : isEn
                          ? "Not configured (run scripts/configure-gmail.ps1)"
                          : "Chưa cấu hình (chạy scripts/configure-gmail.ps1)",
                    },
                    {
                      label: t("settings.deliveryAccountEmail"),
                      ok: deliveryStatusQuery.data.accountHasExternalEmail,
                      text: deliveryStatusQuery.data.accountHasExternalEmail
                        ? isEn
                          ? "External mailbox (SMTP allowed)"
                          : "Email thật (cho phép gửi SMTP)"
                        : isEn
                          ? "Demo/reserved domain (in-app only)"
                          : "Tên miền demo (chỉ thông báo trong app)",
                    },
                    {
                      label: t("settings.deliveryPush"),
                      ok:
                        deliveryStatusQuery.data.webPushConfigured &&
                        deliveryStatusQuery.data.sessionHasPushSubscription,
                      text: !deliveryStatusQuery.data.webPushConfigured
                        ? isEn
                          ? "VAPID not configured"
                          : "Chưa cấu hình VAPID"
                        : deliveryStatusQuery.data.sessionHasPushSubscription
                          ? isEn
                            ? "Active on this browser"
                            : "Đã bật trên trình duyệt này"
                          : isEn
                            ? "Ready (enable from the notification bell)"
                            : "Sẵn sàng (bật từ biểu tượng chuông)",
                    },
                    {
                      label: t("settings.deliveryOutbox"),
                      ok: deliveryStatusQuery.data.pendingDeliveries === 0,
                      text: isEn
                        ? `${deliveryStatusQuery.data.sentDeliveries} sent · ${deliveryStatusQuery.data.pendingDeliveries} pending`
                        : `${deliveryStatusQuery.data.sentDeliveries} đã gửi · ${deliveryStatusQuery.data.pendingDeliveries} đang chờ`,
                    },
                  ].map((row) => (
                    <Box className="preference-row" key={row.label}>
                      <Typography variant="body2" color="text.secondary">
                        {row.label}
                      </Typography>
                      <Chip
                        size="small"
                        label={row.text}
                        color={row.ok ? "success" : "default"}
                        variant={row.ok ? "filled" : "outlined"}
                      />
                    </Box>
                  ))}
                </Box>
              )}
              <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
                <Button
                  variant="outlined"
                  disabled={
                    testEmailMutation.isPending ||
                    !deliveryStatusQuery.data?.smtpConfigured ||
                    !deliveryStatusQuery.data?.accountHasExternalEmail
                  }
                  onClick={() => {
                    setDeliveryFeedback(null)
                    testEmailMutation.mutate()
                  }}
                >
                  {testEmailMutation.isPending
                    ? t("common.processing")
                    : t("settings.testEmail")}
                </Button>
                <Button
                  variant="outlined"
                  disabled={
                    testPushMutation.isPending ||
                    !deliveryStatusQuery.data?.webPushConfigured ||
                    !deliveryStatusQuery.data?.sessionHasPushSubscription
                  }
                  onClick={() => {
                    setDeliveryFeedback(null)
                    testPushMutation.mutate()
                  }}
                >
                  {testPushMutation.isPending
                    ? t("common.processing")
                    : t("settings.testPush")}
                </Button>
              </Box>
            </Box>
          )}
          <Box className="panel">
            <Typography variant="h6" sx={{ mb: 2 }}>
              {t("settings.formatTitle")}
            </Typography>
            {[
              [t("settings.rowLanguage"), locale === "en" ? "English (US)" : "Tiếng Việt"],
              [t("settings.rowCurrency"), locale === "en" ? "Vietnamese Dong (VND)" : "Việt Nam đồng (VNĐ)"],
              [
                t("settings.rowUnits"),
                unitSystem === "us" ? "Miles (mi) / US Gallons (gal)" : "Kilômét (km) / Lít",
              ],
              [t("settings.rowDate"), locale === "en" ? "MM/dd/yyyy" : "dd/MM/yyyy"],
              [t("settings.rowTimezone"), "Asia/Ho_Chi_Minh (UTC+7)"],
            ].map(([label, value]) => (
              <Box className="preference-row" key={label}>
                <Typography variant="body2" color="text.secondary">
                  {label}
                </Typography>
                <Typography variant="body2">{value}</Typography>
              </Box>
            ))}
          </Box>
          {!session && (
            <Alert severity="info">
              Bạn đang xem bản trải nghiệm. Cần đăng nhập để thay đổi cài đặt
              trong phiên hiện tại.
            </Alert>
          )}
        </Box>
        <Box className="settings-aside">
          <Box className="panel">
            <Box
              sx={{ display: "flex", gap: 1, alignItems: "center", mb: 1.5 }}
            >
              <ShieldOutlined color="primary" />
              <Typography variant="h6">{t("settings.privacyTitle")}</Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              {t("settings.privacyBody")}
            </Typography>
            <Button sx={{ mt: 2 }} onClick={() => open({ type: "help" })}>
              {t("settings.helpButton")}{" "}
              <ArrowForwardRounded sx={{ fontSize: 16, ml: 1 }} />
            </Button>
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

export function NotFound() {
  const navigate = useNavigate()
  const { t, vehicleTypeLabel } = usePreferences()
  return (
    <Box className="panel not-found-panel route-fade">
      <Typography className="not-found-code" aria-hidden="true">
        404
      </Typography>
      <Box className="empty">
        <Typography variant="h4" component="h1">
          {t("notFound.title")}
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 1, mb: 3 }}
        >
          {t("notFound.desc")}
        </Typography>
        <Button variant="contained" onClick={() => navigate("/")}>
          {t("notFound.back")}
        </Button>
      </Box>
    </Box>
  )
}

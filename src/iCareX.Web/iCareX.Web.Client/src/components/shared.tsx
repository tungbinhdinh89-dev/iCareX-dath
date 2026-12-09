import PlanSummary from "@/components/PlanSummary"
import ReceiptViewerDialog from "@/components/ReceiptViewerDialog"
import MoreVertRounded from "@mui/icons-material/MoreVertRounded"
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined"
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined"
import { fuelTypeLabels, vehicleRoleLabels, vehicleMaintenanceSummary } from "@/lib/models/vehiclePresentation"
import { useMemo, useState } from "react"
import {
  Box,
  Button,
  CardActionArea,
  IconButton,
  MenuItem,
  Menu,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import SpeedOutlined from "@mui/icons-material/SpeedOutlined"
import LocalGasStationOutlined from "@mui/icons-material/LocalGasStationOutlined"
import BuildOutlined from "@mui/icons-material/BuildOutlined"
import EditOutlined from "@mui/icons-material/EditOutlined"
import DeleteOutline from "@mui/icons-material/DeleteOutline"
import ChevronRight from "@mui/icons-material/ChevronRight"
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Filler,
  Tooltip as ChartTooltip,
  Legend,
} from "chart.js"
import { Line, Doughnut } from "react-chartjs-2"
import { useNavigate } from "react-router"
import {
  dateLabel,
  monthLabel,
  money,
  number,
  odoOf,
  odometerUnitLabel,
  today,
  type Entry,
  type Garage,
  type Plan,
  type Vehicle,
} from "@/lib/models/garage"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { TranslationKey } from "@/lib/i18n/vi"
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Filler,
  ChartTooltip,
  Legend,
)
export const kindLabel = (kind: Entry["kind"]) =>
  kind === "fuel"
    ? "Nhiên liệu"
    : kind === "service"
      ? "Bảo dưỡng"
      : "Cập nhật ODO"

export function KindIcon({ kind }: { kind: Entry["kind"] }) {
  return (
    <Box
      className={`icon-box ${
        kind === "service" ? "amber" : kind === "odo" ? "green" : ""
      }`}
    >
      {kind === "fuel" ? (
        <LocalGasStationOutlined fontSize="small" />
      ) : kind === "service" ? (
        <BuildOutlined fontSize="small" />
      ) : (
        <SpeedOutlined fontSize="small" />
      )}
    </Box>
  )
}

export function Empty({
  title,
  description,
  action,
}: {
  title?: string
  description?: string
  action?: React.ReactNode
}) {
  const { t } = usePreferences()
  return (
    <Box className="empty">
      <Box className="empty-illustration">
        <DirectionsCarOutlined sx={{ fontSize: 32 }} />
      </Box>
      <Typography variant="subtitle1" color="text.primary">
        {title ?? t("common.noData")}
      </Typography>
      <Typography variant="body2" sx={{ mt: 0.5, mb: 2 }}>
        {description ?? t("common.noDataDesc")}
      </Typography>
      {action}
    </Box>
  )
}

export function VehicleFilter() {
  const { data, selectedVehicle, setSelectedVehicle } = useGarage()
  const { t } = usePreferences()
  return (
    <TextField
      id="vehicle-filter"
      select
      label={t("filter.vehicle")}
      value={selectedVehicle}
      onChange={(e) => setSelectedVehicle(e.target.value)}
    >
      <MenuItem value="all">{t("filter.allVehicles")}</MenuItem>
      {data?.vehicles.map((v) => (
        <MenuItem key={v.id} value={v.id}>
          {v.name} · {v.plate}
        </MenuItem>
      ))}
    </TextField>
  )
}

export function MonthFilter({ all = true }: { all?: boolean }) {
  const { month, setMonth, data } = useGarage()
  const { t, fmtMonth } = usePreferences()
  const months = useMemo(
    () =>
      Array.from(
        new Set([
          today().slice(0, 7),
          ...(data?.entries.map((e) => e.date.slice(0, 7)) ?? []),
        ]),
      )
        .sort()
        .reverse(),
    [data],
  )
  return (
    <TextField
      select
      label={t("filter.time")}
      value={month === "all" && !all ? today().slice(0, 7) : month}
      onChange={(e) => setMonth(e.target.value)}
    >
      {all && <MenuItem value="all">{t("filter.allTime")}</MenuItem>}
      {months.map((m) => (
        <MenuItem key={m} value={m}>
          {fmtMonth(m)}
        </MenuItem>
      ))}
    </TextField>
  )
}

export function VehicleCard({ vehicle }: { vehicle: Vehicle }) {
  const { data, open, can, canCreateOdo, permissions } = useGarage()
  const { t, fmtNumber, distValue, distUnit, fmtKm, vehicleTypeLabel } = usePreferences()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const navigate = useNavigate()
  if (!data || !can('vehicle.read', vehicle.id)) return null
  const membership = permissions?.vehicles.find((item) => item.vehicleId === vehicle.id)
  const maintenance = vehicleMaintenanceSummary(data, vehicle)
  const canEdit = can('vehicle.update', vehicle.id)
  const canMembers = can('vehicle.member.invite', vehicle.id)
  const canArchive = can('vehicle.archive', vehicle.id)
  const odo = canCreateOdo(vehicle.id)
  const hasMenu = canEdit || canMembers || canArchive || odo
  const action = (run: () => void) => { setAnchor(null); run() }
  const fuelKey = `fuel.${vehicle.fuelType}` as TranslationKey
  const roleKey = membership ? (`role.${membership.role}` as TranslationKey) : null
  const maintStatusKey: Record<string, TranslationKey> = {
    AllUpToDate: "status.notDue",
    Upcoming: "status.soon",
    Due: "status.due",
    Overdue: "status.overdue",
    Unknown: "status.unknown",
    Paused: "status.paused",
    NoSchedule: "status.noSchedule",
  }
  return (
    <Box className="vehicle-card vehicle-card-v2">
      <CardActionArea onClick={() => navigate(`/vehicles/${vehicle.id}`)} aria-label={`${t("vehicles.viewDetail")} ${vehicle.name}`}>
        <Box component="img" src={vehicle.image} alt={vehicle.name} className="vehicle-card-image" />
        <Box className="vehicle-body">
          <Box>
            <Typography component="h3" variant="subtitle1" noWrap>{vehicle.name}</Typography>
            <Typography variant="body2" color="text.secondary" noWrap>{vehicle.vehicleBrandName} {vehicle.vehicleModelName}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {[vehicle.plate, vehicle.year, vehicleTypeLabel(vehicle.type)].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
          <Box sx={{ mt: 1.5, pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
            <Typography variant="caption" color="text.secondary">{t("dashboard.currentOdo").toUpperCase()}</Typography>
            <Typography variant="h5" sx={{ mt: 0.25 }}>
              {fmtNumber(distValue(odoOf(vehicle, data.entries), vehicle.odometerUnit))}{" "}
              <Box component="span" sx={{ fontSize: 13, fontWeight: 500, color: 'text.secondary' }}>
                {distUnit(vehicle.odometerUnit)}
              </Box>
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
            <Box>
              <Typography variant="caption" color="text.secondary">{t("vehicles.fuelLabel")}</Typography>
              <Typography variant="body2">{t(fuelKey) || fuelTypeLabels[vehicle.fuelType] || vehicle.fuelType}</Typography>
            </Box>
            {membership && (
              <Chip
                variant="outlined"
                size="small"
                label={(roleKey && t(roleKey)) || vehicleRoleLabels[membership.role] || membership.role}
              />
            )}
          </Box>
          {vehicle.isArchived && <Chip size="small" label={t("vehicles.archived")} sx={{ mt: 1.5 }} />}
          {maintenance && (
            <Box sx={{ mt: 1.5 }}>
              <Chip
                size="small"
                color={maintenance.status === 'Overdue' ? 'error' : maintenance.status === 'Due' || maintenance.status === 'Upcoming' ? 'warning' : 'default'}
                label={t(maintStatusKey[maintenance.status] ?? "status.unknown")}
              />
              {maintenance.title && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }} noWrap>
                  {maintenance.title}
                  {maintenance.remaining != null && maintenance.remaining > 0
                    ? ` · ${t("vehicles.remaining", { amount: fmtKm(maintenance.remaining) })}`
                    : ''}
                </Typography>
              )}
            </Box>
          )}
        </Box>
      </CardActionArea>
      <Box className="vehicle-card-actions">
        <Button onClick={() => navigate(`/vehicles/${vehicle.id}`)} endIcon={<ChevronRight />}>{t("vehicles.viewDetail")}</Button>
        {hasMenu && <IconButton aria-label={vehicle.name} aria-haspopup="menu" aria-expanded={!!anchor} onClick={(event) => setAnchor(event.currentTarget)} sx={{ width: 40, height: 40 }}><MoreVertRounded /></IconButton>}
      </Box>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {canEdit && <MenuItem onClick={() => action(() => open({ type: 'vehicle', vehicle }))}>{t("vehicles.editInfo")}</MenuItem>}
        {odo && <MenuItem onClick={() => action(() => open({ type: 'entry', kind: 'odo', vehicleId: vehicle.id }))}>{t("dashboard.updateOdo")}</MenuItem>}
        {canMembers && <MenuItem onClick={() => action(() => navigate(`/vehicles/${vehicle.id}/members`))}>{t("vehicles.manageMembers")}</MenuItem>}
        {canArchive && <MenuItem onClick={() => action(() => open({ type: 'delete', entity: 'vehicle', id: vehicle.id, title: vehicle.name }))}>{t("vehicles.archive")}</MenuItem>}
      </Menu>
    </Box>
  )
}

export function Reminder({ plan, data, compact = false }: { plan: Plan, data: Garage, compact?: boolean }) {
  return <PlanSummary plan={plan} data={data} compact={compact} />
}

export function HistoryTable({
  entries,
  editable = true,
}: {
  entries: Entry[]
  editable?: boolean
}) {
  const { data, open, canManageOdo, can } = useGarage()
  const { t, locale, fmtDate, fmtDistance, fmtVolume, fmtMoney, entryTitleLabel } = usePreferences()
  const [viewingReceipt, setViewingReceipt] = useState<{
    url: string
    title: string
    subtitle: string
  } | null>(null)
  const kindText = (kind: Entry["kind"]) =>
    kind === "fuel" ? t("kind.fuel") : kind === "service" ? t("kind.service") : t("kind.odo")
  const canChange = (entry: Entry, action: "update" | "delete" = "update") => entry.kind === 'odo' ? canManageOdo(entry.vehicleId)
    : can(`${entry.kind === 'fuel' ? 'fuel' : 'maintenance'}.${action}`, entry.vehicleId, entry)
  if (!data) return null
  if (!entries.length) return <Empty />
  const hasActions =
    editable &&
    entries.some(
      (entry) => canChange(entry) || canChange(entry, "delete"),
    )
  return (
    <Box className="activity-views">
      <TableContainer className="activity-table">
        <Table size="small" aria-label={t("records.historyTitle")}>
          <TableHead>
            <TableRow>
              <TableCell>{t("table.activity")}</TableCell>
              <TableCell>{t("table.vehicle")}</TableCell>
              <TableCell>{t("table.date")}</TableCell>
              <TableCell align="right">{t("table.odo")}</TableCell>
              <TableCell align="right">{t("table.cost")}</TableCell>
              {hasActions && <TableCell align="right">{t("table.actions")}</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {entries.map((entry) => {
              const vehicle = data.vehicles.find(
                (v) => v.id === entry.vehicleId,
              )
              return (
                <TableRow key={entry.id} hover>
                  <TableCell>
                    <Box className="activity-label">
                      <KindIcon kind={entry.kind} />
                      <Box>
                        <Typography
                          variant="body2"
                          sx={{ fontWeight: 500, whiteSpace: "nowrap" }}
                        >
                          {entryTitleLabel(entry.kind, entry.title)}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: "var(--text-meta-size)",
                            color: "text.secondary",
                          }}
                        >
                          {entry.kind === "fuel"
                            ? `${fmtVolume(entry.liters)} · `
                            : ""}
                          {entry.note || kindText(entry.kind)}
                        </Typography>
                      </Box>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography
                      sx={{
                        fontSize: "var(--text-small-size)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {vehicle?.name}
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: "var(--text-meta-size)",
                        color: "text.secondary",
                      }}
                    >
                      {vehicle?.plate}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                    {fmtDate(entry.date)}
                  </TableCell>
                  <TableCell align="right">
                    {fmtDistance(entry.odo, vehicle?.odometerUnit)}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ fontWeight: 600, whiteSpace: "nowrap" }}
                  >
                    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                      {entry.receiptUrl && (
                        <Tooltip title={locale === "en" ? "View receipt" : "Xem hóa đơn"}>
                          <IconButton
                            size="small"
                            color="primary"
                            aria-label={locale === "en" ? "View receipt" : "Xem hóa đơn"}
                            onClick={() =>
                              setViewingReceipt({
                                url: entry.receiptUrl!,
                                title: entryTitleLabel(entry.kind, entry.title),
                                subtitle: `${vehicle?.name ?? ""} · ${fmtDate(entry.date)} · ${fmtMoney(entry.cost)}`,
                              })
                            }
                          >
                            <ReceiptLongOutlined sx={{ fontSize: 17 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                      <span>{entry.kind === "odo" ? "—" : fmtMoney(entry.cost)}</span>
                    </Box>
                  </TableCell>
                  {hasActions && (
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      {(canChange(entry) || canChange(entry, "delete")) && (
                          <>
                            <Tooltip title={t("common.edit")}>
                              <IconButton
                                size="small"
                                disabled={!canChange(entry)} aria-label={`${t("common.edit")} ${entry.title}`}
                                onClick={() =>
                                  open({
                                    type: "entry",
                                    kind: entry.kind,
                                    entry,
                                  })
                                }
                              >
                                <EditOutlined sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t("common.delete")}>
                              <IconButton
                                size="small"
                                disabled={!canChange(entry, "delete")} aria-label={`${t("common.delete")} ${entry.title}`}
                                onClick={() =>
                                  open({
                                    type: "delete",
                                    entity: "entry",
                                    id: entry.id,
                                    title: entry.title,
                                  })
                                }
                              >
                                <DeleteOutline sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                          </>
                        )}
                    </TableCell>
                  )}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableContainer>
      <Box
        className="activity-card-list"
        role="list"
        aria-label={t("records.historyTitle")}
      >
        {entries.map((entry) => {
          const vehicle = data.vehicles.find((v) => v.id === entry.vehicleId)
          return (
            <Box className="activity-card" role="listitem" key={entry.id}>
              <Box className="activity-card-heading">
                <Typography variant="subtitle2">
                  {fmtDate(entry.date)} · {kindText(entry.kind)}
                </Typography>
                <KindIcon kind={entry.kind} />
              </Box>
              <Typography variant="body2">
                {entryTitleLabel(entry.kind, entry.title)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {vehicle?.name} · {vehicle?.plate}
              </Typography>
              {entry.note && (
                <Typography variant="body2" color="text.secondary">
                  {entry.note}
                </Typography>
              )}
              <Box className="activity-card-values">
                <Typography variant="body2" color="text.secondary">
                  {fmtDistance(entry.odo, vehicle?.odometerUnit)}
                </Typography>
                <Typography variant="subtitle2">
                  {entry.kind === "odo" ? "—" : fmtMoney(entry.cost)}
                </Typography>
              </Box>
              {(entry.receiptUrl ||
                (editable && (canChange(entry) || canChange(entry, "delete")))) && (
                  <Box className="activity-card-actions">
                    {entry.receiptUrl && (
                      <Button
                        size="small"
                        startIcon={<ReceiptLongOutlined />}
                        onClick={() =>
                          setViewingReceipt({
                            url: entry.receiptUrl!,
                            title: entryTitleLabel(entry.kind, entry.title),
                            subtitle: `${vehicle?.name ?? ""} · ${fmtDate(entry.date)} · ${fmtMoney(entry.cost)}`,
                          })
                        }
                      >
                        {locale === "en" ? "Receipt" : "Hóa đơn"}
                      </Button>
                    )}
                    {editable && (canChange(entry) || canChange(entry, "delete")) && (
                      <>
                        <Button
                          size="small"
                          startIcon={<EditOutlined />}
                          onClick={() =>
                            open({ type: "entry", kind: entry.kind, entry })
                          }
                          disabled={!canChange(entry)} aria-label={`${t("common.edit")} ${entry.title}`}
                        >
                          {t("common.edit")}
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<DeleteOutline />}
                          onClick={() =>
                            open({
                              type: "delete",
                              entity: "entry",
                              id: entry.id,
                              title: entry.title,
                            })
                          }
                          disabled={!canChange(entry, "delete")} aria-label={`${t("common.delete")} ${entry.title}`}
                        >
                          {t("common.delete")}
                        </Button>
                      </>
                    )}
                  </Box>
                )}
            </Box>
          )
        })}
      </Box>
      <ReceiptViewerDialog
        url={viewingReceipt?.url ?? null}
        title={viewingReceipt?.title ?? ""}
        subtitle={viewingReceipt?.subtitle}
        onClose={() => setViewingReceipt(null)}
      />
    </Box>
  )
}
function chartColors() {
  const styles = getComputedStyle(document.documentElement)
  const get = (key: string) => styles.getPropertyValue(key).trim()
  return {
    blue: get("--brand-primary"),
    green: get("--accent"),
    muted: get("--text-secondary"),
    grid: get("--border-secondary"),
    font: get("--font-sans"),
    soft: get("--surface-hover"),
  }
}

export function ExpenseChart({
  entries,
  endMonth,
  doughnut = false,
}: {
  entries: Entry[]
  endMonth?: string
  doughnut?: boolean
}) {
  const { t, locale, themeMode, fmtMoney, fmtNumber } = usePreferences()
  const c = useMemo(() => chartColors(), [themeMode])
  const end = endMonth && endMonth !== "all" ? endMonth : today().slice(0, 7)
  const keys = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${end}-15T00:00:00Z`)
    d.setUTCMonth(d.getUTCMonth() - 5 + i)
    return d.toISOString().slice(0, 7)
  })
  const total = (kind: string) =>
    entries.filter((e) => e.kind === kind).reduce((sum, e) => sum + e.cost, 0)
  if (doughnut)
    return (
      <Doughnut
        data={{
          labels: [t("reports.fuel"), t("reports.service")],
          datasets: [
            {
              data: [total("fuel"), total("service")],
              backgroundColor: [c.blue, c.green],
              borderWidth: 0,
              spacing: 4,
              borderRadius: 4,
            },
          ],
        }}
        options={{
          maintainAspectRatio: false,
          cutout: "75%",
          plugins: {
            legend: {
              position: "bottom",
              labels: {
                color: c.muted,
                usePointStyle: true,
                pointStyle: "circle",
                padding: 24,
                font: { family: c.font, size: 11 },
              },
            },
            tooltip: {
              titleFont: { family: c.font },
              bodyFont: { family: c.font },
              callbacks: {
                label: (item) => `${item.label}: ${fmtMoney(Number(item.raw))}`,
              },
            },
          },
        }}
      />
    )
  return (
    <Line
      data={{
        labels: keys.map((key) =>
          locale === "en"
            ? new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(
                new Date(`${key}-15T00:00:00Z`),
              )
            : `Tháng ${Number(key.slice(5))}`,
        ),
        datasets: [
          {
            label: t("reports.fuel"),
            data: keys.map((key) =>
              entries
                .filter((e) => e.kind === "fuel" && e.date.startsWith(key))
                .reduce((s, e) => s + e.cost, 0),
            ),
            borderColor: c.blue,
            backgroundColor: (context) => {
              const chart = context.chart
              const area = chart.chartArea
              if (!area) return c.soft
              const gradient = chart.ctx.createLinearGradient(
                0,
                area.top,
                0,
                area.bottom,
              )
              gradient.addColorStop(0, `${c.blue}20`)
              gradient.addColorStop(1, `${c.blue}00`)
              return gradient
            },
            fill: true,
            tension: 0.4,
            pointRadius: 3,
            pointHoverRadius: 6,
            pointBackgroundColor: c.blue,
            pointBorderColor: "white",
            pointBorderWidth: 2,
            borderWidth: 2.5,
          },
          {
            label: t("kind.service"),
            data: keys.map((key) =>
              entries
                .filter((e) => e.kind === "service" && e.date.startsWith(key))
                .reduce((s, e) => s + e.cost, 0),
            ),
            borderColor: c.green,
            backgroundColor: "transparent",
            tension: 0.4,
            pointRadius: 0,
            pointHoverRadius: 5,
            borderWidth: 2,
            borderDash: [5, 4],
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: "index" },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: getComputedStyle(document.documentElement)
              .getPropertyValue("--brand-dark")
              .trim(),
            padding: 12,
            titleFont: { family: c.font },
            bodyFont: { family: c.font },
            callbacks: {
              label: (item) =>
                `${item.dataset.label}: ${fmtMoney(item.parsed.y ?? 0)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: c.muted,
              font: { family: c.font, size: 10 },
              maxRotation: 0,
            },
          },
          y: {
            beginAtZero: true,
            border: { display: false, dash: [3, 4] },
            grid: { color: c.grid, drawTicks: false },
            ticks: {
              color: c.muted,
              count: 5,
              padding: 10,
              font: { family: c.font, size: 10 },
              callback: (val) =>
                Number(val) === 0
                  ? "0"
                  : `${fmtNumber(Number(val) / 1000000)} ${locale === "en" ? "M" : "tr"}`,
            },
          },
        },
      }}
    />
  )
}

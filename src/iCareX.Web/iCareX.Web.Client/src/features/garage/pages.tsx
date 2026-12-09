import ProfileAvatar from "@/components/ProfileAvatar"
import MaintenanceStatusChip from "@/components/MaintenanceStatusChip"
import MaintenancePlansPage from "@/features/maintenance/MaintenancePlansPage"
import PlanCard from "@/features/maintenance/PlanCard"
import { matchesVehicleTab, fuelTypeLabels, type VehicleTab } from "@/lib/models/vehiclePresentation"
import { useEffect, useState, type ReactNode } from "react"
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
  if (!canCreateOdo()) return null
  return (
    <Button
      variant="contained"
      startIcon={<SpeedOutlined />}
      onClick={() => open({ type: "entry", kind: "odo" })}
    >
      Ghi ODO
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
        title="Tổng quan"
        subtitle={`${monthLabel(activeMonth)} · ${
          selectedVehicle === "all"
            ? "Tất cả phương tiện"
            : (vehicles[0]?.name ?? "Phương tiện đã chọn")
        }`}
      >
        {canCreateOdo() && (
          <Button
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() => open({ type: "entry", kind: "odo" })}
          >
            Ghi ODO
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
          {dateLabel(today())}
        </Typography>
      </Box>
      <Box className="detail-metrics overview-metrics">
        <Stat
          title="Phương tiện"
          value={number(vehicles.length)}
          icon={<DirectionsCarOutlined />}
          foot={`${vehicles.filter((v) => !v.isArchived).length} xe đang hoạt động`}
        />
        <Stat
          title="Quãng đường ghi nhận"
          value={`${number(driven(data, selectedVehicle, activeMonth))} km`}
          icon={<SpeedOutlined />}
          foot="Tính từ các cột mốc ODO trong tháng"
        />
        <Stat
          title="Chi phí tháng"
          value={money(monthCost)}
          icon={<AccountBalanceWalletOutlined />}
          tone="amber"
          foot={
            costEntries.length
              ? `${costEntries.length} giao dịch nhiên liệu & dịch vụ`
              : "Chưa có chi phí trong tháng"
          }
        />
      </Box>
      <Box className="dashboard-grid section-space">
        <Box className="panel">
          <Box className="panel-header">
            <Typography variant="h6" component="h2">
              Xe của tôi
            </Typography>
            <Button
              size="small"
              startIcon={<AddRounded />}
              onClick={() => open({ type: "vehicle" })}
            >
              Thêm xe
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
              title="Chưa có phương tiện"
              description="Thêm xe đầu tiên để bắt đầu ghi nhận ODO và quản lý hồ sơ xe."
              action={
                <Button
                  variant="contained"
                  onClick={() => open({ type: "vehicle" })}
                >
                  Thêm xe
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
              Xem tất cả phương tiện
            </Button>
          )}
        </Box>
        <Box className="dashboard-right overview-side">
          <Box className="panel odometer-summary">
            <Typography variant="h6" component="h2">
              ODO hiện tại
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
                  {number(odoOf(focusVehicle, data.entries))} {odometerUnitLabel(focusVehicle)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {latestReading
                    ? `Cập nhật ${dateLabel(latestReading.date)} · Nhập thủ công`
                    : "Mốc ODO ban đầu"}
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
                    Cập nhật ODO
                  </Button>
                )}
              </>
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                Thêm phương tiện để ghi nhận số km hiện tại.
              </Typography>
            )}
          </Box>
          <Box className="panel reminder-summary">
            <Box className="panel-header" sx={{ mb: 0 }}>
              <Typography variant="h6" component="h2">
                Nhắc bảo dưỡng
              </Typography>
              <Chip
                size="small"
                color={attentionPlans.length ? "warning" : "default"}
                label={`${attentionPlans.length} cần chú ý`}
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
                          {v?.name ?? "Phương tiện"}
                        </Typography>
                      </Box>
                      <MaintenanceStatusChip status={chipStatus} />
                    </Box>
                  )
                })}
              </Box>
            ) : (
              <Typography variant="body2" color="text.secondary">
                Không có hạng mục bảo dưỡng nào cần chú ý.
              </Typography>
            )}
            <Button
              variant="outlined"
              fullWidth
              onClick={() => navigate("/maintenance-plans")}
              endIcon={<ArrowForwardRounded />}
            >
              Xem kế hoạch bảo dưỡng
            </Button>
          </Box>
        </Box>
      </Box>
      <Box className="panel activity-panel section-space">
        <Box className="panel-header">
          <Box>
            <Typography variant="h6" component="h2">
              Hoạt động gần đây
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Các ghi nhận trong {monthLabel(activeMonth).toLowerCase()}
            </Typography>
          </Box>
          <Button
            onClick={() => navigate("/history")}
            endIcon={<ArrowForwardRounded />}
          >
            Xem lịch sử
          </Button>
        </Box>
        <HistoryTable entries={latest} editable={false} />
      </Box>
    </Box>
  )
}

export function Vehicles() {
  const { data, open, permissions } = useGarage()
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
        title="Phương tiện của tôi"
        subtitle="Danh sách xe bạn sở hữu và xe được chia sẻ."
      >
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={() => open({ type: "vehicle" })}
        >
          Thêm phương tiện
        </Button>
      </Heading>
      <Tabs value={group} onChange={(_, value: VehicleTab) => setGroup(value)} variant="scrollable" scrollButtons="auto" aria-label="Nhóm phương tiện" sx={{ mb: 2.5, borderBottom: 1, borderColor: "divider" }}>
        {([['all', 'Tất cả'], ['owned', 'Sở hữu'], ['shared', 'Được chia sẻ'], ['archived', 'Đã lưu trữ']] as const).map(([value, label]) => (
          <Tab key={value} value={value} label={`${label} (${data.vehicles.filter((v) => matchesVehicleTab(v, permissions?.vehicles.find((item) => item.vehicleId === v.id)?.role, value)).length})`} />
        ))}
      </Tabs>
      <Box className="filters filter-panel">
        <TextField
          label="Tìm tên xe, biển số"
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
          label="Loại phương tiện"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <MenuItem value="all">Tất cả loại xe</MenuItem>
          {Array.from(new Set(data.vehicles.map((v) => v.type))).map((label) => <MenuItem key={label} value={label}>{label}</MenuItem>)}
        </TextField>
        <Typography
          className="results-count"
          variant="caption"
          color="text.secondary"
        >
          {vehicles.length} phương tiện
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
            title="Không tìm thấy phương tiện"
            description={
              data.vehicles.length
                ? "Thử từ khóa hoặc loại phương tiện khác."
                : "Thêm chiếc xe đầu tiên để bắt đầu theo dõi ODO và bảo dưỡng."
            }
            action={
              <Button
                variant="contained"
                onClick={() => open({ type: "vehicle" })}
              >
                Thêm phương tiện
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
  const navigate = useNavigate()
  const [tab, setTab] = useState(0)
  const [restoring, setRestoring] = useState(false)
  if (!data) return null
  const vehicle = data.vehicles.find((v) => v.id === id)
  if (!vehicle)
    return (
      <Empty
        title="Không tìm thấy xe"
        description="Xe đã bị xóa hoặc không thuộc tài khoản này."
        action={
          <Button onClick={() => navigate("/vehicles")}>Về danh sách xe</Button>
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
        Phương tiện của tôi
      </Button>
      <Heading
        title={vehicle.name}
        subtitle={`${vehicle.plate} · ${vehicle.type} · Năm ${vehicle.year ?? "—"}`}
      >
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {can("vehicle.member.read", vehicle.id) && (
            <Button
              variant="outlined"
              onClick={() => navigate(`/vehicles/${vehicle.id}/members`)}
            >
              Thành viên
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
              {restoring ? "Đang khôi phục…" : "Khôi phục xe"}
            </Button>
          )}
          {can("vehicle.update", vehicle.id) && (
              <Button
                variant="outlined"
                startIcon={<EditOutlined />}
                onClick={() => open({ type: "vehicle", vehicle })}
              >
                Sửa thông tin xe
              </Button>
          )}
          {can("vehicle.archive", vehicle.id) && (
            <Tooltip title="Lưu trữ phương tiện">
              <IconButton
                aria-label="Lưu trữ phương tiện"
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
          alt={`Ảnh minh họa ${vehicle.name}`}
        />
        <Box className="detail-identity-copy">
          <Typography variant="caption" color="text.secondary">
            {
              permissions?.vehicles.find(
                (access) => access.vehicleId === vehicle.id,
              )?.role
            }
          </Typography>
          <Typography className="section-kicker">HỒ SƠ PHƯƠNG TIỆN</Typography>
          <Typography variant="h5" component="h2">
            {vehicle.vehicleBrandName} {vehicle.vehicleModelName}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {vehicle.type} · Năm sản xuất {vehicle.year ?? "—"}
          </Typography>
          <Chip
            className="vehicle-plate"
            label={vehicle.plate}
            variant="outlined"
          />
          <Typography variant="caption" color="text.secondary">
            Ảnh minh họa phương tiện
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
            Cập nhật ODO
          </Button>
        )}
      </Box>
      <Box className="detail-metrics" sx={{ mb: 3 }}>
        <Stat
          title="ODO hiện tại"
          value={`${number(odoOf(vehicle, data.entries))} ${odometerUnitLabel(vehicle)}`}
          icon={<SpeedOutlined />}
          foot={`ODO ban đầu: ${number(vehicle.baseOdo)} ${odometerUnitLabel(vehicle)}`}
        />
        <Stat
          title="Chi phí toàn thời gian"
          value={money(entries.reduce((s, e) => s + e.cost, 0))}
          icon={<AccountBalanceWalletOutlined />}
          tone="green"
          foot={`${entries.filter((e) => e.kind !== "odo").length} giao dịch đã ghi nhận`}
        />
        <Stat
          title="Kế hoạch bảo dưỡng"
          value={number(plans.length)}
          icon={<BuildOutlined />}
          tone="amber"
          foot={`${plans.filter(planNeedsAttention).length} hạng mục cần chú ý`}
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
                  ? "Đổ nhiên liệu"
                  : kind === "service"
                    ? "Thêm dịch vụ"
                    : "Cập nhật ODO"}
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
          aria-label="Thông tin phương tiện"
        >
          <Tab
            value={0}
            label="Lịch sử chăm sóc"
            id="vehicle-tab-0"
            aria-controls="vehicle-panel-0"
          />
          {can("maintenance_plan.read", vehicle.id) && (
            <Tab
              value={1}
              label="Kế hoạch bảo dưỡng"
              id="vehicle-tab-1"
              aria-controls="vehicle-panel-1"
            />
          )}
          <Tab
            value={2}
            label="Thông tin xe"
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
            {can("maintenance_plan.create", vehicle.id) && <Button variant="contained" sx={{ mb: 2 }} onClick={() => open({ type: "plan", vehicleId: vehicle.id })}>Tạo kế hoạch</Button>}
            {plans.length ? <Box className="vehicles-grid">{plans.map(p => <PlanCard key={p.id} plan={p} />)}</Box> : <Empty description="Chưa có kế hoạch cho phương tiện này." />}
          </Box>}
          {tab === 2 && (
            <Box sx={{ py: 2 }}>
              {[
                ["Tên phương tiện", vehicle.name],
                ["Biển số", vehicle.plate],
                ["Loại phương tiện", vehicle.type],
                [
                  "Hãng / dòng xe",
                  `${vehicle.vehicleBrandName} ${vehicle.vehicleModelName}`,
                ],
                ["Năm sản xuất", String(vehicle.year ?? "—")],
                ["Nhiên liệu", fuelTypeLabels[vehicle.fuelType] ?? vehicle.fuelType],
                ["VIN", vehicle.vin ?? "—"], ["Số đăng ký", vehicle.registrationId ?? "—"],
                ["Giá mua", vehicle.purchasePrice == null ? "—" : money(vehicle.purchasePrice)],
                ["Ngày mua", dateLabel(vehicle.purchaseDate ?? "")],
                ["Dung tích nhiên liệu", vehicle.fuelCapacity == null ? "—" : `${number(vehicle.fuelCapacity)} US gallon`],
                ["Ghi chú", vehicle.notes ?? "—"],
                ["Ngày tạo", vehicle.createdAtUtc ? new Date(vehicle.createdAtUtc).toLocaleString('vi-VN') : "—"],
                ["Cập nhật lần cuối", vehicle.updatedAtUtc ? new Date(vehicle.updatedAtUtc).toLocaleString('vi-VN') : "—"],
              ].map(([label, value]) => (
                <Box className="preference-row" key={label}>
                  <Typography variant="body2" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography variant="body2">{value}</Typography>
                </Box>
              ))}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                ODO được nhập thủ công và tính từ lịch sử. Ảnh phương tiện là
                ảnh minh họa từ Unsplash.
              </Typography>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  )
}

export function Records({ kind }: { kind?: Entry["kind"] }) {
  const { data, month, selectedVehicle, open, setMonth, can } = useGarage()
  const [params] = useSearchParams()
  const [search, setSearch] = useState(params.get("q") ?? "")
  const [kindFilter, setKindFilter] = useState("all")
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState(10)
  const [order, setOrder] = useState("desc")
  useEffect(() => {
    setSearch(params.get("q") ?? "")
  }, [params])
  useEffect(() => {
    setPage(0)
  }, [search, month, selectedVehicle, kind, kindFilter, rows, order])
  if (!data) return null
  const base = currentEntries(data, selectedVehicle, month).filter(
    (e) => !kind || e.kind === kind,
  )
  const entries = base
    .filter(
      (e) =>
        (kindFilter === "all" || e.kind === kindFilter) &&
        `${e.title} ${e.note} ${data.vehicles.find((v) => v.id === e.vehicleId)?.name} ${data.vehicles.find((v) => v.id === e.vehicleId)?.plate}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (order === "desc" ? -1 : 1) *
        (a.date.localeCompare(b.date) || a.odo - b.odo),
    )
  const liters = base.reduce((s, e) => s + e.liters, 0),
    cost = base.reduce((s, e) => s + e.cost, 0)
  return (
    <Box className="route-fade">
      <Heading
        title={
          kind === "fuel"
            ? "Nhật ký nhiên liệu"
            : kind === "service"
              ? "Bảo dưỡng & sửa chữa"
              : "Lịch sử hoạt động"
        }
        subtitle={
          kind === "fuel"
            ? "Ghi lại các lần đổ xăng, dầu và theo dõi chi phí nhiên liệu."
            : kind === "service"
              ? "Ghi chép các lần bảo dưỡng, thay thế phụ tùng và sửa chữa."
              : "Tổng hợp toàn bộ lịch sử ODO, nhiên liệu và bảo dưỡng."
        }
      >
        {!kind && <AddRecordButton />}
      </Heading>
      {kind && can(`${kind === 'fuel' ? 'fuel' : 'maintenance'}.create`) && (
        <Button variant="contained" sx={{ mb: 3 }} onClick={() => open({ type: 'entry', kind, vehicleId: selectedVehicle === 'all' ? undefined : selectedVehicle })}>
          {kind === 'fuel' ? 'Thêm nhiên liệu' : 'Thêm dịch vụ'}
        </Button>
      )}
      {kind && (
        <Box className="detail-metrics" sx={{ mb: 3 }}>
          <Stat
            title={
              kind === "fuel" ? "Tổng chi nhiên liệu" : "Tổng chi phí dịch vụ"
            }
            value={money(cost)}
            icon={
              kind === "fuel" ? <LocalGasStationOutlined /> : <BuildOutlined />
            }
            foot={month === "all" ? "Trong toàn bộ lịch sử" : monthLabel(month)}
          />
          <Stat
            title={
              kind === "fuel" ? "Lượng nhiên liệu" : "Dịch vụ đã thực hiện"
            }
            value={
              kind === "fuel" ? `${number(liters)} lít` : number(base.length)
            }
            icon={kind === "fuel" ? <SpeedOutlined /> : <CheckCircleOutline />}
            tone="green"
            foot={
              kind === "fuel"
                ? `${base.length} lần đổ nhiên liệu`
                : "Chỉ tính các dịch vụ hợp lệ"
            }
          />
          <Stat
            title={
              kind === "fuel" ? "Đơn giá trung bình" : "Chi phí trung bình"
            }
            value={money(
              kind === "fuel"
                ? liters
                  ? cost / liters
                  : 0
                : base.length
                  ? cost / base.length
                  : 0,
            )}
            icon={<AccountBalanceWalletOutlined />}
            tone="amber"
            foot={
              kind === "fuel" ? "VNĐ / lít · Theo các bản ghi" : "VNĐ / dịch vụ"
            }
          />
        </Box>
      )}
      <Box className="panel activity-panel records-panel">
        <Box className="panel-header">
          <Box>
            <Typography variant="h6" component="h2">
              {kind === "fuel"
                ? "Các lần tiếp nhiên liệu"
                : kind === "service"
                  ? "Nhật ký dịch vụ"
                  : "Toàn bộ bản ghi"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Tra cứu và quản lý từng ghi nhận theo phương tiện.
            </Typography>
          </Box>
          <Chip label={`${entries.length} bản ghi`} size="small" />
        </Box>
        <Box className="filters records-filters">
          <VehicleFilter />
          <MonthFilter />
          <TextField
            label="Tìm trong lịch sử"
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
              label="Loại hoạt động"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
            >
              <MenuItem value="all">Tất cả hoạt động</MenuItem>
              <MenuItem value="fuel">Nhiên liệu</MenuItem>
              <MenuItem value="service">Bảo dưỡng</MenuItem>
              <MenuItem value="odo">ODO</MenuItem>
            </TextField>
          )}
          <TextField
            select
            label="Sắp xếp"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            sx={{ maxWidth: 155 }}
          >
            <MenuItem value="desc">Mới nhất trước</MenuItem>
            <MenuItem value="asc">Cũ nhất trước</MenuItem>
          </TextField>
        </Box>
        <HistoryTable
          entries={entries.slice(page * rows, page * rows + rows)}
        />
        <TablePagination
          component="div"
          count={entries.length}
          page={Math.min(
            page,
            Math.max(0, Math.ceil(entries.length / rows) - 1),
          )}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={rows}
          rowsPerPageOptions={[5, 10, 25]}
          onRowsPerPageChange={(e) => setRows(Number(e.target.value))}
          labelRowsPerPage="Số dòng:"
          labelDisplayedRows={({ from, to, count }) =>
            `${from}–${to} / ${count}`
          }
          getItemAriaLabel={(type) =>
            type === "next" ? "Trang sau" : "Trang trước"
          }
        />
      </Box>
      {kind === "service" && (
        <Alert severity="info" sx={{ mt: 3 }}>
          Muốn hoàn tất một kế hoạch? Chọn “Thực hiện” tại màn hình Kế hoạch bảo
          dưỡng. Bản ghi dịch vụ được liên kết và chi phí không bị tính trùng.
        </Alert>
      )}
      {month !== "all" && !entries.length && (
        <Button onClick={() => setMonth("all")} sx={{ mt: 2 }}>
          Xem tất cả thời gian
        </Button>
      )}
    </Box>
  )
}

export function Plans({ reminders = false }: { reminders?: boolean }) {
  return <MaintenancePlansPage reminders={reminders} />
}

export function Reports() {
  const { data, selectedVehicle, month, notify } = useGarage()
  if (!data) return null
  const entries = currentEntries(data, selectedVehicle, month)
  const fuel = entries
      .filter((e) => e.kind === "fuel")
      .reduce((s, e) => s + e.cost, 0),
    service = entries
      .filter((e) => e.kind === "service")
      .reduce((s, e) => s + e.cost, 0)
  const km = driven(data, selectedVehicle, month)
  const exportCsv = () => {
    const escape = (s: string) => `"${s.replace(/"/g, '""')}"`
    const lines = [
      [
        "Ngày",
        "Phương tiện",
        "Biển số",
        "Loại",
        "Nội dung",
        "ODO (km)",
        "Chi phí (VNĐ)",
        "Số lít",
        "Ghi chú",
      ],
      ...[...entries]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((e) => {
          const v = data.vehicles.find((v) => v.id === e.vehicleId)
          return [
            dateLabel(e.date),
            v?.name ?? "",
            v?.plate ?? "",
            e.kind === "fuel"
              ? "Nhiên liệu"
              : e.kind === "service"
                ? "Dịch vụ"
                : "ODO",
            e.title,
            String(e.odo),
            String(e.cost),
            String(e.liters),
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
    link.download = `iCareX-${month === "all" ? "toan-bo" : month}.csv`
    link.click()
    URL.revokeObjectURL(url)
    notify(`Đã xuất ${entries.length} bản ghi theo bộ lọc hiện tại.`)
  }
  return (
    <Box className="route-fade">
      <Heading
        title="Báo cáo & thống kê"
        subtitle="Tổng hợp chi phí nhiên liệu, bảo dưỡng và quãng đường theo thời gian."
      >
        <Button
          variant="outlined"
          startIcon={<FileDownloadOutlined />}
          onClick={exportCsv}
          disabled={!entries.length}
        >
          Xuất CSV
        </Button>
      </Heading>
      <Box className="filters filter-panel">
        <VehicleFilter />
        <MonthFilter />
        <Typography variant="caption" color="text.secondary">
          Đơn vị: VNĐ · km · lít
        </Typography>
      </Box>
      <Box className="stats-grid">
        <Stat
          title="Tổng chi phí"
          value={money(fuel + service)}
          icon={<AccountBalanceWalletOutlined />}
          foot={`${entries.filter((e) => e.kind !== "odo").length} giao dịch`}
        />
        <Stat
          title="Nhiên liệu"
          value={money(fuel)}
          icon={<LocalGasStationOutlined />}
          tone="green"
          foot={`${number(entries.reduce((s, e) => s + e.liters, 0))} lít nhiên liệu`}
        />
        <Stat
          title="Bảo dưỡng & sửa chữa"
          value={money(service)}
          icon={<BuildOutlined />}
          tone="amber"
          foot={`${entries.filter((e) => e.kind === "service").length} dịch vụ`}
        />
        <Stat
          title="Chi phí / quãng đường"
          value={km ? `${number(Math.round((fuel + service) / km))} ₫` : "—"}
          icon={<SpeedOutlined />}
          foot={km ? `${number(km)} km đã ghi nhận` : "Cần dữ liệu ODO để tính"}
        />
      </Box>
      <Box className="dashboard-grid">
        <Box className="panel">
          <Box className="panel-header">
            <Typography variant="h6">Biến động chi phí 6 tháng</Typography>
          </Box>
          <Box className="chart-summary">
            <Box className="chart-legend">
              <Box className="legend-dot" />
              Nhiên liệu
            </Box>
            <Box className="chart-legend">
              <Box className="legend-dot green" />
              Bảo dưỡng
            </Box>
          </Box>
          <Box className="chart-wrap" sx={{ height: 300 }}>
            <ExpenseChart
              entries={currentEntries(data, selectedVehicle, "all")}
              endMonth={month}
            />
          </Box>
          <Typography variant="caption" color="text.secondary">
            Biểu đồ hiển thị 6 tháng kết thúc tại tháng đang chọn.
          </Typography>
        </Box>
        <Box className="panel">
          <Typography variant="h6">Cơ cấu chi phí</Typography>
          <Typography
            className="section-subtitle"
            variant="body2"
            color="text.secondary"
          >
            Tỷ trọng theo bộ lọc hiện tại
          </Typography>
          <Box sx={{ height: 240, pt: 2 }}>
            {fuel + service ? (
              <ExpenseChart entries={entries} doughnut />
            ) : (
              <Empty description="Chưa có chi phí trong khoảng thời gian này." />
            )}
          </Box>
          <Box className="report-breakdown">
            {[
              { label: "Nhiên liệu", value: fuel, tone: "" },
              { label: "Bảo dưỡng & sửa chữa", value: service, tone: "green" },
            ].map((item) => (
              <Box className="breakdown-row" key={item.label}>
                <Box className="breakdown-row-label">
                  <Box className={`legend-dot ${item.tone}`} />
                  <Typography variant="body2" color="text.secondary">
                    {item.label}
                  </Typography>
                  <Typography variant="subtitle2" sx={{ ml: "auto" }}>
                    {money(item.value)}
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
      <Box className="panel section-space">
        <Typography variant="h6" sx={{ mb: 2 }}>
          Chi phí theo phương tiện
        </Typography>
        {data.vehicles
          .filter((v) => selectedVehicle === "all" || v.id === selectedVehicle)
          .map((v) => {
            const cost = entries
              .filter((e) => e.vehicleId === v.id)
              .reduce((s, e) => s + e.cost, 0)
            return (
              <Box className="preference-row" key={v.id}>
                <Box>
                  <Typography variant="subtitle2">{v.name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {v.plate}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: "right" }}>
                  <Typography variant="subtitle2">{money(cost)}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {fuel + service
                      ? number((cost / (fuel + service)) * 100)
                      : 0}
                    % tổng chi phí
                  </Typography>
                </Box>
              </Box>
            )
          })}
      </Box>
      <Alert severity="info" sx={{ mt: 3 }}>
        Số liệu được tính từ các bản ghi thủ công. Chi phí/km bao gồm nhiên liệu
        và dịch vụ; không phải chỉ số tiêu hao nhiên liệu thực tế. ODO và chi
        phí sẽ tính lại khi lịch sử thay đổi.
      </Alert>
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
          title="Hồ sơ cá nhân"
          subtitle="Quản lý thông tin tài khoản của bạn."
        />
        <Box className="panel account-guest">
          <Empty
            title="Chưa đăng nhập"
            description="Đăng nhập để quản lý hồ sơ và dữ liệu cá nhân."
            action={
              <Button
                variant="contained"
                onClick={() => open({ type: "login" })}
              >
                Đăng nhập
              </Button>
            }
          />
        </Box>
      </Box>
    )
  return (
    <Box className="route-fade">
      <Heading
        title="Hồ sơ cá nhân"
        subtitle="Cập nhật tên hiển thị, số điện thoại và bảo mật tài khoản."
      />
      <Box className="settings-layout">
        <Box className="settings-aside">
          <Box className="panel" sx={{ display: "grid", gap: 2 }}>
            <ProfileAvatar />
            <Box>
              <Typography variant="h6">{data?.profile.name}</Typography>
              <Chip
                label={globalRoles.join(" \u00b7 ") || "T\u00e0i kho\u1ea3n"}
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
              Thông tin tài khoản
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Cập nhật đầy đủ thông tin liên hệ và xem hướng dẫn khi cần.
            </Typography>
            <Button
              onClick={() => open({ type: "help" })}
              endIcon={<ArrowForwardRounded />}
              sx={{ mt: 2 }}
            >
              Hướng dẫn sử dụng
            </Button>
          </Box>
        </Box>
        <Box className="settings-stack">
          <Box className="panel">
            <Typography variant="h6" component="h2">
              Bảo mật tài khoản
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ my: 2 }}>
              {session.emailVerified
                ? "Email đã được xác thực"
                : "Email chưa xác thực"}
            </Typography>
            <Button
              variant="outlined"
              component={RouterLink}
              to="/profile/change-password"
            >
              Đổi mật khẩu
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
              Thông tin cá nhân
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Tên hiển thị và thông tin liên hệ của bạn.
            </Typography>
            <Box className="form-grid">
              <TextField
                label="Họ và tên *"
                {...register("name")}
                error={!!errors.name}
                helperText={errors.name?.message}
              />
              <TextField
                label="Số điện thoại"
                {...register("phone")}
                error={!!errors.phone}
                helperText={errors.phone?.message}
              />
              <TextField
                className="full"
                label="Email đăng nhập"
                value={session.email}
                disabled
                helperText="Email không thể thay đổi sau khi đăng ký."
              />
            </Box>
            <Button
              variant="contained"
              type="submit"
              disabled={pending}
              sx={{ mt: 3 }}
            >
              {pending ? "Đang lưu..." : "Lưu thông tin"}
            </Button>
          </Box>
          <Alert severity="info">
            Thông tin hồ sơ được lưu theo tài khoản của bạn. Để trống số điện
            thoại nếu bạn muốn xóa thông tin này.
          </Alert>
        </Box>
      </Box>
    </Box>
  )
}

export function Settings() {
  const { data, session, save, pending, open } = useGarage()
  const [days, setDays] = useState(data?.settings.thresholdDays ?? 30)
  const [km, setKm] = useState(data?.settings.thresholdKm ?? 500)
  const [reminders, setReminders] = useState(data?.settings.reminders ?? true)
  const [error, setError] = useState("")
  useEffect(() => {
    if (data) {
      setDays(data.settings.thresholdDays)
      setKm(data.settings.thresholdKm)
      setReminders(data.settings.reminders)
    }
  }, [data])
  return (
    <Box className="route-fade">
      <Heading
        title="Cài đặt"
        subtitle="Tùy chỉnh ngưỡng nhắc bảo dưỡng và định dạng hiển thị."
      />
      <Box className="settings-layout">
        <Box className="settings-stack">
          <Box
            className="panel"
            component="form"
            noValidate
            onSubmit={async (e) => {
              e.preventDefault()
              setError("")
              if (
                !Number.isInteger(days) ||
                days < 1 ||
                days > 365 ||
                !Number.isFinite(km) ||
                km < 1 ||
                km > 100000
              ) {
                setError("Số ngày từ 1–365 và số km từ 1–100.000.")
                return
              }
              await save((d) => {
                d.settings = { reminders, thresholdDays: days, thresholdKm: km }
              }, "Đã lưu cài đặt nhắc bảo dưỡng.")
            }}
          >
            <Box className="section-heading">
              <Box className="icon-box amber">
                <NotificationsNoneOutlined />
              </Box>
              <Box>
                <Typography variant="h6" component="h2">
                  Nhắc bảo dưỡng
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Nhắc trước khi đến hạn bảo dưỡng
                </Typography>
              </Box>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Hệ thống sẽ nhắc khi sắp đến ngày hoặc số km bảo dưỡng, tùy mốc
              nào tới trước.
            </Typography>
            <FormControlLabel
              sx={{ my: 2 }}
              control={
                <Switch
                  checked={reminders}
                  onChange={(_, value) => setReminders(value)}
                />
              }
              label={
                <Typography variant="body2">
                  Bật nhắc nhở trong ứng dụng
                </Typography>
              }
            />
            {error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}
            <Box className="form-grid">
              <TextField
                type="number"
                label="Nhắc trước (ngày)"
                helperText="Từ 1 đến 365 ngày"
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
              />
              <TextField
                type="number"
                label="Nhắc trước (km)"
                helperText="Từ 1 đến 100.000 km"
                value={km}
                onChange={(e) => setKm(Number(e.target.value))}
              />
            </Box>
            <Button
              type="submit"
              variant="contained"
              disabled={pending}
              sx={{ mt: 3 }}
            >
              {pending ? "Đang lưu..." : "Lưu cài đặt"}
            </Button>
          </Box>
          <Box className="panel">
            <Typography variant="h6" sx={{ mb: 2 }}>
              Ngôn ngữ & định dạng
            </Typography>
            {[
              ["Ngôn ngữ", "Tiếng Việt"],
              ["Đơn vị tiền tệ", "Việt Nam đồng (VNĐ)"],
              ["Quãng đường / nhiên liệu", "Kilômét (km) / Lít"],
              ["Ngày tháng", "dd/MM/yyyy"],
              ["Múi giờ", "Asia/Ho_Chi_Minh (UTC+7)"],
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
              <Typography variant="h6">Quyền riêng tư & dữ liệu</Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Hồ sơ xe và ODO được lưu theo tài khoản của bạn. Đăng nhập để xem
              và quản lý dữ liệu trên các thiết bị.
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              Tính năng lưu tùy chọn nhắc nhở sẽ có trong phiên bản tiếp theo.
              Ảnh phương tiện chỉ mang tính minh họa.
            </Typography>
            <Button sx={{ mt: 2 }} onClick={() => open({ type: "help" })}>
              Xem hướng dẫn sử dụng{" "}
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
  return (
    <Box className="panel not-found-panel route-fade">
      <Typography className="not-found-code" aria-hidden="true">
        404
      </Typography>
      <Box className="empty">
        <Typography variant="h4" component="h1">
          Không tìm thấy trang
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 1, mb: 3 }}
        >
          Đường dẫn này không tồn tại trong iCareX.
        </Typography>
        <Button variant="contained" onClick={() => navigate("/")}>
          Về tổng quan
        </Button>
      </Box>
    </Box>
  )
}

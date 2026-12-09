import { useEffect, useState } from "react"
import {
  Alert,
  Box,
  Button,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material"
import AddRounded from "@mui/icons-material/AddRounded"
import { Empty, VehicleFilter } from "@/components/shared"
import PlanCard from "./PlanCard"
import { planNeedsAttention } from "@/lib/models/garage"
import { useGarage } from "@/lib/state/store"

const states = [
  ["NotDue", "Chưa đến hạn"],
  ["Soon", "Sắp đến hạn"],
  ["Due", "Đến hạn"],
  ["Overdue", "Quá hạn"],
  ["Unknown", "Không đủ dữ liệu"],
] as const

export default function MaintenancePlansPage({
  reminders = false,
}: {
  reminders?: boolean
}) {
  const { data, selectedVehicle, open, can } = useGarage()
  const [status, setStatus] = useState(reminders ? "attention" : "all")
  const [search, setSearch] = useState("")
  useEffect(() => {
    setStatus(reminders ? "attention" : "all")
  }, [reminders])
  if (!data) return null
  const available = data.plans.filter(
    (p) => selectedVehicle === "all" || p.vehicleId === selectedVehicle,
  )
  const plans = available.filter((p) => {
    const matches =
      status === "all" ||
      (status === "attention"
        ? planNeedsAttention(p)
        : status === "paused"
          ? p.isPaused
          : p.evaluation.status === status)
    return (
      matches &&
      p.title.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi"))
    )
  })
  const canCreate =
    selectedVehicle === "all"
      ? data.vehicles.some((v) => can("maintenance_plan.create", v.id))
      : can("maintenance_plan.create", selectedVehicle)
  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography variant="h4" component="h1">
            {reminders ? "Theo dõi hạn bảo dưỡng" : "Kế hoạch bảo dưỡng"}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Theo dõi chu kỳ và tình trạng các hạng mục bảo dưỡng của xe.
          </Typography>
        </Box>
        {canCreate && (
          <Button
            variant="contained"
            startIcon={<AddRounded />}
            onClick={() =>
              open({
                type: "plan",
                vehicleId:
                  selectedVehicle === "all" ? undefined : selectedVehicle,
              })
            }
          >
            Tạo kế hoạch
          </Button>
        )}
      </Box>
      {reminders && (
        <Alert severity="info" sx={{ mb: 3 }}>
          Trang này hiển thị các kế hoạch cần chú ý theo trạng thái hiện tại.
        </Alert>
      )}
      {selectedVehicle !== "all" &&
        !can("maintenance_plan.read", selectedVehicle) && (
          <Alert severity="info" sx={{ mb: 3 }}>
            Bạn chưa có quyền đọc kế hoạch của phương tiện đang chọn.
          </Alert>
        )}
      <Box
        className="plan-summary"
        aria-label="Thống kê trạng thái kế hoạch"
        sx={{
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            xl: "repeat(5, minmax(0, 1fr))",
          },
        }}
      >
        {states.map(([value, label]) => (
          <Button
            key={value}
            className={`plan-summary-item ${status === value ? "active" : ""}`}
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            <Box sx={{ textAlign: "left" }}>
              <Typography variant="caption">{label}</Typography>
              <Typography variant="h5">
                {available.filter((p) => p.evaluation.status === value).length}
              </Typography>
            </Box>
          </Button>
        ))}
      </Box>
      <Box className="filters filter-panel">
        <VehicleFilter />
        <TextField
          select
          label="Trạng thái"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <MenuItem value="all">Tất cả trạng thái</MenuItem>
          <MenuItem value="attention">Cần chú ý</MenuItem>
          <MenuItem value="paused">Đang tạm dừng</MenuItem>
          {states.map(([value, label]) => (
            <MenuItem key={value} value={value}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="Tìm kế hoạch"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Typography variant="caption" color="text.secondary">
          {plans.length} kế hoạch
        </Typography>
      </Box>
      {plans.length ? (
        <Box className="vehicles-grid">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </Box>
      ) : (
        <Box className="panel">
          <Empty
            title="Chưa có kế hoạch phù hợp"
            description="Tạo kế hoạch cho xe có quyền quản lý hoặc thay đổi bộ lọc."
          />
        </Box>
      )}
    </Box>
  )
}

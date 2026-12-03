import { Alert, Box, Chip, Typography } from "@mui/material"
import MaintenanceStatusChip from "@/components/MaintenanceStatusChip"
import {
  dateLabel,
  number,
  odometerUnitLabel,
  planState,
  type Garage,
  type Plan,
} from "@/lib/models/garage"

export default function PlanSummary({
  plan,
  data,
  compact = false,
}: {
  plan: Plan
  data: Garage
  compact?: boolean
}) {
  const state = planState(plan),
    e = plan.evaluation
  const vehicle = data.vehicles.find((v) => v.id === plan.vehicleId)
  return (
    <Box className="reminder">
      <Box className="reminder-title" sx={{ gap: 1, flexWrap: "wrap" }}>
        <Box>
          <Typography variant="subtitle2">{plan.title}</Typography>
          <Typography variant="caption" color="text.secondary">
            {vehicle?.name} · {vehicle?.plate}
          </Typography>
        </Box>
        <MaintenanceStatusChip status={state.status} />
      </Box>
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", my: 1 }}>
        {plan.isPaused && <Chip size="small" label="Đang tạm dừng" />}
        {e.isArchived && <Chip size="small" label="Xe đã lưu trữ" />}
        {e.isOdoStale && (
          <Chip
            size="small"
            color="warning"
            variant="outlined"
            label="ODO cũ hoặc thiếu ngày đo"
          />
        )}
      </Box>
      <Typography variant="body2" color="text.secondary">
        {e.reason}
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        {[
          state.days == null
            ? null
            : state.days < 0
              ? `Quá ${Math.abs(state.days)} ngày`
              : `Còn ${state.days} ngày`,
          state.km == null
            ? null
            : `${e.isOdoStale ? "Theo ODO đã ghi: " : ""}${
                state.km < 0
                  ? `vượt ${number(-state.km)} km`
                  : `còn ${number(state.km)} km`
              }`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Typography>
      {!compact && (
        <>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 1 }}
          >
            Hạn:{" "}
            {[
              state.dueDate ? dateLabel(state.dueDate) : null,
              state.dueOdo == null
                ? null
                : `${number(state.dueOdo)} ${odometerUnitLabel({ odometerUnit: e.odometerUnit })}`,
            ]
              .filter(Boolean)
              .join(" hoặc ") || "Chưa đủ dữ liệu"}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block" }}
          >
            Ngày đo ODO:{" "}
            {e.lastOdoDate ? dateLabel(e.lastOdoDate) : "Chưa có ngày đo"} ·
            Đánh giá ngày {dateLabel(e.evaluationDate)}
          </Typography>
          {plan.legacyNeedsConfiguration && (
            <Alert severity="warning" sx={{ mt: 1 }}>
              Cần cấu hình mốc và chế độ cho kế hoạch cũ. Hạn cũ:{" "}
              {plan.legacyDueDate ? dateLabel(plan.legacyDueDate) : "—"} ·{" "}
              {plan.legacyDueOdo == null ? "—" : number(plan.legacyDueOdo)}{" "}
              {odometerUnitLabel(vehicle)}.
            </Alert>
          )}
        </>
      )}
    </Box>
  )
}

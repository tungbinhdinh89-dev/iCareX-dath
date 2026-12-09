import { Alert, Box, Chip, Typography } from "@mui/material"
import MaintenanceStatusChip from "@/components/MaintenanceStatusChip"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import {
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
  const { t, locale, fmtDate, fmtKm, fmtDistance, evalReason } = usePreferences()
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
        {plan.isPaused && <Chip size="small" label={t("status.paused")} />}
        {e.isArchived && (
          <Chip
            size="small"
            label={locale === "en" ? "Vehicle archived" : "Xe đã lưu trữ"}
          />
        )}
        {e.isOdoStale && (
          <Chip
            size="small"
            color="warning"
            variant="outlined"
            label={
              locale === "en"
                ? "Stale or undated ODO"
                : "ODO cũ hoặc thiếu ngày đo"
            }
          />
        )}
      </Box>
      <Typography variant="body2" color="text.secondary">
        {evalReason(e.reasonCodes, e.reason)}
      </Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        {[
          state.days == null
            ? null
            : state.days < 0
              ? locale === "en"
                ? `Overdue by ${Math.abs(state.days)} days`
                : `Quá ${Math.abs(state.days)} ngày`
              : locale === "en"
                ? `${state.days} days left`
                : `Còn ${state.days} ngày`,
          state.km == null
            ? null
            : `${e.isOdoStale ? (locale === "en" ? "Based on logged ODO: " : "Theo ODO đã ghi: ") : ""}${
                state.km < 0
                  ? locale === "en"
                    ? `over by ${fmtKm(-state.km)}`
                    : `vượt ${fmtKm(-state.km)}`
                  : locale === "en"
                    ? `${fmtKm(state.km)} left`
                    : `còn ${fmtKm(state.km)}`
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
            {t("plans.due")}{" "}
            {[
              state.dueDate ? fmtDate(state.dueDate) : null,
              state.dueOdo == null
                ? null
                : fmtDistance(state.dueOdo, e.odometerUnit),
            ]
              .filter(Boolean)
              .join(locale === "en" ? " or " : " hoặc ") || t("status.unknown")}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block" }}
          >
            {t("plans.lastOdoDate")}{" "}
            {e.lastOdoDate ? fmtDate(e.lastOdoDate) : t("plans.noOdoDate")} ·{" "}
            {t("plans.evaluatedOn", { date: fmtDate(e.evaluationDate) })}
          </Typography>
          {plan.legacyNeedsConfiguration && (
            <Alert severity="warning" sx={{ mt: 1 }}>
              {locale === "en" ? "Legacy plan needs baseline configuration. Due: " : "Cần cấu hình mốc và chế độ cho kế hoạch cũ. Hạn cũ: "}
              {plan.legacyDueDate ? fmtDate(plan.legacyDueDate) : "—"} ·{" "}
              {plan.legacyDueOdo == null ? "—" : fmtDistance(plan.legacyDueOdo, vehicle?.odometerUnit)}.
            </Alert>
          )}
        </>
      )}
    </Box>
  )
}

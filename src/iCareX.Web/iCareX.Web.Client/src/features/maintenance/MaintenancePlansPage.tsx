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
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { TranslationKey } from "@/lib/i18n/vi"

const stateKeys: ReadonlyArray<readonly [string, TranslationKey]> = [
  ["NotDue", "status.notDue"],
  ["Soon", "status.soon"],
  ["Due", "status.due"],
  ["Overdue", "status.overdue"],
  ["Unknown", "status.unknown"],
]

export default function MaintenancePlansPage({
  reminders = false,
}: {
  reminders?: boolean
}) {
  const { data, selectedVehicle, open, can } = useGarage()
  const { t } = usePreferences()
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
            {reminders ? t("plans.remindersTitle") : t("plans.title")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t("plans.subtitle")}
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
            {t("plans.create")}
          </Button>
        )}
      </Box>
      {reminders && (
        <Alert severity="info" sx={{ mb: 3 }}>
          {t("plans.remindersAlert")}
        </Alert>
      )}
      {selectedVehicle !== "all" &&
        !can("maintenance_plan.read", selectedVehicle) && (
          <Alert severity="info" sx={{ mb: 3 }}>
            {t("plans.noReadPermission")}
          </Alert>
        )}
      <Box
        className="plan-summary"
        aria-label={t("plans.title")}
        sx={{
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            xl: "repeat(5, minmax(0, 1fr))",
          },
        }}
      >
        {stateKeys.map(([value, key]) => (
          <Button
            key={value}
            className={`plan-summary-item ${status === value ? "active" : ""}`}
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            <Box sx={{ textAlign: "left" }}>
              <Typography variant="caption">{t(key)}</Typography>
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
          label={t("plans.statusFilter")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <MenuItem value="all">{t("plans.allStatuses")}</MenuItem>
          <MenuItem value="attention">{t("plans.attentionOnly")}</MenuItem>
          <MenuItem value="paused">{t("plans.pausedOnly")}</MenuItem>
          {stateKeys.map(([value, key]) => (
            <MenuItem key={value} value={value}>
              {t(key)}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label={t("plans.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Typography variant="caption" color="text.secondary">
          {t("plans.count", { count: plans.length })}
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
            title={t("plans.emptyTitle")}
            description={t("plans.emptyDesc")}
          />
        </Box>
      )}
    </Box>
  )
}

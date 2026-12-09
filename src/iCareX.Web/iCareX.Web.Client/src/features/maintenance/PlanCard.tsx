import { useEffect, useRef, useState } from "react"
import { Alert, Box, Button, Divider, Typography } from "@mui/material"
import PlanSummary from "@/components/PlanSummary"
import { api, ApiError } from "@/lib/apis/iCareXApi"
import { type Plan } from "@/lib/models/garage"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export default function PlanCard({ plan }: { plan: Plan }) {
  const { data, open, can, refetch, notify } = useGarage()
  const { t, locale, fmtKm } = usePreferences()
  const [pending, setPending] = useState(false),
    [error, setError] = useState("")
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  if (!data) return null
  const writable =
    !plan.evaluation.isArchived &&
    !data.vehicles.find((v) => v.id === plan.vehicleId)?.isArchived
  const update = writable && can("maintenance_plan.update", plan.vehicleId)
  const remove = writable && can("maintenance_plan.delete", plan.vehicleId)
  const busy = pending || needsRefresh
  const refresh = async () => {
    setPending(true)
    try {
      await refetch()
      if (alive.current) {
        setNeedsRefresh(false)
        setError("")
      }
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : "Chưa thể tải lại.")
    } finally {
      if (alive.current) setPending(false)
    }
  }
  return (
    <Box className="panel plan-card">
      <PlanSummary plan={plan} data={data} />
      <Divider sx={{ my: 2 }} />
      <Typography variant="caption" color="text.secondary">
        {t("plans.cycle")}{" "}
        {[
          plan.cycleMonths == null
            ? null
            : locale === "en"
              ? `${plan.cycleMonths} mo`
              : `${plan.cycleMonths} tháng`,
          plan.cycleKm == null ? null : fmtKm(plan.cycleKm),
        ]
          .filter(Boolean)
          .join(locale === "en" ? " or " : " hoặc ") || t("plans.notConfigured")}
      </Typography>
      {error && (
        <Alert
          severity="warning"
          sx={{ mt: 2 }}
          action={
            <Button disabled={pending} onClick={refresh}>
              Tải lại
            </Button>
          }
        >
          {error}
        </Alert>
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 2 }}>
        {update && (
          <>
            <Button
              disabled={busy}
              aria-label={`Sửa kế hoạch ${plan.title}`}
              onClick={() => open({ type: "plan", plan })}
            >
              {t("common.edit")}
            </Button>
            <Button
              disabled={
                busy || (plan.isPaused && plan.legacyNeedsConfiguration)
              }
              aria-label={`${
                plan.isPaused ? t("plans.resume") : t("plans.pause")
              } ${plan.title}`}
              onClick={async () => {
                if (!can("maintenance_plan.update", plan.vehicleId)) return
                setPending(true)
                setError("")
                let committed = false
                try {
                  await api.pausePlan(
                    plan.vehicleId,
                    plan.id,
                    !plan.isPaused,
                    plan.version,
                  )
                  committed = true
                  if (!alive.current) return
                  await refetch()
                  if (alive.current)
                    notify(
                      plan.isPaused
                        ? "Đã tiếp tục kế hoạch."
                        : "Đã tạm dừng kế hoạch.",
                    )
                } catch (e) {
                  if (alive.current) {
                    setNeedsRefresh(committed)
                    setError(
                      committed
                        ? "Máy chủ đã cập nhật. Hãy tải lại danh sách để xem trạng thái mới."
                        : e instanceof ApiError && e.status === 409
                          ? `${e.message} Tải lại và kiểm tra trước khi thao tác tiếp.`
                          : e instanceof Error
                            ? e.message
                            : "Không thể cập nhật kế hoạch.",
                    )
                  }
                } finally {
                  if (alive.current) setPending(false)
                }
              }}
            >
              {pending
                ? t("common.processing")
                : plan.isPaused
                  ? t("plans.resume")
                  : t("plans.pause")}
            </Button>
          </>
        )}
        {remove && (
          <Button
            disabled={busy || !!plan.evaluation.completionId}
            color="error"
            aria-label={`${t("common.delete")} ${plan.title}`}
            onClick={() =>
              open({
                type: "delete",
                entity: "plan",
                id: plan.id,
                title: plan.title,
                vehicleId: plan.vehicleId,
                version: plan.version,
              })
            }
          >
            {t("common.delete")}
          </Button>
        )}
      </Box>
      {remove && plan.evaluation.completionId && (
        <Typography variant="caption" color="text.secondary">
          {t("plans.cannotDeleteCompleted")}
        </Typography>
      )}
    </Box>
  )
}

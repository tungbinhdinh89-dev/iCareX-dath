import { useEffect, useRef, useState } from "react"
import { Alert, Box, Button, Divider, Typography } from "@mui/material"
import PlanSummary from "@/components/PlanSummary"
import { api, ApiError } from "@/lib/apis/iCareXApi"
import { number, type Plan } from "@/lib/models/garage"
import { useGarage } from "@/lib/state/store"

export default function PlanCard({ plan }: { plan: Plan }) {
  const { data, open, can, refetch, notify } = useGarage()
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
        Chu kỳ:{" "}
        {[
          plan.cycleMonths == null ? null : `${plan.cycleMonths} tháng`,
          plan.cycleKm == null ? null : `${number(plan.cycleKm)} km`,
        ]
          .filter(Boolean)
          .join(" hoặc ") || "Chưa cấu hình"}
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
              Sửa
            </Button>
            <Button
              disabled={
                busy || (plan.isPaused && plan.legacyNeedsConfiguration)
              }
              aria-label={`${
                plan.isPaused ? "Tiếp tục" : "Tạm dừng"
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
                ? "Đang xử lý..."
                : plan.isPaused
                  ? "Tiếp tục"
                  : "Tạm dừng"}
            </Button>
          </>
        )}
        {remove && (
          <Button
            disabled={busy || !!plan.evaluation.completionId}
            color="error"
            aria-label={`Xóa kế hoạch ${plan.title}`}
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
            Xóa
          </Button>
        )}
      </Box>
      {remove && plan.evaluation.completionId && (
        <Typography variant="caption" color="text.secondary">
          Đã ghi nhận bảo dưỡng; không thể xóa kế hoạch này.
        </Typography>
      )}
    </Box>
  )
}

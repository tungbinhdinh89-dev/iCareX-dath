import { useEffect, useRef, useState } from "react"
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { api, ApiError } from "@/lib/apis/iCareXApi"
import { odometerUnitLabel } from "@/lib/models/garage"
import { numberPreview, odometerPreview } from "@/lib/models/numberPreview"
import {
  planFormDefaults,
  planFormSchema,
  planWriteRequest,
  type PlanFormFields,
} from "@/lib/models/maintenance"
import { useGarage, type ModalState } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { PlanResponse } from "@shared/maintenance-contracts"
export default function PlanForm({
  modal,
  onPendingChange,
}: {
  modal: Extract<ModalState, { type: "plan" }>
  onPendingChange: (value: boolean) => void
}) {
  const { session, data, can, setModal, notify, refetch } = useGarage()
  const {
    t,
    locale,
    unitSystem,
    distValue,
    toStorageDist,
    distUnit,
    kmValue,
    toStorageKm,
    fmtNumber,
    localizeText,
  } = usePreferences()
  const client = useQueryClient()
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [serverPlan, setServerPlan] = useState<PlanResponse | null>(null)
  const [detailReady, setDetailReady] = useState(!modal.plan)
  const [conflict, setConflict] = useState(false)
  const [version, setVersion] = useState<number | null>(
    modal.plan?.version ?? null,
  )
  const [saved, setSaved] = useState(false)
  const [reloading, setReloading] = useState(false)
  const initialized = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const permission = modal.plan
    ? "maintenance_plan.update"
    : "maintenance_plan.create"
  const available = data?.vehicles.filter((v) => can(permission, v.id)) ?? []
  const initialId =
    modal.plan?.vehicleId ?? modal.vehicleId ?? available[0]?.id ?? ""
  const detail = useQuery({
    queryKey: [
      "maintenance-plan",
      session?.id,
      modal.plan?.vehicleId,
      modal.plan?.id,
    ],
    queryFn: ({ signal }) =>
      api.plan(modal.plan!.vehicleId, modal.plan!.id, signal),
    enabled: !!modal.plan,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const toDisplayDefaults = (plan?: PlanResponse | null) => {
    const base = planFormDefaults(
      plan ?? undefined,
      initialId,
      data?.vehicles.find((v) => v.id === (plan?.vehicleId ?? initialId))?.currentOdo ?? 0,
    )
    const vUnit = data?.vehicles.find((v) => v.id === base.vehicleId)?.odometerUnit
    return {
      ...base,
      baselineOdo: base.baselineOdo == null ? null : distValue(base.baselineOdo, vUnit),
      cycleKm: base.cycleKm == null ? null : Math.round(kmValue(base.cycleKm)),
      thresholdKm: base.thresholdKm == null ? null : Math.round(kmValue(base.thresholdKm)),
    }
  }
  const {
    register,
    control,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PlanFormFields>({
    resolver: zodResolver(planFormSchema),
    defaultValues: toDisplayDefaults(modal.plan),
  })
  useEffect(() => {
    if (detail.data && !initialized.current) {
      initialized.current = true
      reset(toDisplayDefaults(detail.data))
      setVersion(detail.data.version)
      setDetailReady(true)
    }
  }, [detail.data, reset])
  const mode = watch("mode"),
    vehicleId = watch("vehicleId")
  const busy = isSubmitting || reloading
  const loading = !!modal.plan && !detailReady
  const refreshAndClose = async () => {
    await refetch()
    if (!alive.current) return
    await client.invalidateQueries({
      queryKey: ["maintenance-plan", session?.id, vehicleId],
    })
    notify("Đã lưu kế hoạch và cập nhật trạng thái từ máy chủ.")
    setModal(null)
  }
  const reloadVersion = async () => {
    if (!modal.plan) return
    setReloading(true)
    onPendingChange(true)
    try {
      const latest = await api.plan(modal.plan.vehicleId, modal.plan.id)
      if (!alive.current) return
      setVersion(latest.version)
      setServerPlan(latest)
      setConflict(false)
      setError("")
      setNotice(
        "Đã lấy phiên bản mới. Nội dung nhập được giữ nguyên; hãy kiểm tra trước khi lưu lại.",
      )
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof ApiError
            ? e.message
            : "Không thể kết nối để tải phiên bản mới.",
        )
    } finally {
      setReloading(false)
      onPendingChange(false)
    }
  }
  return (
    <Box
      component="form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        if (!can(permission, values.vehicleId)) {
          setError("Quyền thao tác đã thay đổi.")
          return
        }
        setError("")
        setNotice("")
        setConflict(false)
        onPendingChange(true)
        try {
          const vUnit = data?.vehicles.find((v) => v.id === values.vehicleId)?.odometerUnit
          const storageValues: PlanFormFields = {
            ...values,
            baselineOdo:
              values.baselineOdo == null
                ? null
                : toStorageDist(values.baselineOdo, vUnit),
            cycleKm:
              values.cycleKm == null
                ? null
                : Math.round(toStorageKm(values.cycleKm)),
            thresholdKm:
              values.thresholdKm == null
                ? null
                : Math.round(toStorageKm(values.thresholdKm)),
          }
          await api.savePlan(
            values.vehicleId,
            modal.plan?.id,
            planWriteRequest(storageValues, version),
          )
          if (!alive.current) return
          setSaved(true)
          try {
            await refreshAndClose()
          } catch {
            if (alive.current)
              setError(
                "Máy chủ đã lưu kế hoạch nhưng chưa tải lại được danh sách. Hãy tải lại, không gửi tạo thêm lần nữa.",
              )
          }
        } catch (e) {
          if (!alive.current) return
          setError(
            e instanceof ApiError
              ? e.message
              : "Chưa xác nhận được kết quả lưu. Nội dung nhập được giữ; hãy kiểm tra danh sách trước khi gửi lại.",
          )
          setConflict(e instanceof ApiError && e.status === 409)
        } finally {
          onPendingChange(false)
        }
      })}
    >
      <DialogContent>
        {error && (
          <Alert
            severity={saved ? "warning" : conflict ? "warning" : "error"}
            sx={{ mb: 2 }}
          >
            {localizeText(error)}
          </Alert>
        )}
        {notice && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {notice}
            {serverPlan && (
              <Typography variant="body2" sx={{ mt: 1 }}>
                Máy chủ hiện lưu: {serverPlan.title} · Chu kỳ{" "}
                {[
                  serverPlan.cycleMonths == null
                    ? null
                    : `${serverPlan.cycleMonths} tháng`,
                  serverPlan.cycleKm == null
                    ? null
                    : `${serverPlan.cycleKm} km`,
                ]
                  .filter(Boolean)
                  .join(" hoặc ")}
                .
              </Typography>
            )}
          </Alert>
        )}
        {conflict && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Nội dung nhập được giữ nguyên. Kiểm tra tên kế hoạch hoặc lấy
            version mới trước khi lưu lại.
            {modal.plan && (
              <Button disabled={busy} onClick={reloadVersion}>
                Lấy phiên bản mới, giữ nội dung nhập
              </Button>
            )}
          </Alert>
        )}
        {loading &&
          (detail.isError ? (
            <Alert
              severity="error"
              action={<Button onClick={() => detail.refetch()}>Thử lại</Button>}
            >
              {detail.error.message}
            </Alert>
          ) : (
            <CircularProgress aria-label="Đang tải kế hoạch" size={24} />
          ))}
        {modal.plan?.legacyNeedsConfiguration && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Kế hoạch cũ cần cấu hình mốc rõ ràng. Lưu cấu hình không tự tiếp tục
            kế hoạch đang tạm dừng.
          </Alert>
        )}
        <Box
          component="fieldset"
          disabled={busy || saved || loading}
          sx={{ border: 0, p: 0, m: 0 }}
        >
          <Box className="form-grid">
            <Controller
              name="vehicleId"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  select
                  label={t("filter.vehicle")}
                  className="full"
                  disabled={!!modal.plan || busy || saved || loading}
                  error={!!errors.vehicleId}
                  helperText={localizeText(errors.vehicleId?.message)}
                  onChange={(e) => {
                    field.onChange(e)
                    if (mode !== "Time") {
                      const v = data?.vehicles.find((x) => x.id === e.target.value)
                      setValue(
                        "baselineOdo",
                        v ? distValue(v.currentOdo, v.odometerUnit) : null,
                      )
                    }
                  }}
                >
                  {available.map((v) => (
                    <MenuItem key={v.id} value={v.id}>
                      {v.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <TextField
              label={locale === "en" ? "Plan title" : "Tên kế hoạch"}
              className="full"
              {...register("title")}
              error={!!errors.title}
              helperText={localizeText(errors.title?.message)}
            />
            <Controller
              name="mode"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  select
                  label={locale === "en" ? "Schedule mode" : "Chế độ"}
                  disabled={busy || saved || loading}
                  onChange={(e) => {
                    const value = e.target.value as PlanFormFields["mode"]
                    field.onChange(value)
                    if (value === "Time")
                      for (const key of [
                        "baselineOdo",
                        "cycleKm",
                        "thresholdKm",
                      ] as const)
                        setValue(key, null)
                    if (value === "Distance") {
                      setValue("baselineDate", "")
                      setValue("cycleMonths", null)
                      setValue("thresholdDays", null)
                    }
                  }}
                >
                  <MenuItem value="Time">
                    {locale === "en" ? "By time" : "Theo thời gian"}
                  </MenuItem>
                  <MenuItem value="Distance">
                    {locale === "en" ? "By distance" : "Theo quãng đường"}
                  </MenuItem>
                  <MenuItem value="Either">
                    {locale === "en"
                      ? "Time or distance"
                      : "Thời gian hoặc quãng đường"}
                  </MenuItem>
                </TextField>
              )}
            />
            <Controller
              name="baselineMeaning"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  select
                  label={
                    locale === "en" ? "Baseline meaning" : "Ý nghĩa mốc ban đầu"
                  }
                  disabled={busy || saved || loading}
                >
                  <MenuItem value="TrackingStart">
                    {locale === "en" ? "Tracking start" : "Bắt đầu theo dõi"}
                  </MenuItem>
                  <MenuItem value="LastMaintenance">
                    {locale === "en"
                      ? "Last known maintenance"
                      : "Lần bảo dưỡng đã biết"}
                  </MenuItem>
                </TextField>
              )}
            />
            <Typography
              variant="caption"
              color="text.secondary"
              className="full"
            >
              {locale === "en"
                ? "The baseline does not create an expense record. Thresholds define when reminders turn Due Soon."
                : "Mốc ban đầu không tạo giao dịch chi phí. Ngưỡng là khoảng sắp đến hạn, không phải ngưỡng ODO cũ."}
            </Typography>
            {mode !== "Distance" && (
              <>
                <TextField
                  label={locale === "en" ? "Baseline date" : "Ngày mốc"}
                  type="date"
                  {...register("baselineDate")}
                  slotProps={{ inputLabel: { shrink: true } }}
                  error={!!errors.baselineDate}
                  helperText={localizeText(errors.baselineDate?.message)}
                />
                <TextField
                  label={
                    locale === "en" ? "Interval (months)" : "Chu kỳ (tháng)"
                  }
                  type="number"
                  {...register("cycleMonths", {
                    setValueAs: (x) => (x === "" ? null : Number(x)),
                  })}
                  error={!!errors.cycleMonths}
                  helperText={localizeText(errors.cycleMonths?.message)}
                />
                <TextField
                  label={
                    locale === "en"
                      ? "Remind ahead (days)"
                      : "Ngưỡng nhắc (ngày)"
                  }
                  type="number"
                  {...register("thresholdDays", {
                    setValueAs: (x) => (x === "" ? null : Number(x)),
                  })}
                  error={!!errors.thresholdDays}
                  helperText={localizeText(errors.thresholdDays?.message)}
                />
              </>
            )}
            {mode !== "Time" && (
              <>
                <TextField
                  label={`${locale === "en" ? "Baseline ODO" : "ODO mốc"} (${distUnit(data?.vehicles.find((v) => v.id === vehicleId)?.odometerUnit)})`}
                  type="number"
                  {...register("baselineOdo", {
                    setValueAs: (x) => (x === "" ? null : Number(x)),
                  })}
                  error={!!errors.baselineOdo}
                  helperText={
                    localizeText(errors.baselineOdo?.message) ??
                    (watch("baselineOdo") != null &&
                    Number.isFinite(watch("baselineOdo"))
                      ? `${fmtNumber(watch("baselineOdo")!)} ${distUnit(data?.vehicles.find((v) => v.id === vehicleId)?.odometerUnit)}`
                      : undefined)
                  }
                />
                <TextField
                  label={`${locale === "en" ? "Interval" : "Chu kỳ"} (${unitSystem === "us" ? "mi" : "km"})`}
                  type="number"
                  {...register("cycleKm", {
                    setValueAs: (x) => (x === "" ? null : Number(x)),
                  })}
                  error={!!errors.cycleKm}
                  helperText={
                    localizeText(errors.cycleKm?.message) ??
                    (watch("cycleKm") != null &&
                    Number.isFinite(watch("cycleKm"))
                      ? `${fmtNumber(watch("cycleKm")!)} ${unitSystem === "us" ? "mi" : "km"}`
                      : undefined)
                  }
                />
                <TextField
                  label={`${locale === "en" ? "Remind ahead" : "Ngưỡng nhắc"} (${unitSystem === "us" ? "mi" : "km"})`}
                  type="number"
                  {...register("thresholdKm", {
                    setValueAs: (x) => (x === "" ? null : Number(x)),
                  })}
                  error={!!errors.thresholdKm}
                  helperText={
                    localizeText(errors.thresholdKm?.message) ??
                    (watch("thresholdKm") != null &&
                    Number.isFinite(watch("thresholdKm"))
                      ? `${fmtNumber(watch("thresholdKm")!)} ${unitSystem === "us" ? "mi" : "km"}`
                      : undefined)
                  }
                />
              </>
            )}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setModal(null)}>
          {t("common.cancel")}
        </Button>
        {saved ? (
          <Button
            disabled={busy}
            onClick={async () => {
              setReloading(true)
              onPendingChange(true)
              try {
                await refreshAndClose()
              } catch {
                setError("Chưa tải lại được danh sách. Vui lòng thử lại.")
              } finally {
                setReloading(false)
                onPendingChange(false)
              }
            }}
          >
            {t("common.reload")}
          </Button>
        ) : (
          <Button
            type="submit"
            variant="contained"
            disabled={busy || loading || !available.length}
          >
            {busy
              ? t("common.saving")
              : locale === "en"
                ? "Save plan"
                : "Lưu kế hoạch"}
          </Button>
        )}
      </DialogActions>
    </Box>
  )
}

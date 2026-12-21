import { useEffect, useRef, useState } from "react"
import {
  Alert,
  Box,
  Button,
  DialogActions,
  DialogContent,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material"
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined"
import DeleteOutline from "@mui/icons-material/DeleteOutline"
import { Controller, useFieldArray, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { api } from "@/lib/apis/iCareXApi"
import { money, number, odoOf, odometerUnitLabel, today, validateOdometer } from "@/lib/models/garage"
import { moneyPreview, odometerPreview } from "@/lib/models/numberPreview"
import { recordRequestKey, type RecordCommand } from "@/lib/models/recordRequest"
import { useGarage, type ModalState } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

const itemSchema = z.object({
  planId: z.string().uuid().nullable().optional(),
  type: z.enum(["Repair", "Maintenance"]),
  title: z
    .string()
    .trim()
    .min(2, "Nhập nội dung từ 2 ký tự.")
    .max(100, "Tối đa 100 ký tự."),
  cost: z
    .number()
    .int("Tiền VNĐ phải là số nguyên.")
    .min(0, "Chi phí không được âm.")
    .max(10_000_000_000),
})
const schema = z.object({
  vehicleId: z.string().min(1, "Chọn phương tiện."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Chọn ngày hợp lệ.")
    .refine((value) => value <= today(), "Ngày không được ở tương lai."),
  odo: z
    .number()
    .min(0)
    .max(9_999_999_999.99)
    .refine(
      (x) => Math.abs(x * 100 - Math.round(x * 100)) < 0.0001,
      "ODO tối đa 2 số lẻ.",
    ),
  cost: z
    .number()
    .int("Tiền VNĐ phải là số nguyên.")
    .min(0)
    .max(10_000_000_000),
  liters: z
    .number()
    .min(0)
    .max(500)
    .refine(
      (x) => Math.abs(x * 1000 - Math.round(x * 1000)) < 0.0001,
      "Số lít tối đa 3 số lẻ.",
    ),
  note: z.string().max(500),
  items: z.array(itemSchema).min(1).max(50),
})
type Fields = z.infer<typeof schema>

export default function CostRecordForm({
  modal,
  onPendingChange,
}: {
  modal: Extract<ModalState, { type: "entry" }>
  onPendingChange: (pending: boolean) => void
}) {
  const { data, can, refetch, notify, setModal } = useGarage()
  const {
    t,
    locale,
    fmtMoney,
    fmtDistance,
    distValue,
    toStorageDist,
    distUnit,
    volValue,
    toStorageVol,
    volUnit,
    localizeText,
  } = usePreferences()
  const fuel = modal.kind === "fuel"
  const isEn = locale === "en"
  const [error, setError] = useState("")
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(
    modal.entry?.receiptUrl ?? null,
  )
  const [removeExistingReceipt, setRemoveExistingReceipt] = useState(false)
  const [receiptError, setReceiptError] = useState("")
  const receiptInputRef = useRef<HTMLInputElement>(null)
  const command = useRef<RecordCommand | null>(null)
  useEffect(() => {
    if (!receiptFile) return
    const url = URL.createObjectURL(receiptFile)
    setReceiptPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [receiptFile])
  const permission = `${fuel ? "fuel" : "maintenance"}.${
    modal.entry ? "update" : "create"
  }`
  const available =
    data?.vehicles.filter((v) => can(permission, v.id, modal.entry)) ?? []
  const initialId =
    modal.entry?.vehicleId ?? modal.vehicleId ?? available[0]?.id ?? ""
  const initialVehicle = data?.vehicles.find((v) => v.id === initialId)
  const {
    register,
    control,
    watch,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: {
      vehicleId: initialId,
      date: modal.entry?.date ?? today(),
      odo:
        modal.entry?.odo != null
          ? distValue(modal.entry.odo, initialVehicle?.odometerUnit)
          : initialVehicle && data
            ? distValue(odoOf(initialVehicle, data.entries), initialVehicle.odometerUnit)
            : 0,
      cost: modal.entry?.cost ?? 0,
      liters: modal.entry?.liters != null ? volValue(modal.entry.liters) : 0,
      note: modal.entry?.note ?? "",
      items: modal.entry?.items?.map((x) => ({
        type: x.type as "Repair" | "Maintenance",
        title: x.title,
        cost: x.cost,
        planId: x.planId ?? null,
      })) ?? [{ type: "Maintenance", title: "Bảo dưỡng", cost: 0 }],
    },
  })
  const { fields, append, remove } = useFieldArray({ control, name: "items" })
  const values = watch()
  const selectedVehicle = data?.vehicles.find(v => v.id === values.vehicleId)
  const total = fuel
    ? values.cost
    : values.items.reduce(
        (sum, x) => sum + (Number.isFinite(x.cost) ? x.cost : 0),
        0,
      )
  const submit = handleSubmit(async (values) => {
    setError("")
    if (!can(permission, values.vehicleId, modal.entry)) {
      setError("Quyền thao tác đã thay đổi.")
      return
    }
    if (total <= 0 || total > 10_000_000_000 || (fuel && values.liters <= 0)) {
      setError(
        "Tổng chi phí phải lớn hơn 0 và tối đa 10 tỷ VNĐ; lượng nhiên liệu phải lớn hơn 0.",
      )
      return
    }
    const vehicle = data?.vehicles.find(v => v.id === values.vehicleId)
    if (!vehicle || !data) return
    const storageOdo = toStorageDist(values.odo, vehicle.odometerUnit)
    const storageLiters = fuel ? toStorageVol(values.liters) : 0
    try {
      validateOdometer(vehicle, data.entries, { id: modal.entry?.id ?? "", date: values.date, odo: storageOdo }, !!modal.entry)
    } catch (e) {
      setError(e instanceof Error ? e.message : "ODO không hợp lệ.")
      return
    }
    const common = {
      date: values.date,
      odo: storageOdo,
      note: values.note,
      version: modal.entry?.version ?? null,
    }
    const body = fuel
      ? { ...common, cost: values.cost, liters: storageLiters }
      : {
          ...common,
          items: values.items.map((x) => ({
            type: x.type,
            title: x.title,
            cost: x.cost,
            planId: x.planId ?? null,
          })),
        }
    command.current = recordRequestKey(command.current, {
      vehicleId: values.vehicleId,
      id: modal.entry?.id,
      kind: modal.kind,
      body,
    })
    onPendingChange(true)
    try {
      const saved =
        "liters" in body
          ? await api.saveFuel(values.vehicleId, modal.entry?.id, {
              ...body,
              requestId: command.current.key,
            })
          : await api.saveService(values.vehicleId, modal.entry?.id, {
              ...body,
              requestId: command.current.key,
            })
      const recordKind: "fuel" | "service" = fuel ? "fuel" : "service"
      let receiptFailed = false
      try {
        if (receiptFile) {
          await api.uploadReceipt(
            values.vehicleId,
            recordKind,
            saved.id,
            receiptFile,
            saved.version,
          )
        } else if (removeExistingReceipt && modal.entry?.receiptUrl) {
          await api.deleteReceipt(
            values.vehicleId,
            recordKind,
            saved.id,
            saved.version,
          )
        }
      } catch (uploadErr) {
        receiptFailed = true
        setError(
          uploadErr instanceof Error
            ? uploadErr.message
            : isEn
              ? "Record was saved, but uploading the receipt failed. You can edit the record to retry."
              : "Đã lưu bản ghi chi phí nhưng chưa tải được ảnh hóa đơn. Bạn có thể mở sửa để thử lại.",
        )
      }
      await refetch()
      if (!receiptFailed) {
        notify("Đã lưu bản ghi và cập nhật chi phí, ODO.")
        setModal(null)
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể lưu bản ghi. Vui lòng thử lại.",
      )
    } finally {
      onPendingChange(false)
    }
  })
  return (
    <Box component="form" onSubmit={submit} noValidate>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {localizeText(error)}
          </Alert>
        )}
        <Box
          component="fieldset"
          disabled={isSubmitting}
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
                  disabled={!!modal.entry}
                  error={!!errors.vehicleId}
                  helperText={localizeText(errors.vehicleId?.message)}
                  onChange={(e) => {
                    field.onChange(e)
                    const vehicle = data?.vehicles.find(
                      (v) => v.id === e.target.value,
                    )
                    if (vehicle && data)
                      setValue("odo", distValue(odoOf(vehicle, data.entries), vehicle.odometerUnit))
                  }}
                >
                  {available.map((v) => (
                    <MenuItem value={v.id} key={v.id}>
                      {v.name} · {v.plate}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <TextField
              label={locale === "en" ? "Date" : "Ngày ghi nhận"}
              type="date"
              {...register("date")}
              slotProps={{ inputLabel: { shrink: true } }}
              error={!!errors.date}
              helperText={localizeText(errors.date?.message)}
            />
            <TextField
              label={`ODO (${distUnit(selectedVehicle?.odometerUnit)})`}
              type="number"
              {...register("odo", { valueAsNumber: true })}
              error={!!errors.odo}
              helperText={
                localizeText(errors.odo?.message) ??
                (selectedVehicle && data
                  ? `${t("dashboard.currentOdo")}: ${fmtDistance(odoOf(selectedVehicle, data.entries), selectedVehicle.odometerUnit)}`
                  : undefined)
              }
            />
            {fuel && (
              <>
                <TextField
                  label={locale === "en" ? "Cost (VND)" : "Chi phí (VNĐ)"}
                  type="number"
                  {...register("cost", { valueAsNumber: true })}
                  error={!!errors.cost}
                  helperText={localizeText(errors.cost?.message) ?? moneyPreview(values.cost)}
                />
                <TextField
                  label={
                    locale === "en"
                      ? `Fuel volume (${volUnit})`
                      : `Lượng nhiên liệu (${volUnit})`
                  }
                  type="number"
                  {...register("liters", { valueAsNumber: true })}
                  error={!!errors.liters}
                  helperText={localizeText(errors.liters?.message)}
                  slotProps={{ htmlInput: { step: "0.001" } }}
                />
              </>
            )}
            {!fuel && (
              <Box className="full">
                <Typography variant="subtitle2" sx={{ mb: 2 }}>
                  {locale === "en" ? "Service items" : "Hạng mục dịch vụ"}
                </Typography>
                {fields.map((item, index) => (
                  <Box key={item.id} sx={{ display: "grid", gap: 2, mb: 3 }}>
                    {item.planId && (
                      <Alert severity="info">
                        {locale === "en"
                          ? "Linked to a maintenance plan. Changing date or odometer recalculates the next due interval."
                          : "Hạng mục đang liên kết kế hoạch bảo dưỡng. Sửa ngày hoặc ODO sẽ tính lại kỳ; xóa hạng mục sẽ gỡ liên kết này."}
                      </Alert>
                    )}
                    <Controller
                      name={`items.${index}.type`}
                      control={control}
                      render={({ field }) => (
                        <TextField
                          {...field}
                          select
                          label={
                            locale === "en"
                              ? `Item type ${index + 1}`
                              : `Loại hạng mục ${index + 1}`
                          }
                          disabled={!!item.planId || isSubmitting}
                        >
                          <MenuItem value="Repair">
                            {locale === "en" ? "Repair" : "Sửa chữa"}
                          </MenuItem>
                          <MenuItem value="Maintenance">
                            {locale === "en" ? "Maintenance" : "Bảo dưỡng"}
                          </MenuItem>
                        </TextField>
                      )}
                    />
                    <TextField
                      label={
                        locale === "en"
                          ? `Description ${index + 1}`
                          : `Nội dung ${index + 1}`
                      }
                      {...register(`items.${index}.title`)}
                      error={!!errors.items?.[index]?.title}
                      helperText={errors.items?.[index]?.title?.message}
                    />
                    <TextField
                      label={
                        locale === "en"
                          ? `Cost ${index + 1} (VND)`
                          : `Chi phí ${index + 1} (VNĐ)`
                      }
                      type="number"
                      {...register(`items.${index}.cost`, {
                        valueAsNumber: true,
                      })}
                      error={!!errors.items?.[index]?.cost}
                      helperText={errors.items?.[index]?.cost?.message ?? moneyPreview(values.items[index]?.cost)}
                    />
                    <Button
                      color="error"
                      disabled={fields.length === 1}
                      onClick={() => remove(index)}
                    >
                      {locale === "en"
                        ? `Remove item ${index + 1}`
                        : `Xóa hạng mục ${index + 1}`}
                    </Button>
                  </Box>
                ))}
                <Button
                  disabled={fields.length >= 50}
                  onClick={() =>
                    append({ type: "Maintenance", title: "", cost: 0 })
                  }
                >
                  {locale === "en" ? "Add item" : "Thêm hạng mục"}
                </Button>
                <Typography sx={{ mt: 2 }}>
                  {t("reports.totalCost")}: {fmtMoney(total)}
                </Typography>
              </Box>
            )}
            <TextField
              label={locale === "en" ? "Notes" : "Ghi chú"}
              className="full"
              multiline
              minRows={2}
              {...register("note")}
              error={!!errors.note}
              helperText={errors.note?.message}
            />
            <Box
              className="full"
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: "var(--corner-md)",
                p: 2,
                bgcolor: "var(--bg-faint)",
              }}
            >
              <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                {isEn ? "Receipt photo (optional)" : "Hóa đơn đính kèm (tùy chọn)"}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
                {isEn
                  ? "JPEG, PNG, or WebP up to 5 MB."
                  : "Ảnh JPEG, PNG hoặc WebP, tối đa 5 MB."}
              </Typography>
              {receiptError && (
                <Alert severity="warning" sx={{ mb: 1.5 }}>
                  {receiptError}
                </Alert>
              )}
              {receiptPreview && (
                <Box sx={{ mb: 1.5 }}>
                  <Box
                    component="img"
                    src={receiptPreview}
                    alt={isEn ? "Receipt preview" : "Xem trước hóa đơn"}
                    sx={{
                      maxHeight: 160,
                      maxWidth: "100%",
                      objectFit: "contain",
                      borderRadius: "var(--corner-sm)",
                      border: 1,
                      borderColor: "divider",
                      bgcolor: "#ffffff",
                      display: "block",
                    }}
                  />
                </Box>
              )}
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button
                  component="label"
                  size="small"
                  variant="outlined"
                  startIcon={<ReceiptLongOutlined />}
                  disabled={isSubmitting}
                >
                  {receiptPreview
                    ? isEn ? "Replace receipt" : "Thay ảnh hóa đơn"
                    : isEn ? "Upload receipt" : "Chọn ảnh hóa đơn"}
                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    disabled={isSubmitting}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      setReceiptError("")
                      if (!file) return
                      if (
                        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
                        file.size === 0 ||
                        file.size > 5 * 1024 * 1024
                      ) {
                        setReceiptError(
                          isEn
                            ? "Select a JPEG, PNG, or WebP image under 5 MB."
                            : "Chọn ảnh JPEG, PNG hoặc WebP tối đa 5 MB.",
                        )
                        e.target.value = ""
                        return
                      }
                      setReceiptFile(file)
                      setRemoveExistingReceipt(false)
                    }}
                  />
                </Button>
                {receiptPreview && (
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteOutline />}
                    disabled={isSubmitting}
                    onClick={() => {
                      setReceiptFile(null)
                      setReceiptPreview(null)
                      setRemoveExistingReceipt(true)
                      if (receiptInputRef.current) receiptInputRef.current.value = ""
                    }}
                  >
                    {isEn ? "Remove receipt" : "Xóa hóa đơn"}
                  </Button>
                )}
              </Box>
            </Box>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button disabled={isSubmitting} onClick={() => setModal(null)}>
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          variant="contained"
          disabled={isSubmitting || !available.length}
        >
          {isSubmitting ? t("common.saving") : t("common.save")}
        </Button>
      </DialogActions>
    </Box>
  )
}

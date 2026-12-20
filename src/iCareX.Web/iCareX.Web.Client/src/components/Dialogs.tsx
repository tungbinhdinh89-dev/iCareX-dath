import { vehicleFormDefaults } from "@/lib/models/vehiclePresentation"
import LoginForm from "@/components/AuthForm"
import CostRecordForm from "@/components/CostRecordForm"
import PlanForm from "@/components/PlanForm"
import { moneyPreview, odometerPreview } from "@/lib/models/numberPreview"
export { default as LoginForm } from "@/components/AuthForm"
import { useEffect, useState } from "react"
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material"
import CloseRounded from "@mui/icons-material/CloseRounded"
import ShieldOutlined from "@mui/icons-material/ShieldOutlined"
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline"
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined"
import SpeedOutlined from "@mui/icons-material/SpeedOutlined"
import EventNoteOutlined from "@mui/icons-material/EventNoteOutlined"
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded"
import DeleteOutline from "@mui/icons-material/DeleteOutline"
import { useForm, Controller } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  dateLabel,
  number,
  odoOf,
  odometerUnitLabel,
  today,
  validateEntry,
  type Entry,
  type Vehicle,
} from "@/lib/models/garage"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage, type ModalState } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
const entrySchema = z.object({
  vehicleId: z.string().min(1, "Vui lòng chọn xe."),
  title: z
    .string()
    .trim()
    .min(2, "Nhập ít nhất 2 ký tự.")
    .max(100, "Tối đa 100 ký tự."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.")
    .refine((value) => {
      const date = new Date(`${value}T12:00:00Z`)
      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      )
    }, "Ngày không hợp lệ."),
  odo: z
    .number({ error: "Nhập số ODO." })
    .min(0, "ODO không được âm.")
    .max(9999999, "ODO quá lớn."),
  cost: z
    .number({ error: "Nhập chi phí." })
    .min(0, "Chi phí không được âm.")
    .max(10000000000, "Chi phí quá lớn."),
  liters: z
    .number({ error: "Nhập số lít." })
    .min(0, "Số lít không được âm.")
    .max(500, "Tối đa 500 lít."),
  note: z.string().max(500, "Tối đa 500 ký tự."),
})
type EntryFields = z.infer<typeof entrySchema>
function FormSection({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <Box className="full dialog-form-section">
      <Typography variant="subtitle2">{title}</Typography>
      <Typography variant="body2" color="text.secondary">
        {description}
      </Typography>
    </Box>
  )
}
function EntryForm({
  modal,
}: {
  modal: Extract<ModalState, { type: "entry" }>
}) {
  const { data, save, pending, setModal, refetch, notify, canManageOdo, canCreateOdo } =
    useGarage()
  const { distValue, toStorageDist, distUnit, fmtDistance, t, locale, localizeText } = usePreferences()
  const canWriteOdo = (vehicleId: string) => modal.entry ? canManageOdo(vehicleId) : canCreateOdo(vehicleId)
  const [error, setError] = useState("")
  const initialVehicle =
    modal.entry?.vehicleId ??
    modal.vehicleId ??
    data?.vehicles.find((vehicle) => canWriteOdo(vehicle.id))?.id ??
    ""
  const vehicle = data?.vehicles.find((v) => v.id === initialVehicle)
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
    setValue,
  } = useForm<EntryFields>({
    resolver: zodResolver(entrySchema),
    defaultValues: {
      vehicleId: initialVehicle,
      title:
        modal.entry?.title ??
        modal.plan?.title ??
        (modal.kind === "fuel"
          ? locale === "en" ? "Fuel Fill-up" : "Đổ xăng RON 95"
          : modal.kind === "odo"
            ? locale === "en" ? "Odometer Update" : "Cập nhật ODO"
            : ""),
      date: modal.entry?.date ?? today(),
      odo:
        modal.entry?.odo != null
          ? distValue(modal.entry.odo, vehicle?.odometerUnit)
          : vehicle && data
            ? distValue(odoOf(vehicle, data.entries), vehicle.odometerUnit)
            : 0,
      cost: modal.entry?.cost ?? 0,
      liters: modal.entry?.liters ?? 0,
      note: modal.entry?.note ?? "",
    },
  })
  if (!data) return null
  const selectedVehicle = data.vehicles.find(v => v.id === watch("vehicleId"))
  const submit = handleSubmit(async (values) => {
    setError("")
    if (modal.kind !== "odo" || !canWriteOdo(values.vehicleId)) {
      setError("Bạn không có quyền ghi ODO cho phương tiện này.")
      return
    }
    const targetVehicle = data.vehicles.find((v) => v.id === values.vehicleId)
    const storageOdo = toStorageDist(values.odo, targetVehicle?.odometerUnit)
    const entry: Entry = {
      ...values,
      odo: storageOdo,
      date: values.date,
      kind: modal.kind,
      id: modal.entry?.id ?? crypto.randomUUID(),
      planId: modal.entry?.planId ?? modal.plan?.id,
      cost: 0,
      liters: 0,
    }
    try {
      validateEntry(data, entry)
    } catch (e) {
      setError((e as Error).message)
      return
    }
    if (modal.kind === "odo") {
      try {
        if (modal.entry) {
          await api.updateOdometerReading(entry.vehicleId, entry.id, {
            date: entry.date,
            odo: entry.odo,
            note: entry.note,
            version: modal.entry.version ?? 0,
          })
        } else {
          await api.createOdometerReading(entry.vehicleId, {
            date: entry.date,
            odo: entry.odo,
            note: entry.note,
          })
        }
        await refetch()
        notify(modal.entry ? "Đã cập nhật ODO." : "Đã thêm bản ghi ODO.")
        setModal(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không thể lưu ODO.")
        notify(e instanceof Error ? e.message : "Không thể lưu ODO.", "error")
      }
      return
    }
    const ok = await save(
      (d) => {
        validateEntry(d, entry)
        const index = d.entries.findIndex((e) => e.id === entry.id)
        if (index >= 0) d.entries[index] = entry
        else d.entries.push(entry)
      },
      modal.plan
        ? "Đã ghi nhận dịch vụ và tính lại kỳ bảo dưỡng tiếp theo."
        : modal.entry
          ? "Đã cập nhật lịch sử và tính lại dữ liệu liên quan."
          : "Đã thêm bản ghi thành công.",
    )
    if (ok) setModal(null)
  })
  return (
    <Box component="form" id="entry-form" onSubmit={submit} noValidate>
      <DialogContent>
        {modal.plan && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Hoàn tất qua bản ghi dịch vụ có chi phí. Chi phí chỉ được tính một
            lần trong lịch sử.
          </Alert>
        )}
        {!data.vehicles.length && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Bạn cần thêm phương tiện trước khi ghi nhận.
          </Alert>
        )}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {localizeText(error)}
          </Alert>
        )}
        <Box className="form-grid">
          <FormSection
            title={locale === "en" ? "Reading details" : "Thông tin ghi nhận"}
            description={
              locale === "en"
                ? "Select the vehicle and enter the odometer reading."
                : "Chọn phương tiện và ghi lại số ODO tại thời điểm thực hiện."
            }
          />
          <Controller
            name="vehicleId"
            control={control}
            render={({ field }) => (
              <TextField
                {...field}
                select
                label={`${t("filter.vehicle")} *`}
                disabled={!!modal.entry || !!modal.plan}
                error={!!errors.vehicleId}
                helperText={errors.vehicleId?.message}
                className="full"
                onChange={(e) => {
                  field.onChange(e)
                  const v = data.vehicles.find((v) => v.id === e.target.value)
                  if (v) setValue("odo", distValue(odoOf(v, data.entries), v.odometerUnit))
                }}
              >
                {data.vehicles
                  .filter((v) => canWriteOdo(v.id))
                  .map((v) => (
                    <MenuItem value={v.id} key={v.id}>
                      {v.name} · {v.plate}
                    </MenuItem>
                  ))}
              </TextField>
            )}
          />
          <TextField
            className="full"
            label={locale === "en" ? "Title *" : "Nội dung *"}
            {...register("title")}
            error={!!errors.title}
            helperText={errors.title?.message}
          />
          <TextField
            label={locale === "en" ? "Date *" : "Ngày ghi nhận *"}
            type="date"
            slotProps={{ inputLabel: { shrink: true } }}
            {...register("date")}
            error={!!errors.date}
            helperText={errors.date?.message}
          />
          <TextField
            label={locale === "en" ? "Odometer *" : "Số ODO *"}
            type="number"
            {...register("odo", { valueAsNumber: true })}
            error={!!errors.odo}
            helperText={
              errors.odo?.message ?? (selectedVehicle ? `${t("dashboard.currentOdo")}: ${fmtDistance(odoOf(selectedVehicle, data.entries), selectedVehicle.odometerUnit)}.` : t("filter.vehicle"))
            }
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">{distUnit(selectedVehicle?.odometerUnit)}</InputAdornment>
                ),
              },
            }}
          />
          {modal.kind !== "odo" && (
            <TextField
              label="Tổng chi phí *"
              type="number"
              {...register("cost", { valueAsNumber: true })}
              error={!!errors.cost}
              helperText={errors.cost?.message}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">VNĐ</InputAdornment>
                  ),
                },
              }}
            />
          )}
          {modal.kind === "fuel" && (
            <TextField
              label="Lượng nhiên liệu *"
              type="number"
              {...register("liters", { valueAsNumber: true })}
              error={!!errors.liters}
              helperText={errors.liters?.message}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">lít</InputAdornment>
                  ),
                },
                htmlInput: { step: ".01" },
              }}
            />
          )}
          <TextField
            className="full"
            label={
              locale === "en"
                ? "Location / notes"
                : modal.kind === "service"
                  ? "Garage / ghi chú"
                  : "Địa điểm / ghi chú"
            }
            multiline
            minRows={2}
            {...register("note")}
            error={!!errors.note}
            helperText={errors.note?.message}
          />
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button
          color="inherit"
          onClick={() => setModal(null)}
          disabled={pending || isSubmitting}
        >
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          variant="contained"
          disabled={pending || isSubmitting || !data.vehicles.length}
          startIcon={
            pending || isSubmitting ? (
              <CircularProgress size={16} color="inherit" />
            ) : undefined
          }
        >
          {pending || isSubmitting
            ? t("common.saving")
            : t("common.save")}
        </Button>
      </DialogActions>
    </Box>
  )
}
const optionalDecimal = (max: number, positive = false) => z.number().finite().min(positive ? 0.01 : 0).max(max)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.0001, "Tối đa 2 chữ số thập phân.").nullable()
const vehicleSchema = z.object({
  name: z.string().trim().max(150, "Tối đa 150 ký tự."),
  plate: z.string().trim().max(30, "Tối đa 30 ký tự."),
  vehicleTypeId: z.string().min(1, "Chọn loại phương tiện."),
  vehicleBrandId: z.string().min(1, "Chọn hãng xe."),
  vehicleModelId: z.string().min(1, "Chọn dòng xe."),
  year: z.number().int().min(1).max(new Date().getFullYear() + 1).nullable(),
  baseOdo: z.number().min(0).max(9999999999.99).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.0001, "Tối đa 2 chữ số thập phân."),
  fuelType: z.string().min(1, "Chọn loại nhiên liệu."),
  odometerUnit: z.enum(["Kilometres", "Miles", "Hours"]),
  fuelCapacity: optionalDecimal(99999999.99, true),
  purchaseDate: z.string().refine((value) => value === "" || (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value), "Ngày mua không hợp lệ."),
  purchasePrice: optionalDecimal(9999999999999999.99), salePrice: optionalDecimal(9999999999999999.99),
  vin: z.string().trim().max(50), registrationId: z.string().trim().max(100),
  notes: z.string().max(2000), imageUrl: z.string().trim().max(2048),
})
type VehicleFields = z.infer<typeof vehicleSchema>
function VehicleForm({ vehicle }: { vehicle?: Vehicle }) {
  const { data, notify, refetch, setModal, can } = useGarage()
  const { t, locale, unitSystem, vehicleTypeLabel, localizeText } = usePreferences()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [types, setTypes] = useState<{ id: string; name: string }[]>([])
  const [brands, setBrands] = useState<{
    id: string
    vehicleType: string
    name: string
  }[]>([])
  const [models, setModels] = useState<{
    id: string
    vehicleBrandId: string
    name: string
  }[]>([])
  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<VehicleFields>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      ...vehicleFormDefaults(vehicle),
      odometerUnit:
        vehicle?.odometerUnit
          ? (vehicle.odometerUnit as "Kilometres" | "Miles" | "Hours")
          : unitSystem === "us"
            ? "Miles"
            : "Kilometres",
    },
  })
  const selectedTypeId = watch("vehicleTypeId")
  const selectedBrandId = watch("vehicleBrandId")
  useEffect(() => {
    api
      .vehicleTypes()
      .then(setTypes)
      .catch((e) =>
        notify(
          e instanceof Error ? e.message : "Không thể tải loại xe.",
          "error",
        ),
      )
  }, [notify])
  useEffect(() => {
    if (!selectedTypeId) return
    api
      .vehicleBrands(selectedTypeId)
      .then((items) => {
        if (vehicle && selectedTypeId === vehicle.vehicleTypeId && !items.some((x) => x.id === vehicle.vehicleBrandId))
          items = [...items, { id: vehicle.vehicleBrandId, vehicleType: vehicle.vehicleTypeId, name: `${vehicle.vehicleBrandName} (ngừng sử dụng)`, isActive: false, version: 0 }]
        setBrands(items)
        if (!items.some((item) => item.id === selectedBrandId)) {
          setValue("vehicleBrandId", "")
          setValue("vehicleModelId", "")
        }
      })
      .catch((e) =>
        notify(
          e instanceof Error ? e.message : "Không thể tải hãng xe.",
          "error",
        ),
      )
  }, [selectedTypeId, notify])
  useEffect(() => {
    if (!selectedBrandId) return
    api
      .vehicleModels(selectedBrandId)
      .then((items) => {
        if (vehicle && selectedBrandId === vehicle.vehicleBrandId && !items.some((x) => x.id === vehicle.vehicleModelId))
          items = [...items, { id: vehicle.vehicleModelId, vehicleBrandId: vehicle.vehicleBrandId, name: `${vehicle.vehicleModelName} (ngừng sử dụng)`, isActive: false, version: 0 }]
        setModels(items)
        if (!items.some((item) => item.id === watch("vehicleModelId")))
          setValue("vehicleModelId", "")
      })
      .catch((e) =>
        notify(
          e instanceof Error ? e.message : "Không thể tải dòng xe.",
          "error",
        ),
      )
  }, [selectedBrandId, notify])
  const submit = handleSubmit(async (values) => {
    setError("")
    if (vehicle && !can("vehicle.update", vehicle.id)) {
      setError("Bạn không còn quyền sửa thông tin phương tiện này.")
      return
    }
    if (
      vehicle &&
      data?.entries.some(
        (e) => e.vehicleId === vehicle.id && e.odo < values.baseOdo,
      )
    ) {
      setError("ODO ban đầu không thể lớn hơn ODO đã có trong lịch sử.")
      return
    }
    setPending(true)
    try {
      if (vehicle) {
        await api.updateVehicle(vehicle.id, {
          ...values,
          version: vehicle.version,
          image: values.imageUrl,
        })
      } else {
        await api.createVehicle({
          ...values,
          image: values.imageUrl,
        })
      }
      await refetch()
      notify(vehicle ? "Đã cập nhật thông tin xe." : "Đã thêm phương tiện mới.")
      setModal(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu phương tiện.")
      notify(
        e instanceof Error ? e.message : "Không thể lưu phương tiện.",
        "error",
      )
    } finally {
      setPending(false)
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
        <Box className="form-grid">
          <FormSection
            title={locale === "en" ? "Vehicle identity" : "Nhận diện phương tiện"}
            description={
              locale === "en"
                ? "Enter a recognizable name and choose the type, brand, and model."
                : "Đặt tên dễ nhớ và chọn đúng loại, hãng, dòng xe của bạn."
            }
          />
          <TextField
            label={locale === "en" ? "Vehicle name (optional)" : "Tên phương tiện (tùy chọn)"}
            placeholder="Toyota Vios"
            className="full"
            {...register("name")}
            error={!!errors.name}
            helperText={errors.name?.message}
          />
          <Controller
            name="vehicleTypeId"
            control={control}
            render={({ field }) => (
              <TextField
                {...field}
                select
                label={locale === "en" ? "Vehicle type *" : "Loại phương tiện *"}
                error={!!errors.vehicleTypeId}
                helperText={errors.vehicleTypeId?.message}
              >
                {types.map((item) => (
                  <MenuItem key={item.id} value={item.id}>
                    {vehicleTypeLabel(item.name)}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <Controller
            name="vehicleBrandId"
            control={control}
            render={({ field }) => (
              <TextField
                {...field}
                select
                label={locale === "en" ? "Brand *" : "Hãng xe *"}
                error={!!errors.vehicleBrandId}
                helperText={errors.vehicleBrandId?.message}
                disabled={!selectedTypeId}
              >
                {brands.map((item) => (
                  <MenuItem key={item.id} value={item.id}>
                    {item.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <Controller
            name="vehicleModelId"
            control={control}
            render={({ field }) => (
              <TextField
                {...field}
                select
                label={locale === "en" ? "Model *" : "Dòng xe *"}
                error={!!errors.vehicleModelId}
                helperText={errors.vehicleModelId?.message}
                disabled={!selectedBrandId}
              >
                {models.map((item) => (
                  <MenuItem key={item.id} value={item.id}>
                    {item.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <TextField
            label={locale === "en" ? "License plate (optional)" : "Biển số (tùy chọn)"}
            placeholder="51G-12345"
            {...register("plate")}
            error={!!errors.plate}
            helperText={errors.plate?.message ?? (locale === "en" ? "e.g. 51G-12345" : "Ví dụ: 51G-12345")}
          />
          <TextField
            label={locale === "en" ? "Model year (optional)" : "Năm sản xuất (tùy chọn)"}
            type="number"
            {...register("year", { setValueAs: (v) => v === "" ? null : Number(v) })}
            error={!!errors.year}
            helperText={errors.year?.message}
          />
          <TextField
            label={locale === "en" ? "Initial odometer *" : "ODO ban đầu *"}
            type="number"
            {...register("baseOdo", { valueAsNumber: true })}
            error={!!errors.baseOdo}
            helperText={
              errors.baseOdo?.message ?? odometerPreview(watch("baseOdo"), watch("odometerUnit")) ?? (locale === "en" ? "Starting odometer reading" : "ODO lúc bắt đầu theo dõi xe")
            }
          />
          <Controller name="fuelType" control={control} render={({ field }) => (
            <TextField {...field} select label={locale === "en" ? "Fuel type *" : "Loại nhiên liệu *"} error={!!errors.fuelType} helperText={errors.fuelType?.message}>
              {(["Gasoline", "Diesel", "Electric", "Hybrid", "PlugInHybrid", "Ethanol", "Biodiesel", "LPG", "CNG", "Hydrogen", "Other"] as const).map((value) => (
                <MenuItem key={value} value={value}>{t(`fuel.${value}`)}</MenuItem>
              ))}
            </TextField>
          )} />
          <Controller name="odometerUnit" control={control} render={({ field }) => (
            <TextField {...field} select label={locale === "en" ? "Odometer unit *" : "Đơn vị ODO *"}>
              <MenuItem value="Kilometres">{locale === "en" ? "Kilometers (km)" : "Kilômét (km)"}</MenuItem>
              <MenuItem value="Miles">{locale === "en" ? "Miles (mi)" : "Dặm (mi)"}</MenuItem>
              <MenuItem value="Hours">{locale === "en" ? "Operating hours (hrs)" : "Giờ vận hành"}</MenuItem>
            </TextField>
          )} />
          {([
            ['fuelCapacity', locale === "en" ? 'Fuel capacity (US gal)' : 'Dung tích nhiên liệu (US gallon)'],
            ['purchasePrice', locale === "en" ? 'Purchase price (VND)' : 'Giá mua (VNĐ)'],
          ] as const).map(([key, label]) => (
            <TextField key={key} label={label} type="number" {...register(key, { setValueAs: (v) => v === "" ? null : Number(v) })} error={!!errors[key]} helperText={errors[key]?.message ?? (key === "fuelCapacity" ? undefined : moneyPreview(watch(key)))} />
          ))}
          <TextField label={locale === "en" ? "Purchase date (optional)" : "Ngày mua (tùy chọn)"} type="date" slotProps={{ inputLabel: { shrink: true } }} {...register("purchaseDate")} error={!!errors.purchaseDate} helperText={errors.purchaseDate?.message} />
          <TextField label={locale === "en" ? "VIN (optional)" : "VIN (tùy chọn)"} {...register("vin")} error={!!errors.vin} helperText={errors.vin?.message} />
          <TextField label={locale === "en" ? "Registration ID (optional)" : "Số đăng ký (tùy chọn)"} {...register("registrationId")} error={!!errors.registrationId} helperText={errors.registrationId?.message} />
          <TextField label={locale === "en" ? "Image URL (optional)" : "Đường dẫn ảnh (tùy chọn)"} className="full" {...register("imageUrl")} error={!!errors.imageUrl} helperText={errors.imageUrl?.message} />
          <TextField label={locale === "en" ? "Notes (optional)" : "Ghi chú (tùy chọn)"} multiline minRows={2} className="full" {...register("notes")} error={!!errors.notes} helperText={errors.notes?.message} />
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button color="inherit" onClick={() => setModal(null)}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="contained" disabled={pending}>
          {pending ? t("common.saving") : locale === "en" ? "Save vehicle" : "Lưu phương tiện"}
        </Button>
      </DialogActions>
    </Box>
  )
}
export default function Dialogs() {
  const { modal, setModal, data, pending: serverPending, notify, refetch, can } = useGarage()
  const { t, locale, fmtDate, fmtNumber } = usePreferences()
  const [localPending, setLocalPending] = useState(false)
  const [deleteError, setDeleteError] = useState("")
  const [deleteCommitted, setDeleteCommitted] = useState(false)
  useEffect(() => { setDeleteError(""); setDeleteCommitted(false) }, [modal])
  const pending = serverPending || localPending
  if (!modal) return null
  const isEn = locale === "en"
  const title =
    modal.type === "login"
      ? isEn ? "Sign in to iCareX" : "Đăng nhập iCareX"
      : modal.type === "entry"
        ? isEn
          ? `${modal.entry ? "Edit" : "Add"} ${
              modal.kind === "fuel"
                ? "fuel record"
                : modal.kind === "service"
                  ? "service record"
                  : "odometer reading"
            }`
          : `${modal.entry ? "Chỉnh sửa" : "Thêm"} ${
              modal.kind === "fuel"
                ? "lần đổ nhiên liệu"
                : modal.kind === "service"
                  ? "dịch vụ bảo dưỡng"
                  : "bản ghi ODO"
            }`
        : modal.type === "vehicle"
          ? isEn
            ? `${modal.vehicle ? "Edit" : "Add"} vehicle`
            : `${modal.vehicle ? "Chỉnh sửa" : "Thêm"} phương tiện`
          : modal.type === "plan"
            ? isEn
              ? `${modal.plan ? "Edit" : "Create"} maintenance plan`
              : `${modal.plan ? "Chỉnh sửa" : "Tạo"} kế hoạch bảo dưỡng`
            : modal.type === "help"
              ? isEn ? "User Guide" : "Hướng dẫn sử dụng"
              : modal.entity === "vehicle"
                ? isEn ? "Archive vehicle" : "Lưu trữ phương tiện"
                : isEn ? "Delete record" : "Xóa bản ghi"
  const description =
    modal.type === "login"
      ? isEn ? "Sign in or create a new account." : "Đăng nhập hoặc tạo tài khoản mới."
      : modal.type === "vehicle"
        ? isEn ? "Enter basic details and initial odometer." : "Nhập thông tin cơ bản và ODO ban đầu của xe."
        : modal.type === "entry"
          ? isEn ? "Log details to update history and expenses." : "Ghi lại thông tin để cập nhật lịch sử và chi phí."
          : modal.type === "plan"
            ? isEn ? "Set time or distance intervals for reminders." : "Đặt chu kỳ theo thời gian hoặc quãng đường để nhận nhắc lịch."
            : modal.type === "help"
              ? isEn ? "Basic steps to get started with iCareX." : "Các bước cơ bản để bắt đầu sử dụng iCareX."
              : isEn ? "Review details before confirming." : "Kiểm tra thông tin trước khi xác nhận."
  const icon =
    modal.type === "login" ? (
      <ShieldOutlined />
    ) : modal.type === "vehicle" ? (
      <DirectionsCarOutlined />
    ) : modal.type === "entry" ? (
      <SpeedOutlined />
    ) : modal.type === "plan" ? (
      <EventNoteOutlined />
    ) : modal.type === "help" ? (
      <HelpOutlineRounded />
    ) : (
      <DeleteOutline />
    )
  return (
    <Dialog
      className={`icarex-dialog dialog-${modal.type}`}
      open
      onClose={() => !pending && setModal(null)}
      fullWidth
      maxWidth={modal.type === "delete" ? "xs" : "sm"}
      aria-labelledby="dialog-title"
      aria-describedby="dialog-description"
    >
      <DialogTitle className="dialog-header" component="div">
        <Box
          className={`icon-box dialog-heading-icon ${
            modal.type === "delete" ? "red" : ""
          }`}
        >
          {icon}
        </Box>
        <Box>
          <Typography id="dialog-title" component="h2" variant="h6">
            {title}
          </Typography>
          <Typography
            id="dialog-description"
            variant="body2"
            color="text.secondary"
          >
            {description}
          </Typography>
        </Box>
        <IconButton
          aria-label="Đóng hộp thoại"
          disabled={pending}
          onClick={() => setModal(null)}
          className="dialog-close"
          sx={{
            position: "absolute",
            right: "var(--space-lg)",
            top: "var(--space-lg)",
          }}
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      {modal.type === "login" && <LoginForm />}
      {modal.type === "entry" && (modal.kind === "odo" ? <EntryForm modal={modal} /> : <CostRecordForm modal={modal} onPendingChange={setLocalPending} />)}
      {modal.type === "vehicle" && <VehicleForm vehicle={modal.vehicle} />}
      {modal.type === "plan" && <PlanForm key={modal.plan?.id ?? "create-plan"} modal={modal} onPendingChange={setLocalPending} />}
      {modal.type === "delete" && (
        <>
          <DialogContent>
            <Typography variant="body2">
              {modal.entity === "vehicle"
                ? isEn ? "Archive" : "Bạn muốn lưu trữ"
                : isEn ? "Are you sure you want to delete" : "Bạn có chắc muốn xóa"}{" "}
              “{modal.title}”?
            </Typography>
            <Alert severity="warning" sx={{ mt: 2 }}>
              {modal.entity === "vehicle"
                ? isEn
                  ? "The vehicle will be archived. Logged history is preserved."
                  : "Phương tiện sẽ được lưu trữ. Lịch sử đã ghi nhận được giữ lại."
                : modal.entity === "entry"
                  ? isEn
                    ? "This record will be deleted. Related odometer and totals will be updated."
                    : "Bản ghi sẽ bị xóa. ODO nguồn và tổng chi phí liên quan được cập nhật cùng lúc."
                  : isEn
                    ? "Only plans with no linked maintenance completions can be deleted."
                    : "Chỉ xóa kế hoạch chưa có lịch sử hoàn thành liên kết. Máy chủ sẽ kiểm tra lại trước khi xóa."}
            </Alert>
            {deleteError && <Alert severity="error" sx={{ mt: 2 }}>{deleteError}</Alert>}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3 }}>
            <Button color="inherit" disabled={pending} onClick={() => setModal(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="contained"
              color="error"
              disabled={pending || deleteCommitted}
              onClick={async () => {
                if (modal.entity === "plan") {
                  const plan = data?.plans.find(p => p.id === modal.id)
                  if (!plan || !can("maintenance_plan.delete", plan.vehicleId) || modal.version == null) {
                    setDeleteError("Quyền hoặc phiên bản kế hoạch đã thay đổi. Đóng hộp thoại và tải lại danh sách.")
                    return
                  }
                  setLocalPending(true); setDeleteError(""); let committed = false
                  try {
                    await api.deletePlan(plan.vehicleId, plan.id, modal.version); committed = true; setDeleteCommitted(true)
                    await refetch(); notify("Đã xóa kế hoạch."); setModal(null)
                  } catch (e) { setDeleteError(committed ? "Máy chủ đã xóa kế hoạch; hãy tải lại danh sách để cập nhật." : `${e instanceof Error ? e.message : "Không thể xóa kế hoạch."} Đóng hộp thoại và tải lại để kiểm tra.`) }
                  finally { setLocalPending(false) }
                  return
                }
                if (modal.entity === "vehicle") {
                  try {
                    await api.archiveVehicle(
                      modal.id,
                      data?.vehicles.find((v) => v.id === modal.id)?.version ??
                        0,
                    )
                    await refetch()
                    notify("Đã lưu trữ phương tiện.", "success")
                    setModal(null)
                  } catch (e) {
                    notify(
                      e instanceof Error
                        ? e.message
                        : "Không thể lưu trữ phương tiện.",
                      "error",
                    )
                  }
                  return
                }
                const entry =
                  modal.entity === "entry"
                    ? data?.entries.find((item) => item.id === modal.id)
                    : undefined
                if (entry && entry.kind !== "odo") {
                  if (!can(`${entry.kind === "fuel" ? "fuel" : "maintenance"}.delete`, entry.vehicleId, entry)) {
                    notify("Quyền thao tác đã thay đổi.", "error")
                    return
                  }
                  setLocalPending(true)
                  try {
                    await api.deleteCostRecord(entry)
                    await refetch()
                    notify("Đã xóa bản ghi và cập nhật chi phí, ODO.")
                    setModal(null)
                  } catch (e) { notify(e instanceof Error ? e.message : "Không thể xóa bản ghi.", "error") }
                  finally { setLocalPending(false) }
                  return
                }
                if (entry?.kind === "odo") {
                  try {
                    await api.deleteOdometerReading(
                      entry.vehicleId,
                      entry.id,
                      entry.version ?? 0,
                    )
                    await refetch()
                    notify("Đã xóa bản ghi ODO.")
                    setModal(null)
                  } catch (e) {
                    notify(
                      e instanceof Error
                        ? e.message
                        : "Không thể xóa bản ghi ODO.",
                      "error",
                    )
                  }
                  return
                }
                notify("Bản ghi đã thay đổi hoặc không còn tồn tại. Vui lòng tải lại.", "error")
              }}
            >
              {pending
                ? t("common.processing")
                : modal.entity === "vehicle"
                  ? isEn ? "Archive vehicle" : "Lưu trữ xe"
                  : isEn ? "Confirm delete" : "Xác nhận xóa"}
            </Button>
            {modal.entity === "plan" && deleteError && <Button disabled={pending} onClick={async () => {
              setLocalPending(true)
              try { await refetch(); setModal(null) } catch { setDeleteError("Chưa tải lại được danh sách. Vui lòng thử lại.") }
              finally { setLocalPending(false) }
            }}>Tải lại danh sách</Button>}
          </DialogActions>
        </>
      )}
      {modal.type === "help" && (
        <>
          <DialogContent>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {isEn
                ? "Get started managing your vehicles in 3 simple steps:"
                : "Bắt đầu quản lý phương tiện với 3 bước cơ bản:"}
            </Typography>
            {(isEn
              ? [
                  ["01", "Add a vehicle", "Enter plate and initial odometer."],
                  ["02", "Log ODO & expenses", "Record mileage, fuel fill-ups, and services."],
                  ["03", "Set maintenance plans", "Create time/distance plans and track due dates."],
                ]
              : [
                  ["01", "Thêm phương tiện", "Khai báo biển số và ODO ban đầu của xe."],
                  ["02", "Ghi ODO và chi phí", "Cập nhật ODO, các lần đổ nhiên liệu và dịch vụ."],
                  ["03", "Lập kế hoạch bảo dưỡng", "Tạo kế hoạch theo ngày và km; ghi dịch vụ để hoàn tất."],
                ]
            ).map(([n, titleStep, subStep]) => (
              <Box
                key={n}
                className="help-step"
                sx={{
                  display: "flex",
                  gap: "var(--space-xl)",
                  mb: "var(--space-xl)",
                  p: "var(--space-lg)",
                  bgcolor: "var(--bg-faint)",
                  borderRadius: "var(--corner-md)",
                }}
              >
                <Box
                  className="icon-box"
                  sx={{ bgcolor: "var(--surface-bg)", fontWeight: 600 }}
                >
                  {n}
                </Box>
                <Box>
                  <Typography variant="subtitle2">{titleStep}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {subStep}
                  </Typography>
                </Box>
              </Box>
            ))}
            {data && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mt: 2 }}
              >
                {isEn
                  ? `Tracking ${fmtNumber(data.vehicles.length, 0)} vehicles · Date: ${fmtDate(today())}.`
                  : `Bạn đang theo dõi ${fmtNumber(data.vehicles.length, 0)} phương tiện. Ngày: ${fmtDate(today())}.`}
              </Typography>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3 }}>
            <Button
              variant="contained"
              startIcon={<CheckCircleOutline />}
              onClick={() => setModal(null)}
            >
              {t("common.understood")}
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  )
}

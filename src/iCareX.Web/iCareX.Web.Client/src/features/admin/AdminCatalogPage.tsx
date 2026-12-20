import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import AddRounded from "@mui/icons-material/AddRounded"
import CategoryOutlined from "@mui/icons-material/CategoryOutlined"
import CloseRounded from "@mui/icons-material/CloseRounded"
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined"
import EditOutlined from "@mui/icons-material/EditOutlined"
import SearchRounded from "@mui/icons-material/SearchRounded"
import {
  api,
  type VehicleBrandOption,
  type VehicleModelOption,
} from "@/lib/apis/iCareXApi"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

const catalogItemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tên danh mục cần từ 1 đến 150 ký tự.")
    .max(150, "Tên danh mục cần từ 1 đến 150 ký tự."),
  isActive: z.boolean(),
})

type CatalogItemFormValues = z.infer<typeof catalogItemSchema>

type DialogState =
  | { kind: "brand"; item?: VehicleBrandOption }
  | { kind: "model"; item?: VehicleModelOption }
  | null

function CatalogItemDialog({
  state,
  vehicleType,
  vehicleTypeDisplay,
  selectedBrand,
  onClose,
  onSuccess,
}: {
  state: DialogState
  vehicleType: string
  vehicleTypeDisplay: string
  selectedBrand: VehicleBrandOption | null
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const { locale, t, localizeText } = usePreferences()
  const isEn = locale === "en"
  const [serverError, setServerError] = useState("")
  const isEdit = !!state?.item

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CatalogItemFormValues>({
    resolver: zodResolver(catalogItemSchema),
    defaultValues: {
      name: state?.item?.name ?? "",
      isActive: state?.item?.isActive ?? true,
    },
  })

  useEffect(() => {
    if (!state) return
    setServerError("")
    reset({
      name: state.item?.name ?? "",
      isActive: state.item?.isActive ?? true,
    })
  }, [state, reset])

  const mutation = useMutation({
    mutationFn: async (values: CatalogItemFormValues) => {
      if (!state) return
      if (state.kind === "brand") {
        if (state.item) {
          await api.updateVehicleBrand(state.item.id, {
            vehicleType: state.item.vehicleType,
            name: values.name,
            isActive: values.isActive,
            version: state.item.version,
          })
          return isEn ? "Brand updated." : "Đã cập nhật hãng xe."
        }
        await api.createVehicleBrand({
          vehicleType,
          name: values.name,
        })
        return isEn ? "Brand created." : "Đã thêm hãng xe mới."
      }
      if (!selectedBrand) throw new Error("Vui lòng chọn hãng xe.")
      if (state.item) {
        await api.updateVehicleModel(state.item.id, {
          vehicleBrandId: state.item.vehicleBrandId,
          name: values.name,
          isActive: values.isActive,
          version: state.item.version,
        })
        return isEn ? "Model updated." : "Đã cập nhật dòng xe."
      }
      await api.createVehicleModel({
        vehicleBrandId: selectedBrand.id,
        name: values.name,
      })
      return isEn ? "Model created." : "Đã thêm dòng xe mới."
    },
    onSuccess: (message) => {
      if (message) onSuccess(message)
      onClose()
    },
    onError: (err) => {
      setServerError(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not save catalog item."
            : "Không thể lưu mục danh mục.",
      )
    },
  })

  if (!state) return null

  const title =
    state.kind === "brand"
      ? isEdit
        ? isEn
          ? "Edit Vehicle Brand"
          : "Chỉnh sửa hãng xe"
        : isEn
          ? "Add Vehicle Brand"
          : "Thêm hãng xe mới"
      : isEdit
        ? isEn
          ? "Edit Vehicle Model"
          : "Chỉnh sửa dòng xe"
        : isEn
          ? "Add Vehicle Model"
          : "Thêm dòng xe mới"

  const subtitle =
    state.kind === "brand"
      ? `${isEn ? "Vehicle type" : "Loại phương tiện"}: ${vehicleTypeDisplay}`
      : `${isEn ? "Brand" : "Hãng xe"}: ${selectedBrand?.name ?? "—"} (${vehicleTypeDisplay})`

  return (
    <Dialog
      open={!!state}
      onClose={mutation.isPending ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      className="icarex-dialog"
      aria-labelledby="catalog-dialog-title"
    >
      <DialogTitle className="dialog-header" component="div">
        <Box className="dialog-heading-icon">
          {state.kind === "brand" ? (
            <CategoryOutlined />
          ) : (
            <DirectionsCarOutlined />
          )}
        </Box>
        <Box>
          <Typography id="catalog-dialog-title" variant="h6" component="h2">
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        </Box>
        <IconButton
          aria-label={t("common.close")}
          onClick={onClose}
          disabled={mutation.isPending}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit((values) => {
          setServerError("")
          mutation.mutate(values)
        })}
      >
        <DialogContent sx={{ display: "grid", gap: 2, pt: 2 }}>
          {serverError && (
            <Alert severity="error">{localizeText(serverError)}</Alert>
          )}
          <TextField
            autoFocus
            fullWidth
            required
            label={
              state.kind === "brand"
                ? isEn
                  ? "Brand name"
                  : "Tên hãng xe"
                : isEn
                  ? "Model name"
                  : "Tên dòng xe"
            }
            placeholder={
              state.kind === "brand"
                ? isEn
                  ? "e.g. Toyota, Honda, VinFast"
                  : "VD: Toyota, Honda, VinFast"
                : isEn
                  ? "e.g. Corolla Cross, Civic"
                  : "VD: Corolla Cross, Civic"
            }
            error={!!errors.name}
            helperText={
              errors.name?.message ? localizeText(errors.name.message) : "1–150"
            }
            {...register("name")}
          />
          {isEdit && (
            <Controller
              control={control}
              name="isActive"
              render={({ field }) => (
                <FormControlLabel
                  control={
                    <Switch
                      checked={field.value}
                      onChange={(_, checked) => field.onChange(checked)}
                    />
                  }
                  label={
                    <Box>
                      <Typography variant="body2">
                        {isEn ? "Active in catalog" : "Đang hoạt động"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {isEn
                          ? "Inactive items are hidden from new vehicle forms while keeping existing vehicles intact."
                          : "Mục ngừng sử dụng sẽ ẩn khỏi form tạo xe mới nhưng vẫn giữ nguyên trên các xe đã đăng ký."}
                      </Typography>
                    </Box>
                  }
                />
              )}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? t("common.saving") : t("common.save")}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}

export default function AdminCatalogPage() {
  const client = useQueryClient()
  const { notify } = useGarage()
  const { locale, t, vehicleTypeLabel } = usePreferences()
  const isEn = locale === "en"

  const [selectedType, setSelectedType] = useState("Car")
  const [selectedBrandId, setSelectedBrandId] = useState<string>("")
  const [brandSearch, setBrandSearch] = useState("")
  const [brandStatusFilter, setBrandStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all")
  const [modelSearch, setModelSearch] = useState("")
  const [modelStatusFilter, setModelStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all")
  const [dialog, setDialog] = useState<DialogState>(null)

  const typesQuery = useQuery({
    queryKey: ["admin-catalog", "types"],
    queryFn: () => api.vehicleTypes(),
  })

  useEffect(() => {
    const types = typesQuery.data
    if (types?.length && !types.some((item) => item.id === selectedType)) {
      setSelectedType(types[0].id)
    }
  }, [typesQuery.data, selectedType])

  const brandsQuery = useQuery({
    queryKey: ["admin-catalog", "brands", selectedType],
    queryFn: () => api.vehicleBrands(selectedType, true),
    enabled: !!selectedType,
  })

  const filteredBrands = useMemo(() => {
    const items = brandsQuery.data ?? []
    const q = brandSearch.trim().toLowerCase()
    return items.filter((brand) => {
      if (brandStatusFilter === "active" && !brand.isActive) return false
      if (brandStatusFilter === "inactive" && brand.isActive) return false
      if (q && !brand.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [brandsQuery.data, brandSearch, brandStatusFilter])

  useEffect(() => {
    const all = brandsQuery.data ?? []
    if (!all.length) {
      setSelectedBrandId("")
      return
    }
    if (!all.some((b) => b.id === selectedBrandId)) {
      setSelectedBrandId(all[0].id)
    }
  }, [brandsQuery.data, selectedBrandId])

  const selectedBrand = useMemo(
    () => (brandsQuery.data ?? []).find((b) => b.id === selectedBrandId) ?? null,
    [brandsQuery.data, selectedBrandId],
  )

  const modelsQuery = useQuery({
    queryKey: ["admin-catalog", "models", selectedBrandId],
    queryFn: () => api.vehicleModels(selectedBrandId, true),
    enabled: !!selectedBrandId,
  })

  const filteredModels = useMemo(() => {
    const items = modelsQuery.data ?? []
    const q = modelSearch.trim().toLowerCase()
    return items.filter((model) => {
      if (modelStatusFilter === "active" && !model.isActive) return false
      if (modelStatusFilter === "inactive" && model.isActive) return false
      if (q && !model.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [modelsQuery.data, modelSearch, modelStatusFilter])

  const currentTypeOption = (typesQuery.data ?? []).find(
    (item) => item.id === selectedType,
  )
  const currentTypeLabel = currentTypeOption
    ? vehicleTypeLabel(currentTypeOption.name)
    : selectedType

  const handleSaved = (message: string) => {
    notify(message)
    void client.invalidateQueries({ queryKey: ["admin-catalog"] })
    void client.invalidateQueries({ queryKey: ["vehicle-catalog"] })
  }

  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography variant="h4" component="h1">
            {isEn ? "Vehicle Catalog Management" : "Quản trị danh mục xe"}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {isEn
              ? "Manage vehicle brands and models by category. Deactivating an item hides it from new vehicle registration while preserving existing vehicles."
              : "Quản lý hãng xe và dòng xe theo từng loại phương tiện. Ngừng sử dụng sẽ ẩn khỏi form đăng ký xe mới nhưng vẫn giữ dữ liệu xe hiện có."}
          </Typography>
        </Box>
      </Box>

      {/* Vehicle Type Tabs */}
      <Box className="panel" sx={{ mb: 3, py: 1.5 }}>
        {typesQuery.isLoading ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 1 }}>
            <CircularProgress size={18} />
            <Typography variant="body2" color="text.secondary">
              {isEn ? "Loading vehicle types…" : "Đang tải loại phương tiện…"}
            </Typography>
          </Box>
        ) : typesQuery.isError ? (
          <Alert
            severity="error"
            action={
              <Button size="small" onClick={() => void typesQuery.refetch()}>
                {t("common.retry")}
              </Button>
            }
          >
            {isEn
              ? "Failed to load vehicle types."
              : "Không thể tải danh sách loại phương tiện."}
          </Alert>
        ) : (
          <Tabs
            value={selectedType}
            onChange={(_, value: string) => {
              setSelectedType(value)
              setSelectedBrandId("")
              setBrandSearch("")
              setModelSearch("")
            }}
            variant="scrollable"
            scrollButtons="auto"
            aria-label={isEn ? "Vehicle types" : "Loại phương tiện"}
          >
            {(typesQuery.data ?? []).map((type) => (
              <Tab
                key={type.id}
                value={type.id}
                label={vehicleTypeLabel(type.name)}
              />
            ))}
          </Tabs>
        )}
      </Box>

      {/* Two-Column Brand & Model Management */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
          gap: 3,
          alignItems: "start",
        }}
      >
        {/* Brands Panel */}
        <Box className="panel">
          <Box
            className="panel-header"
            sx={{ flexWrap: "wrap", gap: 1.5, mb: 2 }}
          >
            <Box>
              <Typography variant="h6" component="h2">
                {isEn ? "Brands" : "Hãng xe"} · {currentTypeLabel}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {isEn
                  ? `${brandsQuery.data?.length ?? 0} brands total`
                  : `Tổng cộng ${brandsQuery.data?.length ?? 0} hãng xe`}
              </Typography>
            </Box>
            <Button
              variant="contained"
              size="small"
              startIcon={<AddRounded />}
              onClick={() => setDialog({ kind: "brand" })}
              disabled={!selectedType}
            >
              {isEn ? "Add Brand" : "Thêm hãng xe"}
            </Button>
          </Box>

          <Box sx={{ display: "flex", gap: 1.5, mb: 2, flexWrap: "wrap" }}>
            <TextField
              size="small"
              placeholder={isEn ? "Search brands…" : "Tìm hãng xe…"}
              value={brandSearch}
              onChange={(e) => setBrandSearch(e.target.value)}
              sx={{ flex: 1, minWidth: 160 }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRounded fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              select
              size="small"
              value={brandStatusFilter}
              onChange={(e) =>
                setBrandStatusFilter(
                  e.target.value as "all" | "active" | "inactive",
                )
              }
              sx={{ minWidth: 150 }}
              aria-label={isEn ? "Brand status filter" : "Lọc trạng thái hãng"}
            >
              <MenuItem value="all">{t("common.all")}</MenuItem>
              <MenuItem value="active">
                {isEn ? "Active" : "Đang hoạt động"}
              </MenuItem>
              <MenuItem value="inactive">
                {isEn ? "Inactive" : "Ngừng sử dụng"}
              </MenuItem>
            </TextField>
          </Box>

          {brandsQuery.isLoading ? (
            <Box sx={{ display: "grid", placeItems: "center", py: 5 }}>
              <CircularProgress size={24} />
            </Box>
          ) : brandsQuery.isError ? (
            <Alert
              severity="error"
              action={
                <Button size="small" onClick={() => void brandsQuery.refetch()}>
                  {t("common.retry")}
                </Button>
              }
            >
              {isEn ? "Could not load brands." : "Không tải được danh sách hãng xe."}
            </Alert>
          ) : filteredBrands.length === 0 ? (
            <Box sx={{ py: 5, textAlign: "center" }}>
              <Typography variant="body2" color="text.secondary">
                {isEn
                  ? "No brands match your filter."
                  : "Không có hãng xe nào phù hợp."}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: "grid", gap: 1 }}>
              {filteredBrands.map((brand) => {
                const isSelected = brand.id === selectedBrandId
                return (
                  <Box
                    key={brand.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedBrandId(brand.id)
                      setModelSearch("")
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        setSelectedBrandId(brand.id)
                        setModelSearch("")
                      }
                    }}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1.5,
                      px: 1.75,
                      py: 1.25,
                      borderRadius: "var(--corner-md)",
                      border: "1px solid",
                      borderColor: isSelected
                        ? "var(--brand-primary)"
                        : "var(--border-primary)",
                      bgcolor: isSelected
                        ? "var(--brand-tint)"
                        : "var(--bg-surface)",
                      cursor: "pointer",
                      transition: "border-color 0.15s, background-color 0.15s",
                      "&:hover": {
                        borderColor: "var(--brand-primary)",
                      },
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="subtitle2" noWrap>
                        {brand.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        v{brand.version}
                      </Typography>
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Chip
                        size="small"
                        label={
                          brand.isActive
                            ? isEn
                              ? "Active"
                              : "Hoạt động"
                            : isEn
                              ? "Inactive"
                              : "Ngừng dùng"
                        }
                        color={brand.isActive ? "success" : "default"}
                        variant={brand.isActive ? "filled" : "outlined"}
                      />
                      <Tooltip title={t("common.edit")}>
                        <IconButton
                          size="small"
                          aria-label={`${t("common.edit")} ${brand.name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setDialog({ kind: "brand", item: brand })
                          }}
                        >
                          <EditOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </Box>
                )
              })}
            </Box>
          )}
        </Box>

        {/* Models Panel */}
        <Box className="panel">
          <Box
            className="panel-header"
            sx={{ flexWrap: "wrap", gap: 1.5, mb: 2 }}
          >
            <Box>
              <Typography variant="h6" component="h2">
                {isEn ? "Models" : "Dòng xe"}
                {selectedBrand ? ` · ${selectedBrand.name}` : ""}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {selectedBrand
                  ? isEn
                    ? `${modelsQuery.data?.length ?? 0} models in this brand`
                    : `Tổng cộng ${modelsQuery.data?.length ?? 0} dòng xe trong hãng này`
                  : isEn
                    ? "Select a brand to manage its models"
                    : "Chọn một hãng xe bên trái để quản lý dòng xe"}
              </Typography>
            </Box>
            <Button
              variant="contained"
              size="small"
              startIcon={<AddRounded />}
              onClick={() => setDialog({ kind: "model" })}
              disabled={!selectedBrand || !selectedBrand.isActive}
            >
              {isEn ? "Add Model" : "Thêm dòng xe"}
            </Button>
          </Box>

          {selectedBrand && !selectedBrand.isActive && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {isEn
                ? "This brand is inactive. Reactivate the brand before adding new models."
                : "Hãng xe này đang ngừng sử dụng. Hãy kích hoạt lại hãng trước khi thêm dòng xe mới."}
            </Alert>
          )}

          {selectedBrand && (
            <Box sx={{ display: "flex", gap: 1.5, mb: 2, flexWrap: "wrap" }}>
              <TextField
                size="small"
                placeholder={isEn ? "Search models…" : "Tìm dòng xe…"}
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                sx={{ flex: 1, minWidth: 160 }}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRounded fontSize="small" />
                      </InputAdornment>
                    ),
                  },
                }}
              />
              <TextField
                select
                size="small"
                value={modelStatusFilter}
                onChange={(e) =>
                  setModelStatusFilter(
                    e.target.value as "all" | "active" | "inactive",
                  )
                }
                sx={{ minWidth: 150 }}
                aria-label={
                  isEn ? "Model status filter" : "Lọc trạng thái dòng xe"
                }
              >
                <MenuItem value="all">{t("common.all")}</MenuItem>
                <MenuItem value="active">
                  {isEn ? "Active" : "Đang hoạt động"}
                </MenuItem>
                <MenuItem value="inactive">
                  {isEn ? "Inactive" : "Ngừng sử dụng"}
                </MenuItem>
              </TextField>
            </Box>
          )}

          {!selectedBrand ? (
            <Box sx={{ py: 5, textAlign: "center" }}>
              <Typography variant="body2" color="text.secondary">
                {isEn
                  ? "Select a brand on the left to view or add models."
                  : "Chọn một hãng xe để xem hoặc thêm dòng xe."}
              </Typography>
            </Box>
          ) : modelsQuery.isLoading ? (
            <Box sx={{ display: "grid", placeItems: "center", py: 5 }}>
              <CircularProgress size={24} />
            </Box>
          ) : modelsQuery.isError ? (
            <Alert
              severity="error"
              action={
                <Button size="small" onClick={() => void modelsQuery.refetch()}>
                  {t("common.retry")}
                </Button>
              }
            >
              {isEn ? "Could not load models." : "Không tải được danh sách dòng xe."}
            </Alert>
          ) : filteredModels.length === 0 ? (
            <Box sx={{ py: 5, textAlign: "center" }}>
              <Typography variant="body2" color="text.secondary">
                {isEn
                  ? "No models match your filter."
                  : "Không có dòng xe nào phù hợp."}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: "grid", gap: 1 }}>
              {filteredModels.map((model) => (
                <Box
                  key={model.id}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 1.5,
                    px: 1.75,
                    py: 1.25,
                    borderRadius: "var(--corner-md)",
                    border: "1px solid var(--border-primary)",
                    bgcolor: "var(--bg-surface)",
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" noWrap>
                      {model.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      v{model.version}
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Chip
                      size="small"
                      label={
                        model.isActive
                          ? isEn
                            ? "Active"
                            : "Hoạt động"
                          : isEn
                            ? "Inactive"
                            : "Ngừng dùng"
                      }
                      color={model.isActive ? "success" : "default"}
                      variant={model.isActive ? "filled" : "outlined"}
                    />
                    <Tooltip title={t("common.edit")}>
                      <IconButton
                        size="small"
                        aria-label={`${t("common.edit")} ${model.name}`}
                        onClick={() => setDialog({ kind: "model", item: model })}
                      >
                        <EditOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      </Box>

      <CatalogItemDialog
        state={dialog}
        vehicleType={selectedType}
        vehicleTypeDisplay={currentTypeLabel}
        selectedBrand={selectedBrand}
        onClose={() => setDialog(null)}
        onSuccess={handleSaved}
      />
    </Box>
  )
}

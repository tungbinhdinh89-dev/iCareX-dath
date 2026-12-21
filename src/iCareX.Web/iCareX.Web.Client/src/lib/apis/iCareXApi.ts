import type {
  ReminderNotificationResponse,
  ReminderPreferenceRequest,
  ReminderPreferenceResponse,
  PushConfigurationResponse,
  PushSubscriptionRequest,
  ReminderDeliveryStatusResponse,
  ReminderTestDeliveryResponse,
} from "@shared/maintenance-contracts"
import type {
  ActivityPageResponse,
  ReportSummaryResponse,
} from "@shared/report-contracts"
import type {
  CsrfResponse,
  LoginRequest,
  RegisterRequest,
  RegistrationResponse,
  EmailActionRequest,
  VerifyEmailRequest,
  ResetPasswordRequest,
  ChangePasswordRequest,
  UpdateProfileRequest,
  AvatarResponse,
  UserSettingsResponse,
  UpdateUserSettingsRequest,
} from "@shared/auth-contracts"
import type { PlanResponse, PlanWriteRequest, PlanEvaluationResponse } from "@shared/maintenance-contracts"
import { canPermission } from "../models/access.ts"
import type {
  CreateVehicleRequest,
  UpdateVehicleRequest,
  VehicleBrandResponse,
  VehicleModelResponse,
  VehicleInvitationResponse,
  CreateVehicleInvitationRequest,
  InvitationTokenRequest,
  CurrentUserPermissionsResponse,
  VehiclePermissionsResponse,
  VehicleMemberResponse,
  UpdateVehicleMemberRequest,
  VehicleOwnershipTransferResponse,
  CreateOwnershipTransferRequest,
  RespondOwnershipTransferRequest,
  VehicleListResponse,
  VehicleResponse,
  OdometerReadingResponse as ReadingResponse,
} from "@shared/vehicle-contracts"
import {
  defaultImage,
  type Account,
  type Entry,
  type Garage,
  type Vehicle,
} from "../models/garage.ts"
export type { Account, Entry, Garage, Plan, Vehicle } from "../models/garage.ts"
export type VehicleTypeOption = { id: string; code: string; name: string }
export type VehicleBrandOption = VehicleBrandResponse
export type VehicleModelOption = VehicleModelResponse
let csrfToken = ""
let csrfRequest: Promise<string> | null = null
let sessionGeneration = 0

export function resetSessionRequests() {
  sessionGeneration += 1
  csrfToken = ""
  csrfRequest = null
}
export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}
const unauthorizedListeners = new Set<() => void>()
const accessListeners = new Set<(vehicleId: string) => void>()

export function onVehicleAccessChanged(listener: (vehicleId: string) => void) {
  accessListeners.add(listener)
  return () => {
    accessListeners.delete(listener)
  }
}

export function onUnauthorized(listener: () => void) {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}
async function authRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1/auth${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const fields = body?.errors as Record<string, string[]> | undefined
    throw new ApiError(
      fields
        ? Object.values(fields).flat().join(" ")
        : (body?.detail ?? body?.title ?? "Yêu cầu xác thực thất bại."),
      response.status,
    )
  }
  return response.status === 204 ? undefined as T : response.json()
}
async function csrf() {
  if (!csrfRequest) {
    const generation = sessionGeneration
    csrfRequest = authRequest<CsrfResponse>("/csrf")
      .then((response) => {
        if (generation !== sessionGeneration)
          throw new ApiError("Session changed.", 401)
        csrfToken = response.token
        return csrfToken
      })
      .finally(() => {
        if (generation === sessionGeneration) csrfRequest = null
      })
  }
  return csrfRequest
}
async function authMutation<T>(path: string, body?: unknown) {
  const generation = sessionGeneration
  if (!csrfToken) await csrf()
  if (generation !== sessionGeneration)
    throw new ApiError("Session changed.", 401)
  try {
    const result = await authRequest<T>(path, {
      method: "POST",
      headers: { "X-CSRF-TOKEN": csrfToken },
      body: JSON.stringify(body ?? {}),
    })
    if (generation !== sessionGeneration)
      throw new ApiError("Session changed.", 401)
    return result
  } catch (error) {
    if (
      generation === sessionGeneration &&
      ["/logout", "/change-password"].includes(path) &&
      error instanceof ApiError &&
      error.status === 401
    )
      unauthorizedListeners.forEach((listener) => listener())
    throw error
  }
}
async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const generation = sessionGeneration
  const mutation = !["GET", "HEAD"].includes(
    (init?.method ?? "GET").toUpperCase(),
  )
  if (mutation && !csrfToken) await csrf()
  if (generation !== sessionGeneration)
    throw new ApiError("Session changed.", 401)
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(mutation ? { "X-CSRF-TOKEN": csrfToken } : {}),
      ...(init?.headers ?? {}),
    },
  })
  if (!response.ok) {
    if (response.status === 401 && generation === sessionGeneration)
      unauthorizedListeners.forEach((listener) => listener())
    if (
      generation === sessionGeneration &&
      [403, 404].includes(response.status)
    ) {
      const vehicle = /^\/vehicles\/([^/?]+)/.exec(path)?.[1]
      if (vehicle) accessListeners.forEach((listener) => listener(vehicle))
    }
    const body = await response.json().catch(() => null)
    const fields = body?.errors as Record<string, string[]> | undefined
    throw new ApiError(
      fields
        ? Object.values(fields).flat().join(" ")
        : (body?.detail ?? body?.title ?? "Yêu cầu API thất bại."),
      response.status,
    )
  }
  const result =
    response.status === 204 ? undefined as T : (await response.json()) as T
  if (generation !== sessionGeneration)
    throw new ApiError("Session changed.", 401)
  return result
}
export type VehicleWriteInput = Omit<CreateVehicleRequest, "vehicleType" | "odometer" | "imageUrl"> & {
  vehicleTypeId: string
  baseOdo: number
  image?: string
}
const vehicleWriteDto = (r: VehicleWriteInput): CreateVehicleRequest => {
  if (!['Car','Motorcycle','Bicycle','Truck','Bus','Van','Boat','Aircraft','Other'].includes(r.vehicleTypeId))
    throw new ApiError('Danh mục phương tiện chưa tương thích. Vui lòng thử lại sau khi hệ thống được cập nhật.', 503)
  return ({
  vehicleType: r.vehicleTypeId, vehicleBrandId: r.vehicleBrandId, vehicleModelId: r.vehicleModelId,
  fuelType: r.fuelType, odometerUnit: r.odometerUnit, odometer: r.baseOdo,
  year: r.year, name: r.name, plate: r.plate, vin: r.vin, registrationId: r.registrationId,
  purchaseDate: r.purchaseDate || null, fuelCapacity: r.fuelCapacity, purchasePrice: r.purchasePrice, salePrice: r.salePrice,
  notes: r.notes, imageUrl: r.image ?? null,
})
}

const mapVehicle = (vehicle: VehicleResponse): Vehicle => {
  if (typeof vehicle.odometer !== 'number' || !vehicle.vehicleType || !vehicle.odometerUnit || !vehicle.fuelType)
    throw new ApiError('Dữ liệu phương tiện chưa tương thích. Vui lòng tải lại trang sau khi hệ thống được cập nhật.', 503)
  return ({
  id: vehicle.id,
  name: vehicle.name ?? `${vehicle.vehicleBrandName} ${vehicle.vehicleModelName}`,
  registrationName: vehicle.name ?? null,
  plate: vehicle.plate ?? "",
  type: vehicle.vehicleTypeName,
  vehicleTypeId: vehicle.vehicleType,
  vehicleBrandId: vehicle.vehicleBrandId,
  vehicleBrandName: vehicle.vehicleBrandName,
  vehicleModelId: vehicle.vehicleModelId,
  vehicleModelName: vehicle.vehicleModelName,
  year: vehicle.year ?? null,
  baseOdo: vehicle.odometer,
  fuelType: vehicle.fuelType, fuelCapacity: vehicle.fuelCapacity,
  odometerUnit: vehicle.odometerUnit, vin: vehicle.vin, registrationId: vehicle.registrationId,
  purchaseDate: vehicle.purchaseDate, purchasePrice: vehicle.purchasePrice, salePrice: vehicle.salePrice, notes: vehicle.notes, createdAtUtc: vehicle.createdAtUtc, updatedAtUtc: vehicle.updatedAtUtc,
  currentOdo: vehicle.currentOdo,
  image: vehicle.imageUrl || defaultImage(vehicle.vehicleTypeName),
  isArchived: vehicle.isArchived,
  version: vehicle.version,
})
}

const mapReading = (reading: ReadingResponse): Entry => ({
  id: reading.id,
  vehicleId: reading.vehicleId,
  kind: "odo",
  title: reading.title,
  date: reading.date,
  odo: reading.odo,
  cost: 0,
  liters: 0,
  note: reading.note,
  version: reading.version,
})
export const api = {
  reminderInbox: (signal?: AbortSignal) => apiRequest<ReminderNotificationResponse[]>("/reminder-notifications", { signal }),
  readReminder: (id: string) => apiRequest<void>(`/reminder-notifications/${id}/read`, { method: "POST" }),
  reminderPreference: (id: string) => apiRequest<ReminderPreferenceResponse>(`/reminder-notifications/plans/${id}/preference`),
  saveReminderPreference: (id: string, request: ReminderPreferenceRequest) => apiRequest<void>(`/reminder-notifications/plans/${id}/preference`, { method: "PUT", body: JSON.stringify(request) }),
  pushConfiguration: () => apiRequest<PushConfigurationResponse>("/reminder-notifications/push"),
  subscribePush: (request: PushSubscriptionRequest) => apiRequest<void>("/reminder-notifications/push", { method: "PUT", body: JSON.stringify(request) }),
  unsubscribePush: () => apiRequest<void>("/reminder-notifications/push", { method: "DELETE" }),
  deliveryStatus: (signal?: AbortSignal) => apiRequest<ReminderDeliveryStatusResponse>("/reminder-notifications/delivery-status", { signal }),
  sendTestEmail: () => apiRequest<ReminderTestDeliveryResponse>("/reminder-notifications/test-email", { method: "POST" }),
  sendTestPush: () => apiRequest<ReminderTestDeliveryResponse>("/reminder-notifications/test-push", { method: "POST" }),
  plans(vehicleId: string, signal?: AbortSignal) {
    return apiRequest<PlanResponse[]>(`/vehicles/${vehicleId}/maintenance-plans`, { signal })
  },
  plan(vehicleId: string, id: string, signal?: AbortSignal) {
    return apiRequest<PlanResponse>(`/vehicles/${vehicleId}/maintenance-plans/${id}`, { signal })
  },
  planEvaluation(vehicleId: string, id: string, signal?: AbortSignal) {
    return apiRequest<PlanEvaluationResponse>(`/vehicles/${vehicleId}/maintenance-plans/${id}/evaluation`, { signal })
  },
  savePlan(vehicleId: string, id: string | undefined, request: PlanWriteRequest) {
    return apiRequest<PlanResponse>(`/vehicles/${vehicleId}/maintenance-plans${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST', body: JSON.stringify(request),
    })
  },
  pausePlan(vehicleId: string, id: string, paused: boolean, version: number) {
    return apiRequest<PlanResponse>(`/vehicles/${vehicleId}/maintenance-plans/${id}/${paused ? 'pause' : 'resume'}`, {
      method: 'POST', body: JSON.stringify({ version }),
    })
  },
  deletePlan(vehicleId: string, id: string, version: number) {
    return apiRequest<void>(`/vehicles/${vehicleId}/maintenance-plans/${id}?version=${version}`, { method: 'DELETE' })
  },
  requestVerification(email: string) {
    return authMutation<unknown>("/verification-email", {
      email,
    } satisfies EmailActionRequest)
  },
  verifyEmail(request: VerifyEmailRequest) {
    return authMutation<void>("/verify-email", request)
  },
  forgotPassword(email: string) {
    return authMutation<unknown>("/forgot-password", {
      email,
    } satisfies EmailActionRequest)
  },
  resetPassword(request: ResetPasswordRequest) {
    return authMutation<void>("/reset-password", request)
  },
  changePassword(request: ChangePasswordRequest) {
    return authMutation<void>("/change-password", request)
  },
  vehicleInvitations(vehicleId: string, signal?: AbortSignal) {
    return apiRequest<VehicleInvitationResponse[]>(
      `/vehicles/${encodeURIComponent(vehicleId)}/invitations`,
      { signal },
    )
  },
  createVehicleInvitation(
    vehicleId: string,
    request: CreateVehicleInvitationRequest,
  ) {
    return apiRequest<VehicleInvitationResponse>(
      `/vehicles/${encodeURIComponent(vehicleId)}/invitations`,
      { method: "POST", body: JSON.stringify(request) },
    )
  },
  revokeVehicleInvitation(
    vehicleId: string,
    invitationId: string,
    version: number,
  ) {
    return apiRequest<void>(
      `/vehicles/${encodeURIComponent(vehicleId)}/invitations/${encodeURIComponent(invitationId)}?version=${version}`,
      { method: "DELETE" },
    )
  },
  resendVehicleInvitation(vehicleId: string, invitationId: string, version: number) {
    return apiRequest<VehicleInvitationResponse>(
      `/vehicles/${encodeURIComponent(vehicleId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
      { method: "POST", body: JSON.stringify({ version }) },
    )
  },
  invitationInbox(signal?: AbortSignal) {
    return apiRequest<VehicleInvitationResponse[]>("/invitations/inbox", {
      signal,
    })
  },
  previewInvitation(invitationId: string, token: string) {
    return apiRequest<VehicleInvitationResponse>(
      `/invitations/${encodeURIComponent(invitationId)}/preview`,
      {
        method: "POST",
        body: JSON.stringify({ token } satisfies InvitationTokenRequest),
      },
    )
  },
  acceptInvitation(invitationId: string, token: string) {
    return apiRequest<void>(
      `/invitations/${encodeURIComponent(invitationId)}/accept`,
      {
        method: "POST",
        body: JSON.stringify({ token } satisfies InvitationTokenRequest),
      },
    )
  },
  rejectInvitation(invitationId: string, token: string) {
    return apiRequest<void>(
      `/invitations/${encodeURIComponent(invitationId)}/reject`,
      {
        method: "POST",
        body: JSON.stringify({ token } satisfies InvitationTokenRequest),
      },
    )
  },
  currentPermissions(signal?: AbortSignal) {
    return apiRequest<CurrentUserPermissionsResponse>("/me/permissions", {
      signal,
    })
  },
  vehiclePermissions(vehicleId: string, signal?: AbortSignal) {
    return apiRequest<VehiclePermissionsResponse>(
      `/vehicles/${encodeURIComponent(vehicleId)}/permissions`,
      { signal },
    )
  },
  vehicleMembers(vehicleId: string, signal?: AbortSignal) {
    return apiRequest<VehicleMemberResponse[]>(
      `/vehicles/${encodeURIComponent(vehicleId)}/members`,
      { signal },
    )
  },
  updateVehicleMember(
    vehicleId: string,
    userId: string,
    request: UpdateVehicleMemberRequest,
  ) {
    return apiRequest<VehicleMemberResponse>(
      `/vehicles/${encodeURIComponent(vehicleId)}/members/${encodeURIComponent(userId)}`,
      { method: "PATCH", body: JSON.stringify(request) },
    )
  },
  revokeVehicleMember(vehicleId: string, userId: string, version: number) {
    return apiRequest<void>(
      `/vehicles/${encodeURIComponent(vehicleId)}/members/${encodeURIComponent(userId)}?version=${version}`,
      { method: "DELETE" },
    )
  },
  vehicleOwnershipTransfers(vehicleId: string, signal?: AbortSignal) {
    return apiRequest<VehicleOwnershipTransferResponse[]>(
      `/vehicles/${encodeURIComponent(vehicleId)}/ownership-transfers`,
      { signal },
    )
  },
  initiateOwnershipTransfer(
    vehicleId: string,
    request: CreateOwnershipTransferRequest,
  ) {
    return apiRequest<VehicleOwnershipTransferResponse>(
      `/vehicles/${encodeURIComponent(vehicleId)}/ownership-transfers`,
      { method: "POST", body: JSON.stringify(request) },
    )
  },
  cancelOwnershipTransfer(
    vehicleId: string,
    transferId: string,
    version: number,
  ) {
    return apiRequest<void>(
      `/vehicles/${encodeURIComponent(vehicleId)}/ownership-transfers/${encodeURIComponent(transferId)}?version=${version}`,
      { method: "DELETE" },
    )
  },
  ownershipTransferInbox(signal?: AbortSignal) {
    return apiRequest<VehicleOwnershipTransferResponse[]>(
      "/ownership-transfers/inbox",
      { signal },
    )
  },
  acceptOwnershipTransfer(transferId: string, version: number) {
    return apiRequest<void>(
      `/ownership-transfers/${encodeURIComponent(transferId)}/accept`,
      {
        method: "POST",
        body: JSON.stringify({ version } satisfies RespondOwnershipTransferRequest),
      },
    )
  },
  rejectOwnershipTransfer(transferId: string, version: number) {
    return apiRequest<void>(
      `/ownership-transfers/${encodeURIComponent(transferId)}/reject`,
      {
        method: "POST",
        body: JSON.stringify({ version } satisfies RespondOwnershipTransferRequest),
      },
    )
  },
  async vehicleTypes() {
    return apiRequest<VehicleTypeOption[]>("/vehicle-catalog/types")
  },
  async vehicleBrands(vehicleTypeId: string, includeInactive = false) {
    return apiRequest<VehicleBrandOption[]>(
      `/vehicle-catalog/types/${encodeURIComponent(vehicleTypeId)}/brands${includeInactive ? "?includeInactive=true" : ""}`,
    )
  },
  async vehicleModels(vehicleBrandId: string, includeInactive = false) {
    return apiRequest<VehicleModelOption[]>(
      `/vehicle-catalog/brands/${encodeURIComponent(vehicleBrandId)}/models${includeInactive ? "?includeInactive=true" : ""}`,
    )
  },
  async createVehicleBrand(
    request: import("@shared/vehicle-contracts").CreateVehicleBrandRequest,
  ) {
    return apiRequest<VehicleBrandOption>("/vehicle-catalog/brands", {
      method: "POST",
      body: JSON.stringify(request),
    })
  },
  async updateVehicleBrand(
    id: string,
    request: import("@shared/vehicle-contracts").UpdateVehicleBrandRequest,
  ) {
    return apiRequest<VehicleBrandOption>(
      `/vehicle-catalog/brands/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify(request),
      },
    )
  },
  async createVehicleModel(
    request: import("@shared/vehicle-contracts").CreateVehicleModelRequest,
  ) {
    return apiRequest<VehicleModelOption>("/vehicle-catalog/models", {
      method: "POST",
      body: JSON.stringify(request),
    })
  },
  async updateVehicleModel(
    id: string,
    request: import("@shared/vehicle-contracts").UpdateVehicleModelRequest,
  ) {
    return apiRequest<VehicleModelOption>(
      `/vehicle-catalog/models/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify(request),
      },
    )
  },
  async login(email: string, password: string) {
    return authMutation<Account>("/login", {
      email,
      password,
    } satisfies LoginRequest)
  },
  async register(request: RegisterRequest) {
    return authMutation<RegistrationResponse>("/register", request)
  },
  async me() {
    return authRequest<Account>("/me")
  },
  async changeAvatar(file: File | null) {
    const body = file ? new FormData() : undefined
    if (file) body!.append("file", file)
    return apiRequest<AvatarResponse>("/auth/me/avatar", { method: file ? "POST" : "DELETE", body })
  },
  async updateProfile(request: UpdateProfileRequest) {
    await apiRequest<Account>("/auth/me", {
      method: "PUT",
      body: JSON.stringify({ name: request.name, phone: request.phone } satisfies UpdateProfileRequest),
    })
    return apiRequest<Account>("/auth/me")
  },
  async settings(signal?: AbortSignal) {
    return apiRequest<UserSettingsResponse>("/settings", { signal })
  },
  async updateSettings(request: UpdateUserSettingsRequest) {
    return apiRequest<UserSettingsResponse>("/settings", {
      method: "PUT",
      body: JSON.stringify({
        remindersEnabled: request.remindersEnabled,
        staleOdoDays: request.staleOdoDays,
        thresholdDays: request.thresholdDays,
        thresholdKm: request.thresholdKm,
        version: request.version,
      } satisfies UpdateUserSettingsRequest),
    })
  },
  async activities(
    params: {
      vehicleId?: string
      from?: string
      to?: string
      kind?: string
      q?: string
      includeArchived?: boolean
      order?: string
      page?: number
      pageSize?: number
    },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams()
    if (params.vehicleId && params.vehicleId !== "all")
      query.set("vehicleId", params.vehicleId)
    if (params.from) query.set("from", params.from)
    if (params.to) query.set("to", params.to)
    if (params.kind && params.kind !== "all") query.set("kind", params.kind)
    if (params.q?.trim()) query.set("q", params.q.trim())
    if (params.includeArchived) query.set("includeArchived", "true")
    if (params.order) query.set("order", params.order)
    if (params.page) query.set("page", String(params.page))
    if (params.pageSize) query.set("pageSize", String(params.pageSize))
    const qs = query.toString()
    return apiRequest<ActivityPageResponse>(`/activities${qs ? `?${qs}` : ""}`, {
      signal,
    })
  },
  async reportSummary(
    params: {
      vehicleId?: string
      from?: string
      to?: string
      includeArchived?: boolean
    },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams()
    if (params.vehicleId && params.vehicleId !== "all")
      query.set("vehicleId", params.vehicleId)
    if (params.from) query.set("from", params.from)
    if (params.to) query.set("to", params.to)
    if (params.includeArchived) query.set("includeArchived", "true")
    const qs = query.toString()
    return apiRequest<ReportSummaryResponse>(
      `/reports/summary${qs ? `?${qs}` : ""}`,
      { signal },
    )
  },
  async logout() {
    await authMutation<void>("/logout")
  },
  async saveFuel(vehicleId: string, id: string | undefined, request: import('@shared/record-contracts').FuelWriteRequest) {
    return apiRequest<import('@shared/record-contracts').FuelResponse>(`/vehicles/${vehicleId}/fuel-records${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST', body: JSON.stringify(request),
    })
  },
  async saveService(vehicleId: string, id: string | undefined, request: import('@shared/record-contracts').ServiceWriteRequest) {
    return apiRequest<import('@shared/record-contracts').ServiceResponse>(`/vehicles/${vehicleId}/service-records${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST', body: JSON.stringify(request),
    })
  },
  async deleteCostRecord(entry: Entry) {
    if (entry.kind === 'odo') throw new Error('Loại bản ghi không hợp lệ.')
    await apiRequest<void>(`/vehicles/${entry.vehicleId}/${entry.kind === 'fuel' ? 'fuel' : 'service'}-records/${entry.id}?version=${entry.version ?? 0}`, { method: 'DELETE' })
  },
  async uploadReceipt(vehicleId: string, kind: 'fuel' | 'service', id: string, file: File, version: number) {
    const body = new FormData()
    body.append('file', file)
    body.append('version', String(version))
    return apiRequest<import('@shared/record-contracts').ReceiptResponse>(
      `/vehicles/${vehicleId}/${kind === 'fuel' ? 'fuel' : 'service'}-records/${id}/receipt`,
      { method: 'POST', body },
    )
  },
  async deleteReceipt(vehicleId: string, kind: 'fuel' | 'service', id: string, version: number) {
    return apiRequest<import('@shared/record-contracts').ReceiptResponse>(
      `/vehicles/${vehicleId}/${kind === 'fuel' ? 'fuel' : 'service'}-records/${id}/receipt?version=${version}`,
      { method: 'DELETE' },
    )
  },
  async get(account: Account | null, signal?: AbortSignal, permissions?: CurrentUserPermissionsResponse): Promise<Garage> {
    if (!account)
      return {
        vehicles: [],
        entries: [],
        plans: [],
        profile: { name: "", email: "", phone: "" },
        settings: { reminders: true, thresholdKm: 500, thresholdDays: 30 },
      }
    const response = await apiRequest<VehicleListResponse>(
      "/vehicles?includeArchived=true",
      { signal },
    )
    const vehicles = response.vehicles.map(mapVehicle)
    const access = permissions ?? await api.currentPermissions(signal)
    if (access.userId !== account.id) throw new ApiError("Quyền truy cập không thuộc phiên hiện tại.", 403)
    const maintenanceVehicleIds = vehicles.filter(v => canPermission(access, account.id, "maintenance_plan.read", v.id)).map(v => v.id)
    const plans = (await Promise.all(maintenanceVehicleIds.map(async vehicleId => {
      const list = await api.plans(vehicleId, signal)
      return Promise.all(list.map(async plan => ({ ...plan, evaluation: await api.planEvaluation(vehicleId, plan.id, signal) })))
    }))).flat()
    const readings = (
      await Promise.all(
        vehicles.map((vehicle) =>
          apiRequest<ReadingResponse[]>(
            `/vehicles/${vehicle.id}/odometer-readings`,
            { signal },
          ),
        ),
      )
    )
      .flat()
      .map(mapReading)
    const costs = (await Promise.all(vehicles.map(async (vehicle) => {
      const [fuel, services] = await Promise.all([
        apiRequest<import('@shared/record-contracts').FuelResponse[]>(`/vehicles/${vehicle.id}/fuel-records`, { signal }),
        apiRequest<import('@shared/record-contracts').ServiceResponse[]>(`/vehicles/${vehicle.id}/service-records`, { signal }),
      ])
      return [
        ...fuel.map((x): Entry => ({ ...x, kind: 'fuel', title: 'Nhiên liệu' })),
        ...services.map((x): Entry => ({ ...x, kind: 'service', title: x.items.map(i => i.title).join(' · '), liters: 0 })),
      ]
    }))).flat()
    return {
      vehicles,
      entries: [...readings, ...costs],
      plans,
      maintenanceAvailable: true,
      maintenanceVehicleIds,
      profile: {
        name: account.name,
        email: account.email,
        phone: account.phone,
      },
      settings: { reminders: true, thresholdKm: 500, thresholdDays: 30 },
    }
  },
  async createVehicle(request: VehicleWriteInput) {
    return mapVehicle(await apiRequest<VehicleResponse>("/vehicles", {
      method: "POST", body: JSON.stringify(vehicleWriteDto(request)),
    }))
  },
  async updateVehicle(id: string, request: VehicleWriteInput & { version: number }) {
    const body: UpdateVehicleRequest = { ...vehicleWriteDto(request), version: request.version }
    return mapVehicle(await apiRequest<VehicleResponse>(`/vehicles/${id}`, { method: "PUT", body: JSON.stringify(body) }))
  },
  async archiveVehicle(id: string, version: number) {
    return mapVehicle(
      await apiRequest<VehicleResponse>(`/vehicles/${id}/archive`, {
        method: "POST",
        body: JSON.stringify({ version }),
      }),
    )
  },
  async restoreVehicle(id: string, version: number) {
    return mapVehicle(
      await apiRequest<VehicleResponse>(`/vehicles/${id}/restore`, {
        method: "POST",
        body: JSON.stringify({ version }),
      }),
    )
  },
  async createOdometerReading(
    vehicleId: string,
    request: {
      date: string
      odo: number
      note: string
    },
  ) {
    return mapReading(
      await apiRequest<ReadingResponse>(
        `/vehicles/${vehicleId}/odometer-readings`,
        {
          method: "POST",
          body: JSON.stringify(request),
        },
      ),
    )
  },
  async updateOdometerReading(
    vehicleId: string,
    readingId: string,
    request: {
      date: string
      odo: number
      note: string
      version: number
    },
  ) {
    return mapReading(
      await apiRequest<ReadingResponse>(
        `/vehicles/${vehicleId}/odometer-readings/${readingId}`,
        { method: "PUT", body: JSON.stringify(request) },
      ),
    )
  },
  async deleteOdometerReading(
    vehicleId: string,
    readingId: string,
    version: number,
  ) {
    await apiRequest<void>(
      `/vehicles/${vehicleId}/odometer-readings/${readingId}?version=${version}`,
      { method: "DELETE" },
    )
  },
  async update(_id: string, _action: (data: Garage) => void): Promise<Garage> {
    throw new Error("Tính năng này đang chờ API của ticket tiếp theo.")
  },
}

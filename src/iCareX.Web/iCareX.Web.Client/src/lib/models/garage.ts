import type { AccountResponse } from "@shared/auth-contracts"
import type { PlanResponse, PlanEvaluationResponse } from "@shared/maintenance-contracts"

export type Vehicle = {
  id: string
  name: string
  plate: string
  type: string
  vehicleTypeId: string
  vehicleBrandId: string
  vehicleBrandName: string
  vehicleModelId: string
  vehicleModelName: string
  year: number | null
  baseOdo: number
  registrationName?: string | null
  fuelType: string
  fuelCapacity?: number | null
  odometerUnit: string
  vin?: string | null
  registrationId?: string | null
  purchaseDate?: string | null
  purchasePrice?: number | null
  salePrice?: number | null
  createdAtUtc?: string
  updatedAtUtc?: string
  notes?: string | null
  currentOdo: number
  image: string
  isArchived: boolean
  version: number
}
export type Entry = {
  createdByUserId?: string
  items?: import('@shared/record-contracts').ServiceItemRequest[]
  id: string
  vehicleId: string
  kind: "fuel" | "service" | "odo"
  title: string
  date: string
  odo: number
  cost: number
  liters: number
  note: string
  planId?: string
  version?: number
  receiptUrl?: string | null
}
export type Plan = PlanResponse & { evaluation: PlanEvaluationResponse }
export type Garage = {
  maintenanceAvailable?: boolean
  maintenanceVehicleIds?: string[]
  vehicles: Vehicle[]
  entries: Entry[]
  plans: Plan[]
  profile: { name: string; email: string; phone: string }
  settings: { reminders: boolean; thresholdKm: number; thresholdDays: number }
}
export type Account = AccountResponse

export const money = (n: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(n)
export const number = (n: number) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(n)
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
export const dateLabel = (d: string) =>
  d ? d.split("-").reverse().join("/") : "—"
export const monthKey = (d: string) => d.slice(0, 7)
export const monthLabel = (d: string) =>
  `Tháng ${Number(d.slice(5, 7))}, ${d.slice(0, 4)}`
const assetBase = import.meta.env?.BASE_URL ?? "/"
const carImage = `${assetBase}images/car.jpg`
const bikeImage = `${assetBase}images/scooter.jpg`
export const defaultImage = (type: string) =>
  ["Ô tô", "Xe tải", "Xe buýt", "Xe van"].includes(type) ? carImage
    : type === "Xe máy" ? bikeImage : `${assetBase}brand/brand-symbol-light.svg`

export const odoOf = (v: Vehicle, entries: Entry[]) =>
  Math.max(v.baseOdo, v.currentOdo, ...entries.filter((e) => e.vehicleId === v.id).map((e) => e.odo))
export function validateOdometer(vehicle: Vehicle, entries: Entry[], record: Pick<Entry, "id" | "date" | "odo">, editing = false) {
  const history = entries.filter(e => e.vehicleId === vehicle.id && e.id !== record.id)
  if (record.odo < vehicle.baseOdo) throw new Error("ODO không được thấp hơn ODO ban đầu.")
  if (!editing && record.date === today() && record.odo < odoOf(vehicle, history))
    throw new Error(`ODO hôm nay không được thấp hơn ODO hiện tại ${number(odoOf(vehicle, history))} ${odometerUnitLabel(vehicle)}. Nếu nhập lịch sử, hãy chọn đúng ngày xảy ra.`)
  const lower = Math.max(vehicle.baseOdo, ...history.filter(e => e.date < record.date).map(e => e.odo))
  const later = history.filter(e => e.date > record.date)
  if (record.odo < lower || later.some(e => record.odo > e.odo))
    throw new Error("ODO không nhất quán với mốc trước hoặc sau ngày ghi nhận. Hãy kiểm tra lại ngày và số ODO.")
}

export function validateEntry(data: Garage, entry: Entry) {
  const vehicle = data.vehicles.find((v) => v.id === entry.vehicleId)
  if (!vehicle) throw new Error("Không tìm thấy xe đã chọn.")
  if (!Number.isFinite(entry.odo) || entry.odo < 0) throw new Error("ODO phải là số không âm.")
  if (!Number.isFinite(entry.cost) || !Number.isFinite(entry.liters)) throw new Error("Chi phí và số lít phải là số hợp lệ.")
  if (entry.date > today()) throw new Error("Ngày ghi nhận không được ở tương lai.")
  validateOdometer(vehicle, data.entries, entry, data.entries.some(e => e.id === entry.id))
}
export function planState(plan: Plan, _data?: Garage) {
  const e = plan.evaluation
  const states = { Unknown: "unknown", NotDue: "notDue", Soon: "soon", Due: "due", Overdue: "overdue" } as const
  return { dueDate: e.dueDate ?? null, dueOdo: e.dueOdo ?? null, km: e.remainingKm ?? null,
    days: e.remainingDays ?? null, status: states[e.status as keyof typeof states] ?? "unknown" }
}
export const planNeedsAttention = (plan: Plan) => !plan.isPaused && !plan.evaluation.isArchived && plan.evaluation.status !== "NotDue"

export const odometerUnitLabel = (v?: Pick<Vehicle, "odometerUnit">) =>
  v?.odometerUnit === "Miles" ? "mi" : v?.odometerUnit === "Hours" ? "giờ" : "km"

export const distanceInKilometres = (value: number, unit: string) =>
  unit === "Hours" ? 0 : unit === "Miles" ? value * 1.609344 : value

import { type Garage, type Vehicle } from './garage.ts'

export type VehicleTab = 'all' | 'owned' | 'shared' | 'archived'
export const vehicleRoleLabels: Record<string, string> = {
  Owner: 'Chủ sở hữu', Manager: 'Quản lý', Contributor: 'Người đóng góp', Viewer: 'Người xem',
}
export const fuelTypeLabels: Record<string, string> = {
  Gasoline: 'Xăng', Diesel: 'Dầu diesel', Electric: 'Điện', Hybrid: 'Hybrid', PlugInHybrid: 'Plug-in hybrid',
  Ethanol: 'Ethanol', Biodiesel: 'Biodiesel', LPG: 'LPG', CNG: 'CNG', Hydrogen: 'Hydrogen', Other: 'Khác',
}
export function matchesVehicleTab(vehicle: Pick<Vehicle, 'isArchived'>, role: string | undefined, tab: VehicleTab) {
  if (!role || !Object.prototype.hasOwnProperty.call(vehicleRoleLabels, role)) return false
  if (tab === 'archived') return vehicle.isArchived
  if (vehicle.isArchived) return false
  return tab === 'all' || (tab === 'owned' ? role === 'Owner' : role !== 'Owner')
}

export type MaintenanceSummary = {
  status: 'AllUpToDate' | 'Upcoming' | 'Due' | 'Overdue' | 'Unknown' | 'Paused' | 'NoSchedule'
  label: string
  title?: string
  remaining?: number
}

// Availability must come from an actual integrated data source, never from a Vehicle flag/status.
export function vehicleMaintenanceSummary(data: Garage, vehicle: Vehicle): MaintenanceSummary | null {
  if (!data.maintenanceAvailable || !data.maintenanceVehicleIds?.includes(vehicle.id) || vehicle.isArchived) return null
  const plans = data.plans.filter(p => p.vehicleId === vehicle.id)
  if (!plans.length) return { status: 'NoSchedule', label: 'Chưa thiết lập lịch bảo dưỡng' }
  const active = plans.filter(p => !p.isPaused)
  if (!active.length) return { status: 'Paused', label: 'Kế hoạch đang tạm dừng' }
  const rank: Record<string, number> = { Overdue: 0, Due: 1, Soon: 2, Unknown: 3, NotDue: 4 }
  const next = [...active].sort((a, b) => (rank[a.evaluation.status] ?? 3) - (rank[b.evaluation.status] ?? 3))[0]
  const statuses = { Overdue: 'Overdue', Due: 'Due', Soon: 'Upcoming', Unknown: 'Unknown', NotDue: 'AllUpToDate' } as const
  const labels = { Overdue: 'Quá hạn', Due: 'Đến hạn', Soon: 'Sắp đến hạn', Unknown: 'Không đủ dữ liệu', NotDue: 'Chưa đến hạn' }
  const status = next.evaluation.status as keyof typeof statuses
  return { status: statuses[status] ?? 'Unknown', label: labels[status] ?? 'Không đủ dữ liệu', title: next.title, remaining: next.evaluation.remainingKm ?? undefined }
}

export function vehicleFormDefaults(vehicle?: Vehicle) {
  return {
      name: vehicle?.registrationName ?? "", plate: vehicle?.plate ?? "",
      vehicleTypeId: vehicle?.vehicleTypeId ?? "", vehicleBrandId: vehicle?.vehicleBrandId ?? "",
      vehicleModelId: vehicle?.vehicleModelId ?? "", year: vehicle?.year ?? null, baseOdo: vehicle?.baseOdo ?? 0,
      fuelType: vehicle?.fuelType ?? "", odometerUnit: (vehicle?.odometerUnit as "Kilometres" | "Miles" | "Hours") ?? "Kilometres",
      fuelCapacity: vehicle?.fuelCapacity ?? null,
      purchaseDate: vehicle?.purchaseDate ?? "",
      purchasePrice: vehicle?.purchasePrice ?? null, salePrice: vehicle?.salePrice ?? null,
       vin: vehicle?.vin ?? "", registrationId: vehicle?.registrationId ?? "",
      notes: vehicle?.notes ?? "", imageUrl: vehicle?.image ?? "",
    }
}

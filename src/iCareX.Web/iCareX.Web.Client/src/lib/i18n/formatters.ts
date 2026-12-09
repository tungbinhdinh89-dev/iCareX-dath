export type Locale = "vi" | "en"
export type UnitSystem = "metric" | "us"
export type ThemeMode = "light" | "dark"

export const KM_PER_MILE = 1.609344
export const LITERS_PER_US_GALLON = 3.785411784

export const unitSystemForLocale = (locale: Locale): UnitSystem =>
  locale === "en" ? "us" : "metric"

const round = (value: number, decimals = 2) => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

export function displayDistance(
  value: number,
  vehicleUnit: string | undefined,
  unitSystem: UnitSystem,
): number {
  if (vehicleUnit === "Hours") return value
  const isVehicleMiles = vehicleUnit === "Miles"
  if (unitSystem === "us") {
    return isVehicleMiles ? value : round(value / KM_PER_MILE, 2)
  }
  return isVehicleMiles ? round(value * KM_PER_MILE, 2) : value
}

export function storageDistance(
  displayValue: number,
  vehicleUnit: string | undefined,
  unitSystem: UnitSystem,
): number {
  if (vehicleUnit === "Hours") return displayValue
  const isVehicleMiles = vehicleUnit === "Miles"
  if (unitSystem === "us") {
    return isVehicleMiles ? displayValue : round(displayValue * KM_PER_MILE, 2)
  }
  return isVehicleMiles ? round(displayValue / KM_PER_MILE, 2) : displayValue
}

export function kmToDisplay(km: number, unitSystem: UnitSystem): number {
  return unitSystem === "us" ? round(km / KM_PER_MILE, 2) : km
}

export function displayToKm(value: number, unitSystem: UnitSystem): number {
  return unitSystem === "us" ? round(value * KM_PER_MILE, 2) : value
}

export function distanceUnitLabel(
  vehicleUnit: string | undefined,
  locale: Locale,
  unitSystem: UnitSystem,
): string {
  if (vehicleUnit === "Hours") return locale === "en" ? "hrs" : "giờ"
  return unitSystem === "us" ? "mi" : "km"
}

export function displayVolume(liters: number, unitSystem: UnitSystem): number {
  return unitSystem === "us" ? round(liters / LITERS_PER_US_GALLON, 3) : liters
}

export function storageVolume(
  displayValue: number,
  unitSystem: UnitSystem,
): number {
  return unitSystem === "us"
    ? round(displayValue * LITERS_PER_US_GALLON, 3)
    : displayValue
}

export function volumeUnitLabel(locale: Locale, unitSystem: UnitSystem): string {
  return unitSystem === "us" ? "gal" : locale === "en" ? "L" : "lít"
}

export function formatNumber(
  value: number,
  locale: Locale,
  maximumFractionDigits = 2,
): string {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "vi-VN", {
    maximumFractionDigits,
  }).format(value)
}

export function formatMoney(value: number, locale: Locale): string {
  if (locale === "en") {
    return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} VND`
  }
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatDate(isoDate: string, locale: Locale): string {
  if (!isoDate) return "—"
  const parts = isoDate.slice(0, 10).split("-")
  if (parts.length !== 3) return isoDate
  const [year, month, day] = parts
  return locale === "en" ? `${month}/${day}/${year}` : `${day}/${month}/${year}`
}

export function formatMonth(yyyyMm: string, locale: Locale): string {
  if (!yyyyMm || yyyyMm.length < 7) return yyyyMm
  const year = Number(yyyyMm.slice(0, 4))
  const month = Number(yyyyMm.slice(5, 7))
  if (locale === "en") {
    const date = new Date(Date.UTC(year, month - 1, 15))
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date)
  }
  return `Tháng ${month}, ${year}`
}

export function formatRelativeTime(
  iso: string | null | undefined,
  locale: Locale,
): string {
  if (!iso) return ""
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return locale === "en" ? "Just now" : "Vừa xong"
  if (mins < 60) return locale === "en" ? `${mins}m ago` : `${mins} phút trước`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return locale === "en" ? `${hours}h ago` : `${hours} giờ trước`
  const days = Math.floor(hours / 24)
  if (days === 1) return locale === "en" ? "Yesterday" : "Hôm qua"
  if (days < 7) return locale === "en" ? `${days}d ago` : `${days} ngày trước`
  return new Date(iso).toLocaleDateString(locale === "en" ? "en-US" : "vi-VN")
}

const vehicleTypeEn: Record<string, string> = {
  "Ô tô": "Car",
  "Xe máy": "Motorcycle",
  "Xe tải": "Truck",
  "Xe buýt": "Bus",
  "Xe van": "Van",
  "Xe đạp điện": "E-bike",
  "Khác": "Other",
}

export function localizeVehicleType(type: string, locale: Locale): string {
  if (locale !== "en") return type
  return vehicleTypeEn[type] ?? type
}

export function localizeEntryTitle(
  kind: "fuel" | "service" | "odo",
  title: string,
  locale: Locale,
): string {
  if (locale !== "en") return title
  const normalized = title.trim().toLowerCase()
  if (
    kind === "fuel" &&
    (!normalized ||
      normalized === "nhiên liệu" ||
      normalized === "đổ nhiên liệu")
  ) {
    return "Fuel"
  }
  if (
    kind === "odo" &&
    (!normalized ||
      normalized === "cập nhật odo" ||
      normalized === "ghi odo" ||
      normalized === "odo")
  ) {
    return "Odometer Update"
  }
  if (kind === "service" && normalized === "bảo dưỡng") {
    return "Maintenance"
  }
  return title
}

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

const reasonCodeEn: Record<string, string> = {
  TIME_NOTDUE: "Not yet within the date reminder threshold.",
  TIME_SOON: "Due soon by date.",
  TIME_DUE: "Due today by date.",
  TIME_OVERDUE: "Overdue by date.",
  ODO_NOTDUE: "Odometer is outside the reminder threshold.",
  ODO_SOON: "Odometer is within the due-soon threshold.",
  ODO_DUE: "Odometer reached the maintenance due point.",
  ODO_OVERDUE: "Odometer exceeded the maintenance due point.",
  ODO_STALE: "Odometer is undated or stale; insufficient evidence to mark Not Due.",
  ODO_DATA_MISSING: "No valid odometer reading on the evaluation date.",
  ODO_BEFORE_ANCHOR: "Current odometer is below the baseline; please check history.",
  ODO_STALE_WARNING: "Odometer triggered a warning, but the reading date is missing or stale.",
  TIME_DATA_MISSING: "Missing valid baseline date, interval, or day threshold.",
  DISTANCE_DATA_MISSING: "Missing valid baseline odometer, interval, or distance threshold.",
  ODO_UNIT_UNSUPPORTED: "Odometer unit does not measure distance.",
  TIME_THRESHOLD_INVALID: "Day threshold exceeds the current interval.",
  TIME_OUT_OF_RANGE: "Due date is outside the supported calendar range.",
  AMBIGUOUS_COMPLETION: "Multiple completions on the same date; please review history.",
  PLAN_PAUSED: "Plan is paused.",
  VEHICLE_ARCHIVED: "Vehicle is archived.",
}

export function localizeEvaluationReason(
  reasonCodes: string[] | undefined,
  fallback: string,
  locale: Locale,
): string {
  if (locale !== "en") return fallback
  if (!reasonCodes || reasonCodes.length === 0) {
    return fallback
      ? "Plan needs baseline and schedule mode configuration."
      : ""
  }
  return reasonCodes
    .map(
      (code) =>
        reasonCodeEn[code] ??
        "Plan needs baseline and schedule mode configuration.",
    )
    .join(" ")
}

const exactMessageEn: Record<string, string> = {
  // Toasts & common statuses
  "Đã lưu thay đổi.": "Changes saved.",
  "Đã cập nhật hồ sơ cá nhân.": "Profile updated.",
  "Đã đăng xuất khỏi iCareX.": "Signed out of iCareX.",
  "Đã thêm phương tiện mới.": "Vehicle added.",
  "Đã cập nhật thông tin xe.": "Vehicle updated.",
  "Đã lưu trữ phương tiện.": "Vehicle archived.",
  "Đã khôi phục phương tiện.": "Vehicle restored.",
  "Đã thêm bản ghi ODO.": "Odometer reading added.",
  "Đã cập nhật ODO.": "Odometer reading updated.",
  "Đã xóa bản ghi ODO.": "Odometer reading deleted.",
  "Đã lưu bản ghi và cập nhật chi phí, ODO.": "Record saved and totals updated.",
  "Đã xóa bản ghi và cập nhật chi phí, ODO.": "Record deleted and totals updated.",
  "Đã lưu kế hoạch và cập nhật trạng thái từ máy chủ.": "Maintenance plan saved.",
  "Đã tạm dừng kế hoạch.": "Plan paused.",
  "Đã tiếp tục kế hoạch.": "Plan resumed.",
  "Đã xóa kế hoạch.": "Plan deleted.",
  "Đã lưu cài đặt nhắc bảo dưỡng.": "Reminder settings saved.",
  "Đã cập nhật vai trò thành viên.": "Member role updated.",
  "Đã thu hồi quyền truy cập. Lịch sử của thành viên được giữ lại.": "Access revoked. Member history has been preserved.",
  "Đã gửi lời mời qua email.": "Invitation sent by email.",
  "Đã thu hồi lời mời.": "Invitation revoked.",
  "Đã gửi lại lời mời. Liên kết cũ đã được thay thế.": "Invitation resent. Previous link replaced.",
  "Đã bật thông báo bảo dưỡng cho phiên đăng nhập này.": "Browser maintenance notifications enabled.",
  "Đã tắt thông báo trình duyệt.": "Browser notifications disabled.",
  "Đã tạm hoãn đến thời điểm đã chọn.": "Reminder snoozed.",
  "Đã bỏ tạm hoãn nhắc.": "Reminder snooze cleared.",
  "Đã lưu tùy chọn nhắc bảo dưỡng.": "Reminder options saved.",
  "Đã cập nhật ảnh đại diện.": "Avatar updated.",
  "Đã xóa ảnh đại diện.": "Avatar removed.",
  "Thao tác không khả dụng với quyền hiện tại.": "This action is not available with your current permissions.",
  "Quyền thao tác đã thay đổi.": "Your permissions have changed.",
  "Phiên đăng nhập đã thay đổi.": "Your session has changed.",
  // Client Zod & form validation messages
  "Email không hợp lệ.": "Please enter a valid email address.",
  "Nhập mật khẩu.": "Please enter your password.",
  "Nhập mật khẩu hiện tại.": "Please enter your current password.",
  "Mật khẩu xác nhận chưa khớp.": "Passwords do not match.",
  "Mật khẩu cần ít nhất 12 ký tự.": "Password must be at least 12 characters.",
  "Mật khẩu cần chữ thường.": "Password must include a lowercase letter.",
  "Mật khẩu cần chữ hoa.": "Password must include an uppercase letter.",
  "Mật khẩu cần chữ số.": "Password must include a number.",
  "Mật khẩu cần ký tự đặc biệt.": "Password must include a special character.",
  "Họ tên cần từ 2 đến 60 ký tự.": "Full name must be 2–60 characters.",
  "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.": "Phone number must be 10 digits starting with 0.",
  "Tên phải có ít nhất 2 ký tự.": "Name must be at least 2 characters.",
  "Tối đa 60 ký tự.": "Maximum 60 characters.",
  "Nhập số điện thoại Việt Nam gồm 10 chữ số.": "Enter a valid 10-digit phone number.",
  "Vui lòng chọn xe.": "Please select a vehicle.",
  "Chọn phương tiện.": "Please select a vehicle.",
  "Chọn loại phương tiện.": "Please select a vehicle type.",
  "Chọn hãng xe.": "Please select a brand.",
  "Chọn dòng xe.": "Please select a model.",
  "Chọn loại nhiên liệu.": "Please select a fuel type.",
  "Nhập ít nhất 2 ký tự.": "Enter at least 2 characters.",
  "Nhập nội dung từ 2 ký tự.": "Enter at least 2 characters.",
  "Tối đa 100 ký tự.": "Maximum 100 characters.",
  "Tối đa 150 ký tự.": "Maximum 150 characters.",
  "Tối đa 30 ký tự.": "Maximum 30 characters.",
  "Tối đa 500 ký tự.": "Maximum 500 characters.",
  "Ngày không hợp lệ.": "Invalid date.",
  "Chọn ngày hợp lệ.": "Please select a valid date.",
  "Ngày không được ở tương lai.": "Date cannot be in the future.",
  "Ngày mua không hợp lệ.": "Invalid purchase date.",
  "Nhập số ODO.": "Enter an odometer reading.",
  "ODO không được âm.": "Odometer cannot be negative.",
  "ODO quá lớn.": "Odometer value is too large.",
  "ODO tối đa 2 số lẻ.": "Odometer allows up to 2 decimal places.",
  "ODO không được thấp hơn ODO ban đầu.": "Odometer cannot be lower than initial odometer.",
  "ODO không nhất quán với mốc trước hoặc sau ngày ghi nhận. Hãy kiểm tra lại ngày và số ODO.": "Odometer is inconsistent with earlier or later records. Please check the date and reading.",
  "Nhập chi phí.": "Enter a cost.",
  "Chi phí không được âm.": "Cost cannot be negative.",
  "Chi phí quá lớn.": "Cost is too large.",
  "Tiền VNĐ phải là số nguyên.": "VND amount must be a whole number.",
  "Nhập số lít.": "Enter fuel volume.",
  "Số lít không được âm.": "Fuel volume cannot be negative.",
  "Số lít tối đa 3 số lẻ.": "Volume allows up to 3 decimal places.",
  "Tối đa 500 lít.": "Maximum 500 units.",
  "Tối đa 2 chữ số thập phân.": "Maximum 2 decimal places.",
  "Chọn phương tiện có quyền quản lý kế hoạch.": "Select a vehicle you can manage.",
  "Tên kế hoạch từ 2 ký tự.": "Plan title must be at least 2 characters.",
  "Chọn ngày mốc hợp lệ, không ở tương lai.": "Choose a valid baseline date not in the future.",
  "Chu kỳ từ 1 đến 120 tháng nguyên.": "Interval must be 1–120 whole months.",
  "Ngưỡng ngày là số nguyên không âm.": "Day threshold must be a non-negative integer.",
  "ODO mốc không âm, tối đa 2 số lẻ và đúng giới hạn.": "Baseline ODO must be non-negative with up to 2 decimals.",
  "Chu kỳ lớn hơn 0, tối đa 1.000.000 km và 2 số lẻ.": "Distance interval must be greater than 0.",
  "Ngưỡng km không âm và không vượt chu kỳ.": "Distance threshold must be non-negative and within the interval.",
  "Tổng chi phí phải lớn hơn 0 và tối đa 10 tỷ VNĐ; lượng nhiên liệu phải lớn hơn 0.": "Total cost and fuel volume must be greater than 0.",
  "Số ngày từ 1–365 và số km từ 1–100.000.": "Days must be 1–365 and distance must be within valid limits.",
  "Tài khoản đã được tạo. Kiểm tra email để xác thực, sau đó đăng nhập.": "Account created. Check your email to verify, then sign in.",
  "Tài khoản đã được tạo, nhưng hiện chưa thể gửi email xác thực. Bạn có thể đăng nhập để gửi lại email sau; tài khoản vẫn cần xác thực trước khi sử dụng.": "Account created, but verification email could not be sent right now. Sign in later to resend it.",
  "Không thể thực hiện yêu cầu.": "Could not complete the request.",
  "Không thể lưu. Vui lòng thử lại.": "Could not save. Please try again.",
}

export function localizeMessage(
  message: string | undefined,
  locale: Locale,
): string | undefined {
  if (!message || locale !== "en") return message
  if (exactMessageEn[message]) return exactMessageEn[message]
  const helloMatch = message.match(/^Xin chào (.+)!$/)
  if (helloMatch) return `Welcome back, ${helloMatch[1]}!`
  const notifMatch = message.match(/^Có (\d+) thông báo bảo dưỡng mới\. Mở chuông để xem\.$/)
  if (notifMatch) {
    return `${notifMatch[1]} new maintenance alert(s). Open the bell to view.`
  }
  const exportMatch = message.match(/^Đã xuất (\d+) bản ghi theo bộ lọc hiện tại\.$/)
  if (exportMatch) {
    return `Exported ${exportMatch[1]} record(s) matching current filters.`
  }
  if (message.startsWith("ODO hôm nay không được thấp hơn ODO hiện tại")) {
    return "Today's odometer cannot be lower than the current reading. To log a past entry, pick its actual date."
  }
  return message
}

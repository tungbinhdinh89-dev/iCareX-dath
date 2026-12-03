// Presentation only: inputs and transport values remain numbers.
export function numberPreview(
  value: number | null | undefined,
  unit: string,
  precision = 2,
): string | undefined {
  if (value == null || !Number.isFinite(value)) return undefined
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: precision }).format(value)} ${unit}`
}

export const moneyPreview = (
  value: number | null | undefined,
  currency: "VND" | "USD" = "VND",
) =>
  numberPreview(
    value,
    currency === "USD" ? "$" : "đ",
    currency === "VND" ? 0 : 2,
  )

export const odometerPreview = (
  value: number | null | undefined,
  unit?: string,
) =>
  numberPreview(
    value,
    unit === "Miles" ? "mi" : unit === "Hours" ? "giờ" : "KM",
  )

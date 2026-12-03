import { z } from "zod"
import type {
  PlanResponse,
  PlanWriteRequest,
} from "@shared/maintenance-contracts"
import { today } from "./garage.ts"

export const planFormSchema = z
  .object({
    vehicleId: z.string().min(1, "Chọn phương tiện có quyền quản lý kế hoạch."),
    title: z
      .string()
      .trim()
      .min(2, "Tên kế hoạch từ 2 ký tự.")
      .max(100, "Tối đa 100 ký tự."),
    mode: z.enum(["Time", "Distance", "Either"]),
    baselineMeaning: z.enum(["LastMaintenance", "TrackingStart"]),
    baselineDate: z.string(),
    baselineOdo: z.number().nullable(),
    cycleMonths: z.number().nullable(),
    cycleKm: z.number().nullable(),
    thresholdDays: z.number().nullable(),
    thresholdKm: z.number().nullable(),
  })
  .superRefine((v, ctx) => {
    const error = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message })
    if (v.mode !== "Distance") {
      const date = new Date(`${v.baselineDate}T12:00:00Z`)
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(v.baselineDate) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== v.baselineDate ||
        v.baselineDate > today()
      )
        error("baselineDate", "Chọn ngày mốc hợp lệ, không ở tương lai.")
      if (
        v.cycleMonths == null ||
        !Number.isInteger(v.cycleMonths) ||
        v.cycleMonths < 1 ||
        v.cycleMonths > 120
      )
        error("cycleMonths", "Chu kỳ từ 1 đến 120 tháng nguyên.")
      if (
        v.thresholdDays == null ||
        !Number.isInteger(v.thresholdDays) ||
        v.thresholdDays < 0
      )
        error("thresholdDays", "Ngưỡng ngày là số nguyên không âm.")
    }
    if (v.mode !== "Time") {
      const precision = (x: number) =>
        Math.abs(x * 100 - Math.round(x * 100)) < 0.0001
      if (
        v.baselineOdo == null ||
        v.baselineOdo < 0 ||
        v.baselineOdo > 9_999_999_999.99 ||
        !precision(v.baselineOdo)
      )
        error(
          "baselineOdo",
          "ODO mốc không âm, tối đa 2 số lẻ và đúng giới hạn.",
        )
      if (
        v.cycleKm == null ||
        v.cycleKm <= 0 ||
        v.cycleKm > 1_000_000 ||
        !precision(v.cycleKm)
      )
        error("cycleKm", "Chu kỳ lớn hơn 0, tối đa 1.000.000 km và 2 số lẻ.")
      if (
        v.thresholdKm == null ||
        v.thresholdKm < 0 ||
        !precision(v.thresholdKm) ||
        (v.cycleKm != null && v.thresholdKm > v.cycleKm)
      )
        error("thresholdKm", "Ngưỡng km không âm và không vượt chu kỳ.")
    }
  })
export type PlanFormFields = z.infer<typeof planFormSchema>
export function planFormDefaults(
  plan?: PlanResponse,
  vehicleId = "",
  odo = 0,
): PlanFormFields {
  return {
    vehicleId: plan?.vehicleId ?? vehicleId,
    title: plan?.title ?? "",
    mode: (plan?.mode ?? "Either") as PlanFormFields["mode"],
    baselineMeaning: (plan?.baselineMeaning ??
      "TrackingStart") as PlanFormFields["baselineMeaning"],
    baselineDate: plan ? (plan.baselineDate ?? "") : today(),
    baselineOdo: plan ? (plan.baselineOdo ?? null) : odo,
    cycleMonths: plan ? (plan.cycleMonths ?? null) : 6,
    cycleKm: plan ? (plan.cycleKm ?? null) : 5000,
    thresholdDays: plan ? (plan.thresholdDays ?? null) : 30,
    thresholdKm: plan ? (plan.thresholdKm ?? null) : 500,
  }
}
// Explicit whitelist: hidden values never survive a mode switch into the transport payload.
export function planWriteRequest(
  values: PlanFormFields,
  version: number | null,
): PlanWriteRequest {
  return {
    title: values.title.trim(),
    mode: values.mode,
    baselineMeaning: values.baselineMeaning,
    baselineDate: values.mode === "Distance" ? null : values.baselineDate,
    baselineOdo: values.mode === "Time" ? null : values.baselineOdo,
    cycleMonths: values.mode === "Distance" ? null : values.cycleMonths,
    cycleKm: values.mode === "Time" ? null : values.cycleKm,
    thresholdDays: values.mode === "Distance" ? null : values.thresholdDays,
    thresholdKm: values.mode === "Time" ? null : values.thresholdKm,
    version,
  }
}

import { useMemo } from "react"
import { Box, Typography } from "@mui/material"
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Filler,
  Tooltip as ChartTooltip,
  Legend,
} from "chart.js"
import { Bar, Doughnut, Line } from "react-chartjs-2"
import {
  distanceInKilometres,
  today,
  type Entry,
  type Plan,
  type Vehicle,
} from "@/lib/models/garage"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Filler,
  ChartTooltip,
  Legend,
)

function readChartPalette() {
  const s = getComputedStyle(document.documentElement)
  const get = (k: string, fallback: string) =>
    s.getPropertyValue(k).trim() || fallback
  return {
    primary: get("--brand-primary", "#256b4e"),
    accent: get("--accent", "#64a786"),
    success: get("--success", "#1f7a4c"),
    warning: get("--warning", "#9a5b13"),
    due: get("--due", "#b45309"),
    danger: get("--danger", "#b91c1c"),
    unknown: get("--unknown", "#64748b"),
    muted: get("--text-secondary", "#475569"),
    text: get("--text-primary", "#0f172a"),
    grid: get("--border-primary", "#e2e8f0"),
    dark: get("--brand-dark", "#183d2e"),
    font: get("--font-sans", "Inter, sans-serif"),
  }
}

function lastSixMonthKeys(endMonth?: string): string[] {
  const end = endMonth && endMonth !== "all" ? endMonth : today().slice(0, 7)
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${end}-15T00:00:00Z`)
    d.setUTCMonth(d.getUTCMonth() - 5 + i)
    return d.toISOString().slice(0, 7)
  })
}

function shortMonthLabel(yyyyMm: string, locale: "vi" | "en"): string {
  if (locale === "en") {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${yyyyMm}-15T00:00:00Z`))
  }
  return `T${Number(yyyyMm.slice(5))}`
}

export function MonthlyExpenseBarChart({
  entries,
  endMonth,
}: {
  entries: Entry[]
  endMonth?: string
}) {
  const { t, locale, themeMode, fmtMoney, fmtNumber } = usePreferences()
  const c = useMemo(() => readChartPalette(), [themeMode])
  const keys = lastSixMonthKeys(endMonth)

  const fuelData = keys.map((k) =>
    entries
      .filter((e) => e.kind === "fuel" && e.date.startsWith(k))
      .reduce((s, e) => s + e.cost, 0),
  )
  const serviceData = keys.map((k) =>
    entries
      .filter((e) => e.kind === "service" && e.date.startsWith(k))
      .reduce((s, e) => s + e.cost, 0),
  )

  return (
    <Bar
      data={{
        labels: keys.map((k) => shortMonthLabel(k, locale)),
        datasets: [
          {
            label: t("reports.fuel"),
            data: fuelData,
            backgroundColor: c.primary,
            borderRadius: { topLeft: 4, topRight: 4 },
            maxBarThickness: 28,
          },
          {
            label: t("reports.service"),
            data: serviceData,
            backgroundColor: c.accent,
            borderRadius: { topLeft: 4, topRight: 4 },
            maxBarThickness: 28,
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: {
              color: c.muted,
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              padding: 14,
              font: { family: c.font, size: 11 },
            },
          },
          tooltip: {
            backgroundColor: c.dark,
            padding: 12,
            titleFont: { family: c.font, size: 12 },
            bodyFont: { family: c.font, size: 12 },
            callbacks: {
              label: (item) =>
                `${item.dataset.label}: ${fmtMoney(Number(item.raw ?? 0))}`,
            },
          },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            border: { display: false },
            ticks: { color: c.muted, font: { family: c.font, size: 11 } },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            border: { display: false },
            grid: { color: c.grid },
            ticks: {
              color: c.muted,
              maxTicksLimit: 5,
              font: { family: c.font, size: 11 },
              callback: (val) =>
                Number(val) === 0
                  ? "0"
                  : `${fmtNumber(Number(val) / 1_000_000, 1)}${locale === "en" ? "M" : "tr"}`,
            },
          },
        },
      }}
    />
  )
}

export function MaintenanceHealthChart({ plans }: { plans: Plan[] }) {
  const { t, locale, themeMode } = usePreferences()
  const c = useMemo(() => readChartPalette(), [themeMode])

  const buckets = [
    {
      key: "NotDue",
      label: t("status.notDue"),
      color: c.success,
      count: plans.filter((p) => p.evaluation.status === "NotDue").length,
    },
    {
      key: "Soon",
      label: t("status.soon"),
      color: c.warning,
      count: plans.filter((p) => p.evaluation.status === "Soon").length,
    },
    {
      key: "Due",
      label: t("status.due"),
      color: c.due,
      count: plans.filter((p) => p.evaluation.status === "Due").length,
    },
    {
      key: "Overdue",
      label: t("status.overdue"),
      color: c.danger,
      count: plans.filter((p) => p.evaluation.status === "Overdue").length,
    },
    {
      key: "Unknown",
      label: t("status.unknown"),
      color: c.unknown,
      count: plans.filter((p) => p.evaluation.status === "Unknown").length,
    },
  ]

  if (!plans.length) {
    return (
      <Box
        sx={{
          height: "100%",
          display: "grid",
          placeItems: "center",
          textAlign: "center",
          color: "text.secondary",
          px: 2,
        }}
      >
        <Typography variant="body2">{t("plans.emptyTitle")}</Typography>
      </Box>
    )
  }

  return (
    <Box className="health-chart-layout">
      <Box className="health-donut-wrap">
        <Doughnut
          data={{
            labels: buckets.map((b) => b.label),
            datasets: [
              {
                data: buckets.map((b) => b.count),
                backgroundColor: buckets.map((b) => b.color),
                borderWidth: 0,
                spacing: 2,
                borderRadius: 3,
              },
            ],
          }}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            cutout: "72%",
            plugins: {
              legend: { display: false },
              tooltip: {
                backgroundColor: c.dark,
                padding: 10,
                bodyFont: { family: c.font, size: 12 },
                callbacks: {
                  label: (item) =>
                    `${item.label}: ${item.raw} ${locale === "en" ? "plans" : "kế hoạch"}`,
                },
              },
            },
          }}
        />
        <Box className="health-donut-center" aria-hidden="true">
          <Typography variant="h5" sx={{ fontWeight: 700, lineHeight: 1.1 }}>
            {plans.length}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {locale === "en" ? "Plans" : "Kế hoạch"}
          </Typography>
        </Box>
      </Box>
      <Box className="health-legend">
        {buckets.map((b) => (
          <Box key={b.key} className="health-legend-row">
            <Box
              className="legend-dot"
              sx={{ backgroundColor: b.color, flexShrink: 0 }}
            />
            <Typography variant="caption" color="text.secondary" noWrap>
              {b.label}
            </Typography>
            <Typography
              variant="caption"
              sx={{ ml: "auto", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}
            >
              {b.count}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

export function VehicleCostBarChart({
  vehicles,
  entries,
}: {
  vehicles: Vehicle[]
  entries: Entry[]
}) {
  const { locale, themeMode, fmtMoney, fmtNumber } = usePreferences()
  const c = useMemo(() => readChartPalette(), [themeMode])

  const ranked = vehicles
    .map((v) => ({
      name: v.name.length > 22 ? `${v.name.slice(0, 21)}…` : v.name,
      fullName: v.name,
      cost: entries
        .filter((e) => e.vehicleId === v.id && e.kind !== "odo")
        .reduce((s, e) => s + e.cost, 0),
    }))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 8)

  if (!ranked.length || ranked.every((r) => r.cost === 0)) {
    return (
      <Box
        sx={{
          height: "100%",
          display: "grid",
          placeItems: "center",
          color: "text.secondary",
        }}
      >
        <Typography variant="body2">
          {locale === "en" ? "No expense data yet." : "Chưa có dữ liệu chi phí."}
        </Typography>
      </Box>
    )
  }

  return (
    <Bar
      data={{
        labels: ranked.map((r) => r.name),
        datasets: [
          {
            label: locale === "en" ? "Total spend" : "Tổng chi phí",
            data: ranked.map((r) => r.cost),
            backgroundColor: c.primary,
            borderRadius: 6,
            maxBarThickness: 22,
          },
        ],
      }}
      options={{
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.dark,
            padding: 10,
            titleFont: { family: c.font, size: 12 },
            bodyFont: { family: c.font, size: 12 },
            callbacks: {
              title: (items) =>
                ranked[items[0]?.dataIndex ?? 0]?.fullName ?? "",
              label: (item) => fmtMoney(Number(item.raw ?? 0)),
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: c.grid },
            ticks: {
              color: c.muted,
              maxTicksLimit: 5,
              font: { family: c.font, size: 11 },
              callback: (val) =>
                Number(val) === 0
                  ? "0"
                  : `${fmtNumber(Number(val) / 1_000_000, 1)}${locale === "en" ? "M" : "tr"}`,
            },
          },
          y: {
            border: { display: false },
            grid: { display: false },
            ticks: { color: c.text, font: { family: c.font, size: 11 } },
          },
        },
      }}
    />
  )
}

export function MonthlyDistanceChart({
  vehicles,
  entries,
  endMonth,
}: {
  vehicles: Vehicle[]
  entries: Entry[]
  endMonth?: string
}) {
  const { locale, unitSystem, themeMode, kmValue, fmtNumber } = usePreferences()
  const c = useMemo(() => readChartPalette(), [themeMode])
  const keys = lastSixMonthKeys(endMonth)
  const unit = unitSystem === "us" ? "mi" : "km"

  const series = keys.map((monthKey) => {
    const km = vehicles.reduce((sum, v) => {
      const monthEntries = entries.filter(
        (e) => e.vehicleId === v.id && e.date.startsWith(monthKey),
      )
      if (!monthEntries.length) return sum
      const before = Math.max(
        v.baseOdo,
        ...entries
          .filter((e) => e.vehicleId === v.id && e.date < `${monthKey}-01`)
          .map((e) => e.odo),
      )
      const delta = Math.max(
        0,
        Math.max(...monthEntries.map((e) => e.odo)) - before,
      )
      return sum + distanceInKilometres(delta, v.odometerUnit)
    }, 0)
    return kmValue(km)
  })

  return (
    <Line
      data={{
        labels: keys.map((k) => shortMonthLabel(k, locale)),
        datasets: [
          {
            label: locale === "en" ? `Distance (${unit})` : `Quãng đường (${unit})`,
            data: series,
            borderColor: c.primary,
            backgroundColor: `${c.primary}22`,
            fill: true,
            tension: 0.35,
            pointRadius: 3.5,
            pointHoverRadius: 6,
            pointBackgroundColor: c.primary,
            borderWidth: 2.5,
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.dark,
            padding: 10,
            titleFont: { family: c.font, size: 12 },
            bodyFont: { family: c.font, size: 12 },
            callbacks: {
              label: (item) => `${fmtNumber(Number(item.raw ?? 0))} ${unit}`,
            },
          },
        },
        scales: {
          x: {
            border: { display: false },
            grid: { display: false },
            ticks: { color: c.muted, font: { family: c.font, size: 11 } },
          },
          y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: c.grid },
            ticks: {
              color: c.muted,
              maxTicksLimit: 5,
              font: { family: c.font, size: 11 },
              callback: (val) => `${fmtNumber(Number(val), 0)}`,
            },
          },
        },
      }}
    />
  )
}

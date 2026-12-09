import { Box, Chip } from "@mui/material"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { TranslationKey } from "@/lib/i18n/vi"

export type MaintenanceStatus = "notDue" | "soon" | "due" | "overdue" | "unknown"

const styles = {
  notDue: { key: "status.notDue", tone: "success", symbol: "✓" },
  soon: { key: "status.soon", tone: "warning", symbol: "△" },
  due: { key: "status.due", tone: "due", symbol: "!" },
  overdue: { key: "status.overdue", tone: "danger", symbol: "!" },
  unknown: { key: "status.unknown", tone: "unknown", symbol: "?" },
} satisfies Record<MaintenanceStatus, { key: TranslationKey; tone: string; symbol: string }>

/** Presentation only: callers must supply a status from an actual evaluation. */
export default function MaintenanceStatusChip({ status }: { status: MaintenanceStatus }) {
  const { t } = usePreferences()
  const value = styles[status]
  return (
    <Chip
      className="maintenance-status-chip"
      size="small"
      icon={<Box component="span" aria-hidden="true">{value.symbol}</Box>}
      label={t(value.key)}
      sx={{
        color: `var(--${value.tone})`,
        bgcolor: `var(--${value.tone}-soft)`,
        flexShrink: 0,
        "& .MuiChip-icon": { color: "inherit", fontSize: "var(--text-meta-size)" },
      }}
    />
  )
}

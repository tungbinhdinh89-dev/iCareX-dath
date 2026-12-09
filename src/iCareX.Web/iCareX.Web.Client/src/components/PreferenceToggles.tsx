import { Box, Button, IconButton, Tooltip } from "@mui/material"
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined"
import LightModeOutlined from "@mui/icons-material/LightModeOutlined"
import TranslateRounded from "@mui/icons-material/TranslateRounded"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export default function PreferenceToggles() {
  const { locale, toggleLocale, themeMode, toggleThemeMode, t } =
    usePreferences()
  const isDark = themeMode === "dark"
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
      <Tooltip
        title={
          locale === "vi"
            ? "Switch to English (US units)"
            : "Chuyển sang Tiếng Việt (Hệ Mét)"
        }
      >
        <Button
          size="small"
          variant="outlined"
          onClick={toggleLocale}
          aria-label={t("common.switchLanguage")}
          startIcon={<TranslateRounded sx={{ fontSize: "16px !important" }} />}
          sx={{
            minHeight: 34,
            minWidth: 0,
            px: 1.25,
            py: 0.25,
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {locale.toUpperCase()}
        </Button>
      </Tooltip>
      <Tooltip
        title={isDark ? t("common.switchToLight") : t("common.switchToDark")}
      >
        <IconButton
          size="small"
          onClick={toggleThemeMode}
          aria-label={
            isDark ? t("common.switchToLight") : t("common.switchToDark")
          }
          sx={{
            minWidth: 36,
            minHeight: 36,
            border: 1,
            borderColor: "divider",
            borderRadius: "var(--corner-md)",
          }}
        >
          {isDark ? (
            <LightModeOutlined fontSize="small" />
          ) : (
            <DarkModeOutlined fontSize="small" />
          )}
        </IconButton>
      </Tooltip>
    </Box>
  )
}

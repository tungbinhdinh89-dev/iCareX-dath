import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { vi, type TranslationKey } from "@/lib/i18n/vi"
import { en } from "@/lib/i18n/en"
import {
  displayDistance,
  displayToKm,
  displayVolume,
  distanceUnitLabel,
  formatDate,
  formatMoney,
  formatMonth,
  formatNumber,
  formatRelativeTime,
  kmToDisplay,
  localizeEntryTitle,
  localizeEvaluationReason,
  localizeMessage,
  localizeVehicleType,
  storageDistance,
  storageVolume,
  unitSystemForLocale,
  volumeUnitLabel,
  type Locale,
  type ThemeMode,
  type UnitSystem,
} from "@/lib/i18n/formatters"

const LOCALE_KEY = "icarex.locale"
const THEME_KEY = "icarex.theme"

function readStoredLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_KEY) === "en" ? "en" : "vi"
  } catch {
    return "vi"
  }
}

function readStoredTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"
  } catch {
    return "light"
  }
}

type PreferencesContextValue = {
  locale: Locale
  unitSystem: UnitSystem
  themeMode: ThemeMode
  setLocale: (next: Locale) => void
  toggleLocale: () => void
  setThemeMode: (next: ThemeMode) => void
  toggleThemeMode: () => void
  t: (key: TranslationKey, params?: Record<string, string | number>) => string
  fmtNumber: (value: number, maxDecimals?: number) => string
  fmtMoney: (value: number) => string
  fmtDate: (isoDate: string) => string
  fmtMonth: (yyyyMm: string) => string
  fmtRelative: (iso?: string | null) => string
  fmtDistance: (value: number, vehicleUnit?: string) => string
  fmtKm: (km: number) => string
  fmtVolume: (liters: number) => string
  distValue: (value: number, vehicleUnit?: string) => number
  toStorageDist: (displayValue: number, vehicleUnit?: string) => number
  kmValue: (km: number) => number
  toStorageKm: (displayValue: number) => number
  volValue: (liters: number) => number
  toStorageVol: (displayValue: number) => number
  distUnit: (vehicleUnit?: string) => string
  volUnit: string
  vehicleTypeLabel: (type: string) => string
  entryTitleLabel: (kind: "fuel" | "service" | "odo", title: string) => string
  evalReason: (reasonCodes: string[] | undefined, fallback: string) => string
  localizeText: (message: string | undefined) => string | undefined
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) throw new Error("PreferencesProvider is required.")
  return ctx
}

export default function PreferencesProvider({
  children,
}: {
  children: ReactNode
}) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale)
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredTheme)

  const unitSystem = unitSystemForLocale(locale)

  useEffect(() => {
    document.documentElement.lang = locale
    try {
      localStorage.setItem(LOCALE_KEY, locale)
    } catch {
      /* Preference storage is optional. */
    }
  }, [locale])

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode
    document.documentElement.classList.toggle("dark", themeMode === "dark")
    try {
      localStorage.setItem(THEME_KEY, themeMode)
    } catch {
      /* Preference storage is optional. */
    }
  }, [themeMode])

  const setLocale = useCallback((next: Locale) => setLocaleState(next), [])
  const toggleLocale = useCallback(
    () => setLocaleState((prev) => (prev === "vi" ? "en" : "vi")),
    [],
  )
  const setThemeMode = useCallback((next: ThemeMode) => setThemeModeState(next), [])
  const toggleThemeMode = useCallback(
    () => setThemeModeState((prev) => (prev === "light" ? "dark" : "light")),
    [],
  )

  const dict = locale === "en" ? en : vi

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => {
      let text: string = dict[key] ?? vi[key] ?? key
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.split(`{${k}}`).join(String(v))
        }
      }
      return text
    },
    [dict],
  )

  const value = useMemo<PreferencesContextValue>(
    () => ({
      locale,
      unitSystem,
      themeMode,
      setLocale,
      toggleLocale,
      setThemeMode,
      toggleThemeMode,
      t,
      fmtNumber: (v, maxDecimals = 2) => formatNumber(v, locale, maxDecimals),
      fmtMoney: (v) => formatMoney(v, locale),
      fmtDate: (d) => formatDate(d, locale),
      fmtMonth: (m) => formatMonth(m, locale),
      fmtRelative: (iso) => formatRelativeTime(iso, locale),
      fmtDistance: (v, vehicleUnit) =>
        `${formatNumber(displayDistance(v, vehicleUnit, unitSystem), locale)} ${distanceUnitLabel(vehicleUnit, locale, unitSystem)}`,
      fmtKm: (km) =>
        `${formatNumber(kmToDisplay(km, unitSystem), locale)} ${unitSystem === "us" ? "mi" : "km"}`,
      fmtVolume: (liters) =>
        `${formatNumber(displayVolume(liters, unitSystem), locale)} ${volumeUnitLabel(locale, unitSystem)}`,
      distValue: (v, vehicleUnit) => displayDistance(v, vehicleUnit, unitSystem),
      toStorageDist: (v, vehicleUnit) => storageDistance(v, vehicleUnit, unitSystem),
      kmValue: (km) => kmToDisplay(km, unitSystem),
      toStorageKm: (v) => displayToKm(v, unitSystem),
      volValue: (liters) => displayVolume(liters, unitSystem),
      toStorageVol: (v) => storageVolume(v, unitSystem),
      distUnit: (vehicleUnit) => distanceUnitLabel(vehicleUnit, locale, unitSystem),
      volUnit: volumeUnitLabel(locale, unitSystem),
      vehicleTypeLabel: (type) => localizeVehicleType(type, locale),
      entryTitleLabel: (kind, title) => localizeEntryTitle(kind, title, locale),
      evalReason: (codes, fallback) => localizeEvaluationReason(codes, fallback, locale),
      localizeText: (msg) => localizeMessage(msg, locale),
    }),
    [locale, unitSystem, themeMode, setLocale, toggleLocale, setThemeMode, toggleThemeMode, t],
  )

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  )
}

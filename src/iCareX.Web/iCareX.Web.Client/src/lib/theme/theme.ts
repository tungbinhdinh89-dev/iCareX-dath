import { createTheme } from "@mui/material/styles"
import type { ThemeMode } from "@/lib/i18n/formatters"

export function makeTheme(mode: ThemeMode = "light") {
  const dark = mode === "dark"
  return createTheme({
    palette: {
      mode,
      primary: {
        main: dark ? "#34a874" : "#256b4e",
        dark: dark ? "#2c9264" : "#1d553e",
        light: dark ? "#5ec294" : "#eaf4ee",
      },
      background: {
        default: dark ? "#0b1120" : "#f6f8fa",
        paper: dark ? "#151f32" : "#ffffff",
      },
      text: {
        primary: dark ? "#f1f5f9" : "#0f172a",
        secondary: dark ? "#94a3b8" : "#475569",
      },
      divider: dark ? "#273549" : "#e2e8f0",
      success: { main: dark ? "#4ade80" : "#1f7a4c" },
      warning: { main: dark ? "#fbbf24" : "#9a5b13" },
      error: { main: dark ? "#f87171" : "#b91c1c" },
      info: { main: dark ? "#34a874" : "#256b4e" },
    },
    typography: {
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: 14,
      h4: {
        fontSize: "var(--title-size)",
        fontWeight: 650,
        letterSpacing: "-.035em",
        lineHeight: 1.35,
      },
      h5: {
        fontSize: "var(--text-title-size)",
        fontWeight: 650,
        letterSpacing: "-.025em",
      },
      h6: {
        fontSize: "var(--text-heading-size)",
        fontWeight: 600,
        letterSpacing: "-.02em",
      },
      subtitle1: { fontWeight: 600, fontSize: "var(--text-label-size)" },
      subtitle2: { fontWeight: 600, fontSize: "var(--text-small-size)" },
      body1: { fontSize: "var(--text-label-size)", lineHeight: 1.5 },
      body2: { fontSize: "var(--text-small-size)", lineHeight: 1.5 },
      caption: { fontSize: "var(--text-meta-size)", lineHeight: 1.5 },
      button: { textTransform: "none", fontWeight: 600 },
    },
    shape: { borderRadius: 6 },
    components: {
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: "var(--corner-md)",
            padding: "8px 16px",
            minHeight: 40,
            fontSize: "var(--text-small-size)",
            "&.Mui-disabled": { background: "var(--unknown-soft)", color: "var(--text-tertiary)" },
          },
          outlined: {
            borderColor: "var(--border-primary)",
            color: "var(--text-primary)",
            background: "var(--surface-bg)",
            "&:hover": {
              background: "var(--bg-faint)",
              borderColor: "var(--brand-primary)",
            },
          },
          text: { minWidth: 0 },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { backgroundImage: "none" } },
      },
      MuiCard: {
        styleOverrides: { root: { borderRadius: "var(--corner-lg)" } },
      },
      MuiTextField: { defaultProps: { size: "small", fullWidth: true } },
      MuiInputLabel: {
        defaultProps: { shrink: true },
        styleOverrides: {
          root: {
            position: "static",
            transform: "none",
            maxWidth: "100%",
            fontSize: "var(--text-meta-size)",
            fontWeight: 600,
            color: "var(--text-secondary)",
            marginBottom: "var(--space-xs)",
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: "var(--corner-md)",
            fontSize: "var(--text-small-size)",
            background: "var(--surface-bg)",
            minHeight: 40,
            "&.Mui-focused": { outline: "2px solid var(--brand-primary)", outlineOffset: 1 },
          },
          notchedOutline: { borderColor: "var(--border-primary)", "& legend": { display: "none" }, top: 0 },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: "var(--corner-full)",
            height: 28,
            fontSize: "var(--text-meta-size)",
            fontWeight: 500,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderColor: "var(--border-secondary)",
            fontSize: "var(--text-small-size)",
            padding: "12px 16px",
          },
          head: {
            background: "var(--bg-faint)",
            color: "var(--text-secondary)",
            fontWeight: 600,
            fontSize: "12.5px",
          },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { minWidth: 44, minHeight: 44 } },
      },
      MuiFormHelperText: {
        styleOverrides: { root: { marginLeft: 0, fontSize: "var(--text-meta-size)" } },
      },
      MuiDialog: {
        styleOverrides: { paper: { borderRadius: "var(--corner-panel)", margin: "var(--space-xl)", width: "calc(100% - var(--space-2xl))" } },
      },
      MuiDialogContent: {
        styleOverrides: { root: { padding: "var(--space-2xl)", "&:first-of-type": { paddingTop: "var(--space-2xl)" } } },
      },
      MuiDialogActions: {
        styleOverrides: { root: { padding: "var(--space-xl) var(--space-2xl) var(--space-2xl)", gap: "var(--space-md)", flexWrap: "wrap" } },
      },
      MuiTab: {
        styleOverrides: { root: { textTransform: "none", fontSize: "var(--text-small-size)", fontWeight: 500, minHeight: 48 } },
      },
      MuiAlert: {
        styleOverrides: { root: { borderRadius: "var(--corner-md)", fontSize: "var(--text-small-size)" } },
      },
      MuiTooltip: { defaultProps: { arrow: true } },
    },
  })
}

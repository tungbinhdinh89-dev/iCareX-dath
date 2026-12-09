import { useEffect, useState } from "react"
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material"
import CloseRounded from "@mui/icons-material/CloseRounded"
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import type { ReminderPreferenceResponse } from "@shared/maintenance-contracts"

export function NotificationSettingsDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { notify } = useGarage()
  const { t, locale } = usePreferences()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const runPush = async (enable: boolean) => {
    setBusy(true)
    setError("")
    try {
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !window.isSecureContext
      ) {
        throw new Error("Trình duyệt cần hỗ trợ Web Push và kết nối HTTPS.")
      }
      if (!enable) {
        await api.unsubscribePush()
        const registration = await navigator.serviceWorker.getRegistration("/")
        await (await registration?.pushManager.getSubscription())?.unsubscribe()
        notify("Đã tắt thông báo trình duyệt.", "info")
        return
      }
      const config = await api.pushConfiguration()
      if (!config.publicKey) {
        throw new Error("Máy chủ chưa cấu hình gửi thông báo trình duyệt.")
      }
      if ((await Notification.requestPermission()) !== "granted") {
        throw new Error("Bạn chưa cho phép trình duyệt hiển thị thông báo.")
      }
      await navigator.serviceWorker.register("/reminder-sw.js")
      const registration = await navigator.serviceWorker.ready
      await (await registration.pushManager.getSubscription())?.unsubscribe()
      const key = Uint8Array.from(
        atob(
          config.publicKey
            .replace(/-/g, "+")
            .replace(/_/g, "/")
            .padEnd(Math.ceil(config.publicKey.length / 4) * 4, "="),
        ),
        (c) => c.charCodeAt(0),
      )
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      })
      const json = subscription.toJSON()
      try {
        await api.subscribePush({
          endpoint: subscription.endpoint,
          p256dh: json.keys!.p256dh,
          auth: json.keys!.auth,
        })
      } catch (e) {
        await subscription.unsubscribe()
        throw e
      }
      notify("Đã bật thông báo bảo dưỡng cho phiên đăng nhập này.")
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể cập nhật cài đặt thông báo.",
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      fullWidth
      maxWidth="xs"
      aria-labelledby="notification-settings-title"
    >
      <DialogTitle className="dialog-header" component="div">
        <Box className="dialog-heading-icon">
          <NotificationsNoneOutlined />
        </Box>
        <Box>
          <Typography id="notification-settings-title" variant="h6" component="h2">
            {t("notif.settingsTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("notif.settingsSubtitle")}
          </Typography>
        </Box>
        <IconButton
          aria-label={t("common.close")}
          disabled={busy}
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="warning">{error}</Alert>}
          <Typography variant="body2" color="text.secondary">
            {t("notif.settingsDesc")}
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => void runPush(true)}
            >
              {t("notif.enablePush")}
            </Button>
            <Button
              variant="outlined"
              disabled={busy}
              onClick={() => void runPush(false)}
            >
              {t("notif.disablePush")}
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          {t("common.close")}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export function ReminderSnoozeDialog({
  planId,
  planTitle,
  onClose,
  onSaved,
}: {
  planId: string | null
  planTitle: string
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { notify } = useGarage()
  const { t, locale } = usePreferences()
  const [pref, setPref] = useState<ReminderPreferenceResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [snoozeUntil, setSnoozeUntil] = useState("")
  const [emailEnabled, setEmailEnabled] = useState(true)

  useEffect(() => {
    if (!planId) return
    let active = true
    setLoading(true)
    setError("")
    setSnoozeUntil("")
    api
      .reminderPreference(planId)
      .then((result) => {
        if (!active) return
        setPref(result)
        setEmailEnabled(result.emailEnabled)
      })
      .catch((e) => {
        if (active) {
          setError(
            e instanceof Error ? e.message : "Không thể tải tùy chọn nhắc nhở.",
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [planId])

  const savePreference = async (
    nextSnooze: string | null,
    nextEmail: boolean,
    message: string,
  ) => {
    if (!planId || !pref) return
    setBusy(true)
    setError("")
    try {
      await api.saveReminderPreference(planId, {
        ...pref,
        snoozedUntilUtc: nextSnooze,
        emailEnabled: nextEmail,
      })
      await onSaved()
      notify(message, "info")
      onClose()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể lưu tùy chọn nhắc nhở.",
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={!!planId}
      onClose={() => !busy && onClose()}
      fullWidth
      maxWidth="xs"
      aria-labelledby="reminder-snooze-title"
    >
      <DialogTitle className="dialog-header" component="div">
        <Box className="dialog-heading-icon">
          <NotificationsNoneOutlined />
        </Box>
        <Box>
          <Typography id="reminder-snooze-title" variant="h6" component="h2">
            {t("notif.snoozeTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {planTitle}
          </Typography>
        </Box>
        <IconButton
          aria-label={t("common.close")}
          disabled={busy}
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
            <CircularProgress size={24} aria-label="Loading" />
          </Box>
        ) : (
          <Stack spacing={2.5}>
            {error && <Alert severity="warning">{error}</Alert>}
            <TextField
              type="datetime-local"
              label={t("notif.snoozeUntilLabel")}
              value={snoozeUntil}
              onChange={(e) => setSnoozeUntil(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              disabled={busy || !pref}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={emailEnabled}
                  disabled={busy || !pref}
                  onChange={(_, checked) => setEmailEnabled(checked)}
                />
              }
              label={
                <Typography variant="body2">
                  {t("notif.emailForPlan")}
                </Typography>
              }
            />
            {pref?.snoozedUntilUtc && (
              <Alert severity="info">
                {new Date(pref.snoozedUntilUtc).toLocaleString(
                  locale === "en" ? "en-US" : "vi-VN",
                  {
                    timeZone: "Asia/Ho_Chi_Minh",
                  },
                )}
              </Alert>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {pref?.snoozedUntilUtc && (
          <Button
            color="inherit"
            disabled={busy || loading}
            onClick={() =>
              void savePreference(null, emailEnabled, "Đã bỏ tạm hoãn nhắc.")
            }
          >
            {t("notif.clearSnooze")}
          </Button>
        )}
        <Button onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="contained"
          disabled={busy || loading || !pref}
          onClick={() =>
            void savePreference(
              new Date(snoozeUntil || Date.now() + 86400000).toISOString(),
              emailEnabled,
              "Đã lưu tùy chọn nhắc bảo dưỡng.",
            )
          }
        >
          {busy ? t("common.saving") : t("notif.saveSnooze")}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default function ReminderInbox() {
  return null
}

import { useEffect, useRef, useState } from "react"
import { Alert, Box, Button, Chip, Stack, Typography, TextField } from "@mui/material"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage } from "@/lib/state/store"

export default function ReminderInbox() {
  const { session, notify, can } = useGarage()
  const navigate = useNavigate()
  const [snoozeUntil, setSnoozeUntil] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const seen = useRef<{ actor: string; ids: Set<string> } | null>(null)
  const query = useQuery({ queryKey: ["reminder-inbox", session?.id], queryFn: ({ signal }) => api.reminderInbox(signal), enabled: !!session?.emailVerified, refetchInterval: 60000, retry: false })
  const rows = query.data?.filter(n => can("maintenance_plan.read", n.vehicleId)) ?? []
  useEffect(() => {
    if (!session || !query.data) return
    if (seen.current?.actor !== session.id) {
      seen.current = { actor: session.id, ids: new Set(query.data.map(n => n.id)) }
      return
    }
    const fresh = query.data.filter(n => !seen.current!.ids.has(n.id) && !n.readAtUtc && can("maintenance_plan.read", n.vehicleId))
    query.data.forEach(n => seen.current!.ids.add(n.id))
    if (fresh.length) notify(`Có ${fresh.length} thông báo bảo dưỡng mới. Mở chuông để xem.`, fresh.some(n => n.status === "Overdue") ? "error" : "warning")
  }, [query.data, session?.id, notify, can])
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError("")
    try { await work(); await query.refetch() }
    catch (e) { setError(e instanceof Error ? e.message : "Không thể cập nhật thông báo.") }
    finally { setBusy(false) }
  }
  const push = async (enable: boolean) => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !window.isSecureContext)
      throw new Error("Trình duyệt cần hỗ trợ Web Push và kết nối HTTPS.")
    if (!enable) {
      await api.unsubscribePush()
      const registration = await navigator.serviceWorker.getRegistration("/")
      await (await registration?.pushManager.getSubscription())?.unsubscribe()
      notify("Đã tắt thông báo trình duyệt.", "info"); return
    }
    const config = await api.pushConfiguration()
    if (!config.publicKey) throw new Error("Máy chủ chưa cấu hình gửi thông báo trình duyệt.")
    if (await Notification.requestPermission() !== "granted") throw new Error("Bạn chưa cho phép trình duyệt hiển thị thông báo.")
    await navigator.serviceWorker.register("/reminder-sw.js")
    const registration = await navigator.serviceWorker.ready
    await (await registration.pushManager.getSubscription())?.unsubscribe()
    const key = Uint8Array.from(atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(config.publicKey.length / 4) * 4, "=")), c => c.charCodeAt(0))
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    const json = subscription.toJSON()
    try { await api.subscribePush({ endpoint: subscription.endpoint, p256dh: json.keys!.p256dh, auth: json.keys!.auth }) }
    catch (e) { await subscription.unsubscribe(); throw e }
    notify("Đã bật thông báo bảo dưỡng cho phiên đăng nhập này.")
  }
  return <Box className="notification-section">
    <Typography className="section-kicker">LỊCH SỬ NHẮC BẢO DƯỠNG · {rows.filter(n => !n.readAtUtc).length} CHƯA ĐỌC</Typography>
    <Stack direction="row" spacing={1} sx={{ my: 1, flexWrap: "wrap" }}>
      <Button disabled={busy} onClick={() => void run(() => push(true))}>Bật thông báo trình duyệt</Button>
      <Button disabled={busy} onClick={() => void run(() => push(false))}>Tắt</Button>
    </Stack>
    {(error || query.error) && <Alert severity="warning">{error || "Chưa tải được lịch sử nhắc bảo dưỡng."}</Alert>}
    {!!rows.length && <TextField type="datetime-local" label="Nhắc lại vào (để trống: sau 24 giờ)" value={snoozeUntil} onChange={e => setSnoozeUntil(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth sx={{ my: 2 }} />}
    {!rows.length && <Typography variant="body2" color="text.secondary">Chưa có thông báo nhắc bảo dưỡng.</Typography>}
    {rows.slice(0, 10).map(n => <Box key={n.id} sx={{ borderTop: 1, borderColor: "divider", py: 1.5 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Typography variant="subtitle2">{n.title}</Typography>
        <Chip size="small" color={n.status === "Overdue" ? "error" : "warning"} label={n.status === "Overdue" ? "Quá hạn" : n.status === "Due" ? "Đến hạn" : "Sắp đến hạn"} />
      </Stack>
      <Typography variant="caption">{new Date(n.createdAtUtc).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</Typography>
      <Stack direction="row" spacing={1} flexWrap="wrap">
        <Button onClick={() => navigate("/reminders")}>Xem kế hoạch</Button>
        <Button disabled={busy || !!n.readAtUtc} onClick={() => void run(() => api.readReminder(n.id))}>{n.readAtUtc ? "Đã đọc" : "Đánh dấu đã đọc"}</Button>
        <Button disabled={busy} onClick={() => void run(async () => { const pref = await api.reminderPreference(n.planId); await api.saveReminderPreference(n.planId, { ...pref, snoozedUntilUtc: new Date(snoozeUntil || Date.now() + 86400000).toISOString() }); notify("Đã tạm hoãn đến thời điểm đã chọn.", "info") })}>Nhắc lại sau</Button>
        <Button disabled={busy} onClick={() => void run(async () => { const pref = await api.reminderPreference(n.planId); await api.saveReminderPreference(n.planId, { ...pref, snoozedUntilUtc: null }); notify("Đã bỏ tạm hoãn nhắc.", "info") })}>Bỏ tạm hoãn</Button>
        <Button disabled={busy} onClick={() => void run(async () => { const pref = await api.reminderPreference(n.planId); await api.saveReminderPreference(n.planId, { ...pref, emailEnabled: !pref.emailEnabled }); notify(pref.emailEnabled ? "Đã tắt email cho kế hoạch này." : "Đã bật email cho kế hoạch này.", "info") })}>Bật/tắt email</Button>
      </Stack>
    </Box>)}
  </Box>
}

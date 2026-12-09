import { useEffect, useRef, useState } from "react"
import {
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  IconButton,
  Popover,
  Tooltip,
  Typography,
} from "@mui/material"
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined"
import SettingsOutlined from "@mui/icons-material/SettingsOutlined"
import BuildOutlined from "@mui/icons-material/BuildOutlined"
import PeopleOutlineRounded from "@mui/icons-material/PeopleOutlineRounded"
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import {
  NotificationSettingsDialog,
  ReminderSnoozeDialog,
} from "@/components/ReminderInbox"
import { api } from "@/lib/apis/iCareXApi"
import { planNeedsAttention } from "@/lib/models/garage"
import { useGarage } from "@/lib/state/store"
import useInvitationInbox from "@/lib/state/useInvitationInbox"

function relativeTime(iso?: string | null): string {
  if (!iso) return ""
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return "Vừa xong"
  if (mins < 60) return `${mins} phút trước`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} giờ trước`
  const days = Math.floor(hours / 24)
  if (days === 1) return "Hôm qua"
  if (days < 7) return `${days} ngày trước`
  return new Date(iso).toLocaleDateString("vi-VN")
}

type FeedItem = {
  key: string
  kind: "reminder" | "plan" | "invitation"
  title: string
  description: string
  timeLabel: string
  timestamp: number
  unread: boolean
  tone: "amber" | "red" | "green"
  reminderId?: string
  planId?: string
  planTitle?: string
  to: string
}

export default function NotificationCenter() {
  const { session, data, can, notify } = useGarage()
  const invitations = useInvitationInbox()
  const navigate = useNavigate()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [tab, setTab] = useState<"all" | "unread">("all")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [snoozeTarget, setSnoozeTarget] = useState<{
    planId: string
    planTitle: string
  } | null>(null)
  const seen = useRef<{ actor: string; ids: Set<string> } | null>(null)

  const inboxQuery = useQuery({
    queryKey: ["reminder-inbox", session?.id],
    queryFn: ({ signal }) => api.reminderInbox(signal),
    enabled: !!session?.emailVerified,
    refetchInterval: 60000,
    retry: false,
  })

  const reminderRows =
    inboxQuery.data?.filter((n) => can("maintenance_plan.read", n.vehicleId)) ??
    []

  useEffect(() => {
    if (!session || !inboxQuery.data) return
    if (seen.current?.actor !== session.id) {
      seen.current = {
        actor: session.id,
        ids: new Set(inboxQuery.data.map((n) => n.id)),
      }
      return
    }
    const fresh = inboxQuery.data.filter(
      (n) =>
        !seen.current!.ids.has(n.id) &&
        !n.readAtUtc &&
        can("maintenance_plan.read", n.vehicleId),
    )
    inboxQuery.data.forEach((n) => seen.current!.ids.add(n.id))
    if (fresh.length) {
      notify(
        `Có ${fresh.length} thông báo bảo dưỡng mới. Mở chuông để xem.`,
        fresh.some((n) => n.status === "Overdue") ? "error" : "warning",
      )
    }
  }, [inboxQuery.data, session?.id, notify, can])

  const reminderPlanIds = new Set(reminderRows.map((n) => n.planId))
  const attentionPlans = data?.settings.reminders
    ? data.plans.filter(
        (p) =>
          planNeedsAttention(p) &&
          can("maintenance_plan.read", p.vehicleId) &&
          !reminderPlanIds.has(p.id),
      )
    : []

  const items: FeedItem[] = [
    ...reminderRows.slice(0, 15).map((n): FeedItem => {
      const vehicleName = data?.vehicles.find(
        (v) => v.id === n.vehicleId,
      )?.name
      return {
        key: `rem-${n.id}`,
        kind: "reminder",
        title:
          n.status === "Overdue"
            ? "Quá hạn bảo dưỡng"
            : n.status === "Due"
              ? "Đến hạn bảo dưỡng"
              : "Sắp đến hạn bảo dưỡng",
        description: vehicleName ? `${vehicleName} — ${n.title}` : n.title,
        timeLabel: relativeTime(n.createdAtUtc),
        timestamp: new Date(n.createdAtUtc).getTime(),
        unread: !n.readAtUtc,
        tone: n.status === "Overdue" ? "red" : "amber",
        reminderId: n.id,
        planId: n.planId,
        planTitle: n.title,
        to: "/reminders",
      }
    }),
    ...(invitations.data ?? []).map((invite): FeedItem => ({
      key: `inv-${invite.id}`,
      kind: "invitation",
      title: "Lời mời chia sẻ xe",
      description: `${invite.invitedByName} mời bạn tham gia quản lý ${invite.vehicleName}.`,
      timeLabel: `Hết hạn ${new Date(invite.expiresAtUtc).toLocaleDateString("vi-VN")}`,
      timestamp: Date.now() - 1000,
      unread: true,
      tone: "green",
      to: "/sharing",
    })),
    ...attentionPlans.map((plan): FeedItem => {
      const vehicleName = data?.vehicles.find(
        (v) => v.id === plan.vehicleId,
      )?.name
      const isOverdue = plan.evaluation.status === "Overdue"
      return {
        key: `plan-${plan.id}`,
        kind: "plan",
        title: isOverdue
          ? "Quá hạn bảo dưỡng"
          : plan.evaluation.status === "Due"
            ? "Đến hạn bảo dưỡng"
            : "Sắp đến hạn bảo dưỡng",
        description: vehicleName
          ? `${vehicleName} — ${plan.title}`
          : plan.title,
        timeLabel: plan.evaluation.reason,
        timestamp: 0,
        unread: true,
        tone: isOverdue ? "red" : "amber",
        planId: plan.id,
        planTitle: plan.title,
        to: "/reminders",
      }
    }),
  ].sort((a, b) => Number(b.unread) - Number(a.unread) || b.timestamp - a.timestamp)

  const unreadCount = items.filter((item) => item.unread).length
  const visible = tab === "unread" ? items.filter((i) => i.unread) : items

  const openItem = async (item: FeedItem) => {
    setAnchor(null)
    if (item.reminderId && item.unread) {
      try {
        await api.readReminder(item.reminderId)
        await inboxQuery.refetch()
      } catch {
        /* Navigation still proceeds if marking read fails. */
      }
    }
    navigate(item.to)
  }

  return (
    <>
      <Tooltip title="Thông báo">
        <IconButton
          aria-label={`Thông báo, ${unreadCount} chưa đọc`}
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <Badge badgeContent={unreadCount} color="error" max={99}>
            <NotificationsNoneOutlined />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        keepMounted
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            className: "notification-center",
            role: "dialog",
            "aria-label": "Trung tâm thông báo",
          },
        }}
      >
        <Box className="notification-heading">
          <Typography variant="h6">Thông báo</Typography>
          <Tooltip title="Cài đặt thông báo trình duyệt">
            <IconButton
              size="small"
              aria-label="Cài đặt thông báo"
              onClick={() => {
                setAnchor(null)
                setSettingsOpen(true)
              }}
            >
              <SettingsOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        <Box className="notification-tabs" role="tablist" aria-label="Lọc thông báo">
          <Button
            role="tab"
            aria-selected={tab === "all"}
            className={`notification-tab${tab === "all" ? " active" : ""}`}
            onClick={() => setTab("all")}
          >
            Tất cả
          </Button>
          <Button
            role="tab"
            aria-selected={tab === "unread"}
            className={`notification-tab${tab === "unread" ? " active" : ""}`}
            onClick={() => setTab("unread")}
          >
            Chưa đọc ({unreadCount})
          </Button>
        </Box>
        <Divider />
        <Box className="notification-list">
          {(inboxQuery.error || invitations.error) && (
            <Alert
              severity="warning"
              sx={{ m: 1 }}
              action={
                <Button
                  size="small"
                  onClick={() => {
                    void inboxQuery.refetch()
                    void invitations.refetch()
                  }}
                >
                  Thử lại
                </Button>
              }
            >
              Chưa tải được đầy đủ thông báo.
            </Alert>
          )}
          {visible.length ? (
            visible.map((item) => (
              <Box
                key={item.key}
                className={`notification-item${item.unread ? " is-unread" : ""}`}
              >
                <Box className={`icon-box ${item.tone}`}>
                  {item.kind === "invitation" ? (
                    <PeopleOutlineRounded />
                  ) : (
                    <BuildOutlined />
                  )}
                </Box>
                <Box className="notification-item-body">
                  <Typography variant="subtitle2" sx={{ lineHeight: 1.35 }}>
                    {item.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontSize: 13, mt: 0.25 }}
                  >
                    {item.description}
                  </Typography>
                  {item.timeLabel && (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: "block", mt: 0.5 }}
                    >
                      {item.timeLabel}
                    </Typography>
                  )}
                  <Box className="notification-item-actions">
                    <Button
                      size="small"
                      onClick={() => void openItem(item)}
                    >
                      {item.kind === "invitation" ? "Xem lời mời" : "Xem kế hoạch"}
                    </Button>
                    {item.kind === "reminder" && item.planId && (
                      <Button
                        size="small"
                        color="inherit"
                        onClick={() => {
                          setAnchor(null)
                          setSnoozeTarget({
                            planId: item.planId!,
                            planTitle: item.planTitle ?? item.title,
                          })
                        }}
                      >
                        Nhắc lại
                      </Button>
                    )}
                  </Box>
                </Box>
                {item.unread && (
                  <Box
                    className="notification-unread-dot"
                    aria-label="Chưa đọc"
                  />
                )}
              </Box>
            ))
          ) : (
            <Box className="notification-empty">
              <Typography variant="body2" color="text.secondary">
                {tab === "unread"
                  ? "Bạn đã xem hết thông báo."
                  : "Chưa có thông báo nào."}
              </Typography>
            </Box>
          )}
        </Box>
        <Box className="notification-footer">
          <Button
            size="small"
            fullWidth
            onClick={() => {
              setAnchor(null)
              navigate("/reminders")
            }}
          >
            Xem tất cả thông báo
          </Button>
        </Box>
      </Popover>
      <NotificationSettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
      <ReminderSnoozeDialog
        planId={snoozeTarget?.planId ?? null}
        planTitle={snoozeTarget?.planTitle ?? ""}
        onClose={() => setSnoozeTarget(null)}
        onSaved={async () => {
          await inboxQuery.refetch()
        }}
      />
    </>
  )
}

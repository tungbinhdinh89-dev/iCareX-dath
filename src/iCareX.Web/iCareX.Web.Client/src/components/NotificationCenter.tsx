import ReminderInbox from "@/components/ReminderInbox"
import { useState } from "react"
import {
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  IconButton,
  ListItemButton,
  ListItemText,
  Popover,
  Tooltip,
  Typography,
} from "@mui/material"
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import { useNavigate } from "react-router"
import { planNeedsAttention } from "@/lib/models/garage"
import { useGarage } from "@/lib/state/store"
import useInvitationInbox from "@/lib/state/useInvitationInbox"

export default function NotificationCenter() {
  const { data, can } = useGarage()
  const invitations = useInvitationInbox()
  const navigate = useNavigate()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const plans = data?.settings.reminders
    ? data.plans.filter(
        (p) =>
          planNeedsAttention(p) && can("maintenance_plan.read", p.vehicleId),
      )
    : []
  const count = plans.length + (invitations.data?.length ?? 0)
  const go = (to: string) => {
    setAnchor(null)
    navigate(to)
  }
  return (
    <>
      <Tooltip title="Thông báo">
        <IconButton
          aria-label={`Thông báo, ${count} mục cần chú ý`}
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <Badge badgeContent={count} color="error">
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
          <Typography variant="body2" color="text.secondary">
            Nhắc lịch bảo dưỡng và lời mời chia sẻ xe.
          </Typography>
        </Box>
        <Divider />
        <ReminderInbox />
        <Divider />
        <Box className="notification-section">
          <Typography className="section-kicker">
            BẢO DƯỠNG · {plans.length}
          </Typography>
          {plans.length ? (
            <>
              {plans.slice(0, 3).map((plan) => (
                <ListItemButton key={plan.id} onClick={() => go("/reminders")}>
                  <ListItemText
                    primary={plan.title}
                    secondary={
                      data?.vehicles.find((v) => v.id === plan.vehicleId)?.name
                    }
                  />
                  <ChevronRightRounded fontSize="small" />
                </ListItemButton>
              ))}
              <Button onClick={() => go("/reminders")}>
                Xem nhắc bảo dưỡng
              </Button>
            </>
          ) : (
            <Typography
              className="notification-empty"
              variant="body2"
              color="text.secondary"
            >
              Chưa có kế hoạch cần chú ý trong phạm vi quyền của bạn.
            </Typography>
          )}
        </Box>
        <Divider />
        <Box className="notification-section">
          <Typography className="section-kicker">
            LỜI MỜI CHIA SẺ · {invitations.data?.length ?? 0}
          </Typography>
          {invitations.isPending ? (
            <Typography variant="body2" sx={{ p: 1 }}>
              Đang kiểm tra lời mời…
            </Typography>
          ) : invitations.error ? (
            <Alert
              severity="warning"
              action={
                <Button onClick={() => void invitations.refetch()}>
                  Thử lại
                </Button>
              }
            >
              Chưa tải được lời mời.
            </Alert>
          ) : invitations.data?.length ? (
            <>
              {invitations.data.slice(0, 3).map((invite) => (
                <ListItemButton key={invite.id} onClick={() => go("/sharing")}>
                  <ListItemText
                    primary={invite.vehicleName}
                    secondary={`Từ ${invite.invitedByName}`}
                  />
                  <ChevronRightRounded fontSize="small" />
                </ListItemButton>
              ))}
              <Button onClick={() => go("/sharing")}>Xem tất cả lời mời</Button>
            </>
          ) : (
            <Typography
              className="notification-empty"
              variant="body2"
              color="text.secondary"
            >
              Bạn đã xem hết lời mời đang chờ.
            </Typography>
          )}
        </Box>
      </Popover>
    </>
  )
}

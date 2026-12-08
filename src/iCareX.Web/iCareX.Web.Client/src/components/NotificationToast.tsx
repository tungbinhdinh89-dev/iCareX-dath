import { Alert, AlertTitle, Snackbar } from "@mui/material"

export type NotificationType = "success" | "error" | "warning" | "info"

export type ToastNotification = {
  id: string
  text: string
  severity: NotificationType
}

const notificationStyles = {
  success: { title: "Thành công", duration: 3000, color: "#2F6B4A" },
  info: { title: "Thông tin", duration: 3000, color: "#1565C0" },
  warning: { title: "Cảnh báo", duration: 5000, color: "#9A4D00" },
  error: { title: "Có lỗi xảy ra", duration: 5000, color: "#C62828" },
} as const

export default function NotificationToast({
  notification,
  onClose,
}: {
  notification: ToastNotification | null
  onClose: () => void
}) {
  const type = notification?.severity ?? "success"
  const style = notificationStyles[type]

  return (
    <Snackbar
      key={notification?.id}
      open={!!notification}
      anchorOrigin={{ vertical: "top", horizontal: "right" }}
      autoHideDuration={style.duration}
      resumeHideDuration={style.duration}
      onClose={(_, reason) => {
        if (reason !== "clickaway") onClose()
      }}
      sx={{
        top: { xs: "max(16px, env(safe-area-inset-top))", sm: 24 },
        right: { xs: 16, sm: 24 },
        left: { xs: 16, sm: "auto" },
        bottom: "auto",
        maxWidth: { sm: 420 },
      }}
    >
      <Alert
        severity={type}
        variant="filled"
        role={type === "error" || type === "warning" ? "alert" : "status"}
        onClose={onClose}
        closeText="Đóng thông báo"
        sx={{
          width: "100%",
          bgcolor: style.color,
          color: "#FFFFFF",
          boxShadow: 4,
          alignItems: "flex-start",
          "& .MuiAlert-message": { minWidth: 0, overflowWrap: "anywhere" },
          "& .MuiAlert-action .MuiIconButton-root": { minWidth: 44, minHeight: 44 },
        }}
      >
        <AlertTitle sx={{ fontWeight: 600 }}>{style.title}</AlertTitle>
        {notification?.text}
      </Alert>
    </Snackbar>
  )
}

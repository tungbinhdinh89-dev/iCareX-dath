import { Box, Button, Typography } from "@mui/material"
import { Link } from "react-router"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export default function HelpPage() {
  const { t, locale } = usePreferences()
  const steps =
    locale === "en"
      ? [
          [
            "01",
            "Manage vehicles",
            "Add vehicles, update specs, and track mileage on each vehicle's detail page.",
            "/vehicles",
            "Open vehicles",
          ],
          [
            "02",
            "Log fuel & repairs",
            "Record fill-ups, expenses, and repairs under Vehicle Management.",
            "/fuel",
            "Open fuel log",
          ],
          [
            "03",
            "Set maintenance plans",
            "Owners and Managers create plans. The header bell summarizes upcoming reminders and invitations.",
            "/maintenance-plans",
            "Open plans",
          ],
          [
            "04",
            "Share vehicle access",
            "Open email invitations to respond. Owners manage members; Managers view members, Contributors edit their own entries, Viewers are read-only.",
            "/sharing",
            "Open sharing",
          ],
        ]
      : [
          [
            "01",
            "Quản lý phương tiện",
            "Thêm xe, cập nhật thông tin và theo dõi ODO tại trang chi tiết.",
            "/vehicles",
            "Mở danh sách xe",
          ],
          [
            "02",
            "Ghi nhiên liệu & sửa chữa",
            "Ghi nhiên liệu, chi phí và các lần sửa chữa tại nhóm Quản lý phương tiện.",
            "/fuel",
            "Mở nhật ký nhiên liệu",
          ],
          [
            "03",
            "Thiết lập lịch bảo dưỡng",
            "Owner và Manager thiết lập kế hoạch. Chuông trên header tổng hợp các kế hoạch cần chú ý và lời mời.",
            "/maintenance-plans",
            "Mở kế hoạch",
          ],
          [
            "04",
            "Chia sẻ quyền quản lý xe",
            "Mở lời mời từ email để phản hồi. Chủ xe quản lý thành viên; Manager chỉ xem danh sách, Contributor sửa bản ghi của mình, Viewer chỉ đọc.",
            "/sharing",
            "Mở chia sẻ phương tiện",
          ],
        ]
  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography className="section-kicker">{t("help.kicker")}</Typography>
          <Typography variant="h4" component="h1">
            {t("help.title")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t("help.subtitle")}
          </Typography>
        </Box>
      </Box>
      <Box className="help-grid">
        {steps.map(([step, title, description, to, label]) => (
          <Box className="panel help-card" key={step}>
            <Typography className="help-step">{step}</Typography>
            <Typography variant="h6">{title}</Typography>
            <Typography color="text.secondary">{description}</Typography>
            <Button component={Link} to={to}>
              {label}
            </Button>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

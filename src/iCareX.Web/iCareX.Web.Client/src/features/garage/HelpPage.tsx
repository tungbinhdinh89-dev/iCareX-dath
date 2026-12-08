import { Box, Button, Typography } from "@mui/material"
import { Link } from "react-router"

export default function HelpPage() {
  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography className="section-kicker">BẮT ĐẦU VỚI ICAREX</Typography>
          <Typography variant="h4" component="h1">
            Bạn cần hỗ trợ điều gì?
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Đi theo hành trình chăm sóc phương tiện của bạn.
          </Typography>
        </Box>
      </Box>
      <Box className="help-grid">
        {[
          [
            "01",
            "Quản lý phương tiện",
            "Thêm xe, cập nhật thông tin và theo dõi ODO tại trang chi tiết.",
            "/vehicles",
            "Mở danh sách xe",
          ],
          [
            "02",
            "Ghi nhận hành trình",
            "Ghi nhiên liệu, chi phí và các lần sửa chữa tại nhóm Quản lý phương tiện.",
            "/fuel",
            "Mở nhật ký nhiên liệu",
          ],
          [
            "03",
            "Chủ động bảo dưỡng",
            "Owner và Manager thiết lập kế hoạch. Chuông trên header tổng hợp các kế hoạch cần chú ý và lời mời.",
            "/maintenance-plans",
            "Mở kế hoạch",
          ],
          [
            "04",
            "Chia sẻ đúng quyền",
            "Mở lời mời từ email để phản hồi. Chủ xe quản lý thành viên; Manager chỉ xem danh sách, Contributor sửa bản ghi của mình, Viewer chỉ đọc.",
            "/sharing",
            "Mở chia sẻ phương tiện",
          ],
        ].map(([step, title, description, to, label]) => (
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

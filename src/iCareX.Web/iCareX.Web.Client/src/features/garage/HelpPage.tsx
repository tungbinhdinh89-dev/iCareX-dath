import { Box, Button, Typography } from "@mui/material"
import { Link } from "react-router"

export default function HelpPage() {
  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography className="section-kicker">HƯỚNG DẪN SỬ DỤNG</Typography>
          <Typography variant="h4" component="h1">
            Hướng dẫn nhanh
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Các bước cơ bản để quản lý xe và chia sẻ với người khác.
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

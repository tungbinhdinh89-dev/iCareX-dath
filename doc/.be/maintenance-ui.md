# Maintenance UI — T07 / #70

Frontend quản lý kế hoạch qua API T05/T06: danh sách, chi tiết, tạo/sửa,
pause/resume và xóa có version. Không đổi backend, DTO hoặc schema.

## Contract và hành vi

- Garage tải danh sách/evaluation chỉ cho xe có `maintenance_plan.read` trong
  permission snapshot của tài khoản hiện tại. Owner/Manager quản lý; Contributor/
  Viewer không đọc/ghi kế hoạch theo contract hiện hành. Archive chặn mutation.
- Năm trạng thái, reason, ngày/km còn lại, ngày đo ODO, stale/paused/archive
  lấy từ evaluator backend; không suy trạng thái từ ODO/ngày của trình duyệt.
  Đánh giá được tải lại sau mutation và mỗi 60 giây khi query hoạt động.
- RHF/Zod form hỗ trợ Time/Distance/Either, TrackingStart/LastMaintenance.
  Đổi mode xóa giá trị ẩn; whitelist transport gửi các chiều không dùng là null.
  Baseline chỉ là cấu hình kế hoạch, không tạo dịch vụ/chi phí.
- Lỗi validation/mạng giữ draft. 409 giữ input và yêu cầu lấy version mới một
  cách tường minh; hiển thị cấu hình server để đối chiếu trước khi gửi lại.
  Khi đã nhận thành công nhưng refetch thất bại, khóa gửi lại và cho tải lại.
  Nếu mất phản hồi mutation, không báo thành công; hướng dẫn kiểm tra danh sách.
- Query chi tiết có account/vehicle/plan key; logout/login xóa cache. Garage
  refetch kiểm tra actor trước và sau request. Server vẫn quyết định quyền.
- UI chặn xóa khi evaluation có completion; backend kiểm tra toàn bộ lịch sử
  và là nguồn quyết định cuối cùng. Xóa dùng version lúc mở xác nhận.

## Kiểm chứng

`pnpm typecheck`, `pnpm test` (31/31), `pnpm build`,
`python tools/contracts/generate_typescript.py --check`.
Build còn cảnh báo bundle trên 500 kB.

Browser: `tools/e2e/maintenance-ui.cjs` dùng Chrome/Playwright, API thật cổng
5170, UI 8470 và PostgreSQL 18 tạm trong container `icarex-t07-db` cổng 55470.
Không chạy script này với DB NAS hoặc môi trường có dữ liệu thật. Script tạo
tài khoản/xe/plan riêng; chỉ fixture membership và lịch sử được chèn trực tiếp
vào container tạm. Không ghi cookie/token/password vào bằng chứng.
Thiết lập `PLAYWRIGHT_MODULE` nếu Playwright không nằm trong module resolution;
`CHROME_PATH` tùy chọn. Apply migrations trước khi chạy, API Development với
SMTP tắt, frontend `ICAREX_API_URL=http://127.0.0.1:5170`, `PORT=8470`.

Bằng chứng và kết quả browser: [evidence/maintenance-70](evidence/maintenance-70).
T08 completion UI, worker và inbox thông báo nằm ngoài phạm vi T07.
PR chờ owner review; chưa triển khai production.

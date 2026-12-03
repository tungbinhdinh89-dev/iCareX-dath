# T02 — thao tác chi phí theo quyền (#64)

## Thay đổi

- GarageProvider mở form fuel/service theo quyền create/update và resource
  authorship; xác nhận xóa dùng quyền delete, không còn chỉ cho ODO.
- Bảng lịch sử desktop và thẻ mobile kiểm tra update/delete riêng.
- Xác nhận xóa recheck quyền trước gửi; không đóng dialog trong lúc đang xóa.
- Sửa nhãn Thêm nhiên liệu / Thêm dịch vụ. Giữ nguyên Shared DTO, backend
  authorization, transaction, RequestId/replay và version; không có migration.

## Browser acceptance

Script: `tools/e2e/records-permissions.cjs`. Dùng Chrome headless qua Playwright,
React/Vite thật, HTTP API thật, PostgreSQL 18 riêng. Không stub API response;
chỉ chặn phản hồi một POST fuel sau khi backend đã commit để mô phỏng mất mạng.
Fixture xác thực email và tạo membership trực tiếp chỉ trên container thử nghiệm.

Kịch bản:

1. Tạo Owner/Manager/Contributor/Viewer và xe test.
2. Owner ghi fuel 200.000 VNĐ/10 lít tại ODO 10.100, mất phản hồi sau commit,
   giữ form và retry cùng RequestId: DB chỉ một fuel.
3. Service hai dòng Maintenance 150.000 + Repair 100.000 tại ODO 10.200:
   reload hiển thị 450.000 VNĐ và current ODO 10.200.
4. Viewer không có nút ghi; Contributor không có action sửa fuel của Owner.
5. Mỗi Owner/Manager/Contributor thêm/sửa/xóa fuel và service qua UI; validation
   ODO dưới baseline giữ input; cuối cùng DB còn hai giao dịch ban đầu.
6. Kiểm pending, dialog close disabled và layout 1440/768/360.

## Tái lập trên database riêng

Không chạy script trên NAS hoặc app production. Script cố định API port 5164,
frontend 8464, container `icarex-t02-db`, PostgreSQL port loopback 55464.
Các password trong hướng dẫn chỉ là fixture public cho container thử nghiệm.

```powershell
docker run --rm -d --name icarex-t02-db -e POSTGRES_PASSWORD=t02-isolated-test -p 127.0.0.1:55464:5432 postgres:18-alpine
$env:ConnectionStrings__iCareX='Host=127.0.0.1;Port=55464;Database=postgres;Username=postgres;Password=t02-isolated-test'
dotnet tool restore
dotnet restore iCareX.slnx
dotnet tool run dotnet-ef database update --project src/iCareX.Infrastructure --startup-project src/iCareX.Web/iCareX.Web.Api
$env:ASPNETCORE_ENVIRONMENT='Development'
$env:ASPNETCORE_URLS='http://127.0.0.1:5164'
$env:AccountEmail__Host=''
$env:AccountEmail__PublicBaseUrl='http://127.0.0.1:8464'
dotnet run --project src/iCareX.Web/iCareX.Web.Api --no-launch-profile
# Terminal riêng, từ Client: PORT=8464, ICAREX_API_URL=http://127.0.0.1:5164
# rồi pnpm dev. Giữ preview hiện có trên port khác nguyên trạng.
# Terminal từ root, trỏ PLAYWRIGHT_MODULE tới package Playwright được cài riêng.
# CHROME_PATH tùy chọn nếu Chrome không nằm ở đường dẫn mặc định Windows.
New-Item -ItemType Directory -Force .tmp | Out-Null
node tools/e2e/records-permissions.cjs
# Sau khi dừng API/FE test:
docker stop icarex-t02-db
```

Script ghi `.tmp/t02-browser-results.json` và ảnh `.tmp/t02-*.png`.
Đây là acceptance tập trung cho records, không phải chứng nhận toàn bộ app.

## Kết quả ngày 03/12/2026

- Frontend typecheck: Passed; Node tests: 27/27 Passed; production build: Passed,
  còn cảnh báo bundle >500 kB đã tồn tại.
- Backend unit: 60/60 Passed.
- PostgreSQL: cả bốn ca trong CostRecordTests Passed (replay/update/delete/
  Contributor scope; concurrent retry/rollback; invalid plan/archive/revoke;
  authenticated reload/manual source guard).
- Solution build Passed; 1 MSB3061 warning do API test đang chạy giữ apphost.
  Không thay đổi backend trong ticket này.
- Shared generator --check Passed.
- Chrome browser script Passed: tất cả 9 nhóm assertion trong
  [browser-results.json](evidence/records-64/browser-results.json).
- Ảnh: [Owner](evidence/records-64/owner.png),
  [Contributor](evidence/records-64/contributor.png),
  [Viewer](evidence/records-64/viewer.png),
  [360px](evidence/records-64/mobile-360.png),
  [768px](evidence/records-64/tablet-768.png).

Không thay schema hoặc migrate database live. Chưa chạy toàn bộ integration
suite vì chỉ frontend thay đổi; không suy kết quả của ca khác từ bốn ca chi phí.

# Completion bảo dưỡng — T08 / #72

## API và quyền

Không thêm endpoint hoặc DTO: dùng `POST/PUT /api/v1/vehicles/{vehicleId}/service-records`
với `ServiceWriteRequest.items[].planId`. Chỉ `Maintenance` được liên kết plan
cùng xe; `Repair` có planId bị 400. Maintenance không liên kết và Repair chỉ ghi
lịch sử/chi phí, không chuyển kỳ. Nhiều plan khác nhau có thể hoàn thành trong
một dịch vụ; mỗi plan chỉ xuất hiện một lần trong ngày nghiệp vụ.

Quyền giữ maintenance.create/update/delete hiện hành: Owner/Manager quản lý
mọi nguồn, Contributor tạo và sửa/xóa own CreatedByUserId, Viewer không ghi.
Contributor có thể hoàn thành qua dịch vụ được phép dù không được liệt kê/
quản lý cấu hình plan. Không mở thêm plan.read hoặc plan.update cho Contributor.
Actor lấy từ phiên; nguồn giữ owner AccountId và creator riêng. Archive/revoke
vẫn chặn, kể cả replay. Cookie/verified account/CSRF/strict DTO không đổi.

| Tình huống | Kết quả |
| --- | --- |
| Plan thiếu, Guid rỗng, khác xe | 400, thông báo chung không lộ plan xe khác |
| Plan chưa cấu hình baseline/mode | 400; cần cấu hình trước liên kết mới |
| Ngày hoặc ODO trước baseline đang dùng | 400; bằng baseline được phép |
| Cùng plan lặp trong items của request | 400, không ghi nguồn |
| Plan đã có completion cùng ngày ở nguồn khác | 409, kể cả legacy header |
| Sửa cùng nguồn giữ ngày/plan | Được phép, không tự đụng bản ghi của mình |
| Sai Version | 409, không thay nguồn/kỳ |
| Paused plan | Được ghi lịch sử thực tế; pause không xóa hoặc vô hiệu completion |

Ngày không tương lai và chuỗi ODO vẫn được kiểm như record bình thường.
Kế hoạch bị delete vẫn được bảo vệ khi còn linked history.

## Transaction và kỳ

1. Mở transaction, khóa hàng vehicle bằng VehicleWriteLock, recheck membership/
   archive. Khóa advisory actor+RequestId rồi kiểm replay/hash và Version.
2. Lấy hợp các plan liên kết trước/sau (cả header legacy), validate mọi item,
   baseline và ngày trùng trước ghi. Tất cả writer API dùng cùng khóa vehicle;
   hai connection cạnh tranh không thể cùng vượt kiểm tra trùng ngày.
3. Ghi source/items/source reading/audit/replay bằng SaveChanges trong transaction.
4. Quét lại lịch sử đã ghi cho **tất cả** plan trong hợp trên. MaintenanceHistory
   dùng cùng phép chọn với evaluator T06: typed ServiceItem.Id; header legacy
   chỉ fallback, không đếm đôi; lấy ngày nghiệp vụ hợp lệ mới nhất, không dùng
   UpdatedAtUtc. Khi hết completion, quay về baseline mà không sinh chi phí giả.
5. Cập nhật projection tương thích DueDate/DueOdo, tăng Version/UpdatedAtUtc
   của từng plan bị ảnh hưởng rồi SaveChanges và commit. Sửa cấu hình kế hoạch
   cũng project từ completion hiện hành thay vì luôn quay về baseline.

DueDate cộng tháng lịch; DueOdo theo đơn vị xe (cycleKm quy đổi như T06).
Evaluator typed vẫn là nguồn trạng thái/reason/stale có thẩm quyền; không persist
trạng thái phụ thuộc thời gian. Chiều không có hạn dùng sentinel legacy hiện có
(MinValue/1); kế hoạch legacy mode null giữ due cũ và tiếp tục Unknown cho đến
khi cấu hình. Legacy trùng ngày vẫn Unknown/AMBIGUOUS_COMPLETION, không tự xóa
hay chọn một nguồn tùy ý. Không có migration/backfill hoặc unique index xuyên
bảng mới; invariant ghi được thực thi dưới vehicle lock của API. Raw SQL ngoài
writer ứng dụng cần tự bảo đảm invariant, như các fixture legacy có chủ đích.

Lỗi ở bất cứ bước nào, kể cả sau SQL source hoặc SQL period, rollback source,
items, reading, projection/version, audit và replay. RequestId cùng actor/body
phát lại response không tính kỳ/tiền lần nữa; khác body/resource/xe 409.
DELETE vẫn dùng Version và xóa lại trả404 như contract cũ.

## Frontend tương thích

Form dịch vụ giữ planId qua defaultValues/schema/payload khi sửa nguồn; hiện
thông báo liên kết và khóa loại của item liên kết để tránh đổi nhầm sang Repair.
Xóa item là gỡ liên kết có chủ đích. Không thêm bộ chọn plan/completion action
mới trong T08. Refetch garage hiện có tải lại kế hoạch/evaluation sau lưu/xóa.
Worker/inbox/supersede notifications là ticket khác, không được công bố đã có.

## Dữ liệu expected và kiểm chứng ngày 03/12/2026

Plan Either: baseline 01/11/2026, ODO10000, 6 tháng/5000km, ngưỡng30ngày/500km.

| Thao tác | Anchor | DueDate | DueOdo |
| --- | --- | --- | --- |
| Chưa completion | 01/11,10000 | 01/05/2027 | 15000 |
| Thêm ngày03/11,10200 | 03/11,10200 | 03/05/2027 | 15200 |
| Nhập/sửa ngày02/11,10100 sau đó | Vẫn03/11,10200 | 03/05/2027 | 15200 |
| Xóa completion03/11 | 02/11,10100 | 02/05/2027 | 15100 |
| Gỡ liên kết cuối | Baseline | 01/05/2027 | 15000 |

Tests `MaintenanceCompletionTests` kiểm CRUD/relink/date/ODO/config edit,
legacy header, per-creator/role/archive/revoke, cùng-key retry, khác-key cùng
plan/ngày, baseline-edit race bằng DbContext/connection PostgreSQL độc lập.
Interceptor fault sau SQL source **và** period xác nhận rollback bằng connection
khác; retry cùng key sau rollback thành công. Cookie HTTP test trong
`CostRecordTests` kiểm201/200/409/204, reload/evaluation/currentODO và manual
source guard qua host thật. Unit kiểm baseline/cross-vehicle/paused/mode.

Browser `tools/e2e/completion.cjs`: API5172, UI8472, PostgreSQL18 container riêng
`icarex-t08-db` port55472; apply existing migrations chủ động trước chạy, SMTP
tắt trong Development. PLAYWRIGHT_MODULE và CHROME_PATH tùy máy. Chỉ account
verification/catalog fixtures được SQL vào container tạm; nguồn và plan tạo
qua API thật. Không dùng DB NAS. [Kết quả/ảnh](evidence/completion-72/results.json).
Không commit credentials/cookie/token/logs.

Lệnh/kết quả: Unit112/112; Host22/22; frontend31/31, typecheck/build,
Shared generator `--check` Passed. Solution build0 warning/error;
`scripts/check.ps1` model/snapshot khớp, không chứng nhận DB live.
Browser1440/768/360 Passed. Build frontend còn bundle>500kB warning.
PostgreSQL/API tập trung20/20 Passed, không skip, gồm8 ca completion mới và
hồi quy cost/plan/evaluator/migration. [Danh sách kết quả](evidence/completion-72/backend-tests.json).
Không chạy toàn bộ integration suite. Lỗi build tạm do API browser giữ DLL đã
được xử lý bằng dừng đúng API test rồi build lại0 warning/error. Không deploy/
migrate production; chờ owner review.

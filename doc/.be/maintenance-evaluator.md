# Tính hạn và năm trạng thái — T06 / #68

## Phạm vi / API

`GET /api/v1/vehicles/{vehicleId}/maintenance-plans/{id}/evaluation`
trả `PlanEvaluationResponse`; cần VerifiedAccount + maintenance_plan.read
(Owner/Manager hiện tại). Ngoài xe/chéo plan/revoked404, thiếu operation403,
anonymous401. Không mở thêm quyền cho Contributor/Viewer.

Domain `MaintenanceEvaluator.Evaluate` là hàm thuần: nhận plan, completion,
snapshot ODO, thời điểm đánh giá, staleOdoDays và cờ archived tường minh.
Không đọc clock toàn cục, không phụ thuộc timezone OS, không sửa input.
Ngày Việt Nam = instant UTC+07; evaluatedAt chuẩn hóa UTC trong response.
API chụp clock một lần và đọc membership/plan/xe/readings/completion trong
RepeatableRead snapshot, không ghi plan, audit, chi phí hoặc notification.

Response có status/timeStatus/distanceStatus, reason tiếng Việt/reasonCodes,
dueDate/dueOdo, remainingDays/remainingKm, anchorDate/anchorOdo/completionId,
lastOdoDate/lastOdoUpdatedAtUtc, isOdoStale/isPaused/isArchived,
evaluatedAtUtc/evaluationDate/staleOdoDays. Chiều không dùng trả null.

## Thuật toán

1. Chỉ dùng Maintenance có liên kết đúng plan/xe, không ở ngày tương lai và
   không trước baseline ở chiều dùng. Repair, không liên kết và chéo xe bỏ qua.
2. Typed completion dùng ServiceItem.Id, lấy ngày/ODO của header. Header legacy
   chỉ là fallback; không đếm header và item hai lần. Nhiều completion cùng ngày
   trả Unknown/AMBIGUOUS_COMPLETION để đối soát, không tự chọn tùy thứ tự lưu.
3. Lấy completion hợp lệ mới nhất theo ngày; chưa có dùng baseline. Sau sửa/xóa,
   lần GET sau tìm lại nguồn hiện hành, không giữ completion cache hoặc dựa vào
   UpdatedAtUtc để chọn mốc. Thiếu ODO ở completion không rơi về ODO baseline cũ.
4. Hạn ngày = mốc + số tháng lịch, clamp ngày cuối tháng. Hạn ODO = ODO mốc +
   chu kỳ quãng đường. Ngưỡng ngày vượt độ dài kỳ hiện tại trả Unknown ở chiều đó.

| Còn lại | Trạng thái chiều |
| --- | --- |
| <0 | Overdue |
| =0 | Due |
| >0 và <=ngưỡng | Soon |
| >ngưỡng, đủ dữ liệu | NotDue |
| Thiếu/không hợp lệ | Unknown |

Either lấy Overdue > Due > Soon; nếu không có mức cần chú ý thì chỉ NotDue khi
cả hai chiều đều NotDue, còn lại Unknown. IsPaused/IsArchived là cờ riêng,
không thay trạng thái tính hạn. Legacy chưa cấu hình trả CONFIGURATION_REQUIRED.

## ODO / dữ liệu cũ

- Ngày đo là reading.Date. UpdatedAtUtc chỉ giải thích lần sửa dữ liệu; sửa một
  reading quá khứ hôm nay không làm ODO đó trở thành mới.
- Last reading chọn Date giảm dần, Odo giảm dần, Id để ổn định. CurrentOdo lấy
  max giữa baseline xe và readings không tương lai. Baseline xe không có ngày đo,
  không được dùng ngày tạo/sửa metadata xe để tự làm dữ liệu mới.
- Mặc định staleOdoDays=30; đúng30ngày vẫn fresh, >30ngày stale. Thiếu ngày đo
  cũng không đủ chứng cứ cho NotDue. Pure evaluator nhận threshold riêng để test;
  lưu cấu hình staleOdoDays vào settings thuộc ticket cài đặt. Không dùng nhầm
  UserSettings.ThresholdDays (ngưỡng nhắc sắp hạn) làm ngưỡng dữ liệu cũ.
- ODO cũ/không có ngày nhưng giá trị đã biết đủ chứng minh Soon/Due/Overdue vẫn
  giữ mức cảnh báo và cờ stale. Chỉ kết luận xa hạn bị hạ thành Unknown.
- LastODO nằm sau ngày đánh giá, thiếu giá trị, hoặc thấp hơn anchor không được
  coi là chứng cứ hiện tại. RemainingKm của số đo cũ là khoảng còn lại theo giá
  trị đã ghi, không là dự đoán quãng đường thực tế chưa cập nhật.
- DueOdo/anchorOdo theo đơn vị xe; cycleKm/thresholdKm/remainingKm theo km.
  Miles quy đổi bằng decimal1.609344km/mi, không làm tròn trước so sánh.
  Hours không biểu diễn quãng đường nên chiều Distance Unknown với lý do rõ;
  chiều Time vẫn đánh giá bình thường.

## Minh chứng và giới hạn

[26 vector expected tính tay](../../src/iCareX.UnitTests/TestData/maintenance-evaluation.csv)
bao gồm 31/01→28/02, năm nhuận→29/02, biên UTC17:00/ngày Việt Nam, bằng hạn,
vượt1km, bằng ngưỡng, Either thiếu chiều và ODO cũ. Các fact bổ sung kiểm purity,
offset cùng instant, thứ tự completion, xóa lịch sử, trùng ngày, missing ODO,
stale khác reminder threshold, miles/hours, paused/archive và legacy.

PostgreSQL/API tests đọc typed/legacy header, bỏ Repair/cross-vehicle/future,
phát hiện duplicate items, tính lại sau xóa, không mutation qua GET, snapshot,
permissions/revoke/archive và cookie HTTP thật với clock cố định.

Không đổi schema hoặc tạo migration. `GarageRules.CalculatePlan` và helper UI
ba trạng thái cũ chỉ giữ tương thích; không dùng làm nguồn cho endpoint mới.
T07 đã nối UI vào contract mới; T08/#72 ghi và [tính lại completion](maintenance-completion.md)
trong transaction, dùng chung truy vấn lịch sử với GET evaluator. Worker/inbox ở ticket khác.

## Kết quả ngày 03/12/2026

- Unit: `dotnet test src/iCareX.UnitTests --no-restore -v quiet`: 108/108 Passed,
  gồm 26 vector tính tay và các fact evaluator bổ sung.
- Host/API/PostgreSQL + regression kế hoạch T05:
  `dotnet test src/iCareX.IntegrationTests --no-restore --filter "FullyQualifiedName~MaintenanceEvaluation|FullyQualifiedName~MaintenancePlan|Category=Host" -v quiet`: 30/30 Passed.
- Solution build0warning/error; frontend typecheck/build Passed (bundle>500kB
  warning cũ); generator --check Passed; model/snapshot offline khớp.
- Không chạy lại full integration suite ngoài phần kế hoạch/host trong T06.
  Không dùng kết quả nhánh cũ để ghi các ca khác Passed.
- Không migration hoặc browser UI kế hoạch trong ticket này; chưa deploy live.

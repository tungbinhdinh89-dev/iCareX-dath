# Kế hoạch bảo dưỡng — T05 / #66

Đây là source/API backend, không phải xác nhận đã deploy hoặc áp migration live.
Evaluator năm trạng thái có source tại [T06/#68](maintenance-evaluator.md).
Frontend quản lý kế hoạch, completion writer và worker nhắc vẫn thuộc các ticket
tiếp theo. Cookie/session, VerifiedAccount và CSRF giữ nguyên.

## Contract

Base: `/api/v1/vehicles/{vehicleId}/maintenance-plans`.

| Method/path | Quyền | Kết quả |
| --- | --- | --- |
| GET base | maintenance_plan.read | PlanResponse[] |
| GET /{id} | maintenance_plan.read | PlanResponse |
| POST base | maintenance_plan.create | 201, Location tới GET /{id} |
| PUT /{id} | maintenance_plan.update | 200 PlanResponse |
| POST /{id}/pause | maintenance_plan.update | 200 PlanResponse |
| POST /{id}/resume | maintenance_plan.update | 200 PlanResponse |
| DELETE /{id}?version=n | maintenance_plan.delete | 204 |

Owner/Manager được quản lý. Contributor/Viewer chưa được cấp plan.read/write
theo ma trận hiện tại; không suy rộng quyền từ fuel/service. Xe archived đọc
được theo quyền nhưng mọi mutation bị chặn. Ngoài membership/chéo xe:404;
thiếu operation/archive:403; phiên:401; validation/CSRF/strict JSON:400;
version/name/completion conflict:409. Actor và owner tenant lấy từ server.

PlanWriteRequest: title, mode, baselineMeaning và các field theo mode; version
null/absent khi tạo, bắt buộc đúng giá trị hiện tại khi sửa. Pause/resume body
`{ "version": 0 }`; thiếu version400. DELETE bắt buộc query version.

| Mode | Trường bắt buộc | Trường phải null/absent |
| --- | --- | --- |
| Time | baselineDate, cycleMonths, thresholdDays | baselineOdo, cycleKm, thresholdKm |
| Distance | baselineOdo, cycleKm, thresholdKm | baselineDate, cycleMonths, thresholdDays |
| Either | Cả hai nhóm | Không |

baselineMeaning đóng: `LastMaintenance` (lần bảo dưỡng đã biết), `TrackingStart`
(bắt đầu theo dõi). Cả hai chỉ cấu hình mốc, không sinh service/reading/chi phí.

- Title2–100 sau trim. Unique `(VehicleId, NormalizedTitle)`, kể cả paused.
  NormalizedTitle dùng NormalizeName sẵn có: Unicode Form C, gộp whitespace,
  trim và uppercase invariant; không bỏ dấu. Display title giữ nội dung đã trim.
- Ngày baseline không default/tương lai, theo ngày Việt Nam.
- cycleMonths nguyên1–120; thresholdDays nguyên không âm, không vượt số ngày
  thực tế của kỳ từ baseline (tháng lịch, clamp cuối tháng).
- Baseline ODO0..9999999999.99, tối đa2 số lẻ theo runtime xe; không vượt current.
  cycleKm trong(0,1000000], thresholdKm trong[0,cycleKm], tối đa2 số lẻ.
  Baseline+cycle không vượt giới hạn ODO. Either kiểm khoảng reading trước/sau.
- Baseline mới không được đi sau completion đã liên kết ở chiều tương ứng.
- Không xóa nếu còn header legacy PlanId hoặc ServiceItem.PlanId liên kết.
- Mỗi mutation giữ VehicleWriteLock, resolve lại membership sau khóa, validate,
  version, uniqueness và audit cùng transaction. Unique DB là lớp bảo vệ thêm;
  hai create trùng tên trên cùng xe chỉ một thành công. Save failure rollback.
- POST create không có RequestId/replay trong T05; retry sau mất response cần
  đọc danh sách đối chiếu (tên trùng trả409). Không áp contract fuel lên plan.

## Legacy / migration

`20261203025623_AddMaintenancePlanConfiguration` thêm trường nullable theo mode,
pause, normalized title, unique index, check shape và version concurrency token.
Không xóa các cột DueDate/DueOdo/Interval cũ hoặc lịch sử/FK.

Legacy không chứng minh được baselineMeaning. Migration giữ hạn/ID/owner/
completion/version, normalize title và pause các dòng cũ; mode/baseline vẫn null.
Response `legacyNeedsConfiguration=true`, legacyDueDate/legacyDueOdo giữ hạn cũ.
Resume trả409 cho đến khi PUT cấu hình đầy đủ và có ý nghĩa rõ ràng; PUT không
tự resume. Kế hoạch mới có legacyDueDate/legacyDueOdo=null trong response.

Migration preflight dừng nếu title chuẩn hóa quá ngắn hoặc trùng trong xe;
không tự đổi tên/xóa dữ liệu. PostgreSQL normalization dùng NFC/whitespace/upper;
trước apply trên dữ liệu thực cần đối soát title với NormalizeName của runtime,
đặc biệt nếu database dùng locale khác mặc định. Test xác minh tiếng Việt dạng
Unicode tổ hợp và transaction rollback không để schema/dữ liệu một phần.

Forward-only: Down từ chối vì bỏ baseline/mode/pause làm mất ý nghĩa dữ liệu.
Rollback bằng backup đã restore thử trên DB riêng. Chỉ áp migration chủ động
qua scripts iCareX trên database owner chọn; không migrate/seed lúc startup.
Các trường hạn/interval cũ của plan mới chỉ là projection tương thích, không dùng
để đánh giá Time/Distance/Either bằng evaluator ba trạng thái cũ.

## Kiểm thử

- `MaintenancePlanRulesTests`: mode/meaning, trường ẩn, baseline/ngưỡng/chu kỳ,
  tháng31/30ngày và chuỗi ODO.
- `MaintenancePlanTests`: HTTP cookie/CSRF/strict DTO, CRUD/version, ba mode,
  Owner/Manager/Contributor/Viewer/non-member, unique Unicode/cross-vehicle,
  concurrent create, injected save failure, archive và completion guards.
- `MaintenancePlanMigrationTests`: nâng từ schema cũ, giữ hạn/linked completion,
  legacy resume guard; duplicate preflight rollback toàn bộ migration.
- TypeScript sinh từ Shared/Contracts/Maintenance qua generator; `--check`
  kiểm không drift. Không sửa file TypeScript sinh bằng tay.

T05 không bổ sung UI nên không báo browser kế hoạch đã nghiệm thu.

## Kết quả thực chạy — 03/12/2026

- `dotnet test src/iCareX.UnitTests --no-restore -v quiet`: 66/66 Passed.
- `dotnet test src/iCareX.IntegrationTests --no-restore --filter "FullyQualifiedName~MaintenancePlan|Category=Host" -v quiet`: 27/27 Passed.
- Full integration: 43/45 Passed, 2 Failed đã có từ trước:
  `MigrationPersistenceConstraintsAndDeletePolicies` mong23503 nhưng thực23001;
  `ResendRotatesOnlyThisTokenEnforcesCooldownAndRollsBackOnMailFailure` so timestamp
  khác precision sub-microsecond. Không sửa/nới assertion các ca ngoài phạm vi.
  Năm ca PostgreSQL/API/migration kế hoạch mới đều Passed trong full suite.
- `dotnet build iCareX.slnx --no-restore -p:UseAppHost=false -v quiet`: Passed,
  0 warning/error.
- `scripts/check.ps1` qua ExecutionPolicy Bypass: Passed offline, snapshot/model
  khớp; không chứng nhận applied migrations của database live.
- Generator `--check`: Passed; frontend typecheck/build Passed, còn bundle>500kB.
- Không chạy browser quản lý kế hoạch vì frontend chưa được nối trong T05.

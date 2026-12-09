# iCareX

Ứng dụng quản lý phương tiện, số km (ODO), nhiên liệu, chi phí và kế hoạch bảo dưỡng.
Backend **ASP.NET Core 10 / EF Core**, frontend **React 19 / TypeScript / Vite 8**, database **PostgreSQL**.

## Cấu trúc thư mục

```text
src/
  iCareX.Domain/           Entity, enum và quy tắc nghiệp vụ
  iCareX.Shared/           DTO C# và hợp đồng TypeScript dùng chung
  iCareX.Application/      Interface, service contract và use case
  iCareX.Infrastructure/   EF Core, migrations, repository và service
  iCareX.Web/
    iCareX.Web.Api/        Backend API
    iCareX.Web.Client/     Frontend React, dependencies và cấu hình Vite
  iCareX.UnitTests/        Kiểm thử đơn vị
  iCareX.IntegrationTests/ Kiểm thử API và database
scripts/                  Các lệnh setup, chạy và kiểm tra
tools/                   DatabaseTool, file seed và generator TypeScript
doc/                     Tài liệu kỹ thuật local
presentation/            Nội dung thuyết trình
report/                  Nội dung báo cáo
docker-compose.yml       PostgreSQL local
iCareX.slnx              Solution .NET
```

## Chuẩn bị và chạy lần đầu

Cài **.NET SDK 10**, **Node.js 22**, **pnpm 10.34.3** và **Docker Desktop (Linux containers)**.
Mở PowerShell tại thư mục root chứa `README.md`, chạy lần lượt:

```powershell
.\scripts\be.ps1 restore            # Restore .NET và tạo tool manifest local nếu thiếu
pnpm install

# Nếu cổng 5432 đã bị chiếm, bỏ dấu # ở dòng dưới:
# $env:POSTGRES_PORT = '5433'
docker compose up -d --wait

.\scripts\add-connection-string.ps1  # Lưu kết nối vào User Secrets
.\scripts\updatedb.ps1              # Tạo/cập nhật schema
.\scripts\checkdb.ps1               # Kiểm tra kết nối
.\scripts\seed-data.ps1             # Thêm dữ liệu và tài khoản demo
.\scripts\run.ps1                   # Chạy cả backend và frontend
```

Nếu Windows chặn script, dùng: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run.ps1` (thay tên script khi cần).

## Khởi động những lần sau

```powershell
docker compose start
.\scripts\run.ps1

# Hoặc chỉ chạy một phần:
.\scripts\run.ps1 --frontend
.\scripts\run.ps1 --backend
# Đổi cổng khi cần:
.\scripts\run.ps1 -FrontendPort 8444 -BackendPort 5081
```

| Địa chỉ mặc định | Mục đích |
| --- | --- |
| http://localhost:8443/ | Giao diện ứng dụng |
| http://localhost:5080/scalar/v1 | Giao diện xem và gọi thử API (Scalar) |
| http://localhost:5080/openapi/v1.json | Mô tả API dạng JSON |
| http://localhost:5080/health/ready | Kiểm tra kết nối database |

Tài liệu API chỉ bật trong Development. `run.ps1` tái sử dụng dịch vụ đang chạy; Ctrl+C dừng dịch vụ do phiên đó tạo. Dừng API trước khi rebuild nếu DLL bị khóa; restart frontend khi đổi cổng backend.

## Các route frontend

URL dùng tiếng Anh, giao diện giữ tiếng Việt. Các route dưới đây chạy tại `http://localhost:8443`; URL tiếng Việt cũ tự chuyển sang URL mới.

| Route | Chức năng |
| --- | --- |
| `/login` | Đăng nhập. |
| `/register` | Đăng ký tài khoản. |
| `/verify-email` | Xác thực email hoặc gửi lại thư xác thực. |
| `/forgot-password` | Yêu cầu đặt lại mật khẩu. |
| `/reset-password` | Đặt lại mật khẩu từ liên kết email. |
| `/` | Tổng quan garage. |
| `/vehicles` | Danh sách xe sở hữu và được chia sẻ. |
| `/vehicles/:id` | Chi tiết xe và lịch sử ODO. |
| `/vehicles/:id/members` | Xem/quản lý thành viên theo quyền. |
| `/fuel` | Bản ghi nhiên liệu. |
| `/maintenance` | Lịch sử dịch vụ, bảo dưỡng và sửa chữa. |
| `/maintenance-plans` | Kế hoạch bảo dưỡng. |
| `/reminders` | Kế hoạch cần chú ý, mở từ chuông thông báo trên header. |
| `/history` | Lịch sử hoạt động của xe. |
| `/reports` | Báo cáo và thống kê chi phí. |
| `/profile` | Hồ sơ và ảnh đại diện. |
| `/profile/change-password` | Đổi mật khẩu tài khoản hiện tại. |
| `/sharing` | Lời mời, xe và quyền chia sẻ; `/invitations` tự chuyển về đây. |
| `/invitations/:id` | Mở lời mời từ email và phản hồi sau khi đăng nhập. |
| `/settings` | Cài đặt ứng dụng. |
| `/help` | Hướng dẫn sử dụng theo từng bước. |

Các trang garage cần đăng nhập và xác thực email; quyền thao tác phụ thuộc membership của từng xe. API backend giữ tiền tố `/api/v1/`.

Sidebar chia nhóm Quản lý phương tiện, Phân tích và Chia sẻ; Bảo dưỡng & dịch vụ có hai mục con. Desktop rộng 248px/thu gọn 68px (nhớ lựa chọn); tablet dùng rail, mobile dùng drawer. Trợ giúp/Cài đặt ở cuối; hồ sơ ở menu tài khoản. Chuông header gom nhắc bảo dưỡng và lời mời.

## Database local bằng Docker Desktop

| Thông số Compose mặc định | Giá trị |
| --- | --- |
| PostgreSQL | 18 Alpine |
| Host / port | `127.0.0.1:5432` (hoặc port đã chọn, ví dụ `5433`) |
| Database | `icarex` |
| Database user / password | `admin` / `123456` — chỉ dùng local |

`add-connection-string.ps1` đọc thông số trong Compose và ưu tiên cổng container đang chạy. Script lưu key `ConnectionStrings:iCareX` vào **.NET User Secrets** ngoài repository; API và DatabaseTool cùng dùng `UserSecretsId=VehicleCare.Api`. Không cần lưu lại mỗi lần chạy.

```powershell
docker compose ps                        # Xem trạng thái và cổng thực tế
.\scripts\add-connection-string.ps1      # Lưu lại nếu đổi cấu hình kết nối
.\scripts\checkdb.ps1                    # Chỉ kiểm tra, không sửa dữ liệu
```

Nếu terminal có kết nối cũ trong biến môi trường, xóa để dùng User Secrets:

```powershell
Remove-Item Env:ConnectionStrings__iCareX -ErrorAction SilentlyContinue
Remove-Item Env:ConnectionStrings__VehicleCare -ErrorAction SilentlyContinue
```

Có thể cấu hình database khác thủ công:

```powershell
dotnet user-secrets --project src/iCareX.Web/iCareX.Web.Api set "ConnectionStrings:iCareX" "Host=<host>;Port=<port>;Database=<db>;Username=<user>;Password=<password>"
```

Restart API sau khi đổi kết nối. Compose không tự migrate/seed; mật khẩu khởi tạo chỉ có hiệu lực với volume trống. `docker compose down` giữ dữ liệu; thêm `-v` sẽ xóa dữ liệu trong volume. Không commit kết nối thật.

## Các scripts

Chạy từ root; file nằm trong `scripts/`.

| Script / cách gọi | Chức năng |
| --- | --- |
| `run.ps1` | Chạy API + frontend; hỗ trợ `--frontend`, `--backend`, `-NoBuild` dùng DLL đã build. |
| `add-connection-string.ps1` | Đọc Compose và lưu connection string vào User Secrets. |
| `updatedb.ps1` | Áp dụng migrations vào database đang cấu hình. |
| `checkdb.ps1` | Kiểm tra kết nối PostgreSQL, chỉ đọc. |
| `seed-data.ps1` | Thêm bộ dữ liệu demo; chạy lại không tạo trùng hay reset dữ liệu. |
| `add.ps1 AddVehicleIndex` | Tạo migration mới, chưa cập nhật database. |
| `check.ps1` | Kiểm model/migration offline; thêm `-Database` để đọc trạng thái DB. |
| `be.ps1 restore\|build\|test\|run\|integration` | Các lệnh backend; `integration` cần Docker. |
| `configure-gmail.ps1` | Nhập Gmail/App Password, gửi thư thử khi gõ SEND và lưu SMTP vào User Secrets. |
| `tests/scripts.tests.ps1` | Kiểm thử scripts, không ghi dữ liệu hay gửi email. |

Các script lưu kết nối, seed, tạo migration và cập nhật DB hỗ trợ `-WhatIf` để xem trước, `-Confirm` để hỏi trước khi ghi.

## Dữ liệu và tài khoản demo

Chạy `.\scripts\seed-data.ps1` sau khi cập nhật schema. Bộ [demo-data.json](tools/iCareX.DatabaseTool/Seed/demo-data.json) có **200 users, 300 vehicles, 330 memberships** và dữ liệu sau:

| Dữ liệu demo | Số lượng |
| --- | --- |
| Nhiên liệu | 900 bản ghi |
| Dịch vụ | 600 bản ghi, 1.200 hạng mục |
| Kế hoạch bảo dưỡng | 1.200 kế hoạch: theo ngày, ODO, kết hợp và tạm dừng |
| Nhắc bảo dưỡng / thông báo | 600 nhắc nhở, 648 thông báo trong DB |
| Lời mời chia sẻ | 48 lời mời: 24 đang chờ, còn lại từ chối/thu hồi/hết hạn |

`/fuel`, `/maintenance`, `/maintenance-plans` có dữ liệu ngay. Đăng nhập Owner/Manager để xem kế hoạch và hộp thư `/reminders` (**kế hoạch cần chú ý**, không phải danh sách notification trong DB). Ngày dữ liệu được tính từ lần seed đầu; chạy lại giữ các chỉnh sửa đã có, bỏ qua xe đã đổi chủ/lưu trữ/đổi ODO gốc hoặc có lịch sử ngoài fixture.

Mỗi tài khoản Owner/Manager/Contributor/Viewer bên dưới nhận **6 lời mời đang chờ** tại `/sharing`. Link để mở và chấp nhận/từ chối được lưu riêng trong **`.tmp-demo-invitation-links.json`**: đăng nhập đúng email, mở URL tương ứng. File này chứa token, đã bị Git ignore; không chia sẻ/commit. Link có hạn 7 ngày, seed không gửi email thật và không đổi token khi chạy lại.

| User (email đăng nhập) | Password | Role | Chức năng demo |
| --- | --- | --- | --- |
| `admin@demo.icarex.test` | `DemoIcarex@2026` | SystemAdmin | Quản trị danh mục hãng/dòng xe; không tự có quyền trên mọi xe. |
| `owner@demo.icarex.test` | `DemoIcarex@2026` | Owner | Quản lý xe, thêm/đổi/xóa thành viên, lưu trữ xe và quản lý bản ghi. |
| `manager@demo.icarex.test` | `DemoIcarex@2026` | Manager | Sửa xe, quản lý bản ghi nhiên liệu/bảo dưỡng; xem nhưng không quản lý thành viên. |
| `contributor@demo.icarex.test` | `DemoIcarex@2026` | Contributor | Tạo ODO; tạo, sửa/xóa bản ghi nhiên liệu/bảo dưỡng của mình. |
| `viewer@demo.icarex.test` | `DemoIcarex@2026` | Viewer | Xem xe và dữ liệu; không được ghi. |
| `user006@demo.icarex.test` … `user200@demo.icarex.test` | `DemoIcarex@2026` | User / Owner xe riêng | Demo nhiều tài khoản và xe sở hữu riêng. |

**Xe demo quyền:** bốn tài khoản Owner/Manager/Contributor/Viewer cùng truy cập `DEMO-00001` → `DEMO-00010`. Xe đầu là **Demo 001 - Toyota Corolla Cross**, ID `d3e10000-0000-4000-8000-000000000001`. Đăng nhập lần lượt để so sánh chức năng.

Role Owner/Manager/Contributor/Viewer áp dụng **theo từng xe**, không phải role toàn hệ thống. Tài khoản demo đã xác thực email sẵn. Tài khoản đăng ký mới cần SMTP và xác thực email.

Seeder chỉ chạy với DB local `icarex`, từ chối Production/remote; giữ dữ liệu, mật khẩu và quyền đã chỉnh sửa khi chạy lại. Credentials trên chỉ dành cho demo local.

## Kiểm tra và build

```powershell
.\scripts\be.ps1 test       # Unit + host tests
pnpm typecheck
pnpm test
pnpm build
```

DTO nằm trong `src/iCareX.Shared/`; sau khi sửa DTO, chạy `python tools/contracts/generate_typescript.py` rồi thêm `--check` để xác nhận đồng bộ.


## Nhắc bảo dưỡng qua email và Web Push (#78)

Worker mặc định **tắt**; chưa có migration tự động lúc khởi động. Sau khi review,
áp migrations `AddMaintenanceReminderDelivery` và `AddReminderSnoozeScope` bằng script `updatedb.ps1`, cấu hình
SMTP bằng `configure-gmail.ps1` và đặt `AccountEmail:PublicBaseUrl` thành URL frontend.
Sau đó lưu `MaintenanceDelivery:Enabled=true` vào User Secrets (local) hoặc biến
môi trường tương ứng `MaintenanceDelivery__Enabled` (hosting), rồi restart API.
`MaintenanceDelivery:PollSeconds` mặc định 60, cho phép 15–3600 giây.
Không bật worker trên database demo nếu không muốn gửi email thật cho người nhận.

- Nguồn tính hạn là `MaintenanceEvaluator`: Time/Distance/Either, ngưỡng riêng từng
  kế hoạch; form mặc định 6 tháng/5.000 km và nhắc trước 30 ngày/500 km. ODO cũ hơn
  30 ngày không đủ căn cứ kết luận chưa đến hạn. Unknown chỉ ở danh sách cần chú ý.
- Soon/Due: một thông báo mỗi chu kỳ/trạng thái/người nhận; Overdue: một slot/ngày
  từ 08:00 giờ Việt Nam. API đang tắt lúc 08:00 thì lần sweep sau 08:00 gửi bù ngày
  đó; không gửi bù các ngày cũ. Worker cần API chạy liên tục; hosting nhiều instance
  dùng chung PostgreSQL và khóa xe để chống chạy trùng.
- Người nhận là Owner/Manager còn active và email verified, không bị lockout;
  Contributor/Viewer không được nâng quyền. Kiểm tra lại membership, pause/archive,
  kỳ completion và tùy chọn người nhận trước mỗi lần gửi. Tắt Reminders trong
  user_settings ngừng tạo/gửi; mỗi người cũng có thể tắt email từng kế hoạch.
- Fuel/service tự cập nhật ODO. Chỉ Maintenance liên kết đúng kế hoạch tạo kỳ mới.
  Đọc thông báo không complete hoặc snooze. Snooze cá nhân đến thời điểm chọn
  (tối đa 90 ngày); Soon/Due đã gửi được nhắc lại một lần khi hết snooze nếu vẫn
  cùng chu kỳ/trạng thái; Overdue vẫn giới hạn một lần/ngày. Bỏ snooze đưa các delivery chờ về lần quét tiếp theo.
- Notification + outbox được commit trước gửi; retry exponential 2 phút đến 6 giờ,
  giữ qua restart, hủy bản gửi đã lỗi thời. SMTP không có exactly-once: crash sau
  SMTP accept nhưng trước commit có thể gây gửi lại. Web Push dùng tag notification
  để thiết bị thay thế bản trùng; TTL 60 giây hạn chế cảnh báo bị giữ lâu ở provider; push thành công nghĩa là provider nhận, chưa phải
  người dùng đã xem. Không có cam kết gửi email đúng giây 08:00.

Web Push cần HTTPS (localhost là ngoại lệ của trình duyệt), quyền opt-in và một cặp
VAPID được giữ ổn định. Tạo cặp bằng `WebPush.VapidHelper.GenerateVapidKeys()` từ
package WebPush 1.0.13 hoặc công cụ VAPID tương thích, lưu vào User Secrets:
`MaintenanceDelivery:PublicKey`, `MaintenanceDelivery:PrivateKey`,
`MaintenanceDelivery:Subject` (`mailto:dia-chi-quan-tri@example.com`). Không commit
private key, endpoint subscription hoặc auth key. Việc xoay key cần đăng ký lại
trình duyệt. Có thể dùng email riêng mà không cấu hình Web Push.

Trong chuông, chọn **Bật thông báo trình duyệt**; service worker
`/reminder-sw.js` chỉ xử lý push/click, không cache HTTP/API. Hỗ trợ endpoint Google
FCM, Mozilla, Windows và Apple được allowlist; không cho máy chủ gọi endpoint tùy ý.
Subscription gắn user + phiên đăng nhập; phiên hết hạn/revoke thì dừng push và người
nhận cần đăng nhập/bật lại. Push chỉ chứa thông điệp chung, không chứa dữ liệu xe;
bấm mở `/reminders` vẫn qua session gate/quyền hiện tại.

Inbox API `/api/v1/reminder-notifications` trả tối đa 100 mục mới nhất theo người
nhận/quyền hiện tại. Client poll 60 giây, không toast lại lịch sử lúc mới tải; chỉ
những ID mới chưa đọc trong phiên đang mở mới bật toast 3–5 giây. Thông báo lịch sử
không bị xóa khi đọc/complete. Kế hoạch tạm dừng/xe lưu trữ rời danh sách việc đang
cần chú ý; các thông báo cũ vẫn giữ làm lịch sử. UI hiện 10 thông báo gần nhất.


### Người nhận nhắc bảo dưỡng (#80)

Worker tự xác định người nhận từ membership của chính xe có kế hoạch sắp đến hạn/đến hạn/quá hạn: Owner và Manager còn quyền, tài khoản verified và không bị lockout. Mỗi người nhận qua email của mình và push subscription của mình; không có danh sách email chỉ định toàn hệ thống. Tôn trọng Reminders, tùy chọn email từng kế hoạch, snooze, pause/archive và chu kỳ completion.

Địa chỉ demo/test thuộc domain dành riêng (.test/.invalid/.localhost/.example/.local và example.com/net/org) vẫn có thông báo trong ứng dụng nhưng không tạo/gửi SMTP ra ngoài. Kiểm tra domain cũng áp dụng lúc retry nếu email đã đổi. Không thay settings hoặc membership của tài khoản demo.

Cấu hình RecipientEmails của lượt kiểm chứng cũ đã bỏ; xóa các key MaintenanceDelivery:RecipientEmails:* khỏi User Secrets/environment. Worker Enabled=true hoạt động cho tất cả tài khoản đủ điều kiện theo từng xe.

Evidence phải phân biệt: SentAtUtc email chứng minh SMTP chấp nhận; SentAtUtc push chứng minh provider chấp nhận. Bằng chứng thiết bị/inbox cần xác nhận phía nhận, không dùng mock hoặc tự gọi showNotification để coi là push thật. Không lưu private key, auth key, endpoint hay cookie vào evidence được chia sẻ.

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

# Upload avatar hồ sơ — #76

## Hợp đồng

| Endpoint current user | Hành vi |
| --- | --- |
| POST `/api/v1/auth/me/avatar` | multipart/form-data đúng một file tên `file`,200 AvatarResponse |
| GET `/api/v1/auth/me/avatar?v=revision` | JPEG của actor trong cookie,404 khi chưa có |
| DELETE `/api/v1/auth/me/avatar` |200 AvatarResponse với avatarUrl=null |

POST/DELETE bắt buộc cookie hợp lệ và X-CSRF-TOKEN. Không nhận accountId,
actor, URL hoặc tên file làm định danh lưu trữ. Form có text field phụ/nhiều
file bị400. File vượt2MiB trả413; rỗng/sai loại/ảnh hỏng/giả MIME/kích thước
vượt giới hạn400. Anonymous/phiên revoked/expired/locked401. Profile không
phụ thuộc vehicle role; giữ policy profile hiện hành cho phiên pending-email.

JPEG/PNG/WebP được kiểm bằng codec thực, MIME phải khớp. Giới hạn mỗi chiều
8192px và16 triệu pixels trước decode. Chỉ frame đầu được dùng. Chặn decode
incomplete; xử lý EXIF orientation, cắt vuông giữa và encode JPEG512x512 quality85
trên nền trắng. Encode từ pixels mới không giữ EXIF/metadata/file path gốc.
SkiaSharp3.119.2; Linux native assets tại API executable theo
[hướng dẫn chính thức](https://github.com/mono/SkiaSharp/blob/main/documentation/dev/packages.md).
Thư viện decode dùng [SKCodec.GetPixels](https://learn.microsoft.com/en-us/dotnet/api/skiasharp.skcodec.getpixels?view=skiasharp-3.119);
Release build không cần khóa license riêng.

AccountResponse thêm avatarUrl nullable, mặc định null để giữ compatibility
constructor C#. TS sinh từ Shared; generator bỏ initializer của positional
record trước phân tích type. UpdateProfileRequest vẫn chỉ name/phone, không
cho ghi avatarUrl qua JSON.

URL dùng revision để cập nhật ảnh trên client, không phải URL public của tài
khoản khác. GET luôn đọc actor hiện tại; query revision không chọn actor/ảnh cũ.
Response `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`.
Không dùng Data URL/base64 trong AccountResponse hoặc cache/session client.

## Dữ liệu và transaction

Migration `20261203081626_AddAccountAvatar` thêm nullable accounts.AvatarRevision
và bảng account_avatars(AccountId PK/FK cascade, ImageData bytea); check blob
1–1048576 bytes. Tài khoản cũ null, không backfill ảnh giả. Blob tách khỏi Account
để login/profile query không tải toàn ảnh. Backup DB bao gồm avatar; không cần
filesystem/cloud store hoặc xử lý orphan files.

Normalize ảnh trước transaction; khóa AspNetUsers rồi Account, recheck session
sid/actor/expiry/revoke/lockout, cập nhật/xóa blob và revision trong cùng commit.
Hai upload đồng thời serialize, ảnh cuối commit thắng và chỉ còn một row.
Lỗi Save/commit rollback cả blob/revision; không đổi name/phone/email/roles/xe.
Xóa lặp lại trả200 null khi phiên hợp lệ. Không log bytes/tên file/credentials.

Apply bằng scripts/updatedb.ps1 có chủ đích sau backup, trước deploy backend
mới vì Account query cần cột revision. Không migrate/seed ở startup. Down làm
mất ảnh trong bảng mới; phục hồi production từ backup đã kiểm chứng thay vì
chạy downgrade để giữ dữ liệu. Chưa áp migration hoặc triển khai DB live trong #76.

## Frontend

ProfileAvatar hỗ trợ chọn ảnh/preview/save/cancel/delete, pending và lỗi tiếng
Việt. Preview dùng object URL được revoke khi đổi ảnh/unmount. File/MIME/size
check client là UX, server vẫn kiểm ảnh thực. Validation/mất mạng giữ lựa chọn
để thử lại; chỉ báo thành công sau response commit. Profile và topbar dùng cùng
session.avatarUrl; reload và login lấy từ API. Login/logout/account switch bỏ
session cũ, không giữ URL/avatar của account trước.

Profile text mutation và avatar mutation dùng scope account để serialize UI;
actor được chụp lúc dispatch và kiểm lại trước chạy queued mutation/sau response,
không gửi lệnh của phiên cũ dưới tài khoản mới. Upload dùng FormData, không tự
set Content-Type để browser sinh boundary; cookie/CSRF/session-generation giữ
nguyên qua apiRequest. Không ảnh hưởng JSON payload của endpoint khác.

## Kiểm chứng ngày03/12/2026

- Unit112/112; Host/PostgreSQL cookie API26/26, không skip.3 ca AvatarDatabaseTests
  kiểm PNG/JPEG/WebP, decode512x512, MIME/truncated/SVG/size/dimensions, CSRF,
  account injection, cross-account, legacy no-avatar, text-profile preservation,
  concurrent connections, revoked session và rollback upload/delete sau SQL.
- Debug/Release build0 warning/error; scripts/check.ps1 model/snapshot khớp.
- Frontend typecheck,32/32tests,build và generator --check Passed; bundle>500kB
  warning hiện có. Không chạy lại toàn bộ integration suite.
- Chrome/API/PostgreSQL18 thật riêng: upload/profile/topbar, reload/login,
  account switch, sửa text, server corrupt/client SVG, network abort rồi retry,
  replace/delete và1440/768/360 không tràn ngang.
- [Backend results](evidence/avatar-76/backend-tests.json),
  [browser results](evidence/avatar-76/results.json),
  [mobile](evidence/avatar-76/profile-360.png), [retry](evidence/avatar-76/retry.png).

Tái lập browser: container `icarex-avatar-db` loopback55476, API5176/UI8476,
SMTP tắt trong Development, apply migrations chỉ trên DB tạm. Script
`tools/e2e/profile-avatar.cjs` tạo tài khoản test/ảnh tổng hợp và xác thực fixture
bằng SQL trong container riêng; mọi thao tác avatar/profile đi API thật.
PLAYWRIGHT_MODULE/CHROME_PATH tùy máy. Không dùng NAS cho fixture/test.
PR chờ owner review; không tự merge/đóng ticket hoặc cập nhật DB production.

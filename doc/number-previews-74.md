# Xem trước số tiền và quãng đường — UI/#74

Các ô số vẫn giữ input/payload dạng number. Dòng helper dưới ô cập nhật ngay
theo React Hook Form watch, dùng Intl.NumberFormat vi-VN: dấu chấm ngăn nghìn,
dấu phẩy phần thập phân. Ví dụ50000 →50.000 đ hoặc50.000 KM.

Phạm vi: nhiên liệu (cost/ODO), từng service item cost, manual ODO, phương tiện
(base ODO, giá mua/bán), kế hoạch (baseline ODO, chu kỳ/ngưỡng km).
Baseline/manual ODO theo đơn vị xe Kilometres/Miles/Hours → KM/mi/giờ;
cycleKm/thresholdKm luôn KM. Không format năm, ngày, tháng hoặc dung tích thành
tiền/quãng đường. Adornment manual ODO cũng theo đơn vị xe.

Tiền hiện hành của form là VND → đ. Formatter hỗ trợ USD → $ khi được truyền
USD; không thêm currency selector hoặc giả rằng backend hiện lưu USD.
VND không phần lẻ, USD/ODO tối đa2 số lẻ theo giới hạn hiện hành. Ô rỗng/null/
undefined/NaN/Infinity không hiện preview;0 là giá trị hợp lệ. Validation ưu
tiên hiển thị lỗi, không bị preview che mất. Không sửa Shared DTO/API/schema.

Kiểm chứng: typecheck,32/32 Node tests, production build Passed (bundle>500kB
warning hiện có). Browser script `tools/e2e/number-previews.cjs` dùng Chrome,
preview8443 và API fixtures được intercept toàn bộ; **không ghi DB thật**, không
được coi là real API E2E. Test gõ tiền/ODO, rỗng/0, validation, payload số,
service item, plan baseline/cycle/threshold, giá mua/bán, đổi đơn vị xe và
manual ODO Miles; kiểm viewport1440/768/360.

Thiết lập PLAYWRIGHT_MODULE/CHROME_PATH tùy máy rồi chạy Node script khi Vite
đang chạy. [Kết quả](evidence/number-previews-74/results.json),
[mobile](evidence/number-previews-74/fuel-360.png),
[desktop](evidence/number-previews-74/fuel-1440.png).
PR chờ owner review; thay đổi báo cáo của owner không nằm trong commit.

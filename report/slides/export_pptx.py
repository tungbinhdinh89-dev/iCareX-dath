"""Export rendered Beamer slide PNGs into a 16:9 PowerPoint (.pptx) deck with Vietnamese speaker notes."""
from __future__ import annotations

import pathlib
import re
import sys
import zipfile
from xml.sax.saxutils import escape

SLIDE_CX = 12192000  # 13.333 in (16:9 widescreen)
SLIDE_CY = 6858000   # 7.5 in
NOTES_CX = 6858000
NOTES_CY = 9144000

SPEAKER_NOTES: list[str] = [
    "Giới thiệu đề tài iCareX của Nhóm 2, Khoa KH&KTMT - ĐH Bách Khoa TP.HCM, GVHD Phan Trung Hiếu.",
    "Trình bày lộ trình 4 phần: Bài toán & Tech Stack, Kiến trúc & CSDL, Auth/RBAC & Flows, Design System & Kiểm thử.",
    "Nêu 3 bài toán thực tế của người dùng xe cá nhân/gia đình và tách bạch rõ phần đã cài đặt live so với phần mở rộng đang nối tiếp.",
    "Đi qua Tech Stack thực tế: React 19 + Vite 8 + MUI/AstraUI ở FE; .NET 10 + Identity + Cookie/CSRF ở BE; PostgreSQL 18 + Shared DTO generator.",
    "Giải thích vì sao chọn Cookie HttpOnly + AuthSession DB thay JWT localStorage, Shared C#->TS contract, và khóa hàng PostgreSQL + Advisory Lock.",
    "Mô tả Clean Architecture 4 tầng bảo vệ Domain Rules thuần (zero EF/HTTP) và cầu nối iCareX.Shared sinh TypeScript @shared/*.",
    "Trình bày sơ đồ triển khai Same-Origin qua Vite/Proxy :8443 vào Web.Api :5080, kết nối PostgreSQL :5432 và SMTP STARTTLS :587.",
    "Điểm qua cấu trúc solution Backend (Domain, Shared, Application, Infrastructure, Web.Api, Tests) và Frontend SPA theo feature.",
    "Giới thiệu Use Case tổng quát phân tách nhóm chức năng đã chạy End-to-End (Auth, Xe, Catalog, ODO, Fuel/Service, Chia sẻ) và phần mở rộng.",
    "Chi tiết Use Case Tài khoản, Email Security (SHA-256 token 1h, Verify/Reset/Change Password) và Chia sẻ xe qua lời mời email.",
    "Chi tiết Use Case Danh mục 3 tầng, Quản lý xe (Active/Archived), Chuỗi ODO và Hóa đơn dịch vụ nhiều hạng mục 1..50 dòng.",
    "Trình bày lược đồ CSDL PostgreSQL đã triển khai đến migration AddTransactionalCostRecords cùng các khóa duy nhất bảo vệ toàn vẹn.",
    "Giải thích kiến trúc Authentication: dùng ASP.NET Core Identity 10, Cookie HttpOnly icarex-session, SessionCookieEvents kiểm DB mỗi request, DataProtection CSRF và RateLimiter.",
    "Giải thích luồng AuthController + AccountSecurityController: lấy icarex-csrf, đăng ký/xác thực email, login tạo AuthSession 8h, đổi MK thu hồi hết phiên cũ.",
    "Giải thích luồng Danh mục 3 tầng Type->Brand->Model, tạo xe cấp Owner mặc định, chuẩn hóa biển số và trạng thái Active <-> Archived chỉ đọc.",
    "Giải thích kiến trúc Authorization & RBAC: tách Global Roles với Per-Vehicle VehicleMember, 29 Policies ASP.NET Core, Handler kiểm authorship, Anti-IDOR 404 và React Guards.",
    "Trình bày ma trận 4 vai trò / 29 quyền (Owner, Manager, Contributor chỉ own, Viewer chỉ đọc) và luồng lời mời Preview -> Accept khớp email.",
    "Giải thích luồng ODO có khóa hàng SELECT ... FOR UPDATE trong transaction, kiểm tra chuỗi không giảm theo ngày VN và Version chống 409 Conflict.",
    "Trình bày cơ chế ghi Nhiên liệu và Dịch vụ nhiều dòng chống trùng bằng RecordCommand FE + pg_advisory_xact_lock + bảng IdempotencyRecord.",
    "Đối chiếu trung thực bảng trạng thái cài đặt: phần nào đã nối API End-to-End và phần Kế hoạch/Nhắc việc/Báo cáo đang nối tiếp.",
    "Giới thiệu Design System: bảng màu xanh lá #1F4D3A / #2F6B4A / #F4F8F1, 5 màu trạng thái, font Inter Variable self-host và bộ logo chính thức.",
    "Minh họa Component Library (Card, Field focus/error, 4 trạng thái Loading/Empty/Error/Success) và 3 breakpoint 1440 / 768 / 360.",
    "Trình chiếu giao diện thật Landing, Đăng nhập và Đăng ký dùng React Hook Form + Zod và cơ chế quay lại trang nội bộ sau login.",
    "Trình chiếu màn hình Chi tiết phương tiện (tự ẩn nút theo quyền), Form Nhiên liệu giữ RequestId và mẫu UI Hộp thư nhắc.",
    "Tổng hợp Phi chức năng Bảo mật: Cookie HttpOnly, Double-submit CSRF DataProtection, SHA-256 TokenHash, Rate Limiting, Strict DTO & Serilog.",
    "Tổng hợp Phi chức năng Đồng thời & Hiệu năng: Row lock, Advisory lock, Optimistic Version, TanStack Query cache invalidation.",
    "Báo cáo kết quả kiểm thử tự động: 60/60 UnitTests, 22/22 Host API Tests, 27/27 Frontend Tests, Shared DTO check pass; giải thích Testcontainers thiếu Docker.",
    "Trình bày kịch bản Demo 5 bước trong 3 phút để hội đồng theo dõi trực tiếp các tính năng cốt lõi trên trình duyệt và API.",
    "Thẳng thắn nêu 3 hạn chế còn lại (Docker Testcontainers, nối API Plans/Worker, Reports server-side) và lộ trình phát triển tiếp.",
    "Cảm ơn GVHD Phan Trung Hiếu và Hội đồng, mời giảng viên đặt câu hỏi Q&A và xem demo trực tiếp."
]


def natural_key(path: pathlib.Path) -> tuple[int, str]:
    match = re.search(r"(\d+)", path.stem)
    return (int(match.group(1)) if match else 0, path.name)


def build_content_types(slide_count: int) -> str:
    overrides = [
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
        '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.slideMaster+xml"/>',
        '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.slideLayout+xml"/>',
        '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.notesMaster+xml"/>',
        '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
        '<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>',
        '<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>',
        '<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>',
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
    ]
    for i in range(1, slide_count + 1):
        overrides.append(
            f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
        )
        overrides.append(
            f'<Override PartName="/ppt/notesSlides/notesSlide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>'
        )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="png" ContentType="image/png"/>'
        + "".join(overrides)
        + "</Types>"
    )


def build_root_rels() -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
        "</Relationships>"
    )


def build_core_props() -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
        'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        "<dc:title>iCareX - Bao cao thuyet trinh Do an Tong hop</dc:title>"
        "<dc:creator>Nhom 2 - Khoa KH&amp;KTMT - HCMUT</dc:creator>"
        "<cp:lastModifiedBy>Nhom 2 - HCMUT</cp:lastModifiedBy>"
        "</cp:coreProperties>"
    )


def build_app_props(slide_count: int) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" '
        'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
        "<Application>Microsoft Office PowerPoint</Application>"
        "<PresentationFormat>Widescreen</PresentationFormat>"
        f"<Slides>{slide_count}</Slides>"
        f"<Notes>{slide_count}</Notes>"
        "</Properties>"
    )


def build_presentation_xml(slide_count: int) -> str:
    sld_ids = "".join(
        f'<p:sldId id="{255 + i}" r:id="rId{i + 1}"/>' for i in range(1, slide_count + 1)
    )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">'
        '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
        f'<p:notesMasterIdLst><p:notesMasterId r:id="rId{slide_count + 2}"/></p:notesMasterIdLst>'
        f"<p:sldIdLst>{sld_ids}</p:sldIdLst>"
        f'<p:sldSz cx="{SLIDE_CX}" cy="{SLIDE_CY}" type="screen16x9"/>'
        f'<p:notesSz cx="{NOTES_CX}" cy="{NOTES_CY}"/>'
        "</p:presentation>"
    )


def build_presentation_rels(slide_count: int) -> str:
    rels = [
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>'
    ]
    for i in range(1, slide_count + 1):
        rels.append(
            f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide{i}.xml"/>'
        )
    rels.append(
        f'<Relationship Id="rId{slide_count + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>'
    )
    rels.append(
        f'<Relationship Id="rId{slide_count + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>'
    )
    rels.append(
        f'<Relationship Id="rId{slide_count + 4}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>'
    )
    rels.append(
        f'<Relationship Id="rId{slide_count + 5}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>'
    )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + "".join(rels)
        + "</Relationships>"
    )


THEME_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="iCareX Theme">
  <a:themeElements>
    <a:clrScheme name="iCareX">
      <a:dk1><a:srgbClr val="14263E"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1F4D3A"/></a:dk2>
      <a:lt2><a:srgbClr val="F4F8F1"/></a:lt2>
      <a:accent1><a:srgbClr val="2F6B4A"/></a:accent1>
      <a:accent2><a:srgbClr val="63A96C"/></a:accent2>
      <a:accent3><a:srgbClr val="1D4ED8"/></a:accent3>
      <a:accent4><a:srgbClr val="8C5C0B"/></a:accent4>
      <a:accent5><a:srgbClr val="0F766E"/></a:accent5>
      <a:accent6><a:srgbClr val="B3313A"/></a:accent6>
      <a:hlink><a:srgbClr val="0A2CA7"/></a:hlink>
      <a:folHlink><a:srgbClr val="6D28D9"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="iCareX Fonts">
      <a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="iCareX Format">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="28575"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>"""

SLIDE_MASTER_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="lt1"/></p:bgRef></p:bg>
    <p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>"""

SLIDE_MASTER_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>"""

SLIDE_LAYOUT_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank">
    <p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>
  </p:cSld>
</p:sldLayout>"""

SLIDE_LAYOUT_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>"""

NOTES_MASTER_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
  xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="lt1"/></p:bgRef></p:bg>
    <p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
</p:notesMaster>"""

NOTES_MASTER_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>"""

PRES_PROPS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presProps xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'
VIEW_PROPS_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:viewProps xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'
TABLE_STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>'


def build_slide_xml(index: int) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
        "<p:cSld><p:spTree>"
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        "<p:pic>"
        f'<p:nvPicPr><p:cNvPr id="2" name="SlideImage{index}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>'
        '<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
        f'<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{SLIDE_CX}" cy="{SLIDE_CY}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>'
        "</p:pic>"
        "</p:spTree></p:cSld>"
        "</p:sld>"
    )


def build_slide_rels(index: int) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
        f'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/slide_{index}.png"/>'
        f'<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide{index}.xml"/>'
        "</Relationships>"
    )


def build_notes_slide_xml(note_text: str) -> str:
    safe_note = escape(note_text)
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
        "<p:cSld><p:spTree>"
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        "<p:grpSpPr/>"
        "<p:sp>"
        '<p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>'
        "<p:spPr/>"
        "</p:sp>"
        "<p:sp>"
        '<p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>'
        "<p:spPr/>"
        "<p:txBody><a:bodyPr/><a:lstStyle/>"
        f"<a:p><a:r><a:rPr lang=\"vi-VN\" dirty=\"0\"/><a:t>{safe_note}</a:t></a:r></a:p>"
        "</p:txBody>"
        "</p:sp>"
        "</p:spTree></p:cSld>"
        "</p:notes>"
    )


def build_notes_slide_rels(index: int) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>'
        f'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide{index}.xml"/>'
        "</Relationships>"
    )


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: export_pptx.py <png_dir> <out_pptx>", file=sys.stderr)
        return 2

    png_dir = pathlib.Path(sys.argv[1]).resolve()
    out_pptx = pathlib.Path(sys.argv[2]).resolve()
    png_files = sorted(png_dir.glob("*.png"), key=natural_key)
    if not png_files:
        print(f"No PNG slides found in {png_dir}", file=sys.stderr)
        return 1

    out_pptx.parent.mkdir(parents=True, exist_ok=True)
    n = len(png_files)

    with zipfile.ZipFile(out_pptx, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", build_content_types(n))
        zf.writestr("_rels/.rels", build_root_rels())
        zf.writestr("docProps/core.xml", build_core_props())
        zf.writestr("docProps/app.xml", build_app_props(n))
        zf.writestr("ppt/presentation.xml", build_presentation_xml(n))
        zf.writestr("ppt/_rels/presentation.xml.rels", build_presentation_rels(n))
        zf.writestr("ppt/theme/theme1.xml", THEME_XML)
        zf.writestr("ppt/slideMasters/slideMaster1.xml", SLIDE_MASTER_XML)
        zf.writestr("ppt/slideMasters/_rels/slideMaster1.xml.rels", SLIDE_MASTER_RELS)
        zf.writestr("ppt/slideLayouts/slideLayout1.xml", SLIDE_LAYOUT_XML)
        zf.writestr("ppt/slideLayouts/_rels/slideLayout1.xml.rels", SLIDE_LAYOUT_RELS)
        zf.writestr("ppt/notesMasters/notesMaster1.xml", NOTES_MASTER_XML)
        zf.writestr("ppt/notesMasters/_rels/notesMaster1.xml.rels", NOTES_MASTER_RELS)
        zf.writestr("ppt/presProps.xml", PRES_PROPS_XML)
        zf.writestr("ppt/viewProps.xml", VIEW_PROPS_XML)
        zf.writestr("ppt/tableStyles.xml", TABLE_STYLES_XML)

        for idx, png_path in enumerate(png_files, start=1):
            note = SPEAKER_NOTES[idx - 1] if idx - 1 < len(SPEAKER_NOTES) else f"Slide {idx}"
            zf.write(png_path, f"ppt/media/slide_{idx}.png")
            zf.writestr(f"ppt/slides/slide{idx}.xml", build_slide_xml(idx))
            zf.writestr(f"ppt/slides/_rels/slide{idx}.xml.rels", build_slide_rels(idx))
            zf.writestr(f"ppt/notesSlides/notesSlide{idx}.xml", build_notes_slide_xml(note))
            zf.writestr(f"ppt/notesSlides/_rels/notesSlide{idx}.xml.rels", build_notes_slide_rels(idx))

    print(f"Exported {n} slides to {out_pptx}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

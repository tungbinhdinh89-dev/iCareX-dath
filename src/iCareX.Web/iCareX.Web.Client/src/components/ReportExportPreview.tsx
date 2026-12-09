import { useEffect, useState } from "react"
import {
  Box,
  Button,
  Chip,
  Dialog,
  IconButton,
  Tooltip,
  Typography,
} from "@mui/material"
import CloseRounded from "@mui/icons-material/CloseRounded"
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined"
import PictureAsPdfOutlined from "@mui/icons-material/PictureAsPdfOutlined"
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined"
import ReceiptViewerDialog from "@/components/ReceiptViewerDialog"
import {
  today,
  type Entry,
  type Vehicle,
} from "@/lib/models/garage"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

type ReportExportPreviewProps = {
  open: boolean
  onClose: () => void
  accountName: string
  selectedVehicleLabel: string
  periodLabel: string
  vehicles: Vehicle[]
  entries: Entry[]
  fuelCost: number
  serviceCost: number
  totalLiters: number
  distanceKm: number
  onExportCsv: () => void
}

export default function ReportExportPreview({
  open,
  onClose,
  accountName,
  selectedVehicleLabel,
  periodLabel,
  vehicles,
  entries,
  fuelCost,
  serviceCost,
  totalLiters,
  distanceKm,
  onExportCsv,
}: ReportExportPreviewProps) {
  const {
    locale,
    unitSystem,
    t,
    fmtMoney,
    fmtVolume,
    fmtKm,
    fmtDate,
    fmtDistance,
    fmtNumber,
    kmValue,
    volUnit,
    entryTitleLabel,
  } = usePreferences()
  const isEn = locale === "en"
  const [receiptEntry, setReceiptEntry] = useState<Entry | null>(null)
  const totalCost = fuelCost + serviceCost
  const displayDist = kmValue(distanceKm)
  const distUnit = unitSystem === "us" ? "mi" : "km"
  const sortedEntries = [...entries].sort(
    (a, b) => b.date.localeCompare(a.date) || b.odo - a.odo,
  )
  const receiptCount = sortedEntries.filter((entry) => !!entry.receiptUrl).length

  useEffect(() => {
    const cleanup = () => document.body.classList.remove("printing-report")
    window.addEventListener("afterprint", cleanup)
    return () => {
      window.removeEventListener("afterprint", cleanup)
      cleanup()
    }
  }, [])

  const handlePrintPdf = () => {
    document.body.classList.add("printing-report")
    window.setTimeout(() => {
      window.print()
      window.setTimeout(() => {
        document.body.classList.remove("printing-report")
      }, 300)
    }, 60)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      className="report-preview-dialog"
      aria-labelledby="report-preview-title"
    >
      <Box className="report-preview-toolbar">
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
          <Typography id="report-preview-title" variant="h6" noWrap>
            {isEn ? "Report Export Preview" : "Xem trước báo cáo"}
          </Typography>
          <Chip
            size="small"
            label={t("records.count", { count: entries.length })}
          />
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<FileDownloadOutlined />}
            onClick={onExportCsv}
            disabled={!entries.length}
          >
            {isEn ? "Download CSV" : "Tải CSV"}
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<PictureAsPdfOutlined />}
            onClick={handlePrintPdf}
          >
            {isEn ? "Export PDF" : "Xuất PDF"}
          </Button>
          <IconButton
            size="small"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            <CloseRounded fontSize="small" />
          </IconButton>
        </Box>
      </Box>

      <Box className="report-preview-canvas">
        <Box className="report-paper">
          {/* Document Header */}
          <Box className="report-paper-header">
            <Box>
              <Box
                component="img"
                src={`${import.meta.env.BASE_URL}brand/brand-logo-light.svg`}
                alt="iCareX"
                sx={{ width: 120, height: "auto", display: "block", mb: 1.5 }}
              />
              <Typography className="report-paper-title">
                {isEn
                  ? "VEHICLE EXPENSE & ACTIVITY REPORT"
                  : "BÁO CÁO CHI PHÍ & VẬN HÀNH PHƯƠNG TIỆN"}
              </Typography>
              <Typography className="report-paper-subtitle">
                {isEn
                  ? "Summary of fuel, maintenance, and odometer records"
                  : "Tổng hợp chi phí nhiên liệu, bảo dưỡng và quãng đường vận hành"}
              </Typography>
            </Box>
            <Box className="report-paper-meta">
              <Box>
                <span>{isEn ? "Generated" : "Ngày xuất"}:</span>
                <strong>{fmtDate(today())}</strong>
              </Box>
              <Box>
                <span>{isEn ? "Account" : "Tài khoản"}:</span>
                <strong>{accountName}</strong>
              </Box>
              <Box>
                <span>{isEn ? "Vehicle" : "Phương tiện"}:</span>
                <strong>{selectedVehicleLabel}</strong>
              </Box>
              <Box>
                <span>{isEn ? "Period" : "Kỳ báo cáo"}:</span>
                <strong>{periodLabel}</strong>
              </Box>
              <Box>
                <span>{isEn ? "Units" : "Hệ đơn vị"}:</span>
                <strong>
                  {isEn ? `VND · ${distUnit} · ${volUnit}` : `VNĐ · ${distUnit} · ${volUnit}`}
                </strong>
              </Box>
            </Box>
          </Box>

          {/* KPI Summary */}
          <Box className="report-paper-kpis">
            <Box className="report-kpi-box">
              <div className="report-kpi-label">{t("reports.totalCost")}</div>
              <div className="report-kpi-value">{fmtMoney(totalCost)}</div>
              <div className="report-kpi-sub">
                {t("reports.transactions", {
                  count: entries.filter((e) => e.kind !== "odo").length,
                })}
              </div>
            </Box>
            <Box className="report-kpi-box">
              <div className="report-kpi-label">{t("reports.fuel")}</div>
              <div className="report-kpi-value">{fmtMoney(fuelCost)}</div>
              <div className="report-kpi-sub">{fmtVolume(totalLiters)}</div>
            </Box>
            <Box className="report-kpi-box">
              <div className="report-kpi-label">{t("reports.service")}</div>
              <div className="report-kpi-value">{fmtMoney(serviceCost)}</div>
              <div className="report-kpi-sub">
                {t("reports.services", {
                  count: entries.filter((e) => e.kind === "service").length,
                })}
              </div>
            </Box>
            <Box className="report-kpi-box">
              <div className="report-kpi-label">
                {t("reports.costPerDistance", { unit: distUnit })}
              </div>
              <div className="report-kpi-value">
                {displayDist > 0
                  ? fmtMoney(Math.round(totalCost / displayDist))
                  : "—"}
              </div>
              <div className="report-kpi-sub">
                {distanceKm > 0
                  ? t("reports.recordedDistance", { value: fmtKm(distanceKm) })
                  : t("reports.needOdo")}
              </div>
            </Box>
          </Box>

          {/* Breakdown by Vehicle */}
          <Box className="report-paper-section">
            <div className="report-section-title">
              1. {t("reports.costByVehicle")}
            </div>
            <table className="report-table">
              <thead>
                <tr>
                  <th>{t("table.vehicle")}</th>
                  <th>{isEn ? "Plate" : "Biển số"}</th>
                  <th className="num">{t("reports.fuel")}</th>
                  <th className="num">{t("reports.service")}</th>
                  <th className="num">{t("reports.totalCost")}</th>
                  <th className="num">{isEn ? "Share" : "Tỷ trọng"}</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => {
                  const vFuel = entries
                    .filter((e) => e.vehicleId === v.id && e.kind === "fuel")
                    .reduce((s, e) => s + e.cost, 0)
                  const vService = entries
                    .filter((e) => e.vehicleId === v.id && e.kind === "service")
                    .reduce((s, e) => s + e.cost, 0)
                  const vTotal = vFuel + vService
                  const pct = totalCost ? (vTotal / totalCost) * 100 : 0
                  return (
                    <tr key={v.id}>
                      <td><strong>{v.name}</strong></td>
                      <td>{v.plate || "—"}</td>
                      <td className="num">{fmtMoney(vFuel)}</td>
                      <td className="num">{fmtMoney(vService)}</td>
                      <td className="num"><strong>{fmtMoney(vTotal)}</strong></td>
                      <td className="num">{fmtNumber(pct, 1)}%</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Box>

          {/* Detailed Activity Ledger */}
          <Box className="report-paper-section">
            <div className="report-section-title">
              2. {isEn ? "Detailed Activity Ledger" : "Chi tiết lịch sử giao dịch"}
            </div>
            {sortedEntries.length ? (
              <table className="report-table">
                <thead>
                  <tr>
                    <th>{t("table.date")}</th>
                    <th>{t("table.vehicle")}</th>
                    <th>{isEn ? "Type" : "Loại"}</th>
                    <th>{isEn ? "Description" : "Nội dung"}</th>
                    <th className="num">{t("table.odo")}</th>
                    <th className="num">{isEn ? "Volume" : "Nhiên liệu"}</th>
                    <th className="num">{t("table.cost")}</th>
                    <th className="center nowrap">{isEn ? "Receipt" : "Hóa đơn"}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedEntries.map((entry) => {
                    const v = vehicles.find((item) => item.id === entry.vehicleId)
                    const kindText =
                      entry.kind === "fuel"
                        ? t("kind.fuel")
                        : entry.kind === "service"
                          ? t("kind.service")
                          : t("kind.odo")
                    const receiptAbsoluteUrl = entry.receiptUrl
                      ? `${window.location.origin}${entry.receiptUrl}`
                      : null
                    return (
                      <tr key={entry.id}>
                        <td className="nowrap">{fmtDate(entry.date)}</td>
                        <td>{v?.name ?? "—"}</td>
                        <td className="nowrap">{kindText}</td>
                        <td>
                          {entryTitleLabel(entry.kind, entry.title)}
                          {entry.note ? (
                            <span className="report-note"> — {entry.note}</span>
                          ) : null}
                        </td>
                        <td className="num nowrap">
                          {fmtDistance(entry.odo, v?.odometerUnit)}
                        </td>
                        <td className="num nowrap">
                          {entry.kind === "fuel" ? fmtVolume(entry.liters) : "—"}
                        </td>
                        <td className="num nowrap">
                          {entry.kind === "odo" ? "—" : fmtMoney(entry.cost)}
                        </td>
                        <td className="center nowrap">
                          {entry.receiptUrl ? (
                            <>
                              <span className="report-receipt-screen">
                                <Tooltip
                                  title={
                                    isEn
                                      ? "View or download receipt"
                                      : "Xem hoặc tải hóa đơn"
                                  }
                                >
                                  <IconButton
                                    size="small"
                                    aria-label={
                                      isEn
                                        ? "View or download receipt"
                                        : "Xem hoặc tải hóa đơn"
                                    }
                                    onClick={() => setReceiptEntry(entry)}
                                    sx={{ color: "#256b4e", p: 0.25 }}
                                  >
                                    <ReceiptLongOutlined fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </span>
                              <a
                                className="report-receipt-print"
                                href={receiptAbsoluteUrl ?? entry.receiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {isEn ? "View" : "Xem"}
                              </a>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5}>
                      <strong>{isEn ? "Total" : "Tổng cộng"}</strong>
                    </td>
                    <td className="num nowrap">
                      <strong>{fmtVolume(totalLiters)}</strong>
                    </td>
                    <td className="num nowrap">
                      <strong>{fmtMoney(totalCost)}</strong>
                    </td>
                    <td className="center nowrap">
                      <strong>
                        {receiptCount > 0
                          ? isEn
                            ? `${receiptCount} file${receiptCount > 1 ? "s" : ""}`
                            : `${receiptCount} ảnh`
                          : "—"}
                      </strong>
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <Typography variant="body2" sx={{ color: "#475569", py: 2 }}>
                {t("reports.noCost")}
              </Typography>
            )}
          </Box>

          {/* Document Footer */}
          <Box className="report-paper-footer">
            <div>{t("reports.disclaimer")}</div>
            <div className="report-paper-copyright">
              © {new Date().getFullYear()} Nguyễn Thanh Tùng · iCareX
            </div>
          </Box>
        </Box>
      </Box>
      <ReceiptViewerDialog
        url={receiptEntry?.receiptUrl ?? null}
        title={
          receiptEntry
            ? entryTitleLabel(receiptEntry.kind, receiptEntry.title)
            : ""
        }
        subtitle={
          receiptEntry
            ? `${fmtDate(receiptEntry.date)} · ${fmtMoney(receiptEntry.cost)}`
            : undefined
        }
        downloadName={
          receiptEntry
            ? `icarex-receipt-${receiptEntry.date}-${receiptEntry.id.slice(0, 8)}.jpg`
            : undefined
        }
        onClose={() => setReceiptEntry(null)}
      />
    </Dialog>
  )
}

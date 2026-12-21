import { useEffect, useMemo, useState } from "react"
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  FormControlLabel,
  IconButton,
  Switch,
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
  const [includeAppendix, setIncludeAppendix] = useState(true)
  const [embeddedReceipts, setEmbeddedReceipts] = useState<
    Record<string, { dataUrl?: string; failed?: boolean }>
  >({})
  const [loadingReceipts, setLoadingReceipts] = useState(false)
  const totalCost = fuelCost + serviceCost
  const displayDist = kmValue(distanceKm)
  const distUnit = unitSystem === "us" ? "mi" : "km"
  const sortedEntries = useMemo(
    () =>
      [...entries].sort(
        (a, b) => b.date.localeCompare(a.date) || b.odo - a.odo,
      ),
    [entries],
  )
  const receiptEntries = useMemo(
    () => sortedEntries.filter((entry) => !!entry.receiptUrl),
    [sortedEntries],
  )
  const receiptCount = receiptEntries.length
  const receiptIndexMap = useMemo(
    () => new Map(receiptEntries.map((entry, idx) => [entry.id, idx + 1])),
    [receiptEntries],
  )

  useEffect(() => {
    if (!open || !includeAppendix || receiptEntries.length === 0) return
    let cancelled = false
    const toLoad = receiptEntries.filter(
      (entry) => entry.receiptUrl && !embeddedReceipts[entry.receiptUrl],
    )
    if (toLoad.length === 0) return
    setLoadingReceipts(true)
    const blobToDataUrl = (blob: Blob) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onloadend = () => resolve(String(reader.result ?? ""))
        reader.onerror = () => reject(new Error("read_failed"))
        reader.readAsDataURL(blob)
      })
    Promise.all(
      toLoad.map(async (entry) => {
        const url = entry.receiptUrl!
        try {
          const response = await fetch(url, { credentials: "include" })
          if (!response.ok) return [url, { failed: true }] as const
          const blob = await response.blob()
          const dataUrl = await blobToDataUrl(blob)
          return [url, { dataUrl }] as const
        } catch {
          return [url, { failed: true }] as const
        }
      }),
    ).then((results) => {
      if (cancelled) return
      setEmbeddedReceipts((prev) => {
        const next = { ...prev }
        for (const [url, state] of results) next[url] = state
        return next
      })
      setLoadingReceipts(false)
    })
    return () => {
      cancelled = true
    }
  }, [open, includeAppendix, receiptEntries, embeddedReceipts])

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
          {receiptCount > 0 && (
            <FormControlLabel
              sx={{ mr: 0.5 }}
              control={
                <Switch
                  size="small"
                  checked={includeAppendix}
                  onChange={(_, checked) => setIncludeAppendix(checked)}
                />
              }
              label={
                <Typography variant="caption">
                  {isEn
                    ? `Embed receipt appendix (${receiptCount})`
                    : `Đính kèm phụ lục ảnh hóa đơn (${receiptCount})`}
                </Typography>
              }
            />
          )}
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
            startIcon={
              loadingReceipts ? (
                <CircularProgress size={14} color="inherit" />
              ) : (
                <PictureAsPdfOutlined />
              )
            }
            disabled={loadingReceipts}
            onClick={handlePrintPdf}
          >
            {loadingReceipts
              ? isEn
                ? "Loading receipts…"
                : "Đang tải hóa đơn…"
              : isEn
                ? "Export PDF"
                : "Xuất PDF"}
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
                              {includeAppendix ? (
                                <span className="report-receipt-print report-receipt-ref">
                                  #{receiptIndexMap.get(entry.id)}
                                </span>
                              ) : (
                                <a
                                  className="report-receipt-print"
                                  href={receiptAbsoluteUrl ?? entry.receiptUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {isEn ? "View" : "Xem"}
                                </a>
                              )}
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

          {/* Section 3: Embedded Offline Receipt Image Appendix */}
          {includeAppendix && receiptEntries.length > 0 && (
            <Box className="report-paper-section report-receipt-appendix">
              <div className="report-section-title">
                3.{" "}
                {isEn
                  ? `Attached Receipts Appendix (${receiptEntries.length})`
                  : `Phụ lục ảnh hóa đơn (${receiptEntries.length})`}
              </div>
              <div className="report-receipt-grid">
                {receiptEntries.map((entry, idx) => {
                  const v = vehicles.find((item) => item.id === entry.vehicleId)
                  const embedded = entry.receiptUrl
                    ? embeddedReceipts[entry.receiptUrl]
                    : undefined
                  const imgSrc = embedded?.dataUrl || entry.receiptUrl || ""
                  return (
                    <div className="report-receipt-card" key={entry.id}>
                      <div className="report-receipt-card-head">
                        <div className="report-receipt-card-title">
                          <strong>#{idx + 1}</strong> ·{" "}
                          {entryTitleLabel(entry.kind, entry.title)}
                        </div>
                        <div className="report-receipt-card-meta">
                          <span>{fmtDate(entry.date)}</span>
                          <span>·</span>
                          <span>
                            {v?.name ?? "—"}
                            {v?.plate ? ` (${v.plate})` : ""}
                          </span>
                          <span>·</span>
                          <strong>{fmtMoney(entry.cost)}</strong>
                        </div>
                      </div>
                      <div className="report-receipt-card-body">
                        {embedded?.failed ? (
                          <div className="report-receipt-fallback">
                            {isEn
                              ? "Could not load receipt image."
                              : "Không tải được ảnh hóa đơn."}
                          </div>
                        ) : imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={`${isEn ? "Receipt" : "Hóa đơn"} #${idx + 1}`}
                            className="report-receipt-img"
                            onClick={() => setReceiptEntry(entry)}
                          />
                        ) : (
                          <div className="report-receipt-fallback">
                            {isEn ? "Loading image…" : "Đang tải ảnh…"}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </Box>
          )}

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

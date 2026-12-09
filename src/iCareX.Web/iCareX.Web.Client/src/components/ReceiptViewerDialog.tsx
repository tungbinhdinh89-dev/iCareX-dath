import { useState } from "react"
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Typography,
} from "@mui/material"
import CloseRounded from "@mui/icons-material/CloseRounded"
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined"
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export default function ReceiptViewerDialog({
  url,
  title,
  subtitle,
  downloadName,
  onClose,
}: {
  url: string | null
  title: string
  subtitle?: string
  downloadName?: string
  onClose: () => void
}) {
  const { locale, t } = usePreferences()
  const isEn = locale === "en"
  const [downloading, setDownloading] = useState(false)

  const handleDownload = async () => {
    if (!url || downloading) return
    const fallbackName =
      downloadName ||
      `icarex-receipt-${title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "") || "image"}.jpg`
    setDownloading(true)
    try {
      const response = await fetch(url, { credentials: "include" })
      if (!response.ok) throw new Error("Download failed")
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = objectUrl
      link.download = fallbackName
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
    } catch {
      const link = document.createElement("a")
      link.href = url
      link.download = fallbackName
      link.target = "_blank"
      link.rel = "noopener noreferrer"
      link.click()
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Dialog
      open={!!url}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      className="icarex-dialog"
      aria-labelledby="receipt-viewer-title"
    >
      <DialogTitle className="dialog-header" component="div">
        <Box className="dialog-heading-icon">
          <ReceiptLongOutlined />
        </Box>
        <Box>
          <Typography id="receipt-viewer-title" variant="h6" component="h2">
            {isEn ? "Receipt" : "Hóa đơn đính kèm"} · {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" color="text.secondary">
              {subtitle}
            </Typography>
          )}
        </Box>
        <IconButton
          aria-label={t("common.close")}
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <CloseRounded fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: "grid", placeItems: "center", bgcolor: "var(--bg-subtle)", p: 2 }}>
        {url && (
          <Box
            component="img"
            src={url}
            alt={isEn ? `Receipt for ${title}` : `Hóa đơn ${title}`}
            sx={{
              maxWidth: "100%",
              maxHeight: "70dvh",
              objectFit: "contain",
              borderRadius: "var(--corner-md)",
              border: "1px solid var(--border-primary)",
              bgcolor: "#ffffff",
            }}
          />
        )}
      </DialogContent>
      <DialogActions>
        {url && (
          <>
            <Button
              component="a"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              startIcon={<OpenInNewRounded />}
            >
              {isEn ? "Open full image" : "Mở ảnh gốc"}
            </Button>
            <Button
              variant="outlined"
              onClick={handleDownload}
              disabled={downloading}
              startIcon={<FileDownloadOutlined />}
            >
              {isEn ? "Download" : "Tải hóa đơn"}
            </Button>
          </>
        )}
        <Button variant="contained" onClick={onClose}>
          {t("common.close")}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

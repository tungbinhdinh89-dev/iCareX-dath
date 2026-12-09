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
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export default function ReceiptViewerDialog({
  url,
  title,
  subtitle,
  onClose,
}: {
  url: string | null
  title: string
  subtitle?: string
  onClose: () => void
}) {
  const { locale, t } = usePreferences()
  const isEn = locale === "en"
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
          <Button
            component="a"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            startIcon={<OpenInNewRounded />}
          >
            {isEn ? "Open full image" : "Mở ảnh gốc"}
          </Button>
        )}
        <Button variant="contained" onClick={onClose}>
          {t("common.close")}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

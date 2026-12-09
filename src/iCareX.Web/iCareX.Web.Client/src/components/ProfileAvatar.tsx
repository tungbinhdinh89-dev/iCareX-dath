import { useEffect, useRef, useState } from "react"
import { Alert, Avatar, Box, Button, Typography } from "@mui/material"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import { ApiError } from "@/lib/apis/iCareXApi"

export default function ProfileAvatar() {
  const { session, pending, changeAvatar } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (!file) {
      setPreview(undefined)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  if (!session) return null
  const clear = () => {
    setFile(null)
    if (input.current) input.current.value = ""
  }
  const save = async (selected: File | null) => {
    setError("")
    setNotice("")
    try {
      await changeAvatar(selected)
      if (!alive.current) return
      clear()
      setNotice(selected ? "Đã cập nhật ảnh đại diện." : "Đã xóa ảnh đại diện.")
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof ApiError
            ? e.message
            : "Không thể kết nối để lưu ảnh. Lựa chọn được giữ lại, hãy thử lại.",
        )
    }
  }
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      <Avatar
        src={preview ?? session.avatarUrl ?? undefined}
        alt="Ảnh đại diện của bạn"
        sx={{
          width: 96,
          height: 96,
          bgcolor: "var(--brand-secondary)",
          color: "primary.main",
        }}
      >
        {session.name
          .split(" ")
          .slice(-2)
          .map((n) => n[0])
          .join("")}
      </Avatar>
      <Typography variant="body2" color="text.secondary">
        {isEn
          ? "JPEG, PNG, or WebP, max 2 MB. Cropped square from center."
          : "JPEG, PNG hoặc WebP, tối đa 2 MB. Ảnh được cắt vuông ở giữa."}
      </Typography>
      <Button component="label" variant="outlined" disabled={pending}>
        {isEn ? "Choose avatar" : "Chọn ảnh đại diện"}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={isEn ? "Choose avatar" : "Chọn ảnh đại diện"}
          hidden
          disabled={pending}
          onChange={(e) => {
            const selected = e.target.files?.[0]
            setError("")
            setNotice("")
            if (!selected) return
            if (
              !["image/jpeg", "image/png", "image/webp"].includes(
                selected.type,
              ) ||
              selected.size === 0 ||
              selected.size > 2 * 1024 * 1024
            ) {
              setError(
                isEn
                  ? "Select a JPEG, PNG, or WebP image under 2 MB."
                  : "Chọn ảnh JPEG, PNG hoặc WebP lớn hơn 0 và tối đa 2 MB.",
              )
              e.target.value = ""
              return
            }
            setFile(selected)
          }}
        />
      </Button>
      {preview && (
        <Typography variant="caption">
          {isEn ? "Preview not saved yet." : "Ảnh xem trước chưa được lưu."}
        </Typography>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
        {file && (
          <>
            <Button
              variant="contained"
              disabled={pending}
              onClick={() => void save(file)}
            >
              {pending ? t("common.saving") : isEn ? "Save avatar" : "Lưu ảnh đại diện"}
            </Button>
            <Button disabled={pending} onClick={clear}>
              {t("common.cancel")}
            </Button>
          </>
        )}
        {!file && session.avatarUrl && (
          <Button
            color="error"
            disabled={pending}
            onClick={() => void save(null)}
          >
            {isEn ? "Remove avatar" : "Xóa ảnh đại diện"}
          </Button>
        )}
      </Box>
    </Box>
  )
}

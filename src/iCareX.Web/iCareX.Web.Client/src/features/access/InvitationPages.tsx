import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Chip,
  Stack,
  Typography,
} from "@mui/material"

import useInvitationInbox from "@/lib/state/useInvitationInbox"

import { Link, useParams } from "react-router"

import type { VehicleInvitationResponse } from "@shared/vehicle-contracts"

import { AuthShell } from "@/components/AuthenticationPage"

import AuthForm from "@/components/AuthForm"

import { api, ApiError } from "@/lib/apis/iCareXApi"

import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

import { useSecretFragment } from "@/features/auth/AuthPages"

import { roleLabels } from "@/features/access/MembersPage"

const invitationError = (error: unknown) =>
  error instanceof ApiError && error.status === 410
    ? "Lời mời đã hết hạn. Hãy đề nghị chủ xe gửi một lời mời mới."
    : error instanceof ApiError && error.status === 403
      ? "Email tài khoản chưa khớp với email được mời. Hãy dùng đúng tài khoản nhận lời mời."
      : error instanceof ApiError && error.status === 409
        ? "Lời mời đã được xử lý hoặc phương tiện không còn nhận thành viên."
        : error instanceof ApiError && error.status === 404
          ? "Không tìm thấy lời mời hợp lệ. Hãy kiểm tra lại liên kết trong email."
          : error instanceof Error
            ? error.message
            : "Không thể mở lời mời. Vui lòng thử lại."

export function InvitationInboxPage() {
  const query = useInvitationInbox()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"

  return (
    <Box className="route-fade">
      <Stack spacing={3}>
        <Box className="panel">
          <Stack spacing={3}>
            <Alert severity="info">
              {isEn
                ? "Each invitation applies to a specific vehicle and role. Open the link in your email to review and respond."
                : "Mỗi lời mời áp dụng cho một xe và vai trò riêng. Mở liên kết trong email tương ứng để xem chi tiết và phản hồi."}
            </Alert>
            {query.isPending ? (
              <CircularProgress size={24} />
            ) : query.error ? (
              <Alert
                severity="error"
                action={
                  <Button onClick={() => void query.refetch()}>
                    {t("common.retry")}
                  </Button>
                }
              >
                {isEn ? "Could not load invitations." : "Không thể tải lời mời."}
              </Alert>
            ) : !query.data?.length ? (
              <Typography color="text.secondary">
                {isEn ? "You have no pending invitations." : "Bạn chưa có lời mời đang chờ."}
              </Typography>
            ) : (
              query.data.map((invite) => (
                <Box className="member-row" key={invite.id}>
                  <Box>
                    <Typography variant="subtitle1">
                      {invite.vehicleName}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {invite.vehiclePlate ?? (isEn ? "No license plate" : "Chưa có biển số")} ·{" "}
                      {isEn ? "Invited by:" : "Người mời:"} {invite.invitedByName}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t(`role.${invite.role}` as Parameters<typeof t>[0]) || roleLabels[invite.role] || invite.role} ·{" "}
                      {isEn ? "Expires" : "Hết hạn"}{" "}
                      {new Date(invite.expiresAtUtc).toLocaleDateString(
                        isEn ? "en-US" : "vi-VN",
                      )}
                    </Typography>
                  </Box>
                  <Chip
                    label={isEn ? "Pending" : "Đang chờ phản hồi"}
                    size="small"
                    color="warning"
                    variant="outlined"
                  />
                </Box>
              ))
            )}
          </Stack>
        </Box>
      </Stack>
    </Box>
  )
}

export default function InvitationPage() {
  const client = useQueryClient()
  const { id = "" } = useParams()

  const secret = useSecretFragment()

  const { session, sessionStatus, login, logout, refreshPermissions } =
    useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"

  const [invite, setInvite] = useState<VehicleInvitationResponse | null>(null)

  const [loading, setLoading] = useState(false)

  const [error, setError] = useState("")

  const [notice, setNotice] = useState("")

  const [pending, setPending] = useState(false)

  const [processed, setProcessed] = useState<"accepted" | "rejected" | null>(
    null,
  )

  const request = useRef(0)

  const preview = async () => {
    if (!secret?.token) return

    const sequence = ++request.current

    setLoading(true)

    setError("")

    try {
      const result = await api.previewInvitation(id, secret.token)

      if (sequence === request.current) setInvite(result)
    } catch (error) {
      if (sequence === request.current) setError(invitationError(error))
    } finally {
      if (sequence === request.current) setLoading(false)
    }
  }

  useEffect(() => {
    void preview()

    return () => {
      request.current += 1
    }
  }, [id, secret?.token])

  const respond = async (accept: boolean) => {
    if (!secret?.token || pending) return

    setPending(true)

    setError("")

    try {
      if (accept) {
        await api.acceptInvitation(id, secret.token)

        await refreshPermissions()
      } else await api.rejectInvitation(id, secret.token)

      await client.invalidateQueries({ queryKey: ["invitations", session?.id] })

      setProcessed(accept ? "accepted" : "rejected")
    } catch (error) {
      setError(invitationError(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell>
      <Box className="auth-content">
        <Stack spacing={3}>
          <Box>
            <Typography variant="h5" component="h1">
              {t("invitations.title")}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              {t("invitations.subtitle")}
            </Typography>
          </Box>
          {error && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}
          {notice && <Alert severity="info">{notice}</Alert>}
          {!secret || loading || sessionStatus === "checking" ? (
            <CircularProgress size={28} aria-label="Đang tải lời mời" />
          ) : !secret.token ? (
            <Alert severity="warning">
              Liên kết lời mời chưa đầy đủ. Hãy mở lại email chứa lời mời.
            </Alert>
          ) : processed ? (
            <>
              <Alert severity="success">
                {processed === "accepted"
                  ? "Bạn đã chấp nhận lời mời chia sẻ xe."
                  : "Bạn đã từ chối lời mời."}
              </Alert>
              <Button
                variant="contained"
                component={Link}
                to={
                  processed === "accepted" && invite
                    ? `/vehicles/${invite.vehicleId}`
                    : "/"
                }
              >
                {processed === "accepted"
                  ? "Mở phương tiện"
                  : "Về trang tổng quan"}
              </Button>
            </>
          ) : !invite ? (
            <Button onClick={() => void preview()} disabled={loading}>
              Thử mở lại lời mời
            </Button>
          ) : (
            <>
              <Box className="panel" sx={{ bgcolor: "background.default" }}>
                <Typography variant="h6">{invite.vehicleName}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {invite.vehiclePlate ?? "Chưa có biển số"} · Người mời:{" "}
                  {invite.invitedByName}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Dành cho {invite.invitedEmail}. Lời mời này chỉ cấp quyền trên
                  xe nêu trên.
                </Typography>
                <Typography sx={{ mt: 1 }}>
                  Vai trò: {roleLabels[invite.role] ?? invite.role}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1 }}
                >
                  {locale === "en" ? "Expires:" : "Hết hạn:"}{" "}
                  {new Date(invite.expiresAtUtc).toLocaleDateString(
                    locale === "en" ? "en-US" : "vi-VN",
                  )}
                </Typography>
              </Box>
              {!session ? (
                <>
                  <Alert severity="info">
                    Đăng nhập bằng email nhận lời mời để tiếp tục. Liên kết được
                    giữ riêng trong trang này.
                  </Alert>
                  <AuthForm />
                </>
              ) : !session.emailVerified ? (
                <>
                  <Alert severity="warning">
                    Xác thực email tài khoản trước khi phản hồi lời mời.
                  </Alert>
                  <Button
                    variant="contained"
                    disabled={pending}
                    onClick={async () => {
                      setPending(true)

                      setError("")

                      try {
                        await api.requestVerification(session.email)

                        setNotice(
                          "Hãy kiểm tra email xác thực, sau đó quay lại trang này.",
                        )
                      } catch (error) {
                        setError(invitationError(error))
                      } finally {
                        setPending(false)
                      }
                    }}
                  >
                    Gửi email xác thực
                  </Button>
                  <Button
                    disabled={pending}
                    onClick={async () => {
                      setPending(true)

                      setError("")

                      try {
                        const account = await api.me()

                        if (account.emailVerified) login(account)
                        else setError("Email chưa được xác thực.")
                      } catch (error) {
                        setError(invitationError(error))
                      } finally {
                        setPending(false)
                      }
                    }}
                  >
                    Tôi đã xác thực, kiểm tra lại
                  </Button>
                </>
              ) : (
                <>
                  <Typography variant="body2" color="text.secondary">
                    Bạn đang dùng tài khoản {session.email}.
                  </Typography>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    <Button
                      variant="outlined"
                      disabled={pending}
                      onClick={() => void respond(false)}
                    >
                      {t("invitations.reject")}
                    </Button>
                    <Button
                      variant="contained"
                      disabled={pending}
                      onClick={() => void respond(true)}
                    >
                      {pending ? t("common.processing") : t("invitations.accept")}
                    </Button>
                  </Stack>
                </>
              )}
              {session && (
                <Button disabled={pending} onClick={() => void logout()}>
                  Dùng tài khoản khác
                </Button>
              )}
            </>
          )}
        </Stack>
      </Box>
    </AuthShell>
  )
}

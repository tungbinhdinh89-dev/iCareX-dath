import { useEffect, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material"
import { Link, useParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import type { VehicleMemberResponse } from "@shared/vehicle-contracts"
import { api } from "@/lib/apis/iCareXApi"
import { emailSchema } from "@/lib/models/auth"
import { canResendInvitation } from "@/lib/models/invitations"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

export const roleLabels: Record<string, string> = {
  Owner: "Chủ sở hữu",
  Manager: "Quản lý",
  Contributor: "Người đóng góp",
  Viewer: "Người xem",
}
const editableRoles = ["Manager", "Contributor", "Viewer"] as const
const roleSchema = z.object({ role: z.enum(editableRoles) })
const invitationSchema = z.object({
  email: emailSchema,
  role: z.enum(editableRoles),
})
const statusLabels: Record<string, string> = {
  Pending: "Đang chờ phản hồi",
  Accepted: "Đã chấp nhận",
  Rejected: "Đã từ chối",
  Revoked: "Đã thu hồi",
  Expired: "Đã hết hạn",
}
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Không thể lưu thay đổi."

function EditMember({
  vehicleId,
  member,
  onClose,
  onSaved,
}: {
  vehicleId: string
  member: VehicleMemberResponse
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [error, setError] = useState("")
  const { notify, can } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof roleSchema>>({
    resolver: zodResolver(roleSchema),
    defaultValues: {
      role: editableRoles.includes(member.role as typeof editableRoles[number])
        ? member.role as typeof editableRoles[number]
        : "Viewer",
    },
  })
  return (
    <Dialog
      open
      onClose={() => !isSubmitting && onClose()}
      fullWidth
      maxWidth="xs"
      aria-labelledby="member-role-title"
    >
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit(async ({ role }) => {
          if (!can("vehicle.member.update", vehicleId)) return
          setError("")
          try {
            await api.updateVehicleMember(vehicleId, member.userId, {
              role,
              version: member.version,
            })
            await onSaved()
            notify("Đã cập nhật vai trò thành viên.")
            onClose()
          } catch (error) {
            setError(errorMessage(error))
          }
        })}
      >
        <DialogTitle id="member-role-title">
          {isEn ? `Change role for ${member.name}` : `Đổi vai trò của ${member.name}`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={3} sx={{ pt: 1 }}>
            {error && (
              <Alert severity="error" role="alert">
                {error}
              </Alert>
            )}
            <TextField
              select
              label={isEn ? "Role" : "Vai trò"}
              defaultValue={member.role}
              {...register("role")}
              error={!!errors.role}
              helperText={errors.role?.message}
              disabled={isSubmitting}
            >
              {editableRoles.map((role) => (
                <MenuItem key={role} value={role}>
                  {t(`role.${role}`)}
                </MenuItem>
              ))}
            </TextField>
            <Typography variant="body2" color="text.secondary">
              {isEn
                ? "Roles apply only to this vehicle."
                : "Vai trò được áp dụng riêng cho phương tiện này."}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isSubmitting} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="contained" type="submit" disabled={isSubmitting}>
            {isSubmitting ? t("common.saving") : isEn ? "Save role" : "Lưu vai trò"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}

function InvitationsSection({ vehicleId }: { vehicleId: string }) {
  const { session, notify, can } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const client = useQueryClient()
  const [error, setError] = useState("")
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const query = useQuery({
    queryKey: ["vehicle-invitations", session?.id, vehicleId],
    queryFn: ({ signal }) => api.vehicleInvitations(vehicleId, signal),
    enabled: can("vehicle.member.invite", vehicleId),
    retry: false,
  })
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof invitationSchema>>({
    resolver: zodResolver(invitationSchema),
    defaultValues: { email: "", role: "Viewer" },
  })
  const revoke = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.revokeVehicleInvitation(vehicleId, id, version),
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: ["vehicle-invitations", session?.id, vehicleId],
      })
      notify("Đã thu hồi lời mời.")
    },
    onError: (error) => setError(errorMessage(error)),
  })
  const resend = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.resendVehicleInvitation(vehicleId, id, version),
    onSuccess: async () => {
      setError("")
      await query.refetch()
      notify("Đã gửi lại lời mời. Liên kết cũ đã được thay thế.")
    },
    onError: (error) => { setError(errorMessage(error)); void query.refetch() },
  })
  if (!can("vehicle.member.invite", vehicleId)) return null
  return (
    <Box className="panel">
      <Stack spacing={3}>
        <Box>
          <Typography variant="h6" component="h2">
            {t("members.inviteTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {isEn
              ? "Invitations are sent by email. Recipients must sign in with the invited email address. Each invitation applies to this vehicle only."
              : "Lời mời được gửi qua email. Người nhận cần đăng nhập bằng đúng email đã được mời. Một email có thể nhận lời mời cho nhiều xe với vai trò khác nhau; mỗi lời mời chỉ áp dụng cho xe này."}
          </Typography>
        </Box>
        {error && (
          <Alert severity="error" role="alert">
            {error}
          </Alert>
        )}
        <Box
          component="form"
          noValidate
          onSubmit={handleSubmit(async (values) => {
            if (!can("vehicle.member.invite", vehicleId)) return
            setError("")
            try {
              await api.createVehicleInvitation(vehicleId, values)
              reset()
              await query.refetch()
              notify("Đã gửi lời mời qua email.")
            } catch (error) {
              setError(errorMessage(error))
            }
          })}
        >
          <Stack
            spacing={3}
            direction={{ xs: "column", sm: "row" }}
            alignItems={{ sm: "flex-start" }}
          >
            <TextField
              label={isEn ? "Recipient email" : "Email người nhận"}
              type="email"
              fullWidth
              required
              {...register("email")}
              error={!!errors.email}
              helperText={errors.email?.message}
              disabled={isSubmitting}
            />
            <TextField
              select
              label={isEn ? "Role" : "Vai trò"}
              defaultValue="Viewer"
              {...register("role")}
              error={!!errors.role}
              helperText={errors.role?.message}
              disabled={isSubmitting}
              sx={{ minWidth: 180 }}
            >
              {editableRoles.map((role) => (
                <MenuItem key={role} value={role}>
                  {t(`role.${role}`)}
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="contained"
              type="submit"
              disabled={isSubmitting}
              sx={{ flexShrink: 0 }}
            >
              {isSubmitting ? t("common.processing") : isEn ? "Send invite" : "Gửi lời mời"}
            </Button>
          </Stack>
        </Box>
        <Typography variant="body2" color="text.secondary">
          {isEn
            ? "To change a pending invite role, revoke it and send a new one. Resending waits 60 seconds between attempts."
            : "Muốn đổi vai trò khi đang chờ: thu hồi lời mời cũ rồi tạo lời mời mới. Người đã là thành viên cần được đổi vai trò ở danh sách thành viên. Gửi lại không gia hạn lời mời và cần chờ ít nhất 60 giây giữa các lần gửi."}
        </Typography>
        {query.isPending ? (
          <CircularProgress size={24} aria-label="Đang tải lời mời" />
        ) : query.error ? (
          <Alert
            severity="error"
            action={
              <Button onClick={() => void query.refetch()}>Thử lại</Button>
            }
          >
            Không thể tải danh sách lời mời.
          </Alert>
        ) : !query.data?.length ? (
          <Typography color="text.secondary">
            {isEn ? "No invitations yet." : "Chưa có lời mời nào."}
          </Typography>
        ) : (
          <Stack spacing={2}>
            {query.data.map((invite) => (
              <Box key={invite.id} className="member-row">
                <Box>
                  <Typography variant="subtitle2">
                    {invite.invitedEmail}
                  </Typography>
                  <Typography variant="body2">
                    {t(`role.${invite.role}` as Parameters<typeof t>[0]) || roleLabels[invite.role] || invite.role}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {isEn ? invite.status : (statusLabels[invite.status] ?? invite.status)} ·{" "}
                    {isEn ? "Expires" : "Hết hạn"}{" "}
                    {new Date(invite.expiresAtUtc).toLocaleDateString(
                      isEn ? "en-US" : "vi-VN",
                    )}
                  </Typography>
                </Box>
                {invite.status === "Pending" && (
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  <Button
                    disabled={resend.isPending || revoke.isPending || !canResendInvitation(invite, now)}
                    onClick={() => resend.mutate({ id: invite.id, version: invite.version })}
                  >
                    {isEn ? "Resend email" : "Gửi lại email"}
                  </Button>
                  <Button
                    color="error"
                    disabled={revoke.isPending || resend.isPending}
                    onClick={() =>
                      revoke.mutate({ id: invite.id, version: invite.version })
                    }
                  >
                    {isEn ? "Revoke invite" : "Thu hồi lời mời"}
                  </Button>
                  </Stack>
                )}
              </Box>
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  )
}

function OwnershipTransferSection({
  vehicleId,
  members,
}: {
  vehicleId: string
  members: VehicleMemberResponse[]
}) {
  const { session, notify, can, refreshPermissions, refetch } = useGarage()
  const { t, locale, localizeText } = usePreferences()
  const isEn = locale === "en"
  const client = useQueryClient()
  const [selectedUserId, setSelectedUserId] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState("")

  const transfersQuery = useQuery({
    queryKey: ["ownership-transfers", "vehicle", session?.id, vehicleId],
    queryFn: ({ signal }) => api.vehicleOwnershipTransfers(vehicleId, signal),
    enabled: !!session && can("vehicle.member.read", vehicleId),
  })

  const canTransfer = can("vehicle.ownership.transfer", vehicleId)
  const eligibleMembers = members.filter((m) => m.role !== "Owner")
  const pendingTransfer = (transfersQuery.data ?? []).find(
    (item) =>
      item.status === "Pending" &&
      new Date(item.expiresAtUtc).getTime() > Date.now(),
  )
  const selectedMember = eligibleMembers.find(
    (m) => m.userId === selectedUserId,
  )

  const refreshAll = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["ownership-transfers"] }),
      client.invalidateQueries({ queryKey: ["vehicle-members"] }),
      refreshPermissions(),
    ])
  }

  const initiateMutation = useMutation({
    mutationFn: () =>
      api.initiateOwnershipTransfer(vehicleId, { toUserId: selectedUserId }),
    onSuccess: async () => {
      setConfirmOpen(false)
      setSelectedUserId("")
      setError("")
      await refreshAll()
      notify(
        isEn
          ? "Ownership transfer request sent. Waiting for recipient confirmation."
          : "Đã gửi yêu cầu chuyển quyền sở hữu. Đang chờ người nhận xác nhận.",
      )
    },
    onError: (err) => setError(errorMessage(err)),
  })

  const cancelMutation = useMutation({
    mutationFn: () => {
      if (!pendingTransfer) throw new Error("No pending transfer")
      return api.cancelOwnershipTransfer(
        vehicleId,
        pendingTransfer.id,
        pendingTransfer.version,
      )
    },
    onSuccess: async () => {
      setError("")
      await refreshAll()
      void refetch()
      notify(
        isEn
          ? "Ownership transfer request cancelled."
          : "Đã hủy yêu cầu chuyển quyền sở hữu.",
      )
    },
    onError: (err) => setError(errorMessage(err)),
  })

  if (!canTransfer && !pendingTransfer) return null

  return (
    <Box className="panel">
      <Stack spacing={2}>
        <Box>
          <Typography variant="h6" component="h2">
            {isEn ? "Transfer Vehicle Ownership" : "Chuyển quyền sở hữu phương tiện"}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {isEn
              ? "Transfer ownership to an existing active member. The recipient must confirm before ownership changes; you will become a Manager and all history stays intact."
              : "Chuyển quyền sở hữu cho một thành viên đang hoạt động của xe. Người nhận phải xác nhận trước khi quyền có hiệu lực; bạn sẽ chuyển sang vai trò Quản lý và toàn bộ lịch sử được giữ nguyên."}
          </Typography>
        </Box>

        {error && (
          <Alert severity="error" role="alert">
            {localizeText(error)}
          </Alert>
        )}

        {pendingTransfer ? (
          <Alert
            severity="warning"
            action={
              canTransfer ? (
                <Button
                  size="small"
                  color="inherit"
                  disabled={cancelMutation.isPending}
                  onClick={() => cancelMutation.mutate()}
                >
                  {cancelMutation.isPending
                    ? t("common.processing")
                    : isEn
                      ? "Cancel request"
                      : "Hủy yêu cầu"}
                </Button>
              ) : undefined
            }
          >
            {isEn
              ? `Pending ownership transfer to ${pendingTransfer.toUserName} (expires ${new Date(pendingTransfer.expiresAtUtc).toLocaleDateString("en-US")}).`
              : `Đang chờ ${pendingTransfer.toUserName} xác nhận nhận quyền sở hữu (hết hạn ${new Date(pendingTransfer.expiresAtUtc).toLocaleDateString("vi-VN")}).`}
          </Alert>
        ) : canTransfer ? (
          eligibleMembers.length === 0 ? (
            <Alert severity="info">
              {isEn
                ? "Invite and add another active member to this vehicle before transferring ownership."
                : "Hãy mời thêm ít nhất một thành viên đang hoạt động vào xe trước khi chuyển quyền sở hữu."}
            </Alert>
          ) : (
            <Box
              sx={{
                display: "flex",
                gap: 1.5,
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <TextField
                select
                size="small"
                label={isEn ? "New owner" : "Chọn chủ sở hữu mới"}
                value={selectedUserId}
                onChange={(e) => {
                  setError("")
                  setSelectedUserId(e.target.value)
                }}
                sx={{ minWidth: 260 }}
              >
                {eligibleMembers.map((member) => (
                  <MenuItem key={member.userId} value={member.userId}>
                    {member.name} ({t(`role.${member.role}` as Parameters<typeof t>[0]) || member.role})
                  </MenuItem>
                ))}
              </TextField>
              <Button
                variant="outlined"
                color="warning"
                disabled={!selectedUserId || initiateMutation.isPending}
                onClick={() => setConfirmOpen(true)}
              >
                {isEn ? "Transfer Ownership" : "Chuyển quyền sở hữu"}
              </Button>
            </Box>
          )
        ) : null}

        <Dialog
          open={confirmOpen}
          onClose={() => !initiateMutation.isPending && setConfirmOpen(false)}
          fullWidth
          maxWidth="xs"
          aria-labelledby="confirm-transfer-title"
        >
          <DialogTitle id="confirm-transfer-title">
            {isEn
              ? "Confirm ownership transfer request?"
              : "Xác nhận gửi yêu cầu chuyển quyền sở hữu?"}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="body2">
                {isEn
                  ? `You are requesting to transfer ownership of this vehicle to ${selectedMember?.name ?? ""}.`
                  : `Bạn đang yêu cầu chuyển quyền sở hữu phương tiện này cho ${selectedMember?.name ?? ""}.`}
              </Typography>
              <Alert severity="info">
                {isEn
                  ? "Ownership only changes once the recipient accepts in Vehicle Sharing. After acceptance, your role will become Manager."
                  : "Quyền sở hữu chỉ thay đổi sau khi người nhận bấm xác nhận tại mục Chia sẻ phương tiện. Khi đó vai trò của bạn sẽ chuyển thành Quản lý."}
              </Alert>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              disabled={initiateMutation.isPending}
              onClick={() => setConfirmOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              variant="contained"
              color="warning"
              disabled={initiateMutation.isPending}
              onClick={() => initiateMutation.mutate()}
            >
              {initiateMutation.isPending
                ? t("common.processing")
                : isEn
                  ? "Send request"
                  : "Gửi yêu cầu"}
            </Button>
          </DialogActions>
        </Dialog>
      </Stack>
    </Box>
  )
}

export default function MembersPage() {
  const { id = "" } = useParams()
  const { session, data, can, notify, refreshPermissions } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const [editing, setEditing] = useState<VehicleMemberResponse | null>(null)
  const [removing, setRemoving] = useState<VehicleMemberResponse | null>(null)
  const [error, setError] = useState("")
  const query = useQuery({
    queryKey: ["vehicle-members", session?.id, id],
    queryFn: ({ signal }) => api.vehicleMembers(id, signal),
    enabled: can("vehicle.member.read", id),
    retry: false,
    refetchOnWindowFocus: true,
  })
  const saved = async () => {
    await query.refetch()
    await refreshPermissions()
  }
  const revoke = useMutation({
    mutationFn: (member: VehicleMemberResponse) =>
      api.revokeVehicleMember(id, member.userId, member.version),
    onSuccess: async () => {
      setRemoving(null)
      await saved()
      notify("Đã thu hồi quyền truy cập. Lịch sử của thành viên được giữ lại.")
    },
    onError: (error) => setError(errorMessage(error)),
  })
  const vehicle = data?.vehicles.find((item) => item.id === id)
  return (
    <Box className="route-fade">
      <Stack spacing={3}>
        <Box className="page-heading">
          <Box>
            <Button component={Link} to={`/vehicles/${id}`} sx={{ mb: 1 }}>
              {t("members.backToVehicle")}
            </Button>
            <Typography variant="h4" component="h1">
              {t("members.title")}
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              {vehicle?.name} · {vehicle?.plate}
            </Typography>
          </Box>
        </Box>
        <Box className="panel">
          <Stack spacing={3}>
            <Box>
              <Typography variant="h6" component="h2">
                {t("members.listTitle")}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {isEn
                  ? "Only the owner can change member roles or revoke access."
                  : "Chỉ chủ sở hữu được thay đổi vai trò và thu hồi quyền truy cập."}
              </Typography>
            </Box>
            {error && (
              <Alert severity="error" role="alert">
                {error}
              </Alert>
            )}
            {query.isPending ? (
              <CircularProgress size={24} aria-label="Đang tải thành viên" />
            ) : query.error ? (
              <Alert
                severity="error"
                action={
                  <Button onClick={() => void query.refetch()}>Thử lại</Button>
                }
              >
                Không thể tải thành viên.
              </Alert>
            ) : (
              <Stack spacing={2}>
                {query.data?.map((member) => (
                  <Box className="member-row" key={member.userId}>
                    <Box>
                      <Typography variant="subtitle1">
                        {member.name}
                        {member.userId === session?.id ? " (Bạn)" : ""}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {locale === "en" ? "Joined" : "Tham gia"}{" "}
                        {new Date(member.joinedAtUtc).toLocaleDateString(
                          locale === "en" ? "en-US" : "vi-VN",
                        )}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 1,
                      }}
                    >
                      <Chip
                        label={t(`role.${member.role}` as Parameters<typeof t>[0]) || roleLabels[member.role] || member.role}
                        variant="outlined"
                      />
                      {member.role !== "Owner" &&
                        can("vehicle.member.update", id) && (
                          <Button
                            size="small"
                            onClick={() => setEditing(member)}
                          >
                            {t("members.changeRole")}
                          </Button>
                        )}
                      {member.role !== "Owner" &&
                        can("vehicle.member.remove", id) && (
                          <Button
                            size="small"
                            color="error"
                            onClick={() => {
                              setError("")
                              setRemoving(member)
                            }}
                          >
                            {t("members.revoke")}
                          </Button>
                        )}
                    </Box>
                  </Box>
                ))}
              </Stack>
            )}
          </Stack>
        </Box>
        <InvitationsSection vehicleId={id} />
        <OwnershipTransferSection vehicleId={id} members={query.data ?? []} />
        {editing && can("vehicle.member.update", id) && (
          <EditMember
            vehicleId={id}
            member={editing}
            onClose={() => setEditing(null)}
            onSaved={saved}
          />
        )}
        <Dialog
          open={!!removing && can("vehicle.member.remove", id)}
          onClose={() => !revoke.isPending && setRemoving(null)}
          fullWidth
          maxWidth="xs"
          aria-labelledby="revoke-member-title"
        >
          <DialogTitle id="revoke-member-title">
            Thu hồi quyền truy cập?
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2}>
              {error && <Alert severity="error">{error}</Alert>}
              <Typography>
                {removing?.name} sẽ không còn được mở phương tiện này.
              </Typography>
              <Alert severity="info">
                Các bản ghi và tác giả trong lịch sử vẫn được giữ lại.
              </Alert>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              disabled={revoke.isPending}
              onClick={() => setRemoving(null)}
            >
              Hủy
            </Button>
            <Button
              variant="contained"
              color="error"
              disabled={revoke.isPending}
              onClick={() => removing && revoke.mutate(removing)}
            >
              {revoke.isPending ? "Đang thu hồi…" : "Thu hồi quyền"}
            </Button>
          </DialogActions>
        </Dialog>
      </Stack>
    </Box>
  )
}

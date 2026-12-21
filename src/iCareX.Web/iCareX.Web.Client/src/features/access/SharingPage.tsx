import { useState } from "react"
import { Alert, Box, Button, Chip, Stack, Tab, Tabs, Typography } from "@mui/material"
import PeopleOutlineRounded from "@mui/icons-material/PeopleOutlineRounded"
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import { Link } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import useInvitationInbox from "@/lib/state/useInvitationInbox"
import { InvitationInboxPage } from "./InvitationPages"

export default function SharingPage() {
  const [tab, setTab] = useState(0)
  const client = useQueryClient()
  const { session, data, can, hasRole, notify, refetch } = useGarage()
  const { t, locale, localizeText } = usePreferences()
  const isEn = locale === "en"
  const invitations = useInvitationInbox()
  const [transferError, setTransferError] = useState("")
  const transfersQuery = useQuery({
    queryKey: ["ownership-transfers", "inbox", session?.id],
    queryFn: ({ signal }) => api.ownershipTransferInbox(signal),
    enabled: !!session,
  })
  const respondTransfer = useMutation({
    mutationFn: ({
      id,
      version,
      accept,
    }: {
      id: string
      version: number
      accept: boolean
    }) =>
      accept
        ? api.acceptOwnershipTransfer(id, version)
        : api.rejectOwnershipTransfer(id, version),
    onSuccess: async (_, vars) => {
      setTransferError("")
      await Promise.all([
        client.invalidateQueries({ queryKey: ["ownership-transfers"] }),
        client.invalidateQueries({ queryKey: ["vehicle-members"] }),
        refetch(),
      ])
      notify(
        vars.accept
          ? isEn
            ? "Ownership transfer accepted. You are now the Owner of this vehicle."
            : "Đã xác nhận nhận quyền sở hữu phương tiện."
          : isEn
            ? "Ownership transfer declined."
            : "Đã từ chối yêu cầu chuyển quyền sở hữu.",
      )
    },
    onError: (err) =>
      setTransferError(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not respond to ownership transfer."
            : "Không thể phản hồi yêu cầu chuyển quyền sở hữu.",
      ),
  })
  const incomingTransfers = transfersQuery.data ?? []
  const vehicles = data?.vehicles ?? []
  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography className="section-kicker">
            {t("sharing.kicker")}
          </Typography>
          <Typography variant="h4" component="h1">
            {t("sharing.title")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t("sharing.subtitle")}
          </Typography>
        </Box>
      </Box>
      <Box className="sharing-summary">
        <Box className="panel">
          <Typography variant="h4">{vehicles.length}</Typography>
          <Typography color="text.secondary">
            {t("sharing.accessibleVehicles")}
          </Typography>
        </Box>
        <Box className="panel">
          <Typography variant="h4">
            {invitations.data?.length ?? "—"}
          </Typography>
          <Typography color="text.secondary">{t("sharing.pendingInvites")}</Typography>
        </Box>
        <Box className="panel">
          <Typography variant="h4">
            {vehicles.filter((v) => hasRole("Owner", v.id)).length}
          </Typography>
          <Typography color="text.secondary">
            {t("sharing.ownedVehicles")}
          </Typography>
        </Box>
      </Box>
      {incomingTransfers.length > 0 && (
        <Box className="panel" sx={{ mb: 3 }}>
          <Stack spacing={2}>
            <Box>
              <Typography variant="h6" component="h2">
                {isEn
                  ? `Ownership Transfer Requests (${incomingTransfers.length})`
                  : `Yêu cầu chuyển quyền sở hữu (${incomingTransfers.length})`}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {isEn
                  ? "Confirm below to become the new Owner of the vehicle. The current owner will become a Manager."
                  : "Xác nhận bên dưới để trở thành Chủ sở hữu mới của xe. Chủ sở hữu hiện tại sẽ chuyển sang vai trò Quản lý."}
              </Typography>
            </Box>
            {transferError && (
              <Alert severity="error">{localizeText(transferError)}</Alert>
            )}
            {incomingTransfers.map((transfer) => (
              <Box
                key={transfer.id}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 2,
                  p: 1.5,
                  borderRadius: "var(--corner-md)",
                  border: "1px solid var(--border-primary)",
                }}
              >
                <Box>
                  <Typography fontWeight={600}>
                    {transfer.vehicleName}
                    {transfer.vehiclePlate ? ` · ${transfer.vehiclePlate}` : ""}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {isEn
                      ? `From ${transfer.fromUserName} · Expires ${new Date(transfer.expiresAtUtc).toLocaleDateString("en-US")}`
                      : `Từ ${transfer.fromUserName} · Hết hạn ${new Date(transfer.expiresAtUtc).toLocaleDateString("vi-VN")}`}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", gap: 1 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    disabled={respondTransfer.isPending}
                    onClick={() =>
                      respondTransfer.mutate({
                        id: transfer.id,
                        version: transfer.version,
                        accept: false,
                      })
                    }
                  >
                    {isEn ? "Decline" : "Từ chối"}
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    disabled={respondTransfer.isPending}
                    onClick={() =>
                      respondTransfer.mutate({
                        id: transfer.id,
                        version: transfer.version,
                        accept: true,
                      })
                    }
                  >
                    {isEn ? "Accept Ownership" : "Xác nhận nhận quyền sở hữu"}
                  </Button>
                </Box>
              </Box>
            ))}
          </Stack>
        </Box>
      )}
      <Tabs
        value={tab}
        onChange={(_, value) => setTab(value)}
        aria-label={t("sharing.title")}
        sx={{ mb: 3, borderBottom: 1, borderColor: "divider" }}
      >
        <Tab
          id="sharing-invitations-tab"
          aria-controls="sharing-invitations-panel"
          label={`${t("sharing.tabInvites")}${
            invitations.data?.length ? ` (${invitations.data.length})` : ""
          }`}
        />
        <Tab
          id="sharing-vehicles-tab"
          aria-controls="sharing-vehicles-panel"
          label={t("sharing.tabVehicles")}
        />
      </Tabs>
      {tab === 0 ? (
        <Box
          role="tabpanel"
          id="sharing-invitations-panel"
          aria-labelledby="sharing-invitations-tab"
        >
          <InvitationInboxPage />
        </Box>
      ) : (
        <Box
          role="tabpanel"
          id="sharing-vehicles-panel"
          aria-labelledby="sharing-vehicles-tab"
        >
          <Alert severity="info" sx={{ mb: 2 }}>
            {isEn
              ? "Owners manage invitations and member roles. Managers can view the member list; other permissions depend on the vehicle."
              : "Chủ xe quản lý lời mời và vai trò. Manager được xem danh sách thành viên; các quyền khác phụ thuộc từng xe."}
          </Alert>
          {!vehicles.length ? (
            <Box className="panel">
              <Typography>
                {isEn
                  ? "You do not have any vehicles to share yet."
                  : "Bạn chưa có phương tiện để chia sẻ."}
              </Typography>
              <Button component={Link} to="/vehicles">
                {t("nav.vehicles")}
              </Button>
            </Box>
          ) : (
            <Box className="sharing-vehicle-list">
              {vehicles.map((vehicle) => (
                <Box className="panel sharing-vehicle-row" key={vehicle.id}>
                  <Box className="sharing-vehicle-icon">
                    <PeopleOutlineRounded />
                  </Box>
                  <Box className="sharing-vehicle-info">
                    <Typography fontWeight={600}>{vehicle.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {vehicle.plate || (isEn ? "No license plate" : "Chưa có biển số")}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    label={
                      hasRole("Owner", vehicle.id)
                        ? t("role.Owner")
                        : t("vehicles.tabShared")
                    }
                    variant="outlined"
                  />
                  <Button
                    component={Link}
                    to={
                      can("vehicle.member.read", vehicle.id)
                        ? `/vehicles/${vehicle.id}/members`
                        : `/vehicles/${vehicle.id}`
                    }
                    endIcon={<ArrowForwardRounded />}
                  >
                    {hasRole("Owner", vehicle.id)
                      ? t("sharing.manage")
                      : can("vehicle.member.read", vehicle.id)
                        ? t("sharing.viewMembers")
                        : t("sharing.viewVehicle")}
                  </Button>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      )}
    </Box>
  )
}

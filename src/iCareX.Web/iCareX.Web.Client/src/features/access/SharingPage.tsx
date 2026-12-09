import { useState } from "react"
import { Alert, Box, Button, Chip, Tab, Tabs, Typography } from "@mui/material"
import PeopleOutlineRounded from "@mui/icons-material/PeopleOutlineRounded"
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import { Link } from "react-router"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"
import useInvitationInbox from "@/lib/state/useInvitationInbox"
import { InvitationInboxPage } from "./InvitationPages"

export default function SharingPage() {
  const [tab, setTab] = useState(0)
  const { data, can, hasRole } = useGarage()
  const { t, locale } = usePreferences()
  const isEn = locale === "en"
  const invitations = useInvitationInbox()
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

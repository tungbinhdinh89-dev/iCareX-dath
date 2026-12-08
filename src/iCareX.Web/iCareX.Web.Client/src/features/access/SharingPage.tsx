import { useState } from "react"
import { Alert, Box, Button, Chip, Tab, Tabs, Typography } from "@mui/material"
import PeopleOutlineRounded from "@mui/icons-material/PeopleOutlineRounded"
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded"
import { Link } from "react-router"
import { useGarage } from "@/lib/state/store"
import useInvitationInbox from "@/lib/state/useInvitationInbox"
import { InvitationInboxPage } from "./InvitationPages"

export default function SharingPage() {
  const [tab, setTab] = useState(0)
  const { data, can, hasRole } = useGarage()
  const invitations = useInvitationInbox()
  const vehicles = data?.vehicles ?? []
  return (
    <Box className="route-fade">
      <Box className="page-heading">
        <Box>
          <Typography className="section-kicker">
            ĐỒNG HÀNH CÙNG NHAU
          </Typography>
          <Typography variant="h4" component="h1">
            Chia sẻ phương tiện
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Lời mời, thành viên và quyền truy cập — trong cùng một không gian.
          </Typography>
        </Box>
      </Box>
      <Box className="sharing-summary">
        <Box className="panel">
          <Typography variant="h4">{vehicles.length}</Typography>
          <Typography color="text.secondary">
            Xe trong phạm vi truy cập
          </Typography>
        </Box>
        <Box className="panel">
          <Typography variant="h4">
            {invitations.data?.length ?? "—"}
          </Typography>
          <Typography color="text.secondary">Lời mời đang chờ</Typography>
        </Box>
        <Box className="panel">
          <Typography variant="h4">
            {vehicles.filter((v) => hasRole("Owner", v.id)).length}
          </Typography>
          <Typography color="text.secondary">
            Xe bạn có thể quản lý chia sẻ
          </Typography>
        </Box>
      </Box>
      <Tabs
        value={tab}
        onChange={(_, value) => setTab(value)}
        aria-label="Chia sẻ phương tiện"
        sx={{ mb: 3, borderBottom: 1, borderColor: "divider" }}
      >
        <Tab
          id="sharing-invitations-tab"
          aria-controls="sharing-invitations-panel"
          label={`Lời mời nhận được${
            invitations.data?.length ? ` (${invitations.data.length})` : ""
          }`}
        />
        <Tab
          id="sharing-vehicles-tab"
          aria-controls="sharing-vehicles-panel"
          label="Xe & quyền truy cập"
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
            Chủ xe quản lý lời mời và vai trò. Manager được xem danh sách thành
            viên; các quyền khác phụ thuộc từng xe.
          </Alert>
          {!vehicles.length ? (
            <Box className="panel">
              <Typography>Bạn chưa có phương tiện để chia sẻ.</Typography>
              <Button component={Link} to="/vehicles">
                Đến Xe của tôi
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
                      {vehicle.plate || "Chưa có biển số"}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    label={
                      hasRole("Owner", vehicle.id)
                        ? "Chủ sở hữu"
                        : "Được chia sẻ"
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
                      ? "Quản lý chia sẻ"
                      : can("vehicle.member.read", vehicle.id)
                        ? "Xem thành viên"
                        : "Xem xe"}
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

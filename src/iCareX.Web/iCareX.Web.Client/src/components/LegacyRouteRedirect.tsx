import { Navigate, useLocation } from "react-router"
import { englishFrontendPath } from "@/lib/models/navigation"

export default function LegacyRouteRedirect() {
  const location = useLocation()
  return (
    <Navigate
      to={`${englishFrontendPath(location.pathname)}${location.search}${location.hash}`}
      state={location.state}
      replace
    />
  )
}

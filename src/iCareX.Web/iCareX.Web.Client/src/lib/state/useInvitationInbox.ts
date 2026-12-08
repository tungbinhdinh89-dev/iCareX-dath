import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage } from "./store"

export default function useInvitationInbox() {
  const { session } = useGarage()
  return useQuery({
    queryKey: ["invitations", session?.id],
    queryFn: ({ signal }) => api.invitationInbox(signal),
    enabled: !!session?.emailVerified,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: true,
  })
}

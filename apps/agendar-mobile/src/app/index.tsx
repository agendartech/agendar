import { ConnectionError } from "@/components/connection-error"
import { NotSubscription } from "@/components/not-subscription"
import { Loading, Panel } from "@/components/panel"
import { useSession } from "@/providers/auth-context"

export default function Home() {
  const { session, role, status, checkSession } = useSession()

  if (status === "offline") return <ConnectionError onRetry={checkSession} />
  if (status === "no-plan") return <NotSubscription />
  if (status !== "ready" || !session) return <Loading />
  return <Panel token={session} role={role ?? "partner"} />
}

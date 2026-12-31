import messaging from "@react-native-firebase/messaging"
import { useQueryClient } from "@tanstack/react-query"
import { AxiosError } from "axios"
import React from "react"
import { useStorageState } from "@/hooks/use-storage-state"
import { getEmployeeProfile } from "@/http/auth/get-employee-profile"
import { getPartner } from "@/http/auth/get-partner"
import type { UserRole } from "@/http/auth/login"
import { saveToken } from "@/http/push/save-token"

/** Situação de quem está logado, conferida na API ao abrir o aplicativo. */
type SessionStatus = "checking" | "ready" | "no-plan" | "offline"

interface Session {
  signIn: (token: string, role: UserRole) => void
  signOut: () => void
  /** Confere o acesso na API. Se venceu, sai da conta e devolve `false`. */
  checkSession: () => Promise<boolean>
  session: string | null
  isLoading: boolean
  status: SessionStatus
  role: UserRole | null
}

const AuthContext = React.createContext<Session | null>(null)

export function useSession() {
  const value = React.useContext(AuthContext)
  if (!value) {
    throw new Error("useSession must be wrapped in a <SessionProvider />")
  }

  return value
}

export function SessionProvider({ children }: React.PropsWithChildren) {
  const queryClient = useQueryClient()
  const [[tokenIsLoading, session], setSession] = useStorageState("token")
  const [[roleIsLoading, storedRole], setStoredRole] = useStorageState("role")
  const [status, setStatus] = React.useState<SessionStatus>("checking")
  const isLoading = tokenIsLoading || roleIsLoading
  const role = storedRole as UserRole | null

  const signOut = React.useCallback(() => {
    setSession(null)
    setStoredRole(null)
    setStatus("checking")
    // clear, não invalidate: o próximo login não pode ver o cache do anterior
    queryClient.clear()
  }, [setSession, setStoredRole, queryClient])

  function signIn(token: string, userRole: UserRole) {
    setStoredRole(userRole)
    setSession(token)
  }

  const checkSession = React.useCallback(async () => {
    try {
      const user =
        role === "employee" ? await loadEmployee() : await loadPartner()
      setStatus(user.hasPlan ? "ready" : "no-plan")
      savePushToken(user.id)
      return true
    } catch (error) {
      const code = error instanceof AxiosError ? error.response?.status : null
      // Sem internet ou servidor fora do ar não é motivo para sair da conta.
      if (code === 401 || code === 403 || code === 404) {
        signOut()
        return false
      }
      setStatus("offline")
      return false
    }
  }, [role, signOut])

  React.useEffect(() => {
    if (!isLoading && session) checkSession()
  }, [isLoading, session, checkSession])

  return (
    <AuthContext.Provider
      value={{
        signIn,
        signOut,
        checkSession,
        session,
        isLoading,
        status,
        role,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

async function loadPartner() {
  const { partner } = await getPartner()
  const plan = partner.subscriptions[0]?.status
  return { id: partner.id, hasPlan: plan === "active" || plan === "trialing" }
}

async function loadEmployee() {
  const { employee } = await getEmployeeProfile()
  return { id: employee.id, hasPlan: true }
}

/** Avisos do aplicativo. Sem permissão ou sem Firebase, só não há avisos. */
async function savePushToken(userId: string) {
  try {
    // No iPhone os avisos só aparecem depois desta permissão.
    await messaging().requestPermission()
    const token = await messaging().getToken()
    if (token) await saveToken({ token, userId })
  } catch (error) {
    console.warn("Avisos indisponíveis neste aparelho", error)
  }
}

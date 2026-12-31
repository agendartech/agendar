import messaging from "@react-native-firebase/messaging"
import * as Clipboard from "expo-clipboard"
import * as Print from "expo-print"
import { StatusBar } from "expo-status-bar"
import React from "react"
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { WebView, type WebViewMessageEvent } from "react-native-webview"
import { ConnectionError } from "@/components/connection-error"
import { DeleteAccountDialog } from "@/components/delete-account-dialog"
import { toast } from "@/components/toast"
import type { UserRole } from "@/http/auth/login"
import {
  APP_USER_AGENT,
  leftPanel,
  opensInside,
  readPanelMessage,
  sessionScript,
  WEB_URL,
} from "@/lib/panel-bridge"
import { shareFile } from "@/lib/share-file"
import { useSession } from "@/providers/auth-context"

const HOME = `${WEB_URL}/app`
const AGENDA = `${WEB_URL}/app/agenda`
const RECOVERY_WINDOW_MS = 15_000

/** O painel da web dentro do aplicativo, já com o login feito. */
export function Panel({ token, role }: { token: string; role: UserRole }) {
  const { signOut, checkSession } = useSession()
  const webView = React.useRef<WebView>(null)
  const canGoBack = React.useRef(false)
  const lastRecovery = React.useRef(0)
  const [startUrl, setStartUrl] = React.useState<string | null>(null)
  const [dark, setDark] = React.useState(false)
  const [deleteDialogVisible, setDeleteDialogVisible] = React.useState(false)

  const open = React.useCallback((url: string) => {
    webView.current?.injectJavaScript(
      `location.replace(${JSON.stringify(url)}); true;`
    )
  }, [])

  // Todos os avisos são de agendamento: tocar em um abre a agenda.
  React.useEffect(() => {
    messaging()
      .getInitialNotification()
      .then(notification => setStartUrl(notification ? AGENDA : HOME))
      .catch(() => setStartUrl(HOME))
    return messaging().onNotificationOpenedApp(() => open(AGENDA))
  }, [open])

  React.useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (!canGoBack.current) return false
        webView.current?.goBack()
        return true
      }
    )
    return () => subscription.remove()
  }, [])

  /** A web pediu login: ou o acesso venceu, ou ela abriu sem os cookies. */
  async function recoverSession() {
    if (Date.now() - lastRecovery.current < RECOVERY_WINDOW_MS) {
      signOut()
      return
    }
    lastRecovery.current = Date.now()
    // Com o acesso vencido, o próprio checkSession sai da conta.
    if (await checkSession()) open(HOME)
  }

  async function onMessage({ nativeEvent }: WebViewMessageEvent) {
    const message = readPanelMessage(nativeEvent.data, nativeEvent.url)
    switch (message?.type) {
      case "login-needed":
        await recoverSession()
        break
      case "sign-out":
        signOut()
        break
      case "delete-account":
        setDeleteDialogVisible(true)
        break
      case "theme":
        setDark(message.dark)
        break
      case "copy":
        await Clipboard.setStringAsync(message.text)
        break
      case "print":
        // Também rejeita quando a pessoa fecha a tela de impressão.
        await Print.printAsync({ html: message.html }).catch(() => {})
        break
      case "share-file":
        await shareFile(message).catch(() =>
          toast.error("Não foi possível compartilhar o arquivo.")
        )
        break
    }
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: dark ? "#0a0a0a" : "#ffffff" }}
    >
      <StatusBar style={dark ? "light" : "dark"} />
      {/* No iPhone o próprio WebView abre espaço para o teclado. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        enabled={Platform.OS === "android"}
      >
        {startUrl && (
          <WebView
            ref={webView}
            source={{ uri: startUrl }}
            applicationNameForUserAgent={APP_USER_AGENT}
            injectedJavaScriptBeforeContentLoaded={sessionScript(token, role)}
            onMessage={onMessage}
            onShouldStartLoadWithRequest={request => {
              if (request.isTopFrame === false || opensInside(request.url)) {
                return true
              }
              openOutside(request.url)
              return false
            }}
            onOpenWindow={({ nativeEvent }) =>
              openOutside(nativeEvent.targetUrl)
            }
            onNavigationStateChange={state => {
              canGoBack.current = state.canGoBack
              if (leftPanel(state.url)) open(HOME)
            }}
            // O sistema encerra a página quando falta memória.
            onContentProcessDidTerminate={() => webView.current?.reload()}
            onRenderProcessGone={() => webView.current?.reload()}
            startInLoadingState
            renderLoading={() => <Loading />}
            renderError={() => (
              <ConnectionError onRetry={() => webView.current?.reload()} />
            )}
            allowsBackForwardNavigationGestures
            // Mesmo tamanho de letra da web.
            textZoom={100}
            overScrollMode="never"
            style={{ backgroundColor: "transparent" }}
          />
        )}
      </KeyboardAvoidingView>
      <DeleteAccountDialog
        visible={deleteDialogVisible}
        onClose={() => setDeleteDialogVisible(false)}
      />
    </SafeAreaView>
  )
}

/** WhatsApp, telefone, mapa e o link da loja abrem fora do aplicativo. */
function openOutside(url: string) {
  Linking.openURL(url).catch(() =>
    toast.error("Não foi possível abrir o endereço.")
  )
}

export function Loading() {
  return (
    <View className="absolute inset-0 items-center justify-center bg-white">
      <ActivityIndicator size="large" color="#001240" />
    </View>
  )
}

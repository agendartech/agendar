import type { ExpoConfig } from "expo/config"
import "ts-node/register"

const isProduction = process.env.EXPO_PUBLIC_APP_VARIANT === "production"

const name = isProduction ? "Agendar" : "Agendar Dev"
const bundleIdentifier = isProduction ? "br.tec.agendar" : "br.tec.agendar.dev"
const scheme = isProduction ? "agendar" : "agendar-dev"

const googleServicesFileIos = isProduction
  ? "./GoogleService-Info.plist"
  : "./GoogleService-Info-dev.plist"

const googleServicesFileAndroid = isProduction
  ? "./google-services.json"
  : "./google-services-dev.json"

const config: ExpoConfig = {
  name,
  slug: "agendar",
  version: "1.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  scheme,
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  ios: {
    supportsTablet: false,
    // Logo ampliado: iOS mostra o quadrado inteiro, o adaptive do Android dá zoom
    icon: "./assets/ios-icon.png",
    bundleIdentifier,
    googleServicesFile: googleServicesFileIos,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // Escolha de imagens dentro do painel. O iPhone oferece a câmera junto
      // e fecha o aplicativo se o texto dela faltar.
      NSPhotoLibraryUsageDescription:
        "O Agendar acessa suas fotos para que você escolha imagens para o logo do estabelecimento, serviços, pacotes e foto dos profissionais.",
      NSCameraUsageDescription:
        "O Agendar usa a câmera para que você tire fotos para o logo do estabelecimento, serviços, pacotes e profissionais.",
    },
  },

  android: {
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#ffffff",
    },
    edgeToEdgeEnabled: true,
    package: bundleIdentifier,
    googleServicesFile: googleServicesFileAndroid,
    softwareKeyboardLayoutMode: "resize",
    // O app não usa ID de publicidade (declarado assim na Play Console)
    blockedPermissions: ["com.google.android.gms.permission.AD_ID"],
  },
  // web: {
  //   bundler: "metro",
  //   output: "static",
  //   favicon: "./assets/favicon.png",
  // },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "@react-native-firebase/app",
    [
      "expo-build-properties",
      {
        ios: {
          useFrameworks: "static",
          buildReactNativeFromSource: true,
          extraPodfileFlags: {
            disableFollyCoroutines: true,
          },
        },
      },
    ],
    [
      "expo-splash-screen",
      {
        ios: {
          backgroundColor: "#001240",
          image: "./assets/icon.png",
          resizeMode: "cover",
        },
        android: {
          backgroundColor: "#001240",
          image: "./assets/icon.png",
          imageWidth: 150,
        },
      },
    ],
  ],
  extra: {
    eas: {
      projectId: "dc3cceea-211d-4060-811c-4674385e6b23",
    },
  },
  experiments: {
    typedRoutes: true,
  },
}

export default config

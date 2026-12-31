import { type App, cert, getApps, initializeApp } from "firebase-admin/app"
import { getAuth } from "firebase-admin/auth"
import { getFirestore } from "firebase-admin/firestore"
import { getMessaging } from "firebase-admin/messaging"
import { getStorage } from "firebase-admin/storage"
import { env } from "@/env"

const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT_KEY_ENCODED_JSON

// Sem a service account, o app sobe sem credencial: o envio de push falha
// (e quem chama ja trata o erro), mas o resto da API funciona.
const app: App =
  getApps().length === 0
    ? initializeApp(
        serviceAccount
          ? {
              credential: cert(JSON.parse(atob(serviceAccount))),
              storageBucket: env.FIREBASE_STORAGE_BUCKET,
            }
          : { projectId: "agendar-sem-firebase" }
      )
    : getApps()[0]

console.log(
  serviceAccount
    ? "[firebase] Firebase Admin SDK está pronto"
    : "[firebase] sem service account: push desligado"
)

export const firebaseAuth = getAuth(app)
export const firestore = getFirestore(app)
export const firebaseStorage = getStorage(app)
export const messaging = getMessaging(app)

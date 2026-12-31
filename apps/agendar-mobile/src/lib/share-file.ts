import * as FileSystem from "expo-file-system/legacy"
import * as Sharing from "expo-sharing"

/** Abre a lista de compartilhar do celular com o arquivo. */
export async function shareFile(file: {
  name: string
  mimeType: string
  base64: string
}) {
  const name = file.name.replace(/[^\w.-]/g, "-")
  const uri = `${FileSystem.cacheDirectory}${name}`
  await FileSystem.writeAsStringAsync(uri, file.base64, {
    encoding: FileSystem.EncodingType.Base64,
  })
  await Sharing.shareAsync(uri, { mimeType: file.mimeType })
}

import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./app"
import { watchForNewVersion } from "./lib/app-update"
import { listenForStaleChunks } from "./lib/stale-chunk"

import "./index.css"

listenForStaleChunks()
watchForNewVersion()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

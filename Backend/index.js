import express from "express"
import cors from "cors"
import mongoose from "mongoose"
import http from "http"
import https from "https"
import router from "./routes/index.js"
import Config from "./config/index.js"
import { readPinInfo } from "./routes/ArduinoApi.js"
import { eventsHandler } from "./events/index.js"
import path from "path"
import { fileURLToPath } from "url"
import fs from "fs"

const app = express()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

/* ---------------------- Заголовки безопасности ---------------------- */
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("X-Frame-Options", "SAMEORIGIN")
  res.setHeader("Referrer-Policy", "no-referrer")
  next()
})

/* ------------------------- Загрузка файлов ------------------------- */
const uploadsDir = path.join(process.cwd(), "uploads")
app.use("/upload", express.raw({ type: "application/octet-stream", limit: Infinity }))
app.post("/upload", (req, res) => {
  const fileName = decodeURIComponent(req.headers["x-file-name"])
  fs.mkdirSync(uploadsDir, { recursive: true })
  fs.writeFileSync(path.join(uploadsDir, fileName), req.body)
  res.end()
})

app.use(express.json())
app.use(cors())
app.use("/api", router)
app.get("/state", eventsHandler)

app.use(express.static(path.join(__dirname, "dist"), { maxAge: "365d" }))
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "dist", "index.html"))
})

/* ------------------------------ TLS/HTTPS --------------------------- */
// Сертификаты локального CA, сгенерированные scripts/generate-certs.ps1
function getHttpsOptions() {
  const { SSL_KEY_PATH, SSL_CERT_PATH } = Config
  if (!fs.existsSync(SSL_KEY_PATH) || !fs.existsSync(SSL_CERT_PATH)) return null
  // Отдаём только сертификат сервера: корневой сертификат локального CA
  // клиенты получают отдельно (устанавливают в доверенные), в цепочке он не нужен
  return {
    key: fs.readFileSync(SSL_KEY_PATH),
    cert: fs.readFileSync(SSL_CERT_PATH)
  }
}

// Порт 80 — постоянный редирект на HTTPS
function httpRedirectHandler(req, res) {
  const host = String(req.headers.host || "").replace(/:\d+$/, "")
  const portPart = Config.HTTPS_PORT === 443 ? "" : `:${Config.HTTPS_PORT}`
  res.writeHead(301, { Location: `https://${host}${portPart}${req.url}` })
  res.end()
}

// Хост можно задать аргументом: node index.js -host 0.0.0.0
function getHost() {
  const args = process.argv.slice(2)
  const index = args.findIndex((arg) => arg === "-host" || arg === "--host")
  if (index !== -1 && args[index + 1]) return args[index + 1]
  return Config.HOST
}

async function startApp() {
  try {
    await mongoose.connect(Config.DB_URL)
    console.log("Подключение к MongoDB установлено")
  } catch (e) {
    console.log("Ошибка подключения к MongoDB:", e.message)
    return
  }

  const host = getHost()
  const httpsOptions = Config.HTTPS_ENABLED ? getHttpsOptions() : null

  if (!Config.systemsWriteRoles.length) {
    console.warn(
      "SYSTEMS_WRITE_ROLES не задан: добавлять, изменять и удалять СП может любой авторизованный пользователь."
    )
  }

  if (httpsOptions) {
    const httpsServer = https.createServer(httpsOptions, app)
    // Диагностика проблем TLS-рукопожатия (сторонние клиенты, сертификаты)
    httpsServer.on("tlsClientError", (error) => {
      console.log("Ошибка TLS-рукопожатия:", error.message)
    })
    httpsServer.listen(Config.HTTPS_PORT, host, () => {
      console.log(`HTTPS сервер запущен: порт ${Config.HTTPS_PORT} (host ${host})`)
    })
    if (Config.HTTP_REDIRECT_TO_HTTPS) {
      http.createServer(httpRedirectHandler).listen(Config.PORT, host, () => {
        console.log(`HTTP сервер запущен: порт ${Config.PORT} → редирект на HTTPS`)
      })
    } else {
      http.createServer(app).listen(Config.PORT, host, () => {
        console.log(`HTTP сервер запущен: порт ${Config.PORT} (host ${host})`)
      })
    }
  } else {
    if (Config.HTTPS_ENABLED) {
      console.warn("HTTPS включён, но сертификаты не найдены — запуск по HTTP.")
      console.warn(`Ожидались файлы: ${Config.SSL_KEY_PATH}, ${Config.SSL_CERT_PATH}`)
      console.warn("Сгенерируйте сертификаты: powershell -ExecutionPolicy Bypass -File scripts\\generate-certs.ps1")
    }
    http.createServer(app).listen(Config.PORT, host, () => {
      console.log(`HTTP сервер запущен: порт ${Config.PORT} (host ${host})`)
    })
  }
}

startApp()

setInterval(() => {
  Config.ARDUINO_URL.map((item) => {
    readPinInfo(item)
  })
}, Config.ARDUINO_PULLING_TIME)

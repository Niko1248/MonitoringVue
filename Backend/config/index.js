import path from "path"
import { fileURLToPath } from "url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const certsDir = path.join(__dirname, "..", "certs")

/* --------------------------------------------------------------------
 * HTTPS (локальная сеть без выхода в интернет)
 * Сертификаты генерируются скриптом scripts/generate-certs.ps1
 * Отключить HTTPS: HTTPS_ENABLED=false
 * -------------------------------------------------------------------- */
const HTTPS_ENABLED = process.env.HTTPS_ENABLED !== "false"
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 443
// Если true, порт 80 отвечает только редиректом 301 на HTTPS
const HTTP_REDIRECT_TO_HTTPS = process.env.HTTP_REDIRECT_TO_HTTPS !== "false"
const SSL_KEY_PATH = process.env.SSL_KEY_PATH || path.join(certsDir, "server.key")
// Как правило это только сертификат сервера. При использовании корпоративного УЦ
// можно указать файл с цепочкой (сертификат сервера + промежуточные)
const SSL_CERT_PATH = process.env.SSL_CERT_PATH || path.join(certsDir, "server.crt")

/* --------------------------------------------------------------------
 * Права на изменение систем передачи (СП).
 * Пусто (по умолчанию) — изменять СП может любой авторизованный пользователь.
 * Пример: SYSTEMS_WRITE_ROLES=ADMIN,SUPERADMIN
 * -------------------------------------------------------------------- */
const systemsWriteRoles = (process.env.SYSTEMS_WRITE_ROLES || "")
  .split(",")
  .map((role) => role.trim().toUpperCase())
  .filter(Boolean)

// Интерфейс прослушивания: 0.0.0.0 — доступ с других ПК локальной сети
const HOST = process.env.HOST || "0.0.0.0"

const PORT = Number(process.env.PORT) || 80
const DB_URL = process.env.DB_URL || "mongodb://127.0.0.1:27017/monitoringDB?serverSelectionTimeoutMS=5000"
const ARDUINO_PULLING_TIME = 5000 //в милисекундах
const ARDUINO_URL = [
  { Колибри_ВЧ: "http://10.145.204.88" },
  { Колибри_TT_A: "http://10.145.204.77" },
  { Колибри_TT_B: "http://10.145.204.78" },
  /* { Брус: "http://10.156.92.76" }, */
  { Пеликан: "http://10.145.167.21" },
  { Унция_ВЧ: "http://10.145.52.70" },
  { Унция_ТТ: "http://10.145.52.71" },
  { ТККОС: "http://10.145.160.71" }
]

const subunitList = [
  { gcs: "14 ГЦС" },
  { cskp: "ЦС (СУС)" },
  { kolibri_DUS: "ДУС Колибри" },
  { kolibri_VCh: "Колибри_ВЧ" },
 /*  { brus: "Брус" }, */
  { kolibri_TT: "Колибри_TT" },
  { kolibri_TT_77: "Колибри_TT_A" },
  { kolibri_TT_78: "Колибри_TT_B" },
  { pelikan: "Пеликан" },
  { dus_vks: "ДУС Унция" },
  { unciya_VCH: "Унция_ВЧ" },
  { unciya_TT: "Унция_ТТ" },
  { tkkos: "ТККОС" }
]

//  Имя пользователя создаваемого из под веба 
//  должно совпадать с subunitList (unciya_VCH, unciya_TT и т.п.) 

const Config = {
  PORT,
  HTTPS_ENABLED,
  HTTPS_PORT,
  HTTP_REDIRECT_TO_HTTPS,
  SSL_KEY_PATH,
  SSL_CERT_PATH,
  systemsWriteRoles,
  HOST,
  DB_URL,
  ARDUINO_URL,
  secret: process.env.JWT_SECRET || "SECRET_KEY_RANDOM",
  subunitList,
  ARDUINO_PULLING_TIME,
}

export default Config

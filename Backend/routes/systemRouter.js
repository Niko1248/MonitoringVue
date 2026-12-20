import { Router } from "express"
import { check } from "express-validator"
import SystemController from "../controllers/SystemController.js"
import authMiddleware from "../middlewares/authMiddleware.js"
import roleMiddleware from "../middlewares/roleMiddleware.js"
import Config from "../config/index.js"

const systemRouter = new Router()

const requiredFields = [
  check(["pin", "number", "correspondent", "subunit"], "Заполните обязательные поля").trim().notEmpty()
]

// Дополнительная проверка ролей для операций изменения.
// Если SYSTEMS_WRITE_ROLES не задан — достаточно действующей сессии
// (историческое поведение, в интерфейсе кнопки доступны всем ролям).
const writeAccess = Config.systemsWriteRoles.length ? [roleMiddleware(Config.systemsWriteRoles)] : []

// Чтение: выборка ограничивается подразделением пользователя в SystemService
systemRouter.get("/getSystems", authMiddleware, SystemController.getAll)
systemRouter.get("/getSystem/:id", authMiddleware, SystemController.getOne)

systemRouter.post("/addSystem", authMiddleware, ...writeAccess, requiredFields, SystemController.create)
systemRouter.put("/editSystem", authMiddleware, ...writeAccess, requiredFields, SystemController.update)
systemRouter.put("/editSystemInfo", authMiddleware, ...writeAccess, SystemController.updateInfo)
systemRouter.delete("/removeSystem/:id", authMiddleware, ...writeAccess, SystemController.delete)

export default systemRouter

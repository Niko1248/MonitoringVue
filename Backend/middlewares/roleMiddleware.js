import jwt from "jsonwebtoken"
import Config from "../config/index.js"
import { getToken } from "../utils/getToken.js"

export default function (roles) {
  return function (req, res, next) {
    if (req.method === "OPTIONS") {
      return next()
    }

    const token = getToken(req)
    if (!token) {
      return res.status(403).json({ message: "Пользователь не авторизован" })
    }

    try {
      const { roles: userRoles } = jwt.verify(token, Config.secret)
      const hasRole = Array.isArray(userRoles) && userRoles.some((role) => roles.includes(role))
      if (!hasRole) {
        return res.status(403).json({ message: "У вас нет доступа" })
      }
      return next()
    } catch (e) {
      console.log("Ошибка авторизации:", e.message)
      return res.status(403).json({ message: "Пользователь не авторизован" })
    }
  }
}

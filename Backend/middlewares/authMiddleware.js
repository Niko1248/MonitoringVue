import jwt from "jsonwebtoken"
import Config from "../config/index.js"
import { getToken } from "../utils/getToken.js"

export default function (req, res, next) {
  if (req.method === "OPTIONS") {
    return next()
  }

  const token = getToken(req)
  if (!token) {
    return res.status(403).json({ message: "Пользователь не авторизован" })
  }

  try {
    req.user = jwt.verify(token, Config.secret)
    return next()
  } catch (e) {
    console.log("Ошибка авторизации:", e.message)
    return res.status(403).json({ message: "Пользователь не авторизован" })
  }
}

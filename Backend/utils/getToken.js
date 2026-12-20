// Извлекает Bearer-токен из заголовка Authorization.
// Возвращает null, если заголовка нет или формат неверный
// (в этом случае middleware отвечает 403 без выброса исключения).
function getToken(req) {
  const header = req.headers.authorization || ""
  if (!header.startsWith("Bearer ")) {
    return null
  }
  return header.slice(7)
}

export { getToken }

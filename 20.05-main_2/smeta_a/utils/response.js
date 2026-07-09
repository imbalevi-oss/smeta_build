function sendDuplicateError(res, entity, value, field = 'code') {
  return res.status(409).json({
    error: 'Запись уже существует',
    details: `${entity} "${value}" уже есть в базе данных`,
    field,
    value,
  });
}

function sendError(res, message, statusCode = 400) {
  return res.status(statusCode).json({ error: message });
}

module.exports = { sendDuplicateError, sendError };

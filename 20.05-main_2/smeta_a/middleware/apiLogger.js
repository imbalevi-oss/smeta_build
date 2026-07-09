const logger = require('../../shareds/logger');

function apiLoggerMiddleware(req, res, next) {
  const start = Date.now();
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  const userAgent = req.headers['user-agent'];

  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.logApiRequest(req.method, req.path, res.statusCode, duration, ip, userAgent);
  });

  next();
}

module.exports = apiLoggerMiddleware;

/**
 * Legacy entry: exports configured Express app (routes only, no listen).
 * Use server-entry.js to start the server.
 */
const { createApp } = require('./app');

module.exports = createApp();

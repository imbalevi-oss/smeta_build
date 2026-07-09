// Auto-generated route registry
const authRouter = require('./auth');
const codesExactRouter = require('./codes-exact');
const codesParentRouter = require('./codes-parent');
const codesHierarchicalRouter = require('./codes-hierarchical');
const codesRelationsRouter = require('./codes-relations');
const codesStatisticsRouter = require('./codes-statistics');
const validationRouter = require('./validation');
const usersRouter = require('./users');
const logsRouter = require('./logs');
const logsExtraRouter = require('./logs-extra');
const analyticsRouter = require('./analytics');
const analyticsSessionsRouter = require('./analytics-sessions');
const coefficientsRouter = require('./coefficients');
const topErrorsRouter = require('./top-errors');
const matchTypesRouter = require('./match-types');
const managerDashboardRouter = require('./manager-dashboard');
const exportsRouter = require('./exports');
const adminProjectsRouter = require('./admin-projects');
const healthRouter = require('./health');
const excelReportRouter = require('./excel-report');
const extendedRelationsRouter = require('./extended-relations');
const triggersRouter = require('./triggers');
const executiveDashboardRouter = require('./executive-dashboard');

function mountRoutes(app) {
  app.use(authRouter);
  app.use(codesExactRouter);
  app.use(codesParentRouter);
  app.use(codesHierarchicalRouter);
  app.use(codesRelationsRouter);
  app.use(codesStatisticsRouter);
  app.use(validationRouter);
  app.use(usersRouter);
  app.use(logsRouter);
  app.use(logsExtraRouter);
  app.use(analyticsRouter);
  app.use(analyticsSessionsRouter);
  app.use(coefficientsRouter);
  app.use(topErrorsRouter);
  app.use(matchTypesRouter);
  app.use(managerDashboardRouter);
  app.use(exportsRouter);
  app.use(adminProjectsRouter);
  app.use(healthRouter);
  app.use(excelReportRouter);
  app.use(extendedRelationsRouter);
  app.use('/api/executive', executiveDashboardRouter);
  app.use('/api', triggersRouter);
}

module.exports = { mountRoutes };

/**
 * Entrepeniour — player companies, seats, hiring, and midnight finance.
 */
export { applyCompanyCashDelta } from "./entrepeniourCash.js";
export {
  getEntrepeniourStatus,
  getWorkCompanyBoard,
  getWorkEmployerDesk,
  getPlayerCompanyWorkRole,
  type PlayerCompanyWorkRole,
} from "./entrepeniourBoard.js";
export {
  foundCompany,
  fireEmployee,
  applyToCompany,
  acceptApplication,
  rejectApplication,
  leaveCompany,
  setEmployeeSalary,
  investInCompany,
  openCompanySeat,
  closeCompanySeat,
  moveCompanyHq,
  autoCloseCompanyInTransaction,
} from "./entrepeniourActions.js";
export {
  tickEmployeeProductivityOnLogin,
  runMidnightEmployeeProductivity,
  runMidnightCompanyFinance,
} from "./entrepeniourTicks.js";

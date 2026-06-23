import { Router } from "express";

import monitorRoutes from "./monitor.routes.js";
import pcapRoutes from "./pcap.routes.js";
import reportsRoutes from "./reports.routes.js";
import settingsRoutes from "./settings.routes.js";
import incidentsRoutes from "./incidents.routes.js";
import threatsRoutes from "./threats.routes.js";
import { dashboardRoutes } from "./dashboard.routes.js";
import { alertsRoutes } from "./alerts.routes.js";
import ipblockRoutes from "./ipblock.routes.js";
import usersRoutes from "./users.routes.js";
import rulesRoutes from "./rules.routes.js";
import reportsRoutes from "./reports.routes.js";

const router = Router();

router.use("/monitor", monitorRoutes);
router.use("/pcap", pcapRoutes);
router.use("/reports", reportsRoutes);
router.use("/settings", settingsRoutes);
router.use("/incidents", incidentsRoutes);
router.use("/threats", threatsRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/alerts", alertsRoutes);
router.use("/ip-block", ipblockRoutes);
router.use("/users", usersRoutes);
router.use("/rules", rulesRoutes);
router.use("/reports", reportsRoutes);

export default router;

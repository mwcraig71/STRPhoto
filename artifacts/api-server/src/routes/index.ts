import { Router, type IRouter } from "express";
import healthRouter from "./health";
import photoLogsRouter from "./photoLogs";
import photoEntriesRouter from "./photoEntries";

const router: IRouter = Router();

router.use(healthRouter);
router.use(photoLogsRouter);
router.use(photoEntriesRouter);

export default router;

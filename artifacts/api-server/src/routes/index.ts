import { Router, type IRouter } from "express";
import healthRouter from "./health";
import photoLogsRouter from "./photoLogs";
import photoEntriesRouter from "./photoEntries";
import storageRouter from "./storage";
import templatesRouter from "./templates";
import transcribeRouter from "./transcribe";

const router: IRouter = Router();

router.use(healthRouter);
router.use(storageRouter);
router.use(photoLogsRouter);
router.use(photoEntriesRouter);
router.use(templatesRouter);
router.use(transcribeRouter);

export default router;

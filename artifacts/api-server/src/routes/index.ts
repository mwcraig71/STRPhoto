import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import photoLogsRouter from "./photoLogs";
import photoEntriesRouter from "./photoEntries";
import storageRouter from "./storage";
import templatesRouter from "./templates";
import transcribeRouter from "./transcribe";
import rewriteRouter from "./rewrite";
import feedbackRouter from "./feedback";
import onedriveRouter from "./onedrive";
import { requireAuth } from "../lib/auth";

const router: IRouter = Router();

// Public: health check and the auth endpoints themselves
// (login is public; /auth/me and user management enforce auth internally).
router.use(healthRouter);
router.use(authRouter);

// Everything below requires a valid Bearer token.
router.use(requireAuth);
router.use(storageRouter);
router.use(photoLogsRouter);
router.use(photoEntriesRouter);
router.use(templatesRouter);
router.use(transcribeRouter);
router.use(rewriteRouter);
router.use(feedbackRouter);
router.use(onedriveRouter);

export default router;

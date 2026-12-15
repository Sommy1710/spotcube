import {Router} from "express";

import adminMiddleware from "../../app/middleware/admin.middleware.js";
import upload from "../../lib/upload.js";

import {createAboutSpot, updateAboutSpot, deleteAboutSpot} from "./aboutSpot.controller.js";

const router = Router();

router.post("/create-about", adminMiddleware, upload.single("photo"), createAboutSpot);
router.patch("/update-about/:aboutId", adminMiddleware, upload.single("photo"), updateAboutSpot);
router.delete("/delete-about/:aboutId", adminMiddleware, deleteAboutSpot);

export const aboutSpotRouter = router;
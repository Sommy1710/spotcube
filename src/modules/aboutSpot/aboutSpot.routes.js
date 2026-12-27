import {Router} from "express";

import adminMiddleware from "../../app/middleware/admin.middleware.js";
import dualAuthMiddleware from "../../app/middleware/dual-auth.middleware.js";
import upload from "../../lib/upload.js";

import {createAboutSpot, updateAboutSpot, deleteAboutSpot} from "./aboutSpot.controller.js";
import { placeSuggestions, placeDetails } from "./place.controller.js";

const router = Router();

router.get("/places/suggestions", dualAuthMiddleware, placeSuggestions);
router.get("/places/:placeId", dualAuthMiddleware, placeDetails);
router.post("/create-about", adminMiddleware, upload.single("photo"), createAboutSpot);
router.patch("/update-about/:aboutId", adminMiddleware, upload.single("photo"), updateAboutSpot);
router.delete("/delete-about/:aboutId", adminMiddleware, deleteAboutSpot);

export const aboutSpotRouter = router;
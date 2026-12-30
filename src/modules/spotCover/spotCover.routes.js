import { Router } from "express";
import upload from "../../lib/upload.js";
import spotOwnerMiddleware from "../../app/middleware/spotOwner.middleware.js";
import dualAuthMiddleware from "../../app/middleware/dual-auth.middleware.js";

import {
  createSpotCover,
  updateSpotCover,
  deleteSpotCover,
  getMySpotCover,
  getSpotCoverBySpotOwner,
  listSpotCovers,
  getNearbySpotCovers,
  toggleOnAndOffDelivery,
  addDeliveryItems,
  getDeliveryItems,
  updateDeliveryItem,
  deleteDeliveryItem,
  addToCart,
  removeFromCart,
  getCart,
  clearCart,
  increaseItemQuantity,
  decreaseItemQuantity,
  checkout
} from "./spotCover.controller.js";

const router = Router();

router.post(
  "/create-cover",
  spotOwnerMiddleware,
  upload.single("coverPhoto"),
  createSpotCover
);
router.patch(
  "/update-cover/:coverId",
  spotOwnerMiddleware,
  upload.single("coverPhoto"),
  updateSpotCover
);
router.delete("/delete-cover/:coverId", spotOwnerMiddleware, deleteSpotCover);

router.get("/my-cover", spotOwnerMiddleware, getMySpotCover);
router.get("/nearby", dualAuthMiddleware, getNearbySpotCovers);
router.get("/spot/:spotOwnerId", dualAuthMiddleware, getSpotCoverBySpotOwner);
router.get("/list-spot-covers", dualAuthMiddleware, listSpotCovers);
router.put("/delivery-items", spotOwnerMiddleware, addDeliveryItems);
router.patch("/update-delivery", spotOwnerMiddleware, toggleOnAndOffDelivery);
router.patch("/delivery-items/:itemId", spotOwnerMiddleware, updateDeliveryItem);
router.delete("/delivery-items/:itemId", spotOwnerMiddleware, deleteDeliveryItem);
router.get("/delivery-items/:coverId", dualAuthMiddleware, getDeliveryItems);
router.post("/add-to-cart", dualAuthMiddleware, addToCart);
router.delete("/remove-from-cart/:itemId", dualAuthMiddleware, removeFromCart);
router.get("/cart", dualAuthMiddleware, getCart);
router.delete("/clear-cart", dualAuthMiddleware, clearCart);
router.patch("/increase-item-quantity/:itemId", dualAuthMiddleware, increaseItemQuantity);
router.patch("/decrease-item-quantity/:itemId", dualAuthMiddleware, decreaseItemQuantity);
router.get("/checkout", dualAuthMiddleware, checkout);


export const spotCoverRouter = router;
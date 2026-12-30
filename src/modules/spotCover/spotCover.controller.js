import mongoose from "mongoose";
import {v2 as cloudinary} from "cloudinary";
import { asyncHandler } from './../../lib/util.js';
import {ConflictError, NotFoundError, UnauthenticatedError, UnauthorizedError, ValidationError} from "../../lib/error-definitions.js";
import {Validator} from "../../lib/validator.js";
import {SpotCover, Cart} from "./spotCover.schema.js";
import {createSpotCoverRequest, updateSpotCoverRequest, listSpotCoversRequest, addDeliveryItemsRequest, updateDeliveryItemRequest, addToCartRequest, MAX_ITEM_QUANTITY} from "./spotCover.request.js";
import {SpotOwner, Follow} from "../spotOwner/spotOwner.schema.js";
import {User} from "../auth/user.schema.js";
import {resolveGeoLocation} from "../../lib/geocode.js";

const MAX_COVER_SIZE_MB = 5;

// each spot owner has one fixed Cloudinary id, so a new upload
// replaces the old file instead of leaving a forgotten copy behind
const coverPublicId = (spotOwnerId) => `spot-covers/${spotOwnerId}`;

// uploads the image and crops it to a 16:9 banner (1600 x 900)
const uploadCover = (buffer, spotOwnerId) =>
  new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          resource_type: "image",
          public_id: coverPublicId(spotOwnerId),
          overwrite: true,
          invalidate: true,
          transformation: [
            {
              width: 1600,
              height: 900,
              crop: "fill",
              gravity: "auto",
              quality: "auto",
            },
          ],
        },
        (error, result) => {
          if (error) {
            return reject(new Error("Cover photo upload failed"));
          }
          resolve(result.secure_url);
        }
      )
      .end(buffer);
  });

// checks that the uploaded file is an image of an allowed size
const assertValidImage = (file) => {
  if (!file.mimetype.startsWith("image/")) {
    throw new ValidationError("Cover photo must be an image.");
  }

  if (file.size > MAX_COVER_SIZE_MB * 1024 * 1024) {
    throw new ValidationError(
      `Cover photo must be ${MAX_COVER_SIZE_MB}MB or smaller.`
    );
  }
};

// copies the spot owner's name and location onto the cover
const snapshotFromOwner = (owner) => {
  const snapshot = {
    username: owner.username,
    location: owner.location,
  };

  // only copy coordinates that really exist
  if (owner.geoLocation?.coordinates?.length === 2) {
    snapshot.geoLocation = {
      type: "Point",
      coordinates: [...owner.geoLocation.coordinates],
    };
    snapshot.geoPrecision = owner.geoPrecision;
  }

  return snapshot;
};



export const createSpotCover = asyncHandler(async (req, res) => {

  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  if (!req.file) {
    throw new ValidationError("A cover photo is required.");
  }

  assertValidImage(req.file);

  const validator = new Validator();

  const { errors, value } = validator.validate(
    createSpotCoverRequest,
    req.body
  );

  if (errors) {
    throw new ValidationError(
      "The request failed with the following errors.",
      errors
    );
  }

  const { lat, lng, location, category } = value;

  const owner = await SpotOwner.findOne({
    _id: req.spotOwner.id,
    isDeleted: false,
    isBanned: false,
  }).select("username");

  if (!owner) {
    throw new UnauthenticatedError(
      "Authenticated spot owner account could not be found."
    );
  }

  const existingCover = await SpotCover.findOne({ spotOwner: owner._id });

  if (existingCover) {
    throw new ConflictError(
      "You already have a cover. Update or delete it instead."
    );
  }

  // pin: exact coordinates plus Google's name for that spot
  // no pin: Google looks up the typed location
  const { geoLocation, geoMessage, placeName } = await resolveGeoLocation({
    location,
    lat,
    lng,
  });

  const coverPhoto = await uploadCover(req.file.buffer, owner._id);

  const cover = await SpotCover.create({
    spotOwner: owner._id,
    username: owner.username,
    // pin name first, then typed text, then raw coordinates as a last resort
    location: placeName || location || `${lat}, ${lng}`,
    ...(geoLocation && { geoLocation }),
    coverPhoto,
    category,
  });

  return res.status(201).json({
    success: true,
    message: "Cover created successfully.",
    data: {
      cover,
      geoMessage,
    },
  });
});


export const updateSpotCover = asyncHandler(async (req, res) => {

  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  const { coverId } = req.params;

  if (!mongoose.isValidObjectId(coverId)) {
    throw new ValidationError("Invalid cover ID.");
  }

  const validator = new Validator();

  const { errors, value } = validator.validate(
    updateSpotCoverRequest,
    req.body
  );

  if (errors) {
    throw new ValidationError(
      "The request failed with the following errors.",
      errors
    );
  }

  const { category, location, lat, lng } = value;

  if (!req.file && Object.keys(value).length === 0) {
    throw new ValidationError(
      "Provide a cover photo, category, location or map pin to update."
    );
  }

  if (req.file) {
    assertValidImage(req.file);
  }

  const cover = await SpotCover.findById(coverId);

  if (!cover) {
    throw new NotFoundError("Cover not found.");
  }

  if (cover.spotOwner.toString() !== req.spotOwner.id.toString()) {
    throw new UnauthorizedError(
      "You are not authorized to update this cover."
    );
  }

  const owner = await SpotOwner.findById(req.spotOwner.id).select("username");

  if (!owner) {
    throw new NotFoundError("Spot owner account could not be found.");
  }

  // update coordinates only when needed
  let geoMessage = "Geolocation was not changed.";

  const hasPin = lat !== undefined;
  const locationChanged = location !== undefined && location !== cover.location;
  const missingCoordinates = !cover.geoLocation?.coordinates?.length;

  if (location !== undefined) {
    cover.location = location;
  }

  if (hasPin || locationChanged || (location !== undefined && missingCoordinates)) {
    const result = await resolveGeoLocation({
      location: cover.location,
      lat,
      lng,
    });

    geoMessage = result.geoMessage;

    // a pin's name replaces the text, the same as in create
    if (result.placeName) {
      cover.location = result.placeName;
    }

    // old coordinates no longer match, so replace or remove them
    cover.geoLocation = result.geoLocation || undefined;
    cover.geoPrecision = undefined;
  }

  if (req.file) {
    cover.coverPhoto = await uploadCover(req.file.buffer, cover.spotOwner);
  }

  if (category) {
    cover.category = category;
  }

  // keep the name in step with the profile, but not the location
  cover.username = owner.username;

  await cover.save();

  return res.status(200).json({
    success: true,
    message: "Cover updated successfully.",
    data: {
      cover,
      geoMessage,
    },
  });
});

export const deleteSpotCover = asyncHandler(async (req, res) => {

  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }


  const { coverId } = req.params;

  if (!mongoose.isValidObjectId(coverId)) {
    throw new ValidationError("Invalid cover ID.");
  }


  const cover = await SpotCover.findById(coverId);

  if (!cover) {
    throw new NotFoundError("Cover not found.");
  }

  if (cover.spotOwner.toString() !== req.spotOwner.id.toString()) {
    throw new UnauthorizedError(
      "You are not authorized to delete this cover."
    );
  }

  try {
    await cloudinary.uploader.destroy(coverPublicId(cover.spotOwner), {
      resource_type: "image",
      invalidate: true,
    });
  } catch (error) {
    console.error(
      "Failed to delete cover photo from Cloudinary:",
      error.message
    );
  }

  await SpotCover.findByIdAndDelete(coverId);


  return res.status(200).json({
    success: true,
    message: "Cover deleted successfully.",
  });
});

export const getMySpotCover = asyncHandler(async (req, res) => {
  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  const cover = await SpotCover.findOne({ spotOwner: req.spotOwner.id }).lean();

  if (!cover) {
    throw new NotFoundError("You have not created a cover yet.");
  }

  return res.status(200).json({
    success: true,
    message: "Cover fetched successfully.",
    data: {
      cover,
    },
  });
});


export const getSpotCoverBySpotOwner = asyncHandler(async (req, res) => {
  const { spotOwnerId } = req.params;

  if (!mongoose.isValidObjectId(spotOwnerId)) {
    throw new ValidationError("Invalid spot ID.");
  }

  // the spot owner must still exist and not be banned
  const owner = await SpotOwner.exists({
    _id: spotOwnerId,
    isDeleted: false,
    isBanned: false,
  });

  if (!owner) {
    throw new NotFoundError("Spot not found.");
  }

  const cover = await SpotCover.findOne({ spotOwner: spotOwnerId }).lean();

  if (!cover) {
    throw new NotFoundError("This spot has no cover yet.");
  }

  return res.status(200).json({
    success: true,
    message: "Cover fetched successfully.",
    data: {
      cover,
    },
  });
});

export const listSpotCovers = asyncHandler(async (req, res) => {
  const validator = new Validator();

  const { errors, value } = validator.validate(
    listSpotCoversRequest,
    req.query
  );

  if (errors) {
    throw new ValidationError(
      "The request failed with the following errors.",
      errors
    );
  }

  const { category, page, limit } = value;

  const filter = category ? { category } : {};

  const [covers, total] = await Promise.all([
    SpotCover.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    SpotCover.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    message: "Covers fetched successfully.",
    data: {
      covers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
});


// works out who is logged in, the same way toggleFollow does
const getViewer = (req) => {
  if (req.user?.id) {
    return {
      viewerId: req.user.id,
      viewerModel: req.user.role === "spotOwner" ? "SpotOwner" : "User",
    };
  }

  return { viewerId: req.spotOwner?.id, viewerModel: "SpotOwner" };
};

// ids of the spot owners this viewer follows (only spot owners have covers)
const getFollowedIds = (viewerId, viewerModel) =>
  Follow.distinct("following", {
    follower: viewerId,
    followerModel: viewerModel,
    followingModel: "SpotOwner",
  });

// a usable point is a real [lng, lat] pair, not missing and not [0, 0]
const isUsablePoint = (coords) =>
  Array.isArray(coords) &&
  coords.length === 2 &&
  coords.every(Number.isFinite) &&
  !(coords[0] === 0 && coords[1] === 0);

// reads ?lat=&lng= sent by the phone; returns [lng, lat], or null when not sent
const readPhoneCoords = ({ lat, lng }) => {
  const missing = (v) => v === undefined || v === "";

  if (missing(lat) && missing(lng)) return null;

  const latitude = missing(lat) ? NaN : Number(lat);
  const longitude = missing(lng) ? NaN : Number(lng);

  // written this way round so NaN also fails
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
    throw new ValidationError("lat and lng must be sent together and be valid coordinates.");
  }

  return [longitude, latitude];
};

const CITY_RADIUS_METERS = 25000; // 25 km

// distance in metres between the viewer and each cover's $coords
const distanceFromViewer = (lat, lng) => {
  const rad = (x) => ({ $degreesToRadians: x });
  const coverLng = rad({ $arrayElemAt: ["$coords", 0] });
  const coverLat = rad({ $arrayElemAt: ["$coords", 1] });

  return {
    $multiply: [
      6371000,
      {
        $acos: {
          $min: [
            1,
            {
              $add: [
                { $multiply: [{ $sin: coverLat }, { $sin: rad(lat) }] },
                {
                  $multiply: [
                    { $cos: coverLat },
                    { $cos: rad(lat) },
                    { $cos: { $subtract: [coverLng, rad(lng)] } },
                  ],
                },
              ],
            },
          ],
        },
      },
    ],
  };
};

export const getNearbySpotCovers = asyncHandler(async (req, res) => {

  // 1. CHECK AUTHENTICATION (user or spot owner)
  const { viewerId, viewerModel } = getViewer(req);

  if (!viewerId) {
    throw new UnauthenticatedError("not authenticated");
  }

  // 2. READ QUERY VALUES (with safe limits)
  const phoneCoords = readPhoneCoords(req.query);
  const radiusKm = Math.min(Math.max(Number(req.query.radiusKm) || 2, 0.1), 10);
  const addressRadiusMeters = radiusKm * 1000;
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 30);

  // 3. LOAD THE VIEWER AND WHO THEY FOLLOW
  const ViewerModel = viewerModel === "User" ? User : SpotOwner;

  const [viewer, followedIds] = await Promise.all([
    ViewerModel.findById(viewerId).select("geoLocation state country").lean(),
    getFollowedIds(viewerId, viewerModel),
  ]);

  if (!viewer) {
    throw new NotFoundError("Account not found.");
  }

  // 4. PICK THE VIEWER'S POINT: phone first, then the signup location
  const signupCoords = viewer.geoLocation?.coordinates;

  let viewerCoords = null;
  let locationSource = "none";

  if (isUsablePoint(phoneCoords)) {
    viewerCoords = phoneCoords;
    locationSource = "phone";
  } else if (isUsablePoint(signupCoords)) {
    viewerCoords = signupCoords;
    locationSource = "signup";
  }

  // 5. EXPRESSIONS
  const norm = (text) => String(text || "").trim().toLowerCase();
  const lower = (field) => ({ $toLower: { $ifNull: [field, ""] } });

  const viewerState = norm(viewer.state);
  const viewerCountry = norm(viewer.country);

  // a cover has usable coordinates when it has a real [lng, lat] pair (not [0, 0])
  const hasCoords = {
    $and: [
      { $eq: [{ $size: { $ifNull: ["$coords", []] } }, 2] },
      { $ne: ["$coords", [0, 0]] },
    ],
  };

  const hasDistance = { $ne: ["$distanceMeters", null] };

  // a city/state/country-level match is a centre point, not a real address
  const preciseEnoughForAddress = {
    $not: [{ $in: ["$precision", ["city", "state", "country"]] }],
  };

  // a state/country-level match is too wide to count as "same city"
  const preciseEnoughForCity = {
    $not: [{ $in: ["$precision", ["state", "country"]] }],
  };

  const noAddress = {
    $and: [
      { $eq: [{ $trim: { input: { $ifNull: ["$location", ""] } } }, ""] },
      { $not: [hasCoords] },
    ],
  };

  // 6. TIER RULES (first match wins)
  const branches = [];

  if (viewerCoords) {
    branches.push(
      {
        case: {
          $and: [
            hasDistance,
            preciseEnoughForAddress,
            { $lte: ["$distanceMeters", addressRadiusMeters] },
          ],
        },
        then: 1,
      },
      {
        case: {
          $and: [
            hasDistance,
            preciseEnoughForCity,
            { $lte: ["$distanceMeters", CITY_RADIUS_METERS] },
          ],
        },
        then: 2,
      }
    );
  }

  // followed spots come right after the nearby ones
  branches.push({ case: { $in: ["$spotOwner", followedIds] }, then: 3 });

  branches.push({ case: noAddress, then: 7 });

  if (viewerCountry && viewerState) {
    branches.push({
      case: {
        $and: [
          { $eq: [lower("$owner.country"), viewerCountry] },
          { $eq: [lower("$owner.state"), viewerState] },
        ],
      },
      then: 4,
    });
  }

  if (viewerCountry) {
    branches.push({
      case: { $eq: [lower("$owner.country"), viewerCountry] },
      then: 5,
    });
  }

  // 7. QUERY
  const covers = await SpotCover.aggregate([

    // bring in each cover's spot owner (for state, country and account status)
    {
      $lookup: {
        from: SpotOwner.collection.name,
        let: { ownerId: "$spotOwner" },
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$ownerId"] } } },
          { $project: { state: 1, country: 1, isDeleted: 1, isBanned: 1 } },
        ],
        as: "owner",
      },
    },
    { $unwind: "$owner" },

    // hide covers whose spot owner is deleted or banned
    {
      $match: {
        "owner.isDeleted": { $ne: true },
        "owner.isBanned": { $ne: true },
      },
    },

    // the cover's [lng, lat] and how exact it is
    {
      $addFields: {
        coords: {
          $ifNull: ["$geoLocation.coordinates", "$geolocation.coordinates"],
        },
        precision: {
          $ifNull: [
            "$geoPrecision",
            { $ifNull: ["$geoLocation.geoPrecision", "none"] },
          ],
        },
      },
    },

    // distance from the viewer (null when either side has no usable point)
    {
      $addFields: {
        distanceMeters: viewerCoords
          ? {
              $cond: [
                hasCoords,
                distanceFromViewer(viewerCoords[1], viewerCoords[0]),
                null,
              ],
            }
          : null,
      },
    },

    // 1 address, 2 city, 3 following, 4 state, 5 country, 6 other countries, 7 no address
    { $addFields: { tier: { $switch: { branches, default: 6 } } } },

    // closest first inside every tier; covers with no distance go last
    {
      $addFields: {
        nearRank: { $ifNull: ["$distanceMeters", Number.MAX_SAFE_INTEGER] },
      },
    },

    { $sort: { tier: 1, nearRank: 1, createdAt: -1, _id: -1 } },
    { $skip: (page - 1) * limit },
    { $limit: limit },

    {
      $project: {
        username: 1,
        coverPhoto: 1,
        category: 1,
        location: 1,
        ratingAverage: 1,
        ratingCount: 1,
        tier: 1,
        section: {
          $switch: {
            branches: [
              { case: { $lte: ["$tier", 2] }, then: "nearby" },
              { case: { $eq: ["$tier", 3] }, then: "following" },
            ],
            default: "more",
          },
        },
        distanceKm: {
          $cond: [
            { $and: [hasDistance, preciseEnoughForCity] },
            { $round: [{ $divide: ["$distanceMeters", 1000] }, 1] },
            "$$REMOVE",
          ],
        },
        // coordinates and owner details are left out on purpose
      },
    },
  ]);

  // 8. RESPONSE
  return res.status(200).json({
    success: true,
    data: {
      covers,
      page,
      limit,
      locationSource,
      radiusKm,
      cityRadiusKm: CITY_RADIUS_METERS / 1000,
    },
  });
});

const MAX_DELIVERY_ITEMS = 100;

// the spot owner adds one or more delivery items
export const addDeliveryItems = asyncHandler(async (req, res) => {
  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  const validator = new Validator();

  const { errors, value } = validator.validate(addDeliveryItemsRequest, req.body);

  if (errors) {
    throw new ValidationError(
      "the request failed with the following errors.",
      errors
    );
  }

  const existing = await SpotCover.findOne({ spotOwner: req.spotOwner.id })
    .select("deliveryItems")
    .lean();

  if (!existing) {
    throw new NotFoundError("you have not created a cover yet.");
  }

  const currentCount = existing.deliveryItems?.length || 0;

  if (currentCount + value.items.length > MAX_DELIVERY_ITEMS) {
    throw new ValidationError(
      `You can have at most ${MAX_DELIVERY_ITEMS} delivery items.`
    );
  }

  const cover = await SpotCover.findOneAndUpdate(
    { spotOwner: req.spotOwner.id },
    { $push: { deliveryItems: { $each: value.items } } },
    { new: true, runValidators: true }
  ).select("username offersDelivery deliveryItems");

  if (!cover) {
    throw new NotFoundError("you have not created a cover yet.");
  }

  return res.status(201).json({
    success: true,
    message: "Delivery items added.",
    data: { cover },
  });
});

// the spot owner turns delivery on or off
export const toggleOnAndOffDelivery = asyncHandler(async (req, res) => {
  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  const cover = await SpotCover.findOne({
    spotOwner: req.spotOwner.id,
  }).select("username offersDelivery deliveryItems");

  if (!cover) {
    throw new NotFoundError("you have not created a cover yet.");
  }

  // delivery can't be turned on without at least one item
  if (!cover.offersDelivery && cover.deliveryItems.length === 0) {
    throw new ValidationError(
      "Add at least one item with a price before turning on delivery."
    );
  }

  // flip it: off becomes on, on becomes off
  cover.offersDelivery = !cover.offersDelivery;
  await cover.save();

  return res.status(200).json({
    success: true,
    message: cover.offersDelivery ? "Delivery turned on." : "Delivery turned off.",
    data: { cover },
  });
});

// the spot owner changes the name and/or price of one delivery item
export const updateDeliveryItem = asyncHandler(async (req, res) => {
  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  const { itemId } = req.params;

  if (!mongoose.isValidObjectId(itemId)) {
    throw new ValidationError("Invalid item id.");
  }

  const validator = new Validator();

  const { errors, value } = validator.validate(updateDeliveryItemRequest, req.body);

  if (errors) {
    throw new ValidationError(
      "the request failed with the following errors.",
      errors
    );
  }

  // only change what was sent
  const changes = {};
  if (value.name !== undefined) changes["deliveryItems.$.name"] = value.name;
  if (value.price !== undefined) changes["deliveryItems.$.price"] = value.price;

  const cover = await SpotCover.findOneAndUpdate(
    { spotOwner: req.spotOwner.id, "deliveryItems._id": itemId },
    { $set: changes },
    { new: true, runValidators: true }
  ).select("deliveryItems");

  if (!cover) {
    throw new NotFoundError("Delivery item not found.");
  }

  return res.status(200).json({
    success: true,
    message: "Delivery item updated.",
    data: { item: cover.deliveryItems.id(itemId) },
  });
});

// the spot owner deletes one delivery item
export const deleteDeliveryItem = asyncHandler(async (req, res) => {
  if (!req.spotOwner || !req.spotOwner.id) {
    throw new UnauthenticatedError("spot owner not authenticated");
  }

  const { itemId } = req.params;

  if (!mongoose.isValidObjectId(itemId)) {
    throw new ValidationError("Invalid item id.");
  }

  let cover = await SpotCover.findOneAndUpdate(
    { spotOwner: req.spotOwner.id, "deliveryItems._id": itemId },
    { $pull: { deliveryItems: { _id: itemId } } },
    { new: true }
  ).select("username offersDelivery deliveryItems");

  if (!cover) {
    throw new NotFoundError("Delivery item not found.");
  }

  // no items left, so delivery can't stay on
  let deliveryTurnedOff = false;

  if (cover.offersDelivery && cover.deliveryItems.length === 0) {
    const updated = await SpotCover.findOneAndUpdate(
      { spotOwner: req.spotOwner.id, deliveryItems: { $size: 0 } },
      { $set: { offersDelivery: false } },
      { new: true }
    ).select("username offersDelivery deliveryItems");

    if (updated) {
      cover = updated;
      deliveryTurnedOff = true;
    }
  }

  return res.status(200).json({
    success: true,
    message: deliveryTurnedOff
      ? "Delivery item deleted. Delivery was turned off because no items are left."
      : "Delivery item deleted.",
    data: { cover },
  });
});

// anyone logged in can see what a spot delivers
export const getDeliveryItems = asyncHandler(async (req, res) => {
  const { coverId } = req.params;

  if (!mongoose.isValidObjectId(coverId)) {
    throw new ValidationError("Invalid cover id.");
  }

  const cover = await SpotCover.findOne({
    _id: coverId,
    offersDelivery: true,
  })
    .select("username deliveryItems")
    .lean();

  if (!cover) {
    throw new NotFoundError("This spot does not offer delivery.");
  }

  return res.status(200).json({
    success: true,
    data: {
      username: cover.username,
      items: cover.deliveryItems || [],
    },
  });
});

const requireUser = (req) => {
  if (!req.user || !req.user.id) {
    throw new UnauthenticatedError("user not authenticated");
  }
  return req.user.id;
};

const emptyCart = () => ({
  spot: null,
  items: [],
  totalQuantity: 0,
  totalPrice: 0,
  canCheckout: false,
});

// joins the cart with the spot's current menu and works out the totals
const buildCartSummary = async (cart) => {
  if (!cart || cart.items.length === 0) return emptyCart();

  const cover = await SpotCover.findById(cart.spotCover)
    .select("username offersDelivery deliveryItems")
    .lean();

  const menu = new Map(
    (cover?.deliveryItems || []).map((item) => [String(item._id), item])
  );

  let totalKobo = 0; // add in kobo to avoid decimal rounding errors
  let totalQuantity = 0;

  const items = cart.items.map(({ itemId, quantity }) => {
    const menuItem = menu.get(String(itemId));

    // the spot owner deleted this item after it was added
    if (!menuItem) {
      return { itemId, quantity, available: false, subtotal: 0 };
    }

    const subtotalKobo = Math.round(menuItem.price * 100) * quantity;
    totalKobo += subtotalKobo;
    totalQuantity += quantity;

    return {
      itemId,
      name: menuItem.name,
      price: menuItem.price,
      quantity,
      available: true,
      subtotal: subtotalKobo / 100,
    };
  });

  return {
    spot: cover ? { coverId: cover._id, username: cover.username } : null,
    items,
    totalQuantity,
    totalPrice: totalKobo / 100,
    canCheckout: Boolean(cover?.offersDelivery) && items.every((i) => i.available),
  };
};

// add one or many items; items already in the cart get their quantity increased
export const addToCart = asyncHandler(async (req, res) => {
  const userId = requireUser(req);

  const validator = new Validator();
  const { errors, value } = validator.validate(addToCartRequest, req.body);

  if (errors) {
    throw new ValidationError("the request failed with the following errors.", errors);
  }

  const { coverId, items } = value;

  const cover = await SpotCover.findOne({ _id: coverId, offersDelivery: true })
    .select("deliveryItems")
    .lean();

  if (!cover) {
    throw new NotFoundError("This spot does not offer delivery.");
  }

  // check every item first, so it is all added or nothing is
  const menuIds = new Set(cover.deliveryItems.map((item) => String(item._id)));

  if (items.some(({ itemId }) => !menuIds.has(itemId.toLowerCase()))) {
    throw new NotFoundError("One or more items are not available from this spot.");
  }

  let cart = await Cart.findOne({ user: userId });

  if (!cart) {
    cart = new Cart({ user: userId, spotCover: coverId, items: [] });
  } else if (!cart.spotCover.equals(coverId)) {
    throw new ValidationError(
      "Your cart has items from another spot. Clear it before adding from this one."
    );
  }

  // this also handles the same item appearing twice in one request
  for (const { itemId, quantity } of items) {
    const line = cart.items.find((i) => i.itemId.equals(itemId));
    const newQuantity = (line?.quantity || 0) + quantity;

    if (newQuantity > MAX_ITEM_QUANTITY) {
      throw new ValidationError(`You can order at most ${MAX_ITEM_QUANTITY} of one item.`);
    }

    if (line) line.quantity = newQuantity;
    else cart.items.push({ itemId, quantity });
  }

  await cart.save();

  return res.status(200).json({
    success: true,
    message: "Items added to cart.",
    data: { cart: await buildCartSummary(cart) },
  });
});

// remove an item completely, or send ?quantity=1 to only reduce it
export const removeFromCart = asyncHandler(async (req, res) => {
  const userId = requireUser(req);
  const { itemId } = req.params;

  if (!mongoose.isValidObjectId(itemId)) {
    throw new ValidationError("Invalid item id.");
  }

  let quantity = null;

  if (req.query.quantity !== undefined) {
    quantity = Number(req.query.quantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new ValidationError("Quantity must be a whole number of 1 or more.");
    }
  }

  const cart = await Cart.findOne({ user: userId });
  const line = cart?.items.find((i) => i.itemId.equals(itemId));

  if (!line) {
    throw new NotFoundError("That item is not in your cart.");
  }

  if (quantity !== null && quantity < line.quantity) {
    line.quantity -= quantity;
  } else {
    cart.items = cart.items.filter((i) => !i.itemId.equals(itemId));
  }

  // delete an empty cart so the user can order from another spot
  if (cart.items.length === 0) await cart.deleteOne();
  else await cart.save();

  return res.status(200).json({
    success: true,
    message: "Cart updated.",
    data: { cart: await buildCartSummary(cart) },
  });
});

// see the cart and the total price
export const getCart = asyncHandler(async (req, res) => {
  const userId = requireUser(req);
  const cart = await Cart.findOne({ user: userId });

  return res.status(200).json({
    success: true,
    data: { cart: await buildCartSummary(cart) },
  });
});

// empty the whole cart
export const clearCart = asyncHandler(async (req, res) => {
  const userId = requireUser(req);
  await Cart.deleteOne({ user: userId });

  return res.status(200).json({
    success: true,
    message: "Cart cleared.",
    data: { cart: emptyCart() },
  });
});

// finds the user's cart and one item inside it
const findCartLine = async (req) => {
  const userId = requireUser(req);
  const { itemId } = req.params;

  if (!mongoose.isValidObjectId(itemId)) {
    throw new ValidationError("Invalid item id.");
  }

  const cart = await Cart.findOne({ user: userId });
  const line = cart?.items.find((i) => i.itemId.equals(itemId));

  if (!line) {
    throw new NotFoundError("That item is not in your cart.");
  }

  return { cart, line, itemId };
};

// saves the cart, or deletes it if nothing is left
const saveOrDeleteCart = async (cart) => {
  if (cart.items.length === 0) await cart.deleteOne();
  else await cart.save();
};

// add one more of an item already in the cart
export const increaseItemQuantity = asyncHandler(async (req, res) => {
  const { cart, line, itemId } = await findCartLine(req);

  if (line.quantity >= MAX_ITEM_QUANTITY) {
    throw new ValidationError(`You can order at most ${MAX_ITEM_QUANTITY} of one item.`);
  }

  // the spot may have removed the item or turned delivery off since it was added
  const stillAvailable = await SpotCover.exists({
    _id: cart.spotCover,
    offersDelivery: true,
    "deliveryItems._id": itemId,
  });

  if (!stillAvailable) {
    throw new NotFoundError("This item is no longer available for delivery.");
  }

  line.quantity += 1;
  await cart.save();

  return res.status(200).json({
    success: true,
    message: "Quantity increased.",
    data: { cart: await buildCartSummary(cart) },
  });
});

// take one away; the item leaves the cart when it reaches zero
export const decreaseItemQuantity = asyncHandler(async (req, res) => {
  const { cart, line, itemId } = await findCartLine(req);

  if (line.quantity > 1) {
    line.quantity -= 1;
  } else {
    cart.items = cart.items.filter((i) => !i.itemId.equals(itemId));
  }

  await saveOrDeleteCart(cart);

  return res.status(200).json({
    success: true,
    message: "Quantity decreased.",
    data: { cart: await buildCartSummary(cart) },
  });
});

const nairaFormatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
});

const formatNaira = (amount) => nairaFormatter.format(amount);

// review the order and the amount to pay
export const checkout = asyncHandler(async (req, res) => {
  const userId = requireUser(req);
  const cart = await Cart.findOne({ user: userId });
  const summary = await buildCartSummary(cart);

  if (summary.items.length === 0) {
    throw new ValidationError("Your cart is empty.");
  }

  if (summary.items.some((item) => !item.available)) {
    throw new ValidationError(
      "Some items in your cart are no longer available. Remove them to continue."
    );
  }

  if (!summary.canCheckout) {
    throw new ValidationError("This spot is not offering delivery right now.");
  }

  return res.status(200).json({
    success: true,
    data: {
      spot: summary.spot,
      items: summary.items.map((item) => ({
        itemId: item.itemId,
        name: item.name,
        quantity: item.quantity,
        price: formatNaira(item.price),
        subtotal: formatNaira(item.subtotal),
      })),
      totalQuantity: summary.totalQuantity,
      currency: "NGN",
      totalAmount: summary.totalPrice,
      formattedTotal: formatNaira(summary.totalPrice),
    },
  });
});
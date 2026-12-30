import Joi from "joi";

// must match the category list in the SpotCover schema exactly
export const COVER_CATEGORIES = [
  "Bar",
  "Cafe",
  "Resturant",
  "Lounge",
  "Store",
  "Club",
  "Park",
  "Other",
];

export const createSpotCoverRequest = Joi.object({
  category: Joi.string()
    .valid(...COVER_CATEGORIES)
    .required(),

  // required without a pin; with a pin, Google supplies the name
  location: Joi.string().trim().min(2).max(200).empty("")
    .when("lat", { is: Joi.exist(), then: Joi.optional(), otherwise: Joi.required() }),

  // optional pin: both or neither
  lat: Joi.number().min(-90).max(90).empty(""),
  lng: Joi.number().min(-180).max(180).empty(""),
}).and("lat", "lng");

// the photo is the uploaded file, so only the category and location are checked here
export const updateSpotCoverRequest = Joi.object({
  category: Joi.string().valid(...COVER_CATEGORIES),

  // all optional on update; empty fields are ignored
  location: Joi.string().trim().min(2).max(200).empty(""),
  lat: Joi.number().min(-90).max(90).empty(""),
  lng: Joi.number().min(-180).max(180).empty(""),
}).and("lat", "lng");

export const updateDeliveryRequest = Joi.object({
  offersDelivery: Joi.boolean().required(),
});

// filters for the browse list (query string)
export const listSpotCoversRequest = Joi.object({
  category: Joi.string().valid(...COVER_CATEGORIES),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(30).default(10),
});


export const addDeliveryItemsRequest = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        name: Joi.string().trim().max(100).required(),
        price: Joi.number().positive().precision(2).required(),
      })
    )
    .min(1)
    .max(100)
    .required(),
});

export const updateDeliveryItemRequest = Joi.object({
  name: Joi.string().trim().max(100),
  price: Joi.number().positive().precision(2),
}).or("name", "price"); // at least one must be sent


export const MAX_ITEM_QUANTITY = 50;

const objectId = Joi.string().hex().length(24);

export const addToCartRequest = Joi.object({
  coverId: objectId.required(),
  items: Joi.array()
    .items(
      Joi.object({
        itemId: objectId.required(),
        quantity: Joi.number().integer().min(1).max(MAX_ITEM_QUANTITY).default(1),
      })
    )
    .min(1)
    .max(50)
    .required(),
});
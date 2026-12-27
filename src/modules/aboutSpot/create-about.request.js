/*import Joi from "joi";

export const createAboutRequest = Joi.object({
    name: Joi.string().trim().required(),
    description: Joi.string().trim().required(),
    location: Joi.string().trim().required(),
});

export const updateAboutRequest = Joi.object({
    name: Joi.string().trim().optional(),
    description: Joi.string().trim().optional(),
    location: Joi.string().trim().optional(),
})*/

import Joi from "joi";

const lat = Joi.number().min(-90).max(90).empty("");
const lng = Joi.number().min(-180).max(180).empty("");

export const createAboutRequest = Joi.object({
    name: Joi.string().trim().required(),
    description: Joi.string().trim().required(),

    // required without a pin; with a pin, Google supplies the name
    location: Joi.string().trim().empty("")
        .when("lat", { is: Joi.exist(), then: Joi.optional(), otherwise: Joi.required() }),

    lat,
    lng,
}).and("lat", "lng");

export const updateAboutRequest = Joi.object({
    name: Joi.string().trim(),
    description: Joi.string().trim(),
    location: Joi.string().trim().empty(""),
    lat,
    lng,
}).and("lat", "lng");
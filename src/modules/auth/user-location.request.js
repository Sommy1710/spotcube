//this is for actual users phone location.

import Joi from "joi";

export const updateUserLocationRequest = Joi.object({
  lat: Joi.number().min(-90).max(90).required(),
  lng: Joi.number().min(-180).max(180).required(),
  accuracy: Joi.number().min(0),
});
import Joi from "joi";

export const createAboutRequest = Joi.object({
    name: Joi.string().trim().required(),
    description: Joi.string().trim().required(),
    location: Joi.string().trim().required(),
});

export const updateAboutRequest = Joi.object({
    name: Joi.string().trim().optional(),
    description: Joi.string().trim().optional(),
    location: Joi.string().trim().optional(),
})
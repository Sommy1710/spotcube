import Joi from "joi";

export const CreateUserRequest = Joi.object({
    firstname: Joi.string().min(3).max(30).required(),
    lastname: Joi.string().min(3).max(30).required(),
    username: Joi.string().min(3).max(30).required(),
    email: Joi.string().email().lowercase().required(),
    password: Joi.string().min(6).max(32).required(),
    country: Joi.string().default("Nigeria"),
    bio: Joi.string().max(500).optional(),
    state: Joi.string()
        .valid(
            "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa",
            "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti",
            "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano",
            "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger",
            "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
            "Taraba", "Yobe", "Zamfara"
        )
        .required(),

    // required without a pin; with a pin, Google supplies the name
    location: Joi.string().trim().min(2).max(200).empty("")
        .when("lat", { is: Joi.exist(), then: Joi.optional(), otherwise: Joi.required() }),

    // optional pin: both or neither
    lat: Joi.number().min(-90).max(90).empty(""),
    lng: Joi.number().min(-180).max(180).empty(""),

    heardAboutUs: Joi.string()
        .valid(
            "Facebook", "Instagram", "TikTok", "Twitter/X", "Google Search",
            "YouTube", "Friend", "Family", "Referral", "Advertisement", "Other"
        )
        .default("Other"),
    referralCode: Joi.string().trim().uppercase().optional(),
    profilePhoto: Joi.string().uri().optional(),
}).and("lat", "lng");


export const updateLocationRequest = Joi.object({
  latitude: Joi.number().min(-90).max(90).required(),
  longitude: Joi.number().min(-180).max(180).required(),
});

export const NIGERIAN_STATES = [
    "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa",
    "Benue", "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti",
    "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano",
    "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger",
    "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
    "Taraba", "Yobe", "Zamfara",
];

export const UpdateUserRequest = Joi.object({
    firstname: Joi.string().trim().min(3).max(30),
    lastname: Joi.string().trim().min(3).max(30),
    username: Joi.string().trim().min(3).max(30),
    state: Joi.string().valid(...NIGERIAN_STATES),
    bio: Joi.string().max(500).allow(""),
    profilePhoto: Joi.string().uri(),

    // all optional on update; empty fields are ignored
    location: Joi.string().trim().min(2).max(200).empty(""),
    lat: Joi.number().min(-90).max(90).empty(""),
    lng: Joi.number().min(-180).max(180).empty(""),
}).and("lat", "lng");

export const ChangeUserPasswordRequest = Joi.object({
  oldPassword: Joi.string().min(6).max(32).required(),
  newPassword: Joi.string().min(6).max(32).required(),
});
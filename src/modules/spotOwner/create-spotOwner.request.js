import Joi from "joi";

export const CreateSpotOwnerRequest = Joi.object({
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


export const UpdateSpotOwnerRequest = Joi.object({
  username: Joi.string().min(3).max(30),
  bio: Joi.string().max(500),
  profilePhoto: Joi.string().uri(),

  // all optional on update; empty fields are ignored
  location: Joi.string().trim().min(2).max(200).empty(""),
  lat: Joi.number().min(-90).max(90).empty(""),
  lng: Joi.number().min(-180).max(180).empty(""),
}).and("lat", "lng");


export const ChangeSpotOwnerPasswordRequest = Joi.object({
  oldPassword: Joi.string().min(6).max(32).required(),
  newPassword: Joi.string().min(6).max(32).required(),
});
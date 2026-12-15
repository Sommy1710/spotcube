import axios from "axios";
import mongoose from "mongoose";
import {asyncHandler} from '../../lib/util.js';
import {Validator} from '../../lib/validator.js';
import {Admin} from "../admin/admin.schema.js";
import {createAboutRequest} from './create-about.request.js';
import {ValidationError} from '../../lib/error-definitions.js';
import { About } from './aboutSpot.schema.js';
import {v2 as cloudinary} from 'cloudinary';
import * as aboutService from "./about.service.js";
import { NotFoundError, UnauthenticatedError, UnauthorizedError } from '../../lib/error-definitions.js';
import {updateAboutRequest} from "./create-about.request.js";




export const createAboutSpot = asyncHandler(async (req, res) => {

    // 1. Check admin authentication
    if (!req.admin || !req.admin.id) {
        throw new UnauthenticatedError("Authentication required.");
    }

    const admin = await Admin.findById(req.admin.id);
    if (!admin) {
        throw new UnauthorizedError("Only admins can create About Spots.");
    }

    // 2. Get uploaded photo
    const photoFile = req.file;

    if (!photoFile) {
        throw new ValidationError("An About Spot photo is required.");
    }

    // 3. Validate uploaded image
    if (!photoFile.mimetype.startsWith("image/")) {
        throw new ValidationError("Only image files are allowed.");
    }

    const MAX_PHOTO_SIZE = 5 * 1024 * 1024; // 5MB

    if (photoFile.size > MAX_PHOTO_SIZE) {
        throw new ValidationError("Photo must not exceed 5MB.");
    }

    // 4. Validate request body
    const validator = new Validator();

    const { errors, value } = validator.validate(
        createAboutRequest,
        req.body
    );

    if (errors) {
        throw new ValidationError(
            "The request failed with the following errors.",
            errors
        );
    }

    // 5. Upload photo to Cloudinary
    const photoUrl = await new Promise((resolve, reject) => {

        cloudinary.uploader
            .upload_stream(
                {
                    resource_type: "image",
                    folder: "about-spots",
                },
                (error, result) => {

                    if (error) {
                        return reject(error);
                    }

                    resolve(result.secure_url);
                }
            )
            .end(photoFile.buffer);

    });

    // 6. Geocode location string into coordinates
    let geoLocation = null;

    let geoMessage = "Geolocation found successfully.";

    try {

        const geoRes = await axios.get(
            "https://nominatim.openstreetmap.org/search",
            {
                params: {
                    q: value.location,
                    format: "json",
                    limit: 1,
                },

                headers: {
                    "User-Agent": "Spotcube/1.0 (hometrace2@gmail.com)",
                },

                timeout: 8000, // Stop waiting after 8 seconds
            }
        );

        if (geoRes.data && geoRes.data.length > 0) {

            const { lon, lat } = geoRes.data[0];

            geoLocation = {
                type: "Point",
                coordinates: [
                    parseFloat(lon),
                    parseFloat(lat),
                ],
            };

        } else {

            geoMessage =
                "Geolocation not found. About Spot created without coordinates.";

        }

    } catch (error) {

        console.error("Geocoding error:", error.message);

        geoMessage =
            "Failed to fetch geolocation. About Spot created without coordinates.";

    }

    // 7. Build About Spot payload
    const aboutPayload = {
        ...value,
        photo: photoUrl,
        geoLocation,
    };

    // 8. Save About Spot
    const aboutSpot = await aboutService.createAboutSpot(aboutPayload);

    // 9. Send response
    return res.status(201).json({
        success: true,
        message: "About Spot created successfully.",
        data: {
            aboutSpot,
            geoMessage,
        },
    });

});


export const updateAboutSpot = asyncHandler(async (req, res) => {

    // 1. Check admin authentication
    if (!req.admin || !req.admin.id) {
        throw new UnauthenticatedError("Authentication required.");
    }

    // 2. Confirm that the authenticated account is an admin
    const admin = await Admin.findById(req.admin.id);

    if (!admin) {
        throw new UnauthorizedError("Only admins can update About Spots.");
    }

    // 3. Get About Spot ID
    const { aboutId } = req.params;

    if (!aboutId || !mongoose.Types.ObjectId.isValid(aboutId)) {
        throw new ValidationError("Invalid About Spot ID.");
    }

    // 4. Find existing About Spot
    const existingAbout = await aboutService.getAboutSpot(aboutId);

    if (!existingAbout) {
        throw new NotFoundError("About Spot not found.");
    }

    // 5. Validate request body
    const validator = new Validator();

    const { errors, value } = validator.validate(
        updateAboutRequest,
        req.body
    );

    if (errors) {
        throw new ValidationError(
            "The request failed with the following errors.",
            errors
        );
    }

    // 6. Ensure at least one field or photo is provided
    const photoFile = req.file;

    const hasBodyUpdates = Object.keys(value).length > 0;

    if (!hasBodyUpdates && !photoFile) {
        throw new ValidationError(
            "Provide at least one field or a new photo to update."
        );
    }

    // 7. Validate new photo if provided
    let photoUrl = existingAbout.photo;

    if (photoFile) {

        if (!photoFile.mimetype.startsWith("image/")) {
            throw new ValidationError("Only image files are allowed.");
        }

        const MAX_PHOTO_SIZE = 5 * 1024 * 1024; // 5MB

        if (photoFile.size > MAX_PHOTO_SIZE) {
            throw new ValidationError("Photo must not exceed 5MB.");
        }

        // Upload new photo to Cloudinary
        photoUrl = await new Promise((resolve, reject) => {

            cloudinary.uploader
                .upload_stream(
                    {
                        resource_type: "image",
                        folder: "about-spots",
                    },
                    (error, result) => {

                        if (error) {
                            return reject(error);
                        }

                        resolve(result.secure_url);
                    }
                )
                .end(photoFile.buffer);

        });
    }

    // 8. Prepare update payload
    const aboutPayload = {
        ...value,
        photo: photoUrl,
    };

    // 9. Geocode again only if location is being updated
    let geoMessage = "Geolocation was not changed.";

    if (value.location) {

        try {

            const geoRes = await axios.get(
                "https://nominatim.openstreetmap.org/search",
                {
                    params: {
                        q: value.location,
                        format: "json",
                        limit: 1,
                    },

                    headers: {
                        "User-Agent": "Spotcube/1.0 (hometrace2@gmail.com)",
                    },

                    timeout: 8000,
                }
            );

            if (geoRes.data && geoRes.data.length > 0) {

                const { lon, lat } = geoRes.data[0];

                aboutPayload.geoLocation = {
                    type: "Point",
                    coordinates: [
                        parseFloat(lon),
                        parseFloat(lat),
                    ],
                };

                geoMessage = "Geolocation updated successfully.";

            } else {

                geoMessage =
                    "Geolocation not found. Previous coordinates were retained.";

            }

        } catch (error) {

            console.error("Geocoding error:", error.message);

            geoMessage =
                "Failed to fetch geolocation. Previous coordinates were retained.";

        }
    }

    // 10. Update About Spot
    const updatedAbout = await aboutService.updateAboutSpot(
        aboutId,
        aboutPayload
    );

    // 11. Send response
    return res.status(200).json({
        success: true,
        message: "About Spot updated successfully.",
        data: {
            aboutSpot: updatedAbout,
            geoMessage,
        },
    });

});


export const deleteAboutSpot = asyncHandler(async (req, res) => {

    // 1. Check admin authentication
    if (!req.admin || !req.admin.id) {
        throw new UnauthenticatedError("Authentication required.");
    }

    // 2. Confirm that the authenticated account is an admin
    const admin = await Admin.findById(req.admin.id);

    if (!admin) {
        throw new UnauthorizedError(
            "Only admins can delete About Spots."
        );
    }

    // 3. Get About Spot ID
    const { aboutId } = req.params;

    // 4. Validate About Spot ID
    if (!mongoose.Types.ObjectId.isValid(aboutId)) {
        throw new ValidationError("Invalid About Spot ID.");
    }

    // 5. Find About Spot
    const existingAbout = await aboutService.getAboutSpot(aboutId);

    if (!existingAbout) {
        throw new NotFoundError("About Spot not found.");
    }

    // 6. Extract Cloudinary public_id from photo URL
    const photoUrl = existingAbout.photo;

    const publicIdWithExtension = photoUrl
        .split("/")
        .slice(-2)
        .join("/")
        .split(".")[0];

    const publicId = publicIdWithExtension;

    // 7. Delete photo from Cloudinary
    const cloudinaryResult = await cloudinary.uploader.destroy(
        publicId,
        {
            resource_type: "image",
        }
    );

    if (
        cloudinaryResult.result !== "ok" &&
        cloudinaryResult.result !== "not found"
    ) {
        throw new Error("Failed to delete About Spot photo from Cloudinary.");
    }

    // 8. Delete About Spot from MongoDB
    await aboutService.deleteAboutSpot(aboutId);

    // 9. Send response
    return res.status(200).json({
        success: true,
        message: "About Spot and its photo deleted successfully.",
    });

});
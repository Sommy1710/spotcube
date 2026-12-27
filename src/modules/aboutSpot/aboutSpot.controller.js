import {resolveGeoLocation} from "../../lib/geocode.js";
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

    // 5. Get coordinates and a name from the pin, or coordinates from Google
    const { lat, lng, ...fields } = value;

    const { geoLocation, geoMessage, placeName } = await resolveGeoLocation({
        location: fields.location,
        lat,
        lng,
    });

    // pin name first, then typed text, then raw coordinates as a last resort
    fields.location = placeName || fields.location || `${lat}, ${lng}`;

    // 6. Upload photo to Cloudinary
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

    // 7. Build About Spot payload
    const aboutPayload = {
        ...fields,
        photo: photoUrl,
        ...(geoLocation && { geoLocation }),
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

    if (Object.keys(value).length === 0 && !photoFile) {
        throw new ValidationError(
            "Provide at least one field or a new photo to update."
        );
    }

    // 7. Validate new photo if provided
    if (photoFile) {

        if (!photoFile.mimetype.startsWith("image/")) {
            throw new ValidationError("Only image files are allowed.");
        }

        const MAX_PHOTO_SIZE = 5 * 1024 * 1024; // 5MB

        if (photoFile.size > MAX_PHOTO_SIZE) {
            throw new ValidationError("Photo must not exceed 5MB.");
        }
    }

    // 8. Prepare update payload
    const { lat, lng, ...fields } = value;
    const aboutPayload = { ...fields };

    // 9. Update coordinates only when needed
    let geoMessage = "Geolocation was not changed.";

    const hasPin = lat !== undefined;
    const needsGeocode =
        fields.location &&
        (fields.location !== existingAbout.location ||
            !existingAbout.geoLocation?.coordinates?.length);

    if (hasPin || needsGeocode) {
        const result = await resolveGeoLocation({
            location: fields.location || existingAbout.location,
            lat,
            lng,
        });

        geoMessage = result.geoMessage;

        // a pin's name replaces the text, the same as in create
        if (result.placeName) {
            aboutPayload.location = result.placeName;
        }

        if (result.geoLocation) {
            aboutPayload.geoLocation = result.geoLocation;
        } else {
            aboutPayload.$unset = { geoLocation: 1 }; // remove outdated coordinates
        }
    }

    // 10. Upload new photo to Cloudinary, after everything else has passed
    if (photoFile) {
        aboutPayload.photo = await new Promise((resolve, reject) => {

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

    // 11. Update About Spot
    const updatedAbout = await aboutService.updateAboutSpot(
        aboutId,
        aboutPayload
    );

    // 12. Send response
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
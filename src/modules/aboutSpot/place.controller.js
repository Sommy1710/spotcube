import { asyncHandler } from "../../lib/util.js";
import { UnauthenticatedError } from "../../lib/error-definitions.js";
import { getPlaceSuggestions, getPlaceDetails } from "../../lib/geocode.js";

const sendGoogleError = (res, error) => {
    console.error(
        "Google Places error:",
        error.response?.status,
        error.response?.data?.error?.message || error.message
    );
    return res.status(502).json({
        success: false,
        message: "Place search failed. Please drop a pin on the map.",
    });
};

export const placeSuggestions = asyncHandler(async (req, res) => {

    const input = String(req.query.input || "").trim();
    if (input.length < 3) return res.json({ success: true, data: [] });

    try {
        const data = await getPlaceSuggestions(input, req.query.sessionToken);
        return res.json({ success: true, data });
    } catch (error) {
        return sendGoogleError(res, error);
    }
});

export const placeDetails = asyncHandler(async (req, res) => {

    try {
        const data = await getPlaceDetails(req.params.placeId, req.query.sessionToken);
        return res.json({ success: true, data });
    } catch (error) {
        return sendGoogleError(res, error);
    }
});
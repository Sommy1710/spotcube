import {About} from "./aboutSpot.schema.js";

export const createAboutSpot = async (payload) => {
    return await About.create(payload);
};

export const getAboutSpot = async (id) => {
    return await About.findById(id);
};

export const updateAboutSpot = async (id, payload) => {
    return await About.findByIdAndUpdate(id, payload, {new: true});
};

export const deleteAboutSpot = async (id) => {
    return await About.findByIdAndDelete(id);
};
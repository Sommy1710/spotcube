import mongoose, {model, Schema} from 'mongoose';



const pointSchema = new Schema({
    type: { type: String, enum: ["Point"], required: true },
    coordinates: { type: [Number], required: true }, // [lng, lat]
}, { _id: false });

const AboutSchema = new Schema({
    photo: { type: String, default: "", required: true },
    name: { type: String, required: true },
    description: { type: String, required: true },
    location: { type: String, required: true },
    geoLocation: { type: pointSchema, default: undefined },
    likeCount: { type: Number, default: 0 },
}, { timestamps: true });

AboutSchema.index({
    name: "text",
    description: "text",
    location: "text",
});

AboutSchema.index({ geoLocation: "2dsphere" });

export const About = model("About", AboutSchema);
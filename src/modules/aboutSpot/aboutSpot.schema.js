import mongoose, {model, Schema} from 'mongoose';

const AboutSchema = new Schema ({
    photo: {type: String, default: '', required: true},
    name: {type: String, required: true},
    description: {type: String, required: true},
    location: {type: String, required: true},
    geoLocation: {
        type: {
            type: String,
            enum: ["Point"],
        },
        coordinates: {
            type: [Number],
        }
    },
    likeCount: {
        type: Number,
        default: 0,
    },

    createdAt: {type: Date, default: Date.now},
}, {timestamps: true});

AboutSchema.index({
    name: "text",
    description: "text",
    location: "text"
});

export const About = model('About', AboutSchema);
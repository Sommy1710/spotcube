import mongoose, {model, Schema} from "mongoose";

const DeliveryItemSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  price: { type: Number, required: true, min: 0 }, // in naira
});

export const DeliveryItem = model('DeliveryItem', DeliveryItemSchema);

const SpotCoverSchema = new Schema(
    {
        //the spot owner this cover belongs to (one cover per spot owner)
        spotOwner: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "SpotOwner",
            required: true,
            unique: true
        },

        //name of spot owner
        username: {
            type: String,
            required: true,
        },

        coverPhoto: {
            type: String,
            required: true,

        },
        category: {
            type: String,
            enum: [
                "Bar",
                "Cafe",
                "Resturant",
                "Lounge",
                "Store",
                "Club",
                "Park",
                "Other",
            ],
            required: true,
        },

        location: {type: String},
        geoLocation: {
            type: {
                type: String,
                enum: ["Point"],
            },
            geoPrecision: {
                type: String,
                enum: ["address", "area", "city", "state", "country"],
            },
            coordinates: {
                type: [Number],
            },
        },
        //star rating (rating system will find this later)
        ratingAverage: {
            type: Number,
            default: 0,
            min: 0,
            max: 5,
        },

        ratingCount: {
            type: Number,
            default: 0,
        },
        offersDelivery: {
            type: Boolean,
            default: false,
        },

        deliveryItems: { type: [DeliveryItemSchema], default: [] },
    },
    {
        timestamps: true,
    }
);

//browse covers by category, newest first
SpotCoverSchema.index({
    category: 1,
    createdAt: -1,
});
SpotCoverSchema.index({ geoLocation: "2dsphere" });

export const SpotCover = model('SpotCover', SpotCoverSchema);

const cartItemSchema = new Schema(
  {
    // the _id of an item inside SpotCover.deliveryItems
    itemId: { type: Schema.Types.ObjectId, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const cartSchema = new Schema(
  {
    // one cart per user
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    // a cart only holds food from one spot at a time
    spotCover: { type: Schema.Types.ObjectId, ref: "SpotCover", required: true },
    items: [cartItemSchema],
  },
  // makes save() fail if the cart changed since it was read
  { timestamps: true, optimisticConcurrency: true }
);

// no price is stored here on purpose: it is read from the spot's menu every time
export const Cart = model("Cart", cartSchema);
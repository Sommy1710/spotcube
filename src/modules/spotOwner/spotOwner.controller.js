import {asyncHandler} from '../../lib/util.js';
import * as authService from './auth.service.js';
import {Validator} from '../../lib/validator.js';
import {CreateSpotOwnerRequest, UpdateSpotOwnerRequest} from './create-spotOwner.request.js';
import { AuthSpotOwnerRequest } from './auth-spotOwner.request.js';
import { ValidationError, NotFoundError } from '../../lib/error-definitions.js';
import {Follow, SpotOwner} from './spotOwner.schema.js';
import {v2 as cloudinary} from 'cloudinary';
import {sendEmail} from '../../lib/emailService.js';
import { deleteSpotOwnerById } from './spotOwner.service.js';
import config from '../../config/app.config.js';
import { UnauthorizedError } from '../../lib/error-definitions.js';
import crypto from 'crypto';
import {User} from "../auth/user.schema.js";
import { ProfileView } from './spotOwner.schema.js';
import { createNotification } from './../notifications/notification.service.js';
import axios from "axios"; // for geocoding API calls
import {resolveGeoLocation} from "../../lib/geocode.js";






//function to generate a 4-digit OTP

function generateOTP() {
    return Math.floor(10000 + Math.random() * 90000).toString(); // 5-digit OTP
};

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

const generateReferralCode = () => {
    return crypto.randomBytes(4).toString("hex").toUpperCase();
};

const generateUniqueReferralCode = async () => {
    let code;
    let exists;

    do {
        code = generateReferralCode();
        exists = await SpotOwner.findOne({referralCode: code});
    } while (exists);

    return code;
};

export const createSpotOwnerAccount = asyncHandler(async (req, res) => {
    const validator = new Validator();
    const { value, errors } = validator.validate(CreateSpotOwnerRequest, req.body);

    if (errors) {
        throw new ValidationError(
            'The request failed with the following errors',
            errors
        );
    }

    // lat and lng are not saved as separate fields
    const { lat, lng, location, ...fields } = value;

    // check the referral code before any paid or slow work
    let referrer = null;
    let referrerModel = null;

    if (fields.referralCode) {
        const [spotOwnerReferrer, userReferrer] = await Promise.all([
            SpotOwner.findOne({ referralCode: fields.referralCode }),
            User.findOne({ referralCode: fields.referralCode }),
        ]);

        if (spotOwnerReferrer) {
            referrer = spotOwnerReferrer;
            referrerModel = 'SpotOwner';
        } else if (userReferrer) {
            referrer = userReferrer;
            referrerModel = 'User';
        } else {
            throw new ValidationError('Invalid referral code');
        }
    }

    // pin: exact coordinates plus Google's name for that spot
    // no pin: Google looks up the typed location
    const { geoLocation, geoMessage, placeName } = await resolveGeoLocation({
        location,
        lat,
        lng,
    });

    // Upload profile photo
    let profilePhotoUrl = '';

    if (req.file) {
        profilePhotoUrl = await new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                { resource_type: 'image' },
                (error, result) => {
                    if (error) return reject(new Error('Image upload failed'));
                    resolve(result.secure_url);
                }
            );
            uploadStream.end(req.file.buffer);
        });
    }

    const otpCode = generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    const referralCode = await generateUniqueReferralCode();

    const spotOwnerData = {
        ...fields,
        // pin name first, then typed text, then raw coordinates as a last resort
        location: placeName || location || `${lat}, ${lng}`,
        ...(geoLocation && { geoLocation }),
        profilePhoto: profilePhotoUrl,
        referralCode,
        referredBy: referrer
            ? {
                  id: referrer._id,
                  model: referrerModel,
              }
            : undefined,
        emailVerificationCode: otpCode,
        emailCodeExpiry: otpExpiry,
        isEmailVerified: false,
    };

    await authService.registerSpotOwner(spotOwnerData);

    if (referrer !== null) {
        await referrer.updateOne({
            $inc: { spotPoints: 1 },
        });
    }

    try {
        await sendEmail({
            to: fields.email,
            subject: 'Your verification code',
            html: `
                <p>Thank you for registering!</p>
                <p>Your verification code is: <strong>${otpCode}</strong></p>
                <p>This code expires in 10 minutes.</p>
            `,
        });
        console.log('OTP email sent successfully.');
    } catch (err) {
        console.warn('Failed to send OTP email', err.message);
    }

    return res.status(201).json({
        message: 'Spot Owner registered successfully. OTP sent to email.',
        data: {
            email: fields.email,
            expiresAt: otpExpiry,
            location: spotOwnerData.location,
            geoLocation: geoLocation || null,
            geoMessage,
        },
    });
});


export const verifyEmailOTP = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ message: 'Email and OTP are required.' });
  }

  const spotOwner = await SpotOwner.findOne({ email });
  if (!spotOwner) {
    return res.status(404).json({ message: 'Spot Owner not found.' });
  }

  if (spotOwner.isEmailVerified) {
    return res.status(400).json({ message: 'Email is already verified.' });
  }

  const now = new Date();
  if (spotOwner.emailVerificationCode !== otp || now > spotOwner.emailCodeExpiry) {
    return res.status(400).json({ message: 'Invalid or expired OTP.' });
  }

  spotOwner.isEmailVerified = true;
  spotOwner.emailVerificationCode = null;
  spotOwner.emailCodeExpiry = null;

  await spotOwner.save();

  return res.status(200).json({ message: 'Email verified successfully.' });
});

/*export const authenticateSpotOwner = asyncHandler(async (req, res) => {
  const validator = new Validator();

  const { value, errors } = validator.validate(
    AuthSpotOwnerRequest,
    req.body
  );

  if (errors) {
    throw new ValidationError(
      "the request failed with the following errors",
      errors
    );
  }

  const spotOwner = await SpotOwner.findOne({
    email: value.email
  });

  if (!spotOwner) {
    return res.status(404).json({
      message: "Spot Owner not found"
    });
  }

  // Check if banned
  if (spotOwner.isBanned) {
    return res.status(403).json({
      success: false,
      message: "Your account has been banned.",
      data: {
        bannedAt: spotOwner.bannedAt,
        reason: spotOwner.banReason
      }
    });
  }

  // Check email verification
  if (!spotOwner.isEmailVerified) {
    const otpCode = generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    spotOwner.emailVerificationCode = otpCode;
    spotOwner.emailCodeExpiry = otpExpiry;

    await spotOwner.save();

    try {
      await sendEmail({
        to: spotOwner.email,
        subject: "Verify your email",
        html: `
          <p>Your email is not verified.</p>
          <p>Your new verification code is:
            <strong>${otpCode}</strong>
          </p>
          <p>This code expires in 10 minutes.</p>
        `
      });

      console.log("verification OTP resent");
    } catch (err) {
      console.warn(
        "Failed to send verification email",
        err.message
      );
    }

    return res.status(403).json({
      message:
        "Email not verified. A new verification code has been sent to your email.",
      data: {
        email: spotOwner.email,
        expiresAt: otpExpiry
      }
    });
  }

  const token = await authService.authenticateSpotOwner(value);

  // Store JWT in cookie
  res.cookie("authentication", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite:
      process.env.NODE_ENV === "production"
        ? "none"
        : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  return res.status(200).json({
    success: true,
    message: "Spot Owner successfully logged in",
    data: {
      token
    }
  });
});*/
// delete the above when pushing 
// 
export const authenticateSpotOwner = asyncHandler(async (req, res) => {
  const validator = new Validator();

  const { value, errors } = validator.validate(
    AuthSpotOwnerRequest,
    req.body
  );

  if (errors) {
    throw new ValidationError(
      "the request failed with the following errors",
      errors
    );
  }

  const spotOwner = await SpotOwner.findOne({
    email: value.email
  });

  if (!spotOwner) {
    return res.status(404).json({
      message: "Spot Owner not found"
    });
  }

  // Check if banned
  if (spotOwner.isBanned) {
    return res.status(403).json({
      success: false,
      message: "Your account has been banned.",
      data: {
        bannedAt: spotOwner.bannedAt,
        reason: spotOwner.banReason
      }
    });
  }

  // Check email verification
  if (!spotOwner.isEmailVerified) {
    const otpCode = generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    spotOwner.emailVerificationCode = otpCode;
    spotOwner.emailCodeExpiry = otpExpiry;

    await spotOwner.save();

    try {
      await sendEmail({
        to: spotOwner.email,
        subject: "Verify your email",
        html: `
          <p>Your email is not verified.</p>
          <p>Your new verification code is:
            <strong>${otpCode}</strong>
          </p>
          <p>This code expires in 10 minutes.</p>
        `
      });

      console.log("verification OTP resent");
    } catch (err) {
      console.warn(
        "Failed to send verification email",
        err.message
      );
    }

    return res.status(403).json({
      message: "Email not verified. A new OTP has been sent to your email.",
      data: {
        email: spotOwner.email,
        expiresAt: otpExpiry
      }
    });
  }

  const token = await authService.authenticateSpotOwner(value);

  return res.status(200).json({
    success: true,
    message: "Spot Owner successfully logged in",
    data: {
      token
    }
  });
});

export const getAuthenticatedSpotOwner = asyncHandler(async(req, res) =>
{
    const spotOwner = req.spotOwner;
    return res.status(200).json({
        success: true,
        message: "Spot Owner found successfully",
        data: {
            spotOwner
        },
    });
});

export const deleteSpotOwnerAccount = asyncHandler(async (req, res) => {
  const { spotOwnerId } = req.params;
  const requester = req.spotOwner;

  // Allow if requester is admin or super admin
  const isAdmin = ['admin'].includes(requester.role);

  //  Allow if requester is deleting their own account
  const isSelf = requester.id.toString() === spotOwnerId;

  if (!isAdmin && !isSelf) {
    throw new UnauthorizedError("You are not authorized to delete this account");
  }

  const deleted = await deleteSpotOwnerById(spotOwnerId);

  res.status(200).json({
    success: true,
    message: "Spot Owner account deleted successfully"
  });
});

export const logoutSpotOwner = asyncHandler(async (req, res) => {
  res.clearCookie('authentication', {
    httpOnly: true,
    secure: config.environment === 'production',
    sameSite: 'Strict'
  });

  return res.status(200).json({ success: true, message: 'Spot Owner successfully logged out' });
});

export const deleteSpotOwnerProfilePhoto = asyncHandler(async (req, res) => {
  const requester = req.spotOwner;

  // Ensure the requester is authenticated
  if (!requester) {
    throw new UnauthorizedError("You must be logged in to delete your profile photo.");
  }

  const spotOwner = await SpotOwner.findById(requester.id);
  if (!spotOwner) {
    return res.status(404).json({ message: "Spot Owner not found." });
  }

  // Check if profile photo exists
  if (!spotOwner.profilePhoto) {
    return res.status(400).json({ message: "No profile photo to delete." });
  }

  // Extract public_id from the Cloudinary URL
  const publicIdMatch = spotOwner.profilePhoto.match(/\/([^/]+)\.[a-z]+$/);
  if (!publicIdMatch) {
    return res.status(400).json({ message: "Invalid profile photo URL." });
  }

  const publicId = publicIdMatch[1];

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    spotOwner.profilePhoto = null;
    await spotOwner.save();

    return res.status(200).json({
      success: true,
      message: "Profile photo deleted successfully."
    });
  } catch (error) {
    console.error("Failed to delete profile photo:", error.message);
    return res.status(500).json({ message: "Failed to delete profile photo." });
  }
});


export const updateSpotOwnerAccount = asyncHandler(async (req, res) => {
  const { spotOwnerId } = req.params;
  const requester = req.spotOwner;

  const isSelf = requester.id.toString() === spotOwnerId;

  if (!isSelf) {
    throw new UnauthorizedError("You are not authorized to update this account");
  }

  const validator = new Validator();
  const { value, errors } = validator.validate(UpdateSpotOwnerRequest, req.body);

  if (errors) {
    throw new ValidationError('The request failed with the following errors', errors);
  }

  // at least one field or a new photo
  if (Object.keys(value).length === 0 && !req.file) {
    throw new ValidationError("Provide at least one field or a new photo to update.");
  }

  const spotOwner = await SpotOwner.findById(spotOwnerId);
  if (!spotOwner) {
    throw new NotFoundError("SpotOwner not found.");
  }

  // lat and lng are not saved as separate fields
  const { lat, lng, location, ...fields } = value;

  // Update simple fields
  Object.assign(spotOwner, fields);

  // Update location and coordinates only when needed
  let geoMessage = "Geolocation was not changed.";

  const hasPin = lat !== undefined;
  const locationChanged = location !== undefined && location !== spotOwner.location;
  const missingCoordinates = !spotOwner.geoLocation?.coordinates?.length;

  if (location !== undefined) {
    spotOwner.location = location;
  }

  if (hasPin || locationChanged || (location !== undefined && missingCoordinates)) {
    const result = await resolveGeoLocation({
      location: spotOwner.location,
      lat,
      lng,
    });

    geoMessage = result.geoMessage;

    // a pin's name replaces the text, the same as in create
    if (result.placeName) {
      spotOwner.location = result.placeName;
    }

    // old coordinates no longer match, so replace or remove them
    spotOwner.geoLocation = result.geoLocation || undefined;
    spotOwner.geoPrecision = undefined;
    spotOwner.city = undefined;
  }

  // Handle profile photo update: upload the new one first, then delete the old one
  if (req.file) {
    const oldPhoto = spotOwner.profilePhoto;

    const profilePhotoUrl = await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: 'image' },
        (error, result) => {
          if (error) return reject(new Error('Image upload failed'));
          resolve(result.secure_url);
        }
      );
      uploadStream.end(req.file.buffer);
    });

    spotOwner.profilePhoto = profilePhotoUrl;

    if (oldPhoto) {
      const publicIdMatch = oldPhoto.match(/\/([^/]+)\.[a-z]+$/);
      if (publicIdMatch) {
        try {
          await cloudinary.uploader.destroy(publicIdMatch[1], { resource_type: 'image' });
        } catch (err) {
          console.warn('Failed to delete old profile photo', err.message);
        }
      }
    }
  }

  await spotOwner.save();

  return res.status(200).json({
    success: true,
    message: "SpotOwner updated successfully",
    data: {
      spotOwner,
      geoMessage,
    },
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Email is required.' });
  }

  const spotOwner = await SpotOwner.findOne({ email });
  if (!spotOwner) {
    return res.status(404).json({ message: 'SpotOwner not found.' });
  }

  const otpCode = generateOTP();
  const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  spotOwner.passwordResetCode = otpCode;
  spotOwner.passwordResetExpiry = otpExpiry;
  await spotOwner.save();

  try {
    await sendEmail({
      to: spotOwner.email,
      subject: 'Password Reset Code',
      html: `
        <p>You requested to reset your password.</p>
        <p>Your password reset code is: <strong>${otpCode}</strong></p>
        <p>This code will expire in 10 minutes.</p>
        <p>If you didn't initiate this, please ignore.</p>
      `
    });
    console.log('Password reset OTP sent.');
  } catch (err) {
    console.warn('Failed to send password reset email', err.message);
  }

  return res.status(200).json({
    message: 'Password reset code sent to email.',
    data: {
      email: spotOwner.email,
      expiresAt: otpExpiry
    }
  });
});


export const resetPassword = asyncHandler(async (req, res) => {
  const { email, otp, newPassword } = req.body;

  if (!email || !otp || !newPassword) {
    return res.status(400).json({ message: 'Email, OTP, and new password are required.' });
  }

  const spotOwner = await SpotOwner.findOne({ email });
  if (!spotOwner) {
    return res.status(404).json({ message: 'SpotOwner not found.' });
  }

  const now = new Date();
  if (
    spotOwner.passwordResetCode !== otp ||
    !spotOwner.passwordResetExpiry ||
    now > spotOwner.passwordResetExpiry
  ) {
    return res.status(400).json({ message: 'Invalid or expired OTP.' });
  }

  spotOwner.password = newPassword;
  spotOwner.passwordResetCode = null;
  spotOwner.passwordResetExpiry = null;

  await spotOwner.save();

  return res.status(200).json({ message: 'Password reset successfully.' });
});

export const toggleFollow = asyncHandler(async (req, res) => {
    const { id } = req.params;

    // Ensure authenticated
    if (!req.user && !req.spotOwner) {
        throw new UnauthenticatedError("Authentication required");
    }

    // Determine who is performing the follow
    let followerId;
    let followerModel;

    if (req.user?.role === "spotOwner") {
        followerId = req.user.id;
        followerModel = "SpotOwner";
    } else if (req.user) {
        followerId = req.user.id;
        followerModel = "User";
    } else {
        followerId = req.spotOwner.id;
        followerModel = "SpotOwner";
    }

    // Find account being followed
    let followingAccount =
        await User.findById(id).select("_id followersCount followingCount");

    let followingModel = "User";

    if (!followingAccount) {
        followingAccount =
            await SpotOwner.findById(id).select("_id followersCount followingCount");

        followingModel = "SpotOwner";
    }

    if (!followingAccount) {
        throw new NotFoundError("Account not found");
    }

    // Prevent self-follow
    if (
        followerId.toString() === followingAccount._id.toString() &&
        followerModel === followingModel
    ) {
        throw new ValidationError("You cannot follow yourself.");
    }

    // Check existing relationship
    const existingFollow = await Follow.findOne({
        follower: followerId,
        followerModel,
        following: followingAccount._id,
        followingModel,
    });

    // ======================
    // UNFOLLOW
    // ======================
    if (existingFollow) {
        await Follow.deleteOne({ _id: existingFollow._id });

        await Promise.all([
            followingModel === "User"
                ? User.findByIdAndUpdate(
                      followingAccount._id,
                      { $inc: { followersCount: -1 } }
                  )
                : SpotOwner.findByIdAndUpdate(
                      followingAccount._id,
                      { $inc: { followersCount: -1 } }
                  ),

            followerModel === "User"
                ? User.findByIdAndUpdate(
                      followerId,
                      { $inc: { followingCount: -1 } }
                  )
                : SpotOwner.findByIdAndUpdate(
                      followerId,
                      { $inc: { followingCount: -1 } }
                  ),
        ]);

        return res.status(200).json({
            success: true,
            message: "Account unfollowed successfully.",
            following: false,
        });
    }

    // ======================
    // FOLLOW
    // ======================
    await Follow.create({
        follower: followerId,
        followerModel,
        following: followingAccount._id,
        followingModel,
    });

    await Promise.all([
        followingModel === "User"
            ? User.findByIdAndUpdate(
                  followingAccount._id,
                  { $inc: { followersCount: 1 } }
              )
            : SpotOwner.findByIdAndUpdate(
                  followingAccount._id,
                  { $inc: { followersCount: 1 } }
              ),

        followerModel === "User"
            ? User.findByIdAndUpdate(
                  followerId,
                  { $inc: { followingCount: 1 } }
              )
            : SpotOwner.findByIdAndUpdate(
                  followerId,
                  { $inc: { followingCount: 1 } }
              ),
    ]);

    //create notification
    //get follower information for the notification message 
    let followerAccount;

    if(followerModel === "User") {
      followerAccount = await User.findById(
        followerId
      ).select("username");
    } else {
      followerAccount = await SpotOwner.findById(
        followerId
      ).select("username");
    } 

    const followerName = followerAccount?.username;
    await createNotification({
      //person receiving notification
      recipient: followingAccount._id,

      recipientModel: followingModel,

      // person who followed
      sender: followerId,

      senderModel: followerModel,

      type: "NEW_FOLLOWER",

      // the entity that caused the notification
      entityId: followerId,

      entityModel: followerModel,

      message: `${followerName || "Someone"} started following you.`
    });

    return res.status(200).json({
        success: true,
        message: "Account followed successfully.",
        following: true,
    });
});


export const fetchProfile = asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Determine who is making the request
  const viewerId = req.user?.id || req.spotOwner?.id || null;
  const viewerModel = req.user ? "User" : req.spotOwner ? "SpotOwner" : null;

  let profile = null;
  let accountModel = null;

  // Try User first
  profile = await User.findById(id).select(
    "firstname lastname username followersCount followingCount bio state location geoLocation profilePhoto role"
  );

  if (profile) {
    accountModel = "User";
  } else {
    // Otherwise check SpotOwner
    profile = await SpotOwner.findById(id).select(
      "username email followersCount followingCount bio state location geoLocation profilePhoto role"
    );

    if (profile) {
      accountModel = "SpotOwner";
    }
  }

  if (!profile) {
    throw new NotFoundError("Profile not found");
  }

  // Only the owner can see their own email
  const isOwner =
    viewerId &&
    profile._id.toString() === viewerId.toString() &&
    viewerModel === accountModel;

  if (accountModel === "SpotOwner" && !isOwner) {
    profile = profile.toObject();
    delete profile.email;
  }

  // Check follow status
  let isFollowing = false;

  if (viewerId && !isOwner) {
    const follow = await Follow.findOne({
      follower: viewerId,
      followerModel: viewerModel,
      following: profile._id,
      followingModel: accountModel,
    });

    isFollowing = !!follow;
  }

  return res.status(200).json({
    success: true,
    message: "Profile retrieved successfully",
    data: {
      accountType: accountModel,
      isOwner,
      isFollowing,
      profile,
    },
  });
});
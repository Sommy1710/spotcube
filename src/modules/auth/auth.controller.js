import {asyncHandler} from '../../lib/util.js';
import argon from 'argon2';
import * as authService from './auth.service.js';
import {Validator} from '../../lib/validator.js';
import {CreateUserRequest, UpdateUserRequest, ChangeUserPasswordRequest, updateLocationRequest} from './create-user.request.js';
import { AuthUserRequest, } from './auth-user.request.js';
import { ValidationError } from '../../lib/error-definitions.js';
import {User} from './user.schema.js';
import {SpotOwner} from '../spotOwner/spotOwner.schema.js';
import {v2 as cloudinary} from 'cloudinary';
import {sendEmail} from '../../lib/emailService.js';
import { deleteUserById } from './user.service.js';
import config from '../../config/app.config.js';
import { UnauthorizedError, NotFoundError, UnauthenticatedError } from '../../lib/error-definitions.js';
import {updateUserLocationRequest} from "./user-location.request.js";
import {resolveGeoLocation} from "../../lib/geocode.js";
import crypto from 'crypto';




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
    exists = await User.findOne({referralCode: code});
  } while (exists);

  return code;
};

export const createUserAccount = asyncHandler(async (req, res) => {
    const validator = new Validator();
    const { value, errors } = validator.validate(CreateUserRequest, req.body);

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

    const userData = {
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

    await authService.registerUser(userData);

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
        message: 'User registered successfully. OTP sent to email.',
        data: {
            email: fields.email,
            expiresAt: otpExpiry,
            location: userData.location,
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

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }

  if (user.isEmailVerified) {
    return res.status(400).json({ message: 'Email is already verified.' });
  }

  const now = new Date();
  if (user.emailVerificationCode !== otp || now > user.emailCodeExpiry) {
    return res.status(400).json({ message: 'Invalid or expired OTP.' });
  }

  user.isEmailVerified = true;
  user.emailVerificationCode = null;
  user.emailCodeExpiry = null;

  await user.save();

  return res.status(200).json({ message: 'Email verified successfully.' });
});

/*export const authenticateUser = asyncHandler(async (req, res) => {
  const validator = new Validator();

  const { value, errors } = validator.validate(
    AuthUserRequest,
    req.body
  );

  if (errors) {
    throw new ValidationError(
      "the request failed with the following errors",
      errors
    );
  }

  const user = await User.findOne({ email: value.email });

  if (!user) {
    return res.status(404).json({
      message: "User not found"
    });
  }

  if (!user.isEmailVerified) {
    const otpCode = generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    user.emailVerificationCode = otpCode;
    user.emailCodeExpiry = otpExpiry;

    await user.save();

    try {
      await sendEmail({
        to: user.email,
        subject: "Verify your email",
        html: `
          <p>Your email is not verified.</p>
          <p>Your new verification code is:
          <strong>${otpCode}</strong></p>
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
        email: user.email,
        expiresAt: otpExpiry
      }
    });
  }

  const token = await authService.authenticateUser(value, req);

  // Store JWT in cookie
  res.cookie("authentication", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production"
      ? "none"
      : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  return res.status(200).json({
    success: true,
    message: "user successfully logged in",
    data: {
      token
    }
  });
});*/
//delete the bove controller when pushing 
export const authenticateUser = asyncHandler(async(req, res) => {
  const validator = new Validator();
  const {value, errors} = validator.validate(AuthUserRequest, req.body);
  if (errors) throw new ValidationError('the request failed with the following errors', errors);

  const user = await User.findOne({email: value.email});
  if (!user) {
    return res.status(404).json({message: 'User not found'});
  }
  if (!user.isEmailVerified) {
    //generate new OTP
    const otpCode = generateOTP();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); //10 minutes

    user.emailVerificationCode = otpCode;
    user.emailCodeExpiry = otpExpiry;
    await user.save();

    try {
      await sendEmail({
        to: user.email,
        subject: 'Verify your email',
        html: `
            <p>Your email is not verified.</p>
            <p>Your new verification code is: <strong>${otpCode}</strong></p>
            <p>This code expires in 10 minutes. </p>`
      });
      console.log('verification OTP resent');

    } catch (err) {
      console.warn('Failed to send verification email', err.message);
    }
    return res.status(403).json({
      message: 'Email not verified. A new OTP has been sent to your email.',
      data: {
        email: user.email,
        expiresAt: otpExpiry
      }
    });
  }
  const token = await authService.authenticateUser(value, req);
  return res.status(200).json({success: true, message: "user successfully logged in", data: {token}});

});

export const getAuthenticatedUser = asyncHandler(async(req, res) =>
{
    const user = req.user;
    return res.status(200).json({
        success: true,
        message: "user found successfully",
        data: {
            user
        },
    });
});

export const updateMyLocation = asyncHandler(async (req, res) => {
  const accountId = req.user?.id || req.spotOwner?.id;

  if (!accountId) {
    throw new UnauthenticatedError("Authentication required.");
  }

  // a spot owner can arrive in req.spotOwner, or in req.user with the spotOwner role
  const isUser = Boolean(req.user?.id) && req.user.role !== "spotOwner";
  const AccountModel = isUser ? User : SpotOwner;

  const validator = new Validator();

  const { errors, value } = validator.validate(
    updateUserLocationRequest,
    req.body
  );

  if (errors) {
    throw new ValidationError(
      "The request failed with the following errors.",
      errors
    );
  }

  const { lat, lng, accuracy } = value;

  // coordinates come from the phone; google only supplies the place name
  const { geoLocation, placeName, geoMessage } = await resolveGeoLocation({ lat, lng });

  const account = await AccountModel.findByIdAndUpdate(
    accountId,
    {
      $set: {
        currentLocation: geoLocation,
        currentLocationName: placeName || `${lat}, ${lng}`,
        locationAccuracy: accuracy,
        locationUpdatedAt: new Date(),
      },
    },
    { new: true }
  ).select("currentLocation currentLocationName locationAccuracy locationUpdatedAt");

  if (!account) {
    throw new NotFoundError("Account not found.");
  }

  return res.status(200).json({
    success: true,
    message: "Location updated successfully.",
    data: {
      location: account,
      placeName,
      geoMessage,
    },
  });
});


export const deleteUserAccount = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const requester = req.user;

  // Allow if requester is admin or super admin
  const isAdmin = ['admin'].includes(requester.role);

  //  Allow if requester is deleting their own account
  const isSelf = requester.id === userId;

  if (!isAdmin && !isSelf) {
    throw new UnauthorizedError("You are not authorized to delete this account");
  }

  const deleted = await deleteUserById(userId);

  res.status(200).json({
    success: true,
    message: "User account deleted successfully"
  });
});




export const logoutUser = asyncHandler(async (req, res) => {
  res.clearCookie('authentication', {
    httpOnly: true,
    secure: config.environment === 'production',
    sameSite: 'Strict'
  });

  return res.status(200).json({ success: true, message: 'User successfully logged out' });
});

export const deleteprofilePhoto = asyncHandler(async (req, res) => {
  const requester = req.user;

  // Ensure the requester is authenticated
  if (!requester) {
    throw new UnauthorizedError("You must be logged in to delete your profile photo.");
  }

  const user = await User.findById(requester.id);
  if (!user) {
    return res.status(404).json({ message: "user not found." });
  }

  // Check if profile photo exists
  if (!user.profilePhoto) {
    return res.status(400).json({ message: "No profile photo to delete." });
  }

  // Extract public_id from the Cloudinary URL
  const publicIdMatch = user.profilePhoto.match(/\/([^/]+)\.[a-z]+$/);
  if (!publicIdMatch) {
    return res.status(400).json({ message: "Invalid profile photo URL." });
  }

  const publicId = publicIdMatch[1];

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    user.profilePhoto = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile photo deleted successfully."
    });
  } catch (error) {
    console.error("Failed to delete profile photo:", error.message);
    return res.status(500).json({ message: "Failed to delete profile photo." });
  }
});


export const updateUserAccount = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const requester = req.user;

  const isAdmin = ['admin'].includes(requester.role);
  const isSelf = requester.id.toString() === userId;

  if (!isAdmin && !isSelf) {
    throw new UnauthorizedError("You are not authorized to update this account");
  }

  const validator = new Validator();
  const { value, errors } = validator.validate(UpdateUserRequest, req.body);

  if (errors) {
    throw new ValidationError('The request failed with the following errors', errors);
  }

  // at least one field or a new photo
  if (Object.keys(value).length === 0 && !req.file) {
    throw new ValidationError("Provide at least one field or a new photo to update.");
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new NotFoundError("User not found.");
  }

  // lat and lng are not saved as separate fields
  const { lat, lng, location, ...fields } = value;

  // usernames must stay unique
  if (fields.username && fields.username !== user.username) {
    const taken = await User.exists({ username: fields.username, _id: { $ne: user._id } });
    if (taken) {
      throw new ValidationError("That username is already taken.");
    }
  }

  // Update simple fields
  Object.assign(user, fields);

  // Update location and coordinates only when needed
  let geoMessage = "Geolocation was not changed.";

  const hasPin = lat !== undefined;
  const locationChanged = location !== undefined && location !== user.location;
  const missingCoordinates = !user.geoLocation?.coordinates?.length;

  if (location !== undefined) {
    user.location = location;
  }

  if (hasPin || locationChanged || (location !== undefined && missingCoordinates)) {
    const result = await resolveGeoLocation({
      location: user.location,
      lat,
      lng,
    });

    geoMessage = result.geoMessage;

    // a pin's name replaces the text, the same as in create
    if (result.placeName) {
      user.location = result.placeName;
    }

    // old coordinates no longer match, so replace or remove them
    user.geoLocation = result.geoLocation || undefined;
  }

  // Handle profile photo update: upload the new one first, then delete the old one
  if (req.file) {
    const oldPhoto = user.profilePhoto;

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

    user.profilePhoto = profilePhotoUrl;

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

  await user.save();

  // never send secrets back to the app
  const safeUser = user.toObject();
  delete safeUser.password;
  delete safeUser.emailVerificationCode;
  delete safeUser.emailCodeExpiry;
  delete safeUser.passwordResetCode;
  delete safeUser.passwordResetExpiry;

  return res.status(200).json({
    success: true,
    message: "User updated successfully",
    data: {
      user: safeUser,
      geoMessage,
    },
  });
});


export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ message: 'Email is required.' });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }

  const otpCode = generateOTP();
  const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  user.passwordResetCode = otpCode;
  user.passwordResetExpiry = otpExpiry;
  await user.save();

  try {
    await sendEmail({
      to: user.email,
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
      email: user.email,
      expiresAt: otpExpiry
    }
  });
});


export const resetPassword = asyncHandler(async (req, res) => {
  const { email, otp, newPassword } = req.body;

  if (!email || !otp || !newPassword) {
    return res.status(400).json({ message: 'Email, OTP, and new password are required.' });
  }

  const user = await User.findOne({ email });
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }

  const now = new Date();
  if (
    user.passwordResetCode !== otp ||
    !user.passwordResetExpiry ||
    now > user.passwordResetExpiry
  ) {
    return res.status(400).json({ message: 'Invalid or expired OTP.' });
  }

  user.password = newPassword;
  user.passwordResetCode = null;
  user.passwordResetExpiry = null;

  await user.save();

  return res.status(200).json({ message: 'Password reset successfully.' });
});

export const becomeSpotCreator = asyncHandler(async (req, res) =>{
  //make sure user is logged in
  if (!req.user || !req.user.id) {
    throw new UnauthenticatedError(
      "you must be logged in to become a spot creator"
    );
  }

  //find logged in user account
  const user = await User.findById(req.user.id);
  if(!user) {
    throw new NotFoundError("user account not found");
  }
  // check if the account is banned 
  if (user.isBanned) {
    throw new UnauthorizedError(
      "banned users cannot become spot creatoes"
    );
  }
  //check if user is already a spot creator
  if (user.isSpotCreator) {
    return res.status(400).json({
      success: false,
      message: "You are already a spot creator"
    });
  }
  //convert the account to spot creator
  user.isSpotCreator = true;
  await user.save();

  return res.status(200).json({
    success: true,
    message: "your account is now a Spot Creator",
    data: {
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        isSpotCreator: user.isSpotCreator
      }
    }
  });
});
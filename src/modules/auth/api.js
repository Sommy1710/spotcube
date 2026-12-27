import {Router} from 'express';
import {createUserAccount, verifyEmailOTP, authenticateUser, updateMyLocation, deleteUserAccount, becomeSpotCreator, getAuthenticatedUser, deleteprofilePhoto, logoutUser, updateUserAccount, forgotPassword, resetPassword} from './auth.controller.js';
import upload from '../../lib/upload.js';
import authMiddleware from '../../app/middleware/auth.middleware.js';
import dualAuthMiddleware from '../../app/middleware/dual-auth.middleware.js';
import { userlimiter } from './userlimiter.js';
const router = Router();

router.post('/register', upload.single('profilePhoto'), createUserAccount);
router.post('/verify', verifyEmailOTP);
router.post('/login', userlimiter, authenticateUser);
router.get('/user', authMiddleware, getAuthenticatedUser);
router.delete('/delete/:userId', authMiddleware, deleteUserAccount);
router.delete('/delete-profile-photo', authMiddleware, deleteprofilePhoto);
router.put('/users/:userId', authMiddleware, upload.single('profilePhoto'), updateUserAccount);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post("/logout", logoutUser);
router.patch("/location", dualAuthMiddleware, updateMyLocation);
router.post("/become-spot-creator", authMiddleware, becomeSpotCreator);


export const authRouter = router;

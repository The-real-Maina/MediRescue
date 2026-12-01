const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const authPasswordController = require('../controllers/authPasswordController');
const flexibleAuthController = require('../controllers/flexibleAuthController');
const { authenticate } = require('../middleware/auth');

// Patient registration — OTP verification required
router.post('/register/request-otp', authController.requestRegistrationOtp);
router.post('/register/verify-otp', authController.verifyRegistrationOtp);

// Flexible login — password verification followed by a one-time code.
router.post('/login', flexibleAuthController.login);
router.post('/verify-otp', flexibleAuthController.verifyOtp);
router.post('/google', flexibleAuthController.googleLogin);

// Patient email/phone registration with contact verification.
router.post(
  '/register/patient/request-otp',
  flexibleAuthController.requestPatientRegistrationOtp,
);
router.post(
  '/register/patient/verify-otp',
  flexibleAuthController.verifyPatientRegistrationOtp,
);

// Patient forgot password — request recovery OTP
router.post(
  '/forgot-password/request-otp',
  authPasswordController.requestPasswordResetOtp
);

// Patient forgot password — verify OTP and reset password
router.post(
  '/forgot-password/reset',
  authPasswordController.resetPatientPassword
);

// Change own password — authenticated users
router.post('/change-password', authenticate, authPasswordController.changePassword);

// Update own profile — authenticated users
router.put('/profile', authenticate, authController.updateProfile);

// Toggle 2FA — authenticated users
router.put('/toggle-2fa', authenticate, authController.toggle2FA);

module.exports = router;
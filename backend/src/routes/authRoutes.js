const { Router } = require('express');
const controller = require('../controllers/authController');
const { requireAuth } = require('../middlewares/auth');
const { uploadAvatarFile } = require('../middlewares/avatarUpload');

const router = Router();
router.post('/register', controller.register);
router.post('/login', controller.login);
router.post('/forgot-password', controller.requestPasswordReset);
router.post('/reset-password', controller.resetPassword);
router.get('/me', requireAuth, controller.me);
router.patch('/me', requireAuth, controller.updateProfile);
router.post('/me/avatar', requireAuth, uploadAvatarFile, controller.uploadAvatar);
// Idempotent and usable after expiry: ending browser state needs no valid JWT.
router.post('/logout', controller.logout);

module.exports = router;

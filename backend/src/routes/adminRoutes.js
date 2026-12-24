const { Router } = require('express');
const controller = require('../controllers/adminController');
const moderationController = require('../controllers/adminListingModerationController');
const { requireAuth, requireAdmin } = require('../middlewares/auth');
const landlordRequests = require('../controllers/landlordRequestController');

const router = Router();
router.get('/users', requireAuth, requireAdmin, controller.listUsers);
router.get('/users/lookup', requireAuth, requireAdmin, controller.lookup);
router.get('/listings', requireAuth, requireAdmin, moderationController.list);
router.get('/listings/:id', requireAuth, requireAdmin, moderationController.detail);
router.post('/listings/:id/approve', requireAuth, requireAdmin, moderationController.approve);
router.post('/listings/:id/reject', requireAuth, requireAdmin, moderationController.reject);
router.post('/listings/:id/nearby-sync', requireAuth, requireAdmin, moderationController.resyncNearby);
router.get('/landlord-requests', requireAuth, requireAdmin, landlordRequests.list);
router.get('/landlord-requests/:id', requireAuth, requireAdmin, landlordRequests.detail);
router.get('/landlord-requests/:id/documents/:side', requireAuth, requireAdmin, landlordRequests.document);
router.patch('/landlord-requests/:id', requireAuth, requireAdmin, landlordRequests.review);
router.patch('/users/:id/role', requireAuth, requireAdmin, controller.updateRole);
router.patch('/users/:id/status', requireAuth, requireAdmin, controller.updateStatus);

module.exports = router;

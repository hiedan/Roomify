const { Router } = require('express');
const { requireAuth } = require('../middlewares/auth');
const controller = require('../controllers/favoriteController');

const router = Router();

// All favorite operations require an authenticated active user (req.user.id).
router.use(requireAuth);

router.get('/', controller.list);
router.post('/:listingId', controller.add);
router.delete('/:listingId', controller.remove);

module.exports = router;

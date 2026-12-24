const { Router } = require('express');
const controller = require('../controllers/aiController');

const router = Router();

// Public endpoint: accessible to both Guests and authenticated users.
router.post('/chat', controller.chat);

module.exports = router;

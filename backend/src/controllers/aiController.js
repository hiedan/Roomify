const aiAssistant = require('../services/aiAssistantService');
const { sendSuccess } = require('../utils/response');

async function chat(req, res, next) {
  try {
    return sendSuccess(res, await aiAssistant.handleChat(req.body));
  } catch (err) {
    return next(err);
  }
}

module.exports = { chat };

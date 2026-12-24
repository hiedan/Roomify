const moderation = require('../services/adminListingModerationService');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    return sendSuccess(res, await moderation.listListings(req.query));
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    return sendSuccess(res, await moderation.getListing(req.params.id));
  } catch (err) {
    return next(err);
  }
}

async function approve(req, res, next) {
  try {
    return sendSuccess(res, await moderation.approveListing(req.user.id, req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
}

async function reject(req, res, next) {
  try {
    return sendSuccess(res, await moderation.rejectListing(req.user.id, req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
}

async function resyncNearby(req, res, next) {
  try {
    return sendSuccess(res, await moderation.resyncNearbyPlaces(req.user.id, req.params.id));
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, approve, reject, resyncNearby };

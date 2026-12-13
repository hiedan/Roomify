const favorites = require('../services/favoriteService');
const { sendSuccess } = require('../utils/response');

async function list(req, res, next) {
  try {
    return sendSuccess(res, await favorites.listUserFavorites(req.user.id));
  } catch (err) {
    return next(err);
  }
}

async function add(req, res, next) {
  try {
    const result = await favorites.addFavorite(req.user.id, req.params.listingId, req.body);
    return sendSuccess(res, result.data, result.created ? 201 : 200);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await favorites.removeFavorite(req.user.id, req.params.listingId, req.body);
    return sendSuccess(res, result, 200);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  add,
  remove,
};

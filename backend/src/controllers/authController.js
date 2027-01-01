const accounts = require('../services/authAccountService');
const profiles = require('../services/authProfileService');
const passwordResets = require('../services/passwordResetService');
const { sendSuccess } = require('../utils/response');

async function register(req, res, next) {
  try {
    const session = await accounts.registerAccount(req.body);
    return sendSuccess(res, session, 201);
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const session = await accounts.authenticateAccount(req.body);
    return sendSuccess(res, session);
  } catch (err) {
    return next(err);
  }
}

function me(req, res) {
  return sendSuccess(res, req.user);
}

async function updateProfile(req, res, next) {
  try {
    const user = await profiles.updateProfile(req.user.id, req.body);
    return sendSuccess(res, user);
  } catch (err) {
    return next(err);
  }
}

async function requestPasswordReset(req, res, next) {
  try {
    const result = await passwordResets.requestPasswordReset(req.body);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const result = await passwordResets.resetPassword(req.body);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
}

function logout(_req, res) {
  // Bearer sessions live in browser storage. The client clears both storage
  // locations and its in-memory profile; this design has no JWT revocation store.
  return sendSuccess(res, { loggedOut: true });
}

module.exports = {
  register, login, me, updateProfile, requestPasswordReset, resetPassword, logout,
};

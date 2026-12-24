const service = require('../services/landlordRequestService');
const { sendSuccess } = require('../utils/response');

async function latest(req, res, next) {
  try { return sendSuccess(res, await service.latest(req.user.id)); } catch (error) { return next(error); }
}
async function submit(req, res, next) {
  try { return sendSuccess(res, await service.submit(req.user.id, req.body, req.files), 201); } catch (error) { return next(error); }
}
async function list(req, res, next) {
  try { return sendSuccess(res, await service.list(req.query)); } catch (error) { return next(error); }
}
async function detail(req, res, next) {
  try { return sendSuccess(res, await service.detail(req.params.id)); } catch (error) { return next(error); }
}
async function document(req, res, next) {
  try {
    const file = await service.document(req.params.id, req.params.side);
    return res.status(200).set({
      'Content-Type': file.mimeType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    }).send(file.data);
  } catch (error) { return next(error); }
}
async function review(req, res, next) {
  try { return sendSuccess(res, await service.review(req.user.id, req.params.id, req.body)); } catch (error) { return next(error); }
}

module.exports = { latest, submit, list, detail, document, review };

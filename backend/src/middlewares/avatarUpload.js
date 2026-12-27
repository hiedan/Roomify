const multer = require('multer');
const AppError = require('../utils/AppError');

const MESSAGE = 'The avatar must be a single JPG or PNG image of 2 MB or less';
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
}).single('avatar');

function uploadAvatarFile(req, res, next) {
  upload(req, res, error => {
    if (error instanceof multer.MulterError) return next(new AppError(400, 'VALIDATION_ERROR', MESSAGE));
    return next(error);
  });
}

module.exports = { uploadAvatarFile, MESSAGE };

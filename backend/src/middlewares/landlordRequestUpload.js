const multer = require('multer');
const AppError = require('../utils/AppError');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 2,
    fields: 5,
    fieldSize: 5000,
    parts: 7,
  },
  fileFilter(_req, file, callback) {
    if (!['image/jpeg', 'image/png'].includes(file.mimetype)) {
      return callback(new AppError(400, 'VALIDATION_ERROR', 'ID photos must be JPG or PNG images'));
    }
    return callback(null, true);
  },
});

function uploadLandlordIdentityDocuments(req, res, next) {
  upload.fields([
    { name: 'frontIdPhoto', maxCount: 1 },
    { name: 'backIdPhoto', maxCount: 1 },
  ])(req, res, error => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Each ID photo must be 5 MB or smaller'
        : 'The request contains too many fields or unsupported file uploads';
      return next(new AppError(400, 'VALIDATION_ERROR', message));
    }
    return next(error);
  });
}

module.exports = { uploadLandlordIdentityDocuments };

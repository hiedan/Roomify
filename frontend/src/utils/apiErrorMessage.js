// The API answers in English; screens show Vietnamese, keyed by error code.
export function apiErrorMessage(error, messages = {}) {
  return messages[error.code]
    || (error.code === 'NETWORK_ERROR' ? 'Không thể kết nối máy chủ. Vui lòng thử lại.' : 'Đã có lỗi xảy ra. Vui lòng thử lại.');
}

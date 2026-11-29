export class AppError extends Error {
  constructor(status, message, code = status) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message = '请求参数有误') => new AppError(400, message);
export const unauthorized = (message = '请先登录') => new AppError(401, message);
export const forbidden = (message = '没有权限执行此操作') => new AppError(403, message);
export const notFound = (message = '数据不存在') => new AppError(404, message);
export const conflict = (message = '数据冲突，请刷新后重试') => new AppError(409, message);

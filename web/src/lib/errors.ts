export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export const badRequest = (code: string, msg: string) => new AppError(code, msg, 400);
export const unauthorized = (code: string, msg: string) => new AppError(code, msg, 401);
export const forbidden = (code: string, msg: string) => new AppError(code, msg, 403);
export const notFound = (code: string, msg: string) => new AppError(code, msg, 404);
export const conflict = (code: string, msg: string) => new AppError(code, msg, 409);
export const tooManyRequests = (code: string, msg: string) => new AppError(code, msg, 429);

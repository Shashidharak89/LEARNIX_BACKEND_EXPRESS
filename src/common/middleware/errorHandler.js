import { ApiError } from "../utils/apiError.js";

export const errorHandler = (err, req, res, next) => {
  const rawStatus = err?.statusCode || err?.status || (err?.name === "CastError" ? 400 : 500);
  const statusCode = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  const isInternal = statusCode >= 500;
  if (isInternal) {
    console.error("[API] Request failed", { method: req.method, path: req.originalUrl, error: err?.message, stack: err?.stack });
  }
  const message = isInternal
    ? "Something went wrong on our server. Please try again shortly."
    : (err instanceof ApiError ? err.message : "The request could not be completed.");
  const safeErrors = !isInternal && Array.isArray(err?.errors)
    ? err.errors.filter((value) => typeof value === "string").slice(0, 5)
    : [];
  return res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    ...(safeErrors.length ? { errors: safeErrors } : {}),
  });
};

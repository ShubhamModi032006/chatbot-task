/**
 * Central Express error handler so unexpected errors return clean JSON.
 */
export function errorHandler(err, req, res, _next) {
  console.error('Server error:', err);

  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: err.errors[0]?.message || 'Invalid input data',
    });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      error: 'An account with this email already exists.',
    });
  }

  const status = err.statusCode || 500;
  const message =
    status === 500 ? 'Something went wrong on the server.' : err.message;

  res.status(status).json({ error: message });
}

const { z, ZodError } = require('zod');

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');
const objectIdParam = z.object({ id: objectIdSchema }).strict();

const validate = (schemas = {}) => (req, res, next) => {
  try {
    if (schemas.params) {
      req.params = schemas.params.parse(req.params);
    }
    if (schemas.query) {
      req.query = schemas.query.parse(req.query);
    }
    if (schemas.body) {
      req.body = schemas.body.parse(req.body);
    }
    return next();
  } catch (err) {
    if (err instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: err.issues.map(i => ({ path: i.path.join('.'), message: i.message }))
      });
    }
    return next(err);
  }
};

module.exports = { validate, objectIdSchema, objectIdParam };

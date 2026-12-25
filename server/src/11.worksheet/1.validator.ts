import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { handleValidationError } from "../common/validation-error";

const worksheetSchema = z.object({
  lessonId: z.number().int().positive(),
  studentCount: z.number().int().positive().min(1).max(500),
});

const validateWorksheet = (
  request: Request,
  response: Response,
  next: NextFunction
) => {
  try {
    worksheetSchema.parse(request.body);
    next();
  } catch (error) {
    handleValidationError(error, response, next);
  }
};

export { validateWorksheet };

import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { handleValidationError } from "../common/validation-error";

const aadhaarRegex = /^(\d{4}-\d{4}-\d{4}|\d{12}|\d{4}\s\d{4}\s\d{4})$/;
const phoneRegex = /^[+]?[\d\s-]{8,15}$/;

const createStudentSchema = z.object({
  firstName: z.string().trim().min(1).max(100).regex(/^[A-Za-z' -]+$/),
  middleName: z.string().trim().max(100).regex(/^[A-Za-z' -]*$/).optional().nullable(),
  lastName: z.string().trim().min(1).max(100).regex(/^[A-Za-z' -]+$/),
  rollNumber: z.string().trim().min(1).max(50),
  phoneNumber: z.string().trim().regex(phoneRegex),
  adhaar: z.string().trim().regex(aadhaarRegex),
  school: z.number().int().min(1),
  standard: z.number().int().min(1),
});

const updateStudentSchema = z.object({
  Id: z.number().int().min(1).nullable().optional(),
  firstName: z.string().trim().min(1).max(100).regex(/^[A-Za-z' -]+$/).optional(),
  middleName: z.string().trim().max(100).regex(/^[A-Za-z' -]*$/).optional().nullable(),
  lastName: z.string().trim().min(1).max(100).regex(/^[A-Za-z' -]+$/).optional(),
  name: z.string().trim().min(2).max(255).regex(/^[A-Za-z' -]+$/).optional(),
  rollNumber: z.string().trim().min(1).max(50).optional(),
  phoneNumber: z.string().trim().regex(phoneRegex).optional(),
  adhaar: z.string().trim().regex(aadhaarRegex).optional().or(z.literal("")),
  school: z.number().int().min(1).optional(),
  standard: z.number().int().min(1).optional(),
});

const statusSchema = z.object({
  accountStatus: z.enum(["active", "inactive"]),
});

export const validateCreateStudent = (
  request: Request,
  response: Response,
  next: NextFunction
) => {
  try {
    createStudentSchema.parse(request.body);
    next();
  } catch (error) {
    handleValidationError(error, response, next);
  }
};

export const validateUpdateStudent = (
  request: Request,
  response: Response,
  next: NextFunction
) => {
  try {
    updateStudentSchema.parse(request.body);
    next();
  } catch (error) {
    handleValidationError(error, response, next);
  }
};

export const validateStudentStatus = (
  request: Request,
  response: Response,
  next: NextFunction
) => {
  try {
    statusSchema.parse(request.body);
    next();
  } catch (error) {
    handleValidationError(error, response, next);
  }
};

export const validateStudent = validateUpdateStudent;

export const validateAdhaar = (
  request: Request,
  response: Response,
  next: NextFunction
) => {
  try {
    const adhaar = request.params.adhaar;
    z.object({ adhaar: z.string().regex(aadhaarRegex) }).parse({ adhaar });
    next();
  } catch (error) {
    handleValidationError(error, response, next);
  }
};

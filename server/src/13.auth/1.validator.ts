import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { handleValidationError } from "../common/validation-error";

const aadhaarRegex = /^(\d{4}-\d{4}-\d{4}|\d{12}|\d{4}\s\d{4}\s\d{4})$/;
const sixDigitIdRegex = /^\d{6}$/;

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .max(128)
  .regex(/[a-z]/, "Password must include a lowercase letter")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/\d/, "Password must include a number");

const loginSchema = z.object({
  uniqueLoginId: z.string().trim().regex(sixDigitIdRegex, "ID must be a 6-digit number"),
  fullName: z.string().trim().min(2).max(300),
  password: z.string().min(1).max(128),
});

const firstLoginPasswordSchema = z.object({
  passwordChangeToken: z.string().min(10),
  newPassword: strongPasswordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: strongPasswordSchema,
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const forgotIdSchema = z.object({
  accountType: z.enum(["student", "teacher"]).optional(),
  aadhaar: z.string().trim().regex(aadhaarRegex, "Invalid Aadhaar format"),
});

const forgotPasswordVerifySchema = z.object({
  uniqueLoginId: z.string().trim().regex(sixDigitIdRegex, "ID must be a 6-digit number"),
  aadhaar: z.string().trim().regex(aadhaarRegex, "Invalid Aadhaar format"),
});

const forgotPasswordSchema = z.union([
  z.object({
    resetToken: z.string().min(10),
    newPassword: strongPasswordSchema,
  }),
  z.object({
    uniqueLoginId: z.string().trim().regex(sixDigitIdRegex, "ID must be a 6-digit number"),
    aadhaar: z.string().trim().regex(aadhaarRegex, "Invalid Aadhaar format"),
    newPassword: strongPasswordSchema,
  }),
]);

function makeValidator(schema: z.ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      schema.parse(req.body);
      next();
    } catch (error) {
      handleValidationError(error, res, next);
    }
  };
}

export const validateKeycloakLogin = makeValidator(loginSchema);
export const validateFirstLoginPassword = makeValidator(firstLoginPasswordSchema);
export const validateChangePassword = makeValidator(changePasswordSchema);
export const validateRefreshToken = makeValidator(refreshSchema);
export const validateForgotId = makeValidator(forgotIdSchema);
export const validateForgotPasswordVerify = makeValidator(forgotPasswordVerifySchema);
export const validateForgotPassword = makeValidator(forgotPasswordSchema);

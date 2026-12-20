import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import {
  controller,
  httpPost,
  request,
  response,
} from "inversify-express-utils";

import { BaseController } from "../common/base-controller";
import { HttpStatusCode } from "../common/constant/http-status-code";
import { ILogger } from "../common/service/logger.service";
import { KeycloakService } from "../common/service/keycloak.service";
import { RequestContextProvider } from "../common/service/request-context.service";
import {
  authMiddleware,
  AuthenticatedUser,
} from "../common/middleware/auth.middleware";
import { createRateLimiter } from "../common/middleware/rate-limit.middleware";
import {
  hmacAadhaar,
  normalizeName,
  verifyAadhaarHmac,
} from "../common/utility/aadhaar-crypto";
import TYPES from "../ioc/types";
import { container } from "../ioc/container";
import { DTOUserProfile } from "../12.userprofile/7.dto.model";
import { DTOStudent } from "../3.1.student/7.dto.model";
import { DTOTeacher } from "../3.2.teacher/7.dto.model";
import { DTOSchool } from "../1.school/7.dto.model";
import {
  validateChangePassword,
  validateFirstLoginPassword,
  validateForgotId,
  validateForgotPassword,
  validateForgotPasswordVerify,
  validateKeycloakLogin,
  validateRefreshToken,
} from "./1.validator";

const MAX_RECOVERY_ATTEMPTS = 5;
const RECOVERY_LOCKOUT_MS = 15 * 60 * 1000;

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: "auth-login",
  message: "Too many login attempts. Please try again later.",
});

const recoveryRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: "auth-recovery",
  message: "Too many recovery attempts. Please wait 15 minutes and try again.",
});

function dtoValues<T extends object>(dto: T): Record<string, any> {
  const values = (dto as T & { dataValues?: Record<string, any> }).dataValues;
  return values || (dto as Record<string, any>);
}

@controller("/auth")
export class ControllerAuth extends BaseController {
  private logger: ILogger;
  private keycloakService: KeycloakService;

  constructor() {
    super();
    this.logger = container.get(TYPES.LoggerService);
    this.keycloakService = container.get(KeycloakService);
  }

  private get actionTokenSecret(): string {
    return (
      process.env.JWT_SECRET || "your-default-secret-change-in-production"
    );
  }

  private getSequelize() {
    const context = container.get(RequestContextProvider).get();
    if (!context || !context.databaseConnection) {
      throw new Error("Database connection not available");
    }
    return context.databaseConnection;
  }

  private async buildUserPayload(profile: DTOUserProfile) {
    const sequelize = this.getSequelize();
    const profileValues = dtoValues(profile);
    const base: Record<string, any> = {
      id: profileValues.id,
      userId: profileValues.id,
      name: profileValues.full_name,
      uniqueLoginId: profileValues.unique_login_id,
      role: profileValues.role,
      authProvider: "keycloak",
    };

    if (profileValues.role === "student") {
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const SchoolModel = sequelize.model(DTOSchool.name) as typeof DTOSchool;
      const student = await StudentModel.findOne({ where: { user_id: profileValues.id } });
      if (student) {
        const values = dtoValues(student);
        base.id = values.Id;
        base.studentId = values.Id;
        base.referenceId = values.Id;
        base.school = values.school;
        base.standard = values.standard;
        base.rollNumber = values.roll_number;
        const school = await SchoolModel.findByPk(values.school);
        base.institutionType = school?.dataValues?.institutionType ?? null;
      }
    } else if (profileValues.role === "teacher") {
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const SchoolModel = sequelize.model(DTOSchool.name) as typeof DTOSchool;
      const teacher = await TeacherModel.findOne({ where: { user_id: profileValues.id } });
      if (teacher) {
        const values = dtoValues(teacher);
        base.id = values.Id;
        base.teacherId = values.Id;
        base.referenceId = values.Id;
        base.school = values.school;
        base.standard = values.standard;
        base.email = values.email;
        const school = await SchoolModel.findByPk(values.school);
        base.institutionType = school?.dataValues?.institutionType ?? null;
      }
    }

    return base;
  }

  /**
   * Student & Teacher login through Keycloak using:
   * - uniqueLoginId (6-digit ID)
   * - fullName (verified securely on backend)
   * - password (verified strictly by Keycloak — never manually in DB!)
   *
   * Note: Existing Admin login POST /v1/logindetail/validate is completely untouched.
   */
  @httpPost("/login", loginRateLimiter, validateKeycloakLogin)
  async login(@request() req: Request, @response() res: Response) {
    try {
      const { uniqueLoginId, fullName, password } = req.body;
      const sequelize = this.getSequelize();
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const profile = await UserProfileModel.findOne({
        where: { unique_login_id: uniqueLoginId },
      });
      const profileValues = profile ? dtoValues(profile) : null;

      // Generic error message prevents user enumeration
      if (!profile || !profileValues || profileValues.account_status !== "active" || !profileValues.keycloak_user_id) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Invalid ID, full name, or password." });
      }

      if (profileValues.role !== "student" && profileValues.role !== "teacher") {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Invalid ID, full name, or password." });
      }

      if (normalizeName(fullName) !== normalizeName(profileValues.full_name)) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Invalid ID, full name, or password." });
      }

      const authResult = await this.keycloakService.authenticateWithPassword(
        uniqueLoginId,
        password
      );

      if (authResult.requiresPasswordChange) {
        // Keycloak already verified the initial password before reporting UPDATE_PASSWORD required.
        const passwordChangeToken = jwt.sign(
          {
            purpose: "first_login_password_change",
            userId: profileValues.id,
            uniqueLoginId: profileValues.unique_login_id,
            keycloakUserId: profileValues.keycloak_user_id,
            role: profileValues.role,
          },
          this.actionTokenSecret,
          { expiresIn: "5m" }
        );

        return res.status(HttpStatusCode.OK).json({
          requiresPasswordChange: true,
          passwordChangeToken,
          message: "You must change your initial password before continuing.",
        });
      }

      if (!authResult.ok || !authResult.tokens) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Invalid ID, full name, or password." });
      }

      const user = await this.buildUserPayload(profile);
      this.logger.info(`Keycloak login succeeded for ${profileValues.role} ${uniqueLoginId}`);

      return res.status(HttpStatusCode.OK).json({
        token: authResult.tokens.access_token,
        refreshToken: authResult.tokens.refresh_token,
        expiresIn: authResult.tokens.expires_in,
        user,
      });
    } catch (error: any) {
      this.logger.error("Keycloak login error: " + error.message);
      return this.handleError(error, res);
    }
  }

  /**
   * Completes forced password change on first login using the short-lived
   * token issued only after Keycloak verified the initial password.
   */
  @httpPost("/first-login-password", loginRateLimiter, validateFirstLoginPassword)
  async completeFirstLoginPassword(
    @request() req: Request,
    @response() res: Response
  ) {
    try {
      const { passwordChangeToken, newPassword } = req.body;
      let decoded: any;
      try {
        decoded = jwt.verify(passwordChangeToken, this.actionTokenSecret);
      } catch {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Password change session expired. Please log in again." });
      }

      if (decoded?.purpose !== "first_login_password_change" || !decoded?.userId) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Invalid password change token." });
      }

      const sequelize = this.getSequelize();
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;
      const profile = await UserProfileModel.findByPk(decoded.userId);
      const profileValues = profile ? dtoValues(profile) : null;

      if (!profile || !profileValues || profileValues.account_status !== "active" || !profileValues.keycloak_user_id) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Account is unavailable." });
      }

      if (newPassword.trim() === String(profileValues.phone_number || "").trim()) {
        return res
          .status(HttpStatusCode.BAD_REQUEST)
          .json({ message: "New password must be different from your registered phone number." });
      }

      await this.keycloakService.setUserPassword(
        profileValues.keycloak_user_id,
        newPassword,
        false
      );

      await UserProfileModel.update(
        { must_change_password: false },
        { where: { id: profileValues.id } }
      );

      // Immediately obtain fresh tokens from Keycloak so user can enter dashboard
      const authResult = await this.keycloakService.authenticateWithPassword(
        profileValues.unique_login_id,
        newPassword
      );

      if (!authResult.ok || !authResult.tokens) {
        return res.status(HttpStatusCode.OK).json({
          passwordUpdated: true,
          message: "Password updated successfully. Please log in with your new password.",
        });
      }

      const user = await this.buildUserPayload(profile);
      return res.status(HttpStatusCode.OK).json({
        passwordUpdated: true,
        token: authResult.tokens.access_token,
        refreshToken: authResult.tokens.refresh_token,
        expiresIn: authResult.tokens.expires_in,
        user,
      });
    } catch (error: any) {
      this.logger.error("First-login password update failed: " + error.message);
      return this.handleError(error, res);
    }
  }

  /**
   * Normal password change for an authenticated Keycloak Student or Teacher.
   */
  @httpPost("/change-password", authMiddleware, validateChangePassword)
  async changePassword(@request() req: Request, @response() res: Response) {
    try {
      const user = (req as any).user as AuthenticatedUser;
      if (user.authProvider !== "keycloak" || !user.userId || !user.uniqueLoginId) {
        return res
          .status(HttpStatusCode.FORBIDDEN)
          .json({ message: "Password change through this endpoint is only for Student and Teacher accounts." });
      }

      const { currentPassword, newPassword } = req.body;
      const currentCheck = await this.keycloakService.authenticateWithPassword(
        user.uniqueLoginId,
        currentPassword
      );
      if (!currentCheck.ok) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Current password is incorrect." });
      }

      if (currentPassword === newPassword) {
        return res
          .status(HttpStatusCode.BAD_REQUEST)
          .json({ message: "New password must be different from your current password." });
      }

      const sequelize = this.getSequelize();
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;
      const profile = await UserProfileModel.findByPk(user.userId);
      const profileValues = profile ? dtoValues(profile) : null;
      if (!profileValues || !profileValues.keycloak_user_id) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Account not found." });
      }

      await this.keycloakService.setUserPassword(
        profileValues.keycloak_user_id,
        newPassword,
        false
      );
      await this.keycloakService.logoutUser(profileValues.keycloak_user_id).catch(() => undefined);

      const refreshedAuth = await this.keycloakService.authenticateWithPassword(
        profileValues.unique_login_id,
        newPassword
      );

      return res.status(HttpStatusCode.OK).json({
        message: "Password updated successfully.",
        token: refreshedAuth.tokens?.access_token,
        refreshToken: refreshedAuth.tokens?.refresh_token,
        expiresIn: refreshedAuth.tokens?.expires_in,
      });
    } catch (error: any) {
      this.logger.error("Change password failed: " + error.message);
      return this.handleError(error, res);
    }
  }

  /**
   * Refreshes Keycloak access/refresh tokens.
   */
  @httpPost("/refresh", validateRefreshToken)
  async refresh(@request() req: Request, @response() res: Response) {
    try {
      const tokens = await this.keycloakService.refreshTokens(req.body.refreshToken);
      if (!tokens) {
        return res
          .status(HttpStatusCode.UNAUTHORIZED)
          .json({ message: "Session expired. Please log in again." });
      }

      return res.status(HttpStatusCode.OK).json({
        token: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresIn: tokens.expires_in,
      });
    } catch (error: any) {
      this.logger.error("Token refresh failed: " + error.message);
      return this.handleError(error, res);
    }
  }

  /**
   * Forgot ID: recovers unique 6-digit login ID(s) using keyed HMAC verification
   * of the registered Aadhaar number. Never exposes Aadhaar or other personal info.
   */
  @httpPost("/forgot-id", recoveryRateLimiter, validateForgotId)
  async forgotId(@request() req: Request, @response() res: Response) {
    try {
      const { accountType, aadhaar } = req.body as {
        accountType?: "student" | "teacher";
        aadhaar: string;
      };

      const digest = hmacAadhaar(aadhaar);
      const sequelize = this.getSequelize();
      const matchedIds: Array<{ accountType: "student" | "teacher"; uniqueLoginId: string }> = [];

      if (!accountType || accountType === "student") {
        const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
        const students = await StudentModel.findAll({
          attributes: ["unique_login_id", "account_status", "aadhaar_hmac"],
          where: { aadhaar_hmac: digest, account_status: "active" },
        });
        for (const s of students) {
          const values = dtoValues(s);
          if (values.unique_login_id && verifyAadhaarHmac(aadhaar, values.aadhaar_hmac)) {
            matchedIds.push({ accountType: "student", uniqueLoginId: values.unique_login_id });
          }
        }
      }

      if (!accountType || accountType === "teacher") {
        const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
        const teachers = await TeacherModel.findAll({
          attributes: ["unique_login_id", "account_status", "aadhaar_hmac"],
          where: { aadhaar_hmac: digest, account_status: "active" },
        });
        for (const t of teachers) {
          const values = dtoValues(t);
          if (values.unique_login_id && verifyAadhaarHmac(aadhaar, values.aadhaar_hmac)) {
            matchedIds.push({ accountType: "teacher", uniqueLoginId: values.unique_login_id });
          }
        }
      }

      if (matchedIds.length === 0) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "No matching account found for the provided details." });
      }

      // Return ONLY the 6-digit login ID(s) — zero other personal information!
      return res.status(HttpStatusCode.OK).json({
        accounts: matchedIds,
        uniqueLoginId: matchedIds.length === 1 ? matchedIds[0].uniqueLoginId : undefined,
        message: "Matching login ID retrieved.",
      });
    } catch (error: any) {
      this.logger.error("Forgot ID request failed");
      return this.handleError(error, res);
    }
  }

  private async verifyRecoveryIdentity(uniqueLoginId: string, aadhaar: string) {
    const sequelize = this.getSequelize();
    const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;
    const profile = await UserProfileModel.findOne({
      where: { unique_login_id: uniqueLoginId },
    });
    const profileValues = profile ? dtoValues(profile) : null;

    if (!profileValues || profileValues.account_status !== "active" || !profileValues.keycloak_user_id) {
      return { ok: false as const, locked: false };
    }

    if (profileValues.recovery_locked_until && new Date(profileValues.recovery_locked_until).getTime() > Date.now()) {
      return { ok: false as const, locked: true };
    }

    let storedHmac: string | null | undefined = null;
    if (profileValues.role === "student") {
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const student = await StudentModel.findOne({
        attributes: ["aadhaar_hmac"],
        where: { user_id: profileValues.id },
      });
      storedHmac = student ? dtoValues(student).aadhaar_hmac : null;
    } else if (profileValues.role === "teacher") {
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const teacher = await TeacherModel.findOne({
        attributes: ["aadhaar_hmac"],
        where: { user_id: profileValues.id },
      });
      storedHmac = teacher ? dtoValues(teacher).aadhaar_hmac : null;
    }

    if (!verifyAadhaarHmac(aadhaar, storedHmac)) {
      const nextAttempts = (profileValues.recovery_failed_attempts || 0) + 1;
      const lockUntil =
        nextAttempts >= MAX_RECOVERY_ATTEMPTS
          ? new Date(Date.now() + RECOVERY_LOCKOUT_MS)
          : null;
      await UserProfileModel.update(
        {
          recovery_failed_attempts: nextAttempts,
          recovery_locked_until: lockUntil,
        },
        { where: { id: profileValues.id } }
      );
      return { ok: false as const, locked: Boolean(lockUntil) };
    }

    return { ok: true as const, profile, profileValues };
  }

  /**
   * Step 1 of Forgot Password: verifies unique 6-digit ID + Aadhaar on backend
   * and issues a short-lived single-purpose reset token (5 min TTL).
   */
  @httpPost("/forgot-password/verify", recoveryRateLimiter, validateForgotPasswordVerify)
  async verifyForgotPassword(@request() req: Request, @response() res: Response) {
    try {
      const { uniqueLoginId, aadhaar } = req.body;
      const result = await this.verifyRecoveryIdentity(uniqueLoginId, aadhaar);

      if (!result.ok) {
        return res.status(HttpStatusCode.BAD_REQUEST).json({
          message: "Verification failed. Please check your details and try again.",
        });
      }

      const resetToken = jwt.sign(
        {
          purpose: "forgot_password_reset",
          userId: result.profileValues.id,
          uniqueLoginId: result.profileValues.unique_login_id,
          keycloakUserId: result.profileValues.keycloak_user_id,
        },
        this.actionTokenSecret,
        { expiresIn: "5m" }
      );

      return res.status(HttpStatusCode.OK).json({
        verified: true,
        resetToken,
        message: "Verification successful. You may now set a new password.",
      });
    } catch (error: any) {
      this.logger.error("Forgot password verification failed");
      return this.handleError(error, res);
    }
  }

  /**
   * Step 2 (or direct single-step) Forgot Password:
   * updates password in Keycloak and revokes all existing sessions/refresh tokens.
   */
  @httpPost("/forgot-password", recoveryRateLimiter, validateForgotPassword)
  async forgotPassword(@request() req: Request, @response() res: Response) {
    try {
      const sequelize = this.getSequelize();
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;
      let profile: DTOUserProfile | null = null;

      if ("resetToken" in req.body && req.body.resetToken) {
        let decoded: any;
        try {
          decoded = jwt.verify(req.body.resetToken, this.actionTokenSecret);
        } catch {
          return res
            .status(HttpStatusCode.UNAUTHORIZED)
            .json({ message: "Reset session expired. Please verify your details again." });
        }
        if (decoded?.purpose !== "forgot_password_reset" || !decoded?.userId) {
          return res
            .status(HttpStatusCode.UNAUTHORIZED)
            .json({ message: "Invalid reset token." });
        }
        profile = await UserProfileModel.findByPk(decoded.userId);
      } else {
        const result = await this.verifyRecoveryIdentity(
          req.body.uniqueLoginId,
          req.body.aadhaar
        );
        if (!result.ok) {
          return res.status(HttpStatusCode.BAD_REQUEST).json({
            message: "Verification failed. Please check your details and try again.",
          });
        }
        profile = result.profile;
      }

      const profileValues = profile ? dtoValues(profile) : null;
      if (!profileValues || profileValues.account_status !== "active" || !profileValues.keycloak_user_id) {
        return res.status(HttpStatusCode.BAD_REQUEST).json({
          message: "Verification failed. Please check your details and try again.",
        });
      }

      const newPassword: string = req.body.newPassword;
      if (newPassword.trim() === String(profileValues.phone_number || "").trim()) {
        return res
          .status(HttpStatusCode.BAD_REQUEST)
          .json({ message: "New password must be different from your registered phone number." });
      }

      await this.keycloakService.setUserPassword(
        profileValues.keycloak_user_id,
        newPassword,
        false
      );
      await this.keycloakService.logoutUser(profileValues.keycloak_user_id).catch(() => undefined);

      await UserProfileModel.update(
        {
          must_change_password: false,
          recovery_failed_attempts: 0,
          recovery_locked_until: null,
        },
        { where: { id: profileValues.id } }
      );

      this.logger.info(`Password reset completed via recovery for ${profileValues.unique_login_id}`);
      return res.status(HttpStatusCode.OK).json({
        message: "Password reset successful. Existing sessions have been signed out. Please log in with your new password.",
      });
    } catch (error: any) {
      this.logger.error("Forgot password reset failed");
      return this.handleError(error, res);
    }
  }
}

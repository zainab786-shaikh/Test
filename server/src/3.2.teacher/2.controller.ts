import { Request, Response } from "express";
import {
  controller,
  httpGet,
  httpPost,
  httpPatch,
  httpDelete,
  request,
  response,
  httpPut,
} from "inversify-express-utils";
import { Op } from "sequelize";

import { ILogger } from "../common/service/logger.service";
import TYPES from "../ioc/types";
import { container } from "../ioc/container";

import { BaseController } from "../common/base-controller";
import { HttpStatusCode } from "../common/constant/http-status-code";
import { validateId } from "../common/validator-id";
import {
  authMiddleware,
  requireRole,
  AuthenticatedUser,
} from "../common/middleware/auth.middleware";
import { KeycloakService } from "../common/service/keycloak.service";
import { RequestContextProvider } from "../common/service/request-context.service";
import {
  buildFullName,
  encryptAadhaar,
  hmacAadhaar,
  normalizeAadhaar,
} from "../common/utility/aadhaar-crypto";
import { generateUniqueLoginId } from "../common/utility/unique-id";

import { DTOUserProfile } from "../12.userprofile/7.dto.model";
import { DTOTeacher } from "./7.dto.model";
import { ITeacher, ITeacherPublic } from "./0.model";
import {
  validateAdhaar,
  validateCreateTeacher,
  validateTeacherStatus,
  validateUpdateTeacher,
} from "./1.validator";
import { IServiceTeacher } from "./3.service.model";

function toPublicTeacher(teacher: ITeacher | DTOTeacher): ITeacherPublic {
  const values =
    "dataValues" in teacher
      ? (teacher as DTOTeacher & { dataValues: Record<string, any> }).dataValues
      : (teacher as ITeacher);

  return {
    Id: values.Id ?? values.id,
    name: values.name,
    school: values.school,
    standard: values.standard,
    userId: values.user_id ?? values.userId ?? null,
    uniqueLoginId: values.unique_login_id ?? values.uniqueLoginId ?? null,
    firstName: values.first_name ?? values.firstName ?? null,
    middleName: values.middle_name ?? values.middleName ?? null,
    lastName: values.last_name ?? values.lastName ?? null,
    email: values.email ?? null,
    phoneNumber: values.phone_number ?? values.phoneNumber ?? null,
    accountStatus:
      (values.account_status ?? values.accountStatus ?? "active") as
        | "active"
        | "inactive",
    hasAadhaar: Boolean(
      values.aadhaar_hmac ||
        values.aadhaar_encrypted ||
        values.adhaar
    ),
    createdAt: values.created_at ?? values.createdAt,
    updatedAt: values.updated_at ?? values.updatedAt,
  };
}

@controller("/teacher")
export class ControllerTeacher extends BaseController {
  private logger: ILogger;
  private serviceTeacher: IServiceTeacher;
  private keycloakService: KeycloakService;

  constructor() {
    super();
    this.logger = container.get(TYPES.LoggerService);
    this.serviceTeacher = container.get(TYPES.ServiceTeacher);
    this.keycloakService = container.get(KeycloakService);
  }

  private setCommonHeaders(res: Response) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000, includeSubDomains"
    );
  }

  private getContext() {
    const context = container.get(RequestContextProvider).get();
    if (!context || !context.databaseConnection) {
      throw new Error("Database connection not available");
    }
    return context;
  }

  @httpGet(
    "/search",
    authMiddleware,
    requireRole("admin", "principal")
  )
  async search(@request() req: Request, @response() res: Response) {
    try {
      const q = String(req.query.q || "").trim();
      const context = this.getContext();
      const TeacherModel = context.databaseConnection!.model(DTOTeacher.name) as typeof DTOTeacher;

      const where: any = {};
      if (req.query.schoolId) where.school = +req.query.schoolId;
      if (req.query.standardId) where.standard = +req.query.standardId;
      if (q) {
        where[Op.or] = [
          { name: { [Op.iLike]: `%${q}%` } },
          { unique_login_id: { [Op.iLike]: `%${q}%` } },
          { email: { [Op.iLike]: `%${q}%` } },
          { phone_number: { [Op.iLike]: `%${q}%` } },
        ];
      }

      const list = await TeacherModel.findAll({
        where,
        order: [["Id", "DESC"]],
        limit: 200,
      });

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json(list.map(toPublicTeacher));
    } catch (error: any) {
      this.logger.error("Failed to search teachers: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpGet(
    "/school/:schoolId/standard/:standardId",
    authMiddleware,
    requireRole("admin", "principal")
  )
  async getAll(@request() req: Request, @response() res: Response) {
    try {
      const schoolId = +req.params.schoolId;
      const standardId = +req.params.standardId;
      const q = String(req.query.search || "").trim();

      const context = this.getContext();
      const TeacherModel = context.databaseConnection!.model(DTOTeacher.name) as typeof DTOTeacher;
      const where: any = { school: schoolId, standard: standardId };

      if (q) {
        where[Op.or] = [
          { name: { [Op.iLike]: `%${q}%` } },
          { unique_login_id: { [Op.iLike]: `%${q}%` } },
          { email: { [Op.iLike]: `%${q}%` } },
          { phone_number: { [Op.iLike]: `%${q}%` } },
        ];
      }

      const teacherList = await TeacherModel.findAll({
        where,
        order: [["Id", "DESC"]],
      });

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json(teacherList.map(toPublicTeacher));
    } catch (error: any) {
      this.logger.error("Failed to list teachers: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpGet(
    "/adhaar/:adhaar",
    authMiddleware,
    requireRole("admin", "principal"),
    validateAdhaar
  )
  async getByAdhaar(@request() req: Request, @response() res: Response) {
    try {
      const raw = req.params.adhaar as string;
      const context = this.getContext();
      const TeacherModel = context.databaseConnection!.model(DTOTeacher.name) as typeof DTOTeacher;
      const digest = hmacAadhaar(raw);

      let teacher = await TeacherModel.findOne({ where: { aadhaar_hmac: digest } });
      if (!teacher) {
        teacher = await TeacherModel.findOne({ where: { adhaar: raw } });
      }

      this.setCommonHeaders(res);
      if (!teacher) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Teacher not found" });
      }

      return res.status(HttpStatusCode.OK).json(toPublicTeacher(teacher));
    } catch (error: any) {
      this.logger.error("Failed to lookup teacher");
      return this.handleError(error, res);
    }
  }

  @httpGet("/:id", authMiddleware, validateId)
  async get(@request() req: Request, @response() res: Response) {
    try {
      const id = +req.params.id;
      const user = (req as any).user as AuthenticatedUser;
      const isPrivileged = ["admin", "principal"].includes(user.role);
      const isSelfTeacher = user.role === "teacher" && user.teacherId === id;

      if (!isPrivileged && !isSelfTeacher) {
        return res
          .status(HttpStatusCode.FORBIDDEN)
          .json({ message: "Forbidden: You do not have permission to access this resource" });
      }

      const teacher = await this.serviceTeacher.get(id);
      this.setCommonHeaders(res);
      if (!teacher) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Teacher not found" });
      }

      return res.status(HttpStatusCode.OK).json(toPublicTeacher(teacher));
    } catch (error: any) {
      this.logger.error("Failed to get teacher: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPost(
    "/",
    authMiddleware,
    requireRole("admin", "principal"),
    validateCreateTeacher
  )
  async create(@request() req: Request, @response() res: Response) {
    const context = this.getContext();
    const sequelize = context.databaseConnection!;
    const schema = context.tenantId || "tenanta";
    const transaction = await sequelize.transaction();
    let createdKeycloakUserId: string | null = null;

    try {
      const {
        firstName,
        middleName,
        lastName,
        email,
        phoneNumber,
        adhaar,
        school,
        standard,
      } = req.body;

      const cleanFirst = String(firstName).trim();
      const cleanMiddle = middleName ? String(middleName).trim() : null;
      const cleanLast = String(lastName).trim();
      const fullName = buildFullName(cleanFirst, cleanMiddle, cleanLast);
      const cleanEmail = String(email).trim().toLowerCase();
      const cleanPhone = String(phoneNumber).trim();
      const normalizedAadhaar = normalizeAadhaar(adhaar);
      const aadhaarEncrypted = encryptAadhaar(normalizedAadhaar);
      const aadhaarHmac = hmacAadhaar(normalizedAadhaar);

      const phoneDigits = cleanPhone.replace(/\D/g, "");
      if (phoneDigits.length < 8) {
        await transaction.rollback();
        return res.status(HttpStatusCode.BAD_REQUEST).json({
          message: "Phone number must contain at least 8 digits to serve as the initial password.",
        });
      }

      // 1. Generate globally unique 6-digit login ID across Students & Teachers
      const uniqueLoginId = await generateUniqueLoginId(
        sequelize,
        schema,
        transaction
      );

      // 2. Provision account in Keycloak
      createdKeycloakUserId = await this.keycloakService.createUser({
        uniqueLoginId,
        firstName: cleanFirst,
        lastName: cleanLast,
        email: cleanEmail,
        initialPassword: cleanPhone,
        role: "teacher",
      });

      // 3. Create common user_profile record (NO plaintext password stored!)
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;
      const userProfile = await UserProfileModel.create(
        {
          keycloak_user_id: createdKeycloakUserId,
          unique_login_id: uniqueLoginId,
          first_name: cleanFirst,
          middle_name: cleanMiddle,
          last_name: cleanLast,
          full_name: fullName,
          phone_number: cleanPhone,
          email: cleanEmail,
          role: "teacher",
          account_status: "active",
          must_change_password: true,
        },
        { transaction }
      );
      const userProfileValues =
        (userProfile as DTOUserProfile & { dataValues?: Record<string, any> }).dataValues ||
        (userProfile as unknown as Record<string, any>);

      // 4. Create teacher profile linked to user_profile
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const teacherObj = await TeacherModel.create(
        {
          name: fullName,
          adhaar: null, // Never store plaintext Aadhaar
          school: Number(school),
          standard: Number(standard),
          user_id: userProfileValues.id,
          unique_login_id: uniqueLoginId,
          first_name: cleanFirst,
          middle_name: cleanMiddle,
          last_name: cleanLast,
          email: cleanEmail,
          phone_number: cleanPhone,
          aadhaar_encrypted: aadhaarEncrypted,
          aadhaar_hmac: aadhaarHmac,
          account_status: "active",
        },
        { transaction }
      );

      await transaction.commit();

      this.logger.info(
        `Teacher registered with uniqueLoginId=${uniqueLoginId} (teacherId=${teacherObj.Id})`
      );

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json({
        ...toPublicTeacher(teacherObj),
        generatedCredentials: {
          name: fullName,
          uniqueLoginId,
          initialPassword: cleanPhone,
          role: "teacher",
          mustChangePassword: true,
        },
      });
    } catch (error: any) {
      await transaction.rollback().catch(() => undefined);
      if (createdKeycloakUserId) {
        await this.keycloakService.deleteUser(createdKeycloakUserId).catch((kcErr) => {
          this.logger.error(
            `Rollback failed for Keycloak user ${createdKeycloakUserId}: ${kcErr.message}`
          );
        });
      }
      this.logger.error("Failed to create teacher: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPut(
    "/:id",
    authMiddleware,
    requireRole("admin", "principal"),
    validateId,
    validateUpdateTeacher
  )
  async update(@request() req: Request, @response() res: Response) {
    const context = this.getContext();
    const sequelize = context.databaseConnection!;
    const transaction = await sequelize.transaction();

    try {
      const id = +req.params.id;
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const existing = await TeacherModel.findByPk(id, { transaction });
      if (!existing) {
        await transaction.rollback();
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Teacher not found" });
      }

      const firstName =
        req.body.firstName !== undefined
          ? String(req.body.firstName).trim()
          : existing.first_name || existing.name.split(" ")[0] || "";
      const middleName =
        req.body.middleName !== undefined
          ? req.body.middleName
            ? String(req.body.middleName).trim()
            : null
          : existing.middle_name ?? null;
      const lastName =
        req.body.lastName !== undefined
          ? String(req.body.lastName).trim()
          : existing.last_name || existing.name.split(" ").slice(1).join(" ") || "";

      const fullName =
        req.body.firstName !== undefined ||
        req.body.middleName !== undefined ||
        req.body.lastName !== undefined
          ? buildFullName(firstName, middleName, lastName)
          : req.body.name
          ? String(req.body.name).trim()
          : existing.name;

      // IMPORTANT: unique_login_id is immutable on profile edits!
      const teacherUpdates: Record<string, any> = {
        name: fullName,
        first_name: firstName || existing.first_name,
        middle_name: middleName,
        last_name: lastName || existing.last_name,
      };
      if (req.body.email !== undefined) {
        teacherUpdates.email = String(req.body.email).trim().toLowerCase();
      }
      if (req.body.phoneNumber !== undefined) {
        teacherUpdates.phone_number = String(req.body.phoneNumber).trim();
      }
      if (req.body.school !== undefined) {
        teacherUpdates.school = Number(req.body.school);
      }
      if (req.body.standard !== undefined) {
        teacherUpdates.standard = Number(req.body.standard);
      }
      if (req.body.adhaar && String(req.body.adhaar).trim() !== "") {
        const normalized = normalizeAadhaar(req.body.adhaar);
        teacherUpdates.aadhaar_encrypted = encryptAadhaar(normalized);
        teacherUpdates.aadhaar_hmac = hmacAadhaar(normalized);
        teacherUpdates.adhaar = null;
      }

      await TeacherModel.update(teacherUpdates, {
        where: { Id: id },
        transaction,
      });

      if (existing.user_id) {
        const profile = await UserProfileModel.findByPk(existing.user_id, {
          transaction,
        });
        if (profile) {
          const profileUpdates: Record<string, any> = {
            first_name: firstName || profile.first_name,
            middle_name: middleName,
            last_name: lastName || profile.last_name,
            full_name: fullName,
          };
          if (req.body.email !== undefined) {
            profileUpdates.email = String(req.body.email).trim().toLowerCase();
          }
          if (req.body.phoneNumber !== undefined) {
            profileUpdates.phone_number = String(req.body.phoneNumber).trim();
          }
          await UserProfileModel.update(profileUpdates, {
            where: { id: profile.id },
            transaction,
          });

          if (profile.keycloak_user_id) {
            await this.keycloakService.updateUserProfile(profile.keycloak_user_id, {
              firstName: firstName || profile.first_name,
              lastName: lastName || profile.last_name,
              email: teacherUpdates.email ?? profile.email ?? undefined,
            });
          }
        }
      }

      await transaction.commit();
      const updated = await TeacherModel.findByPk(id);
      this.setCommonHeaders(res);
      return res
        .status(HttpStatusCode.OK)
        .json(updated ? toPublicTeacher(updated) : { updated: true });
    } catch (error: any) {
      await transaction.rollback().catch(() => undefined);
      this.logger.error("Failed to update teacher: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPatch(
    "/:id/status",
    authMiddleware,
    requireRole("admin", "principal"),
    validateId,
    validateTeacherStatus
  )
  async updateStatus(@request() req: Request, @response() res: Response) {
    const context = this.getContext();
    const sequelize = context.databaseConnection!;
    const transaction = await sequelize.transaction();

    try {
      const id = +req.params.id;
      const accountStatus: "active" | "inactive" = req.body.accountStatus;
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const existing = await TeacherModel.findByPk(id, { transaction });
      if (!existing) {
        await transaction.rollback();
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Teacher not found" });
      }

      await TeacherModel.update(
        { account_status: accountStatus },
        { where: { Id: id }, transaction }
      );

      if (existing.user_id) {
        const profile = await UserProfileModel.findByPk(existing.user_id, {
          transaction,
        });
        if (profile) {
          await UserProfileModel.update(
            { account_status: accountStatus },
            { where: { id: profile.id }, transaction }
          );
          if (profile.keycloak_user_id) {
            await this.keycloakService.setUserEnabled(
              profile.keycloak_user_id,
              accountStatus === "active"
            );
          }
        }
      }

      await transaction.commit();
      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json({ Id: id, accountStatus });
    } catch (error: any) {
      await transaction.rollback().catch(() => undefined);
      this.logger.error("Failed to update teacher status: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPost(
    "/:id/reset-password",
    authMiddleware,
    requireRole("admin", "principal"),
    validateId
  )
  async resetPassword(@request() req: Request, @response() res: Response) {
    try {
      const id = +req.params.id;
      const context = this.getContext();
      const sequelize = context.databaseConnection!;
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const teacher = await TeacherModel.findByPk(id);
      const teacherValues = teacher?.dataValues;
      if (!teacherValues || !teacherValues.user_id) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Teacher account not found" });
      }

      const profile = await UserProfileModel.findByPk(teacherValues.user_id);
      const profileValues = profile?.dataValues;
      if (!profileValues || !profileValues.keycloak_user_id) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Keycloak account not found for teacher" });
      }

      const initialPassword = profileValues.phone_number;
      await this.keycloakService.setUserPassword(
        profileValues.keycloak_user_id,
        initialPassword,
        true
      );
      await this.keycloakService.logoutUser(profileValues.keycloak_user_id).catch(() => undefined);

      await UserProfileModel.update(
        {
          must_change_password: true,
          recovery_failed_attempts: 0,
          recovery_locked_until: null,
        },
        { where: { id: profileValues.id } }
      );

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json({
        message: "Password reset to registered phone number. Password change required on next login.",
        uniqueLoginId: profileValues.unique_login_id,
        temporaryPassword: initialPassword,
        mustChangePassword: true,
      });
    } catch (error: any) {
      this.logger.error("Failed to reset teacher password: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpDelete(
    "/:id",
    authMiddleware,
    requireRole("admin", "principal"),
    validateId
  )
  async delete(@request() req: Request, @response() res: Response) {
    try {
      const id = +req.params.id;
      const context = this.getContext();
      const sequelize = context.databaseConnection!;
      const TeacherModel = sequelize.model(DTOTeacher.name) as typeof DTOTeacher;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const existing = await TeacherModel.findByPk(id);
      let keycloakUserId: string | null = null;
      let userProfileId: number | null = null;
      if (existing?.user_id) {
        userProfileId = existing.user_id;
        const profile = await UserProfileModel.findByPk(existing.user_id);
        keycloakUserId = profile?.keycloak_user_id || null;
      }

      const status = await this.serviceTeacher.delete(id);

      if (userProfileId) {
        await UserProfileModel.destroy({ where: { id: userProfileId } });
      }
      if (keycloakUserId) {
        await this.keycloakService.deleteUser(keycloakUserId).catch((kcErr) => {
          this.logger.warn(
            `Deleted teacher ${id} locally, but failed deleting Keycloak user: ${kcErr.message}`
          );
        });
      }

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json(status);
    } catch (error: any) {
      this.logger.error("Failed to delete teacher: " + error.message);
      return this.handleError(error, res);
    }
  }
}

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
  decryptAadhaar,
  encryptAadhaar,
  hmacAadhaar,
  maskAadhaar,
  normalizeAadhaar,
} from "../common/utility/aadhaar-crypto";
import { generateUniqueLoginId } from "../common/utility/unique-id";

import { DTOUserProfile } from "../12.userprofile/7.dto.model";
import { DTOStudent } from "./7.dto.model";
import { DTOSchool } from "../1.school/7.dto.model";
import { IStudent, IStudentPublic } from "./0.model";
import {
  validateAdhaar,
  validateCreateStudent,
  validateStudentStatus,
  validateUpdateStudent,
} from "./1.validator";
import { IServiceStudent } from "./3.service.model";
import { ServiceStudentProgressImpl } from "./3.service.student.progress";

function toPublicStudent(student: IStudent | DTOStudent): IStudentPublic {
  const values =
    "dataValues" in student
      ? (student as DTOStudent & { dataValues: Record<string, any> }).dataValues
      : (student as IStudent);

  let aadhaarMasked: string | null = null;
  if (values.adhaar) {
    aadhaarMasked = maskAadhaar(values.adhaar);
  } else if (values.aadhaar_encrypted) {
    try {
      aadhaarMasked = maskAadhaar(decryptAadhaar(values.aadhaar_encrypted));
    } catch {
      aadhaarMasked = null;
    }
  }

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
    rollNumber: values.roll_number ?? values.rollNumber ?? null,
    phoneNumber: values.phone_number ?? values.phoneNumber ?? null,
    accountStatus:
      (values.account_status ?? values.accountStatus ?? "active") as
        | "active"
        | "inactive",
    aadhaarMasked,
    hasAadhaar: Boolean(
      values.aadhaar_hmac ||
        values.aadhaar_encrypted ||
        values.adhaar
    ),
    createdAt: values.created_at ?? values.createdAt,
    updatedAt: values.updated_at ?? values.updatedAt,
  };
}

@controller("/student")
export class ControllerStudent extends BaseController {
  private logger: ILogger;
  private serviceStudent: IServiceStudent;
  private serviceStudentProgressImpl: ServiceStudentProgressImpl;
  private keycloakService: KeycloakService;

  constructor() {
    super();
    this.logger = container.get(TYPES.LoggerService);
    this.serviceStudent = container.get(TYPES.ServiceStudent);
    this.serviceStudentProgressImpl = new ServiceStudentProgressImpl();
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
      const StudentModel = context.databaseConnection!.model(DTOStudent.name) as typeof DTOStudent;

      const where: any = {};
      if (req.query.schoolId) where.school = +req.query.schoolId;
      if (req.query.standardId) where.standard = +req.query.standardId;
      if (q) {
        where[Op.or] = [
          { name: { [Op.iLike]: `%${q}%` } },
          { unique_login_id: { [Op.iLike]: `%${q}%` } },
          { roll_number: { [Op.iLike]: `%${q}%` } },
          { phone_number: { [Op.iLike]: `%${q}%` } },
        ];
      }

      const list = await StudentModel.findAll({
        where,
        order: [["Id", "DESC"]],
        limit: 200,
      });

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json(list.map(toPublicStudent));
    } catch (error: any) {
      this.logger.error("Failed to search students: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpGet(
    "/school/:schoolId/standard/:standardId",
    authMiddleware,
    requireRole("admin", "principal", "teacher")
  )
  async getAll(@request() req: Request, @response() res: Response) {
    try {
      const schoolId = +req.params.schoolId;
      const standardId = +req.params.standardId;
      const q = String(req.query.search || "").trim();

      const context = this.getContext();
      const StudentModel = context.databaseConnection!.model(DTOStudent.name) as typeof DTOStudent;
      const where: any = { school: schoolId, standard: standardId };
      const requestUser = (req as any).user as AuthenticatedUser;
      const SchoolModel = context.databaseConnection!.model(DTOSchool.name) as typeof DTOSchool;
      const school = await SchoolModel.findByPk(schoolId);
      if (requestUser.role === "teacher" && school?.dataValues?.institutionType === "school") {
        if (requestUser.school !== schoolId || requestUser.standard !== standardId) {
          return res.status(HttpStatusCode.FORBIDDEN).json({
            message: "You are not assigned to this school standard.",
          });
        }
      }

      if (q) {
        where[Op.or] = [
          { name: { [Op.iLike]: `%${q}%` } },
          { unique_login_id: { [Op.iLike]: `%${q}%` } },
          { roll_number: { [Op.iLike]: `%${q}%` } },
          { phone_number: { [Op.iLike]: `%${q}%` } },
        ];
      }

      const studentList = await StudentModel.findAll({
        where,
        order: [["Id", "DESC"]],
      });

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json(studentList.map(toPublicStudent));
    } catch (error: any) {
      this.logger.error("Failed to list students: " + error.message);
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
      const StudentModel = context.databaseConnection!.model(DTOStudent.name) as typeof DTOStudent;
      const digest = hmacAadhaar(raw);

      let student = await StudentModel.findOne({ where: { aadhaar_hmac: digest } });
      if (!student) {
        // Legacy fallback without exposing Aadhaar in response
        student = await StudentModel.findOne({ where: { adhaar: raw } });
      }

      this.setCommonHeaders(res);
      if (!student) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Student not found" });
      }

      return res.status(HttpStatusCode.OK).json(toPublicStudent(student));
    } catch (error: any) {
      this.logger.error("Failed to lookup student");
      return this.handleError(error, res);
    }
  }

  @httpGet("/:id", authMiddleware, validateId)
  async get(@request() req: Request, @response() res: Response) {
    try {
      const id = +req.params.id;
      const user = (req as any).user as AuthenticatedUser;
      const isPrivileged = ["admin", "principal", "teacher"].includes(user.role);
      const isSelfStudent = user.role === "student" && user.studentId === id;

      if (!isPrivileged && !isSelfStudent) {
        return res
          .status(HttpStatusCode.FORBIDDEN)
          .json({ message: "Forbidden: You do not have permission to access this resource" });
      }

      const student = await this.serviceStudent.get(id);
      this.setCommonHeaders(res);
      if (!student) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Student not found" });
      }
      if (user.role === "teacher") {
        const context = this.getContext();
        const SchoolModel = context.databaseConnection!.model(DTOSchool.name) as typeof DTOSchool;
        const school = await SchoolModel.findByPk(Number(student.school));
        if (school?.dataValues?.institutionType === "school") {
          if (
            user.school !== Number(student.school) ||
            user.standard !== Number(student.standard)
          ) {
            return res.status(HttpStatusCode.FORBIDDEN).json({
              message: "You are not assigned to this student's school standard.",
            });
          }
        }
      }

      return res.status(HttpStatusCode.OK).json(toPublicStudent(student));
    } catch (error: any) {
      this.logger.error("Failed to get student: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPost(
    "/",
    authMiddleware,
    requireRole("admin", "principal"),
    validateCreateStudent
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
        rollNumber,
        phoneNumber,
        adhaar,
        school,
        standard,
      } = req.body;

      const cleanFirst = String(firstName).trim();
      const cleanMiddle = middleName ? String(middleName).trim() : null;
      const cleanLast = String(lastName).trim();
      const fullName = buildFullName(cleanFirst, cleanMiddle, cleanLast);
      const cleanPhone = String(phoneNumber).trim();
      const normalizedAadhaar = normalizeAadhaar(adhaar);
      const aadhaarEncrypted = encryptAadhaar(normalizedAadhaar);
      const aadhaarHmac = hmacAadhaar(normalizedAadhaar);
      // Verify initial password meets Keycloak minimum length (8+ chars, digits)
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

      // 2. Provision account in Keycloak (username = 6-digit ID, initial password = phone number)
      createdKeycloakUserId = await this.keycloakService.createUser({
        uniqueLoginId,
        firstName: cleanFirst,
        lastName: cleanLast,
        initialPassword: cleanPhone,
        role: "student",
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
          email: null,
          role: "student",
          account_status: "active",
          must_change_password: true,
        },
        { transaction }
      );
      const userProfileValues =
        (userProfile as DTOUserProfile & { dataValues?: Record<string, any> }).dataValues ||
        (userProfile as unknown as Record<string, any>);

      // 4. Create student profile linked to user_profile (roll_number is NOT globally unique!)
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const studentObj = await StudentModel.create(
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
          roll_number: String(rollNumber).trim(),
          phone_number: cleanPhone,
          aadhaar_encrypted: aadhaarEncrypted,
          aadhaar_hmac: aadhaarHmac,
          account_status: "active",
        },
        { transaction }
      );

      await transaction.commit();

      // 5. Initialize student progress rows (outside auth tx so failure doesn't orphan Keycloak)
      try {
        await this.serviceStudentProgressImpl.create(studentObj.dataValues as IStudent);
      } catch (progressErr: any) {
        this.logger.warn(
          `Student ${studentObj.Id} created, but initial progress setup failed: ${progressErr.message}`
        );
      }

      this.logger.info(
        `Student registered with uniqueLoginId=${uniqueLoginId} (studentId=${studentObj.Id})`
      );

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json({
        ...toPublicStudent(studentObj),
        generatedCredentials: {
          name: fullName,
          uniqueLoginId,
          initialPassword: cleanPhone,
          role: "student",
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
      this.logger.error("Failed to create student: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPut(
    "/:id",
    authMiddleware,
    requireRole("admin", "principal"),
    validateId,
    validateUpdateStudent
  )
  async update(@request() req: Request, @response() res: Response) {
    const context = this.getContext();
    const sequelize = context.databaseConnection!;
    const transaction = await sequelize.transaction();

    try {
      const id = +req.params.id;
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const existing = await StudentModel.findByPk(id, { transaction });
      if (!existing) {
        await transaction.rollback();
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Student not found" });
      }
      const existingValues = existing.dataValues;

      const firstName =
        req.body.firstName !== undefined
          ? String(req.body.firstName).trim()
          : existingValues.first_name || existingValues.name.split(" ")[0] || "";
      const middleName =
        req.body.middleName !== undefined
          ? req.body.middleName
            ? String(req.body.middleName).trim()
            : null
          : existingValues.middle_name ?? null;
      const lastName =
        req.body.lastName !== undefined
          ? String(req.body.lastName).trim()
          : existingValues.last_name || existingValues.name.split(" ").slice(1).join(" ") || "";

      const fullName =
        req.body.firstName !== undefined ||
        req.body.middleName !== undefined ||
        req.body.lastName !== undefined
          ? buildFullName(firstName, middleName, lastName)
          : req.body.name
          ? String(req.body.name).trim()
          : existingValues.name;

      // IMPORTANT: unique_login_id is immutable on profile edits!
      const studentUpdates: Record<string, any> = {
        name: fullName,
        first_name: firstName || existingValues.first_name,
        middle_name: middleName,
        last_name: lastName || existingValues.last_name,
      };
      if (req.body.rollNumber !== undefined) {
        studentUpdates.roll_number = String(req.body.rollNumber).trim();
      }
      if (req.body.phoneNumber !== undefined) {
        studentUpdates.phone_number = String(req.body.phoneNumber).trim();
      }
      if (req.body.school !== undefined) {
        studentUpdates.school = Number(req.body.school);
      }
      if (req.body.standard !== undefined) {
        studentUpdates.standard = Number(req.body.standard);
      }
      if (req.body.adhaar && String(req.body.adhaar).trim() !== "") {
        const normalized = normalizeAadhaar(req.body.adhaar);
        studentUpdates.aadhaar_encrypted = encryptAadhaar(normalized);
        studentUpdates.aadhaar_hmac = hmacAadhaar(normalized);
        studentUpdates.adhaar = null;
      }

      await StudentModel.update(studentUpdates, {
        where: { Id: id },
        transaction,
      });

      if (existingValues.user_id) {
        const profile = await UserProfileModel.findByPk(existingValues.user_id, {
          transaction,
        });
        if (profile) {
          const profileUpdates: Record<string, any> = {
            first_name: firstName || profile.first_name,
            middle_name: middleName,
            last_name: lastName || profile.last_name,
            full_name: fullName,
          };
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
            });
          }
        }
      }

      await transaction.commit();
      const updated = await StudentModel.findByPk(id);
      this.setCommonHeaders(res);
      return res
        .status(HttpStatusCode.OK)
        .json(updated ? toPublicStudent(updated) : { updated: true });
    } catch (error: any) {
      await transaction.rollback().catch(() => undefined);
      this.logger.error("Failed to update student: " + error.message);
      return this.handleError(error, res);
    }
  }

  @httpPatch(
    "/:id/status",
    authMiddleware,
    requireRole("admin", "principal"),
    validateId,
    validateStudentStatus
  )
  async updateStatus(@request() req: Request, @response() res: Response) {
    const context = this.getContext();
    const sequelize = context.databaseConnection!;
    const transaction = await sequelize.transaction();

    try {
      const id = +req.params.id;
      const accountStatus: "active" | "inactive" = req.body.accountStatus;
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const existing = await StudentModel.findByPk(id, { transaction });
      if (!existing) {
        await transaction.rollback();
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Student not found" });
      }

      await StudentModel.update(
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
      this.logger.error("Failed to update student status: " + error.message);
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
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const student = await StudentModel.findByPk(id);
      const studentValues = student?.dataValues;
      if (!studentValues || !studentValues.user_id) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Student account not found" });
      }

      const profile = await UserProfileModel.findByPk(studentValues.user_id);
      const profileValues = profile?.dataValues;
      if (!profileValues || !profileValues.keycloak_user_id) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Keycloak account not found for student" });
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
      this.logger.error("Failed to reset student password: " + error.message);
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
      const StudentModel = sequelize.model(DTOStudent.name) as typeof DTOStudent;
      const UserProfileModel = sequelize.model(DTOUserProfile.name) as typeof DTOUserProfile;

      const existing = await StudentModel.findByPk(id);
      let keycloakUserId: string | null = null;
      let userProfileId: number | null = null;
      if (existing?.user_id) {
        userProfileId = existing.user_id;
        const profile = await UserProfileModel.findByPk(existing.user_id);
        keycloakUserId = profile?.keycloak_user_id || null;
      }

      await this.serviceStudentProgressImpl.delete(id);
      const status = await this.serviceStudent.delete(id);

      if (userProfileId) {
        await UserProfileModel.destroy({ where: { id: userProfileId } });
      }
      if (keycloakUserId) {
        await this.keycloakService.deleteUser(keycloakUserId).catch((kcErr) => {
          this.logger.warn(
            `Deleted student ${id} locally, but failed deleting Keycloak user: ${kcErr.message}`
          );
        });
      }

      this.setCommonHeaders(res);
      return res.status(HttpStatusCode.OK).json(status);
    } catch (error: any) {
      this.logger.error("Failed to delete student: " + error.message);
      return this.handleError(error, res);
    }
  }
}

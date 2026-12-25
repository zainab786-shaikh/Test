import { Request, Response, NextFunction } from "express";
import jwt, { JwtHeader } from "jsonwebtoken";
import { container } from "../../ioc/container";
import { KeycloakService } from "../service/keycloak.service";
import { RequestContextProvider } from "../service/request-context.service";
import { DTOUserProfile } from "../../12.userprofile/7.dto.model";
import { DTOStudent } from "../../3.1.student/7.dto.model";
import { DTOTeacher } from "../../3.2.teacher/7.dto.model";

export interface AuthenticatedUser {
  userId?: number;
  name?: string;
  role: string;
  referenceId?: number;
  uniqueLoginId?: string;
  keycloakUserId?: string;
  school?: number;
  standard?: number;
  studentId?: number;
  teacherId?: number;
  authProvider: "local" | "keycloak";
}

/**
 * Dual-issuer JWT verification helper:
 * 1. HS256 tokens signed with JWT_SECRET (existing Admin / legacy login — UNCHANGED)
 * 2. RS256 tokens issued by Keycloak realm `learnzy` (Students & Teachers)
 */
export async function verifyAnyJwtToken(
  token: string
): Promise<AuthenticatedUser | null> {
  if (!token || token === "Token") {
    return null;
  }

  const header = (jwt.decode(token, { complete: true }) as { header?: JwtHeader } | null)?.header;
  if (!header) {
    return null;
  }

  // 1. Existing local/Admin HS256 JWT
  if (header.alg === "HS256" || !header.kid) {
    try {
      const jwtSecret =
        process.env.JWT_SECRET || "your-default-secret-change-in-production";
      const decoded = jwt.verify(token, jwtSecret) as any;
      return {
        userId: decoded.userId,
        name: decoded.name,
        role: decoded.role,
        referenceId: decoded.referenceId,
        authProvider: "local",
      };
    } catch {
      return null;
    }
  }

  // 2. Keycloak RS256 JWT
  if (header.alg === "RS256") {
    try {
      const keycloakService = container.get(KeycloakService);
      const verified = await keycloakService.verifyAccessToken(token);
      if (!verified || !verified.role) {
        return null;
      }

      const authUser: AuthenticatedUser = {
        name: verified.name,
        role: verified.role,
        uniqueLoginId: verified.preferred_username,
        keycloakUserId: verified.sub,
        authProvider: "keycloak",
      };

      // Enrich with local profile/student/teacher IDs when request context is available
      try {
        const ctx = container.get(RequestContextProvider).get();
        if (ctx?.databaseConnection) {
          const UserProfileModel = ctx.databaseConnection.model(DTOUserProfile.name) as typeof DTOUserProfile;
          const profile = await UserProfileModel.findOne({
            where: { keycloak_user_id: verified.sub },
          });
          if (profile) {
            const profileValues = profile.dataValues;
            if (profileValues.account_status !== "active") {
              return null;
            }
            authUser.userId = profileValues.id;
            authUser.name = profileValues.full_name;
            authUser.role = profileValues.role;
            authUser.uniqueLoginId = profileValues.unique_login_id;

            if (profileValues.role === "student") {
              const StudentModel = ctx.databaseConnection.model(DTOStudent.name) as typeof DTOStudent;
              const student = await StudentModel.findOne({ where: { user_id: profileValues.id } });
              if (student) {
                const studentValues = student.dataValues;
                authUser.studentId = studentValues.Id;
                authUser.school = studentValues.school;
                authUser.standard = studentValues.standard;
                authUser.referenceId = studentValues.Id;
              }
            } else if (profileValues.role === "teacher") {
              const TeacherModel = ctx.databaseConnection.model(DTOTeacher.name) as typeof DTOTeacher;
              const teacher = await TeacherModel.findOne({ where: { user_id: profileValues.id } });
              if (teacher) {
                const teacherValues = teacher.dataValues;
                authUser.teacherId = teacherValues.Id;
                authUser.school = teacherValues.school;
                authUser.standard = teacherValues.standard;
                authUser.referenceId = teacherValues.Id;
              }
            }
          }
        }
      } catch {
        // Proceed with verified Keycloak claims if model lookup is unavailable
      }

      return authUser;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Authentication Middleware
 * Verifies either existing Admin HS256 JWT or Keycloak RS256 access token.
 */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
      return res.status(401).json({ message: "No token provided" });
    }

    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    const user = await verifyAnyJwtToken(token);
    if (!user) {
      return res.status(401).json({ message: "Invalid or expired token" });
    }

    (req as any).user = user;
    next();
  } catch {
    return res.status(401).json({ message: "Unauthorized" });
  }
}

/**
 * Role-based Authorization Middleware Factory
 * Checks whether authenticated user has one of the allowed existing roles.
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user as AuthenticatedUser | undefined;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const userRole =
      typeof user.role === "string" ? user.role.trim().toLowerCase() : "";
    if (
      !userRole ||
      !allowedRoles.some((role) => role.trim().toLowerCase() === userRole)
    ) {
      return res.status(403).json({
        message: "Forbidden: You do not have permission to access this resource",
      });
    }

    next();
  };
}

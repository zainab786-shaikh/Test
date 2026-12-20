import { Request, Response, NextFunction } from "express";
import { HttpStatusCode } from "./constant/http-status-code";
import { CONSTANT } from "./constant/constant";
import { ILogger } from "./service/logger.service";
import { ServiceTenant } from "./service/tenant.service";
import TYPES from "../ioc/types";
import { container } from "../ioc/container";
import {
  RequestContext,
  RequestContextProvider,
} from "./service/request-context.service";

export class Validate {
  private logger: ILogger;
  private tenantService: ServiceTenant;

  constructor() {
    this.logger = container.get(TYPES.LoggerService);
    this.tenantService = container.get(ServiceTenant);
  }

  private readonly publicPaths = [
    "/logindetail/validate",
    "/auth/login",
    "/auth/refresh",
    "/auth/first-login-password",
    "/auth/forgot-id",
    "/auth/forgot-password",
    "/health",
  ];

  private isPublicPath(path: string): boolean {
    const clean = (path || "").replace(/^\/v1/, "").split("?")[0];
    return this.publicPaths.some((p) => clean === p || clean.startsWith(p + "/"));
  }

  public async headers(req: Request, res: Response, next: NextFunction) {
    try {
      const tenantId = await this.extractTenantId(req);
      if (!tenantId) {
        return next({
          code: HttpStatusCode.BAD_REQUEST,
          message: CONSTANT.MESSAGE.TENANT_ID_MISSING,
        });
      }

      const isValidTenant = this.tenantService.isValidTenant(tenantId);
      if (!isValidTenant) {
        return next({
          code: HttpStatusCode.FORBIDDEN,
          message: CONSTANT.MESSAGE.ACCESS_DENIED,
        });
      }

      // Skip bearer verification on explicitly public auth/health endpoints,
      // while still allowing student/teacher/admin controllers to enforce authMiddleware + requireRole.
      if (!this.isPublicPath(req.path)) {
        const token = this.extractToken(req);
        // Only enforce strict verification here when the route is protected student/teacher/admin
        // or when a real token is provided (avoids breaking unrelated legacy public pages).
        if (
          token &&
          token !== "Token"
        ) {
          const isValidToken = await this.tenantService.verifyToken(tenantId, token);
          if (!isValidToken) {
            return next({
              code: HttpStatusCode.UNAUTHORIZED,
              message: "Invalid or expired token",
            });
          }
        }
      }

      // Setup request context
      await this.setupRequestContext(req, tenantId, next);
    } catch (error) {
      next(error);
    }
  }

  // Extract tenant ID from request headers
  private extractTenantId(req: Request): string | null {
    return (req.headers["tenantid"] as string) ?? null;
  }

  // Extract token from the request headers (case-insensitive Bearer prefix)
  private extractToken(req: Request): string {
    const authHeader = (req.headers["authorization"] as string) ?? "";
    return authHeader.replace(/^Bearer\s+/i, "").trim();
  }

  // Setup request context with tenant information
  private async setupRequestContext(
    req: Request,
    tenantId: string,
    next: NextFunction
  ): Promise<void> {
    const requestHeaders = {
      tenantid: tenantId,
      traceparent: req.headers["traceparent"] as string,
      authorization: req.headers["authorization"] as string,
    };

    const contextProvider = container.get(RequestContextProvider);
    const context = new RequestContext();
    context.tenantId = tenantId;
    context.traceparent = requestHeaders.traceparent;
    context.databaseConnection = this.tenantService.getConnection(tenantId);

    contextProvider.run(context, () =>  next());
  }
}

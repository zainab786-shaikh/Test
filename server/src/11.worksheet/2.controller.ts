import { Request, Response } from "express";
import { inject } from "inversify";
import {
  controller,
  httpGet,
  httpPost,
  request,
  response,
} from "inversify-express-utils";
import fs from "fs";
import path from "path";

import { ILogger } from "../common/service/logger.service";
import TYPES from "../ioc/types";
import { container } from "../ioc/container";
import { BaseController } from "../common/base-controller";
import { HttpStatusCode } from "../common/constant/http-status-code";
import { authMiddleware, requireRole } from "../common/middleware/auth.middleware";
import { validateWorksheet } from "./1.validator";
import { IServiceWorksheet } from "./3.service.model";
import { InsufficientWorksheetQuestionsError } from "./worksheet.errors";

@controller("/worksheet")
export class ControllerWorksheet extends BaseController {
  private logger: ILogger;
  private serviceWorksheet: IServiceWorksheet;

  constructor() {
    super();
    this.logger = container.get(TYPES.LoggerService);
    this.serviceWorksheet = container.get(TYPES.ServiceWorksheet);
  }

  private setCommonHeaders(res: Response) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000, includeSubDomains"
    );
  }

  @httpGet("/available-questions/:lessonId", authMiddleware, requireRole("admin"))
  async getAvailableQuestions(
    @request() req: Request,
    @response() res: Response
  ) {
    try {
      const lessonId = +req.params.lessonId;
      const counts = await this.serviceWorksheet.getAvailableQuestionsCount(lessonId);
      this.setCommonHeaders(res);
      res.status(HttpStatusCode.OK).json(counts);
    } catch (error: any) {
      this.logger.error(error);
      return this.handleError(error, res);
    }
  }

  @httpPost("/", authMiddleware, requireRole("admin"), validateWorksheet)
  async create(@request() req: Request, @response() res: Response) {
    try {
      const result = await this.serviceWorksheet.createWorksheet(null, req.body);
      this.setCommonHeaders(res);

      res.status(HttpStatusCode.OK).json({
        message: "Worksheet generated successfully",
        worksheet: result.worksheet,
        zipUrl: `/v1/worksheet/download/${result.worksheet.Id}`,
      });
    } catch (error: any) {
      this.logger.error(error);
      if (error instanceof InsufficientWorksheetQuestionsError) {
        return res
          .status(HttpStatusCode.BAD_REQUEST)
          .json({ message: error.message });
      }
      return this.handleError(error, res);
    }
  }

  @httpGet("/answer-key/:paperCode", authMiddleware, requireRole("admin"))
  async getAnswerKey(@request() req: Request, @response() res: Response) {
    try {
      const result = await this.serviceWorksheet.getAnswerKeyByCode(
        String(req.params.paperCode)
      );
      this.setCommonHeaders(res);
      if (!result) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "No answer key exists for this paper code" });
      }
      return res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.logger.error(error);
      return this.handleError(error, res);
    }
  }

  @httpGet(
    "/answer-key/worksheet/:worksheetId/student/:studentNumber",
    authMiddleware,
    requireRole("admin")
  )
  async getAnswerKeyByWorksheetAndStudent(
    @request() req: Request,
    @response() res: Response
  ) {
    try {
      const worksheetId = Number(req.params.worksheetId);
      const studentNumber = Number(req.params.studentNumber);
      if (
        !Number.isSafeInteger(worksheetId) ||
        worksheetId < 1 ||
        !Number.isSafeInteger(studentNumber) ||
        studentNumber < 1
      ) {
        return res
          .status(HttpStatusCode.BAD_REQUEST)
          .json({ message: "Worksheet ID and student number must be positive integers." });
      }

      const result =
        await this.serviceWorksheet.getAnswerKeyByWorksheetAndStudent(
          worksheetId,
          studentNumber
        );
      this.setCommonHeaders(res);
      if (!result) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "No paper exists for this worksheet and student number." });
      }
      return res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.logger.error(error);
      return this.handleError(error, res);
    }
  }

  @httpGet("/download/:id", authMiddleware, requireRole("admin"))
  async download(@request() req: Request, @response() res: Response) {
    try {
      const id = +req.params.id;
      const zipPath = path.join(process.cwd(), "downloads", `Worksheet_${id}.zip`);
      this.setCommonHeaders(res);

      if (!fs.existsSync(zipPath)) {
        return res
          .status(HttpStatusCode.NOT_FOUND)
          .json({ message: "Worksheet ZIP file not found" });
      }

      res.download(zipPath, `Worksheet_${id}.zip`);
    } catch (error: any) {
      this.logger.error(error);
      return this.handleError(error, res);
    }
  }
}

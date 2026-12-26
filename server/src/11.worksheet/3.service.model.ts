import {
  IWorksheet,
  IWorksheetPaper,
  WorksheetAnswerKey,
} from "./0.model";

export interface IServiceWorksheet {
  getAvailableQuestionsCount(
    lessonId: number
  ): Promise<{
    MCQ: number;
    TRUE_FALSE: number;
    FILL_BLANK: number;
    SHORT_ANSWER: number;
    MATCH_COLUMNS: number;
    LONG_ANSWER: number;
  }>;
  createWorksheet(
    teacherId: number | null,
    config: {
      lessonId: number;
      studentCount: number;
    }
  ): Promise<{ worksheet: IWorksheet; zipPath: string }>;
  getById(id: number): Promise<IWorksheet | null>;
  getAnswerKeyByCode(
    paperCode: string
  ): Promise<{ paperCode: string; answerKey: WorksheetAnswerKey } | null>;
  getAnswerKeyByWorksheetAndStudent(
    worksheetId: number,
    studentNumber: number
  ): Promise<{
    worksheetId: number;
    studentNumber: number;
    paperCode: string;
    answerKey: WorksheetAnswerKey;
  } | null>;
}

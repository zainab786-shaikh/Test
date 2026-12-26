import { randomBytes } from "crypto";
import { injectable } from "inversify";
import { QueryTypes, Sequelize } from "sequelize";
import fs from "fs";
import path from "path";
const { ZipArchive } = require("archiver") as any;
const PdfPrinter = require("pdfmake/js/Printer").default;

import TYPES from "../ioc/types";
import { container } from "../ioc/container";
import {
  IWorksheet,
  IWorksheetPaper,
  IWorksheetQuestion,
  WorksheetAnswerKey,
} from "./0.model";
import { IServiceWorksheet } from "./3.service.model";
import {
  IRepoWorksheet,
  IRepoWorksheetPaper,
  IRepoWorksheetQuestion,
} from "./5.repo.model";
import { IRepoLessonSection } from "../7.lessonsection/5.repo.model";
import { IRepoLesson } from "../7.lesson/5.repo.model";
import { IRepoSubject } from "../6.subject/5.repo.model";
import { ServiceTenant } from "../common/service/tenant.service";
import { RequestContextProvider } from "../common/service/request-context.service";
import { InsufficientWorksheetQuestionsError } from "./worksheet.errors";
import { generateAnswerSheet } from "./worksheet.answer-sheet";
import { createQuestionPaperPdf } from "./worksheet.question-paper";

const QUESTION_TYPES = [
  { key: "MCQ", label: "Multiple Choice", section: "quiz" },
  { key: "TRUE_FALSE", label: "True / False", section: "truefalse" },
  { key: "FILL_BLANK", label: "Fill in the Blanks", section: "fillblanks" },
  { key: "SHORT_ANSWER", label: "Short Answer", section: "shortquestion" },
  { key: "MATCH_COLUMNS", label: "Match the Pairs", section: "matchcolumns" },
  { key: "LONG_ANSWER", label: "Long Answer", section: "longanswers" },
] as const;

type QuestionType = (typeof QUESTION_TYPES)[number]["key"];
const QUESTIONS_PER_TYPE: Record<QuestionType, number> = {
  MCQ: 10,
  TRUE_FALSE: 10,
  FILL_BLANK: 10,
  SHORT_ANSWER: 10,
  MATCH_COLUMNS: 10,
  LONG_ANSWER: 5,
};

type Question = Record<string, any> & {
  sectionId: number;
  index: number;
};
type StudentPaper = {
  paperCode: string;
  MCQ: Question[];
  TRUE_FALSE: Question[];
  FILL_BLANK: Question[];
  SHORT_ANSWER: Question[];
  MATCH_COLUMNS: Question[];
  MATCH_OPTIONS: string[];
  LONG_ANSWER: Question[];
  answerKey: WorksheetAnswerKey;
};

@injectable()
export class WorksheetServiceImpl implements IServiceWorksheet {
  private repoWorksheet: IRepoWorksheet;
  private repoWorksheetQuestion: IRepoWorksheetQuestion;
  private repoWorksheetPaper: IRepoWorksheetPaper;
  private repoLessonSection: IRepoLessonSection;
  private repoLesson: IRepoLesson;
  private repoSubject: IRepoSubject;

  constructor() {
    this.repoWorksheet = container.get(TYPES.RepoWorksheet);
    this.repoWorksheetQuestion = container.get(TYPES.RepoWorksheetQuestion);
    this.repoWorksheetPaper = container.get(TYPES.RepoWorksheetPaper);
    this.repoLessonSection = container.get(TYPES.RepoLessonSection);
    this.repoLesson = container.get(TYPES.RepoLesson);
    this.repoSubject = container.get(TYPES.RepoSubject);
  }

  async getAvailableQuestionsCount(
    lessonId: number
  ): Promise<Record<QuestionType, number>> {
    const sections = await this.repoLessonSection.getByLessonId(lessonId);
    const counts: Record<QuestionType, number> = {
      MCQ: 0,
      TRUE_FALSE: 0,
      FILL_BLANK: 0,
      SHORT_ANSWER: 0,
      MATCH_COLUMNS: 0,
      LONG_ANSWER: 0,
    };

    for (const section of sections || []) {
      counts.MCQ += parseQuestionArray(section.quiz, "multiple-choice").length;
      counts.TRUE_FALSE += parseQuestionArray(section.truefalse, "true/false").length;
      counts.FILL_BLANK += parseQuestionArray(section.fillblanks, "fill-in-the-blank").length;
      counts.SHORT_ANSWER += parseQuestionArray(section.shortquestion, "short-answer").length;
      counts.MATCH_COLUMNS += parseQuestionArray(section.matchcolumns, "matching").length;
      counts.LONG_ANSWER += parseQuestionArray(section.longanswers, "long-answer").length;
    }

    return counts;
  }

  async getById(id: number): Promise<IWorksheet | null> {
    return this.repoWorksheet.getById(id);
  }

  async getAnswerKeyByCode(
    paperCode: string
  ): Promise<{ paperCode: string; answerKey: WorksheetAnswerKey } | null> {
    const paper = await this.repoWorksheetPaper.getByCode(paperCode);
    if (!paper) return null;
    return { paperCode: paper.paper_code, answerKey: paper.answer_key };
  }

  async getAnswerKeyByWorksheetAndStudent(
    worksheetId: number,
    studentNumber: number
  ): Promise<{
    worksheetId: number;
    studentNumber: number;
    paperCode: string;
    answerKey: WorksheetAnswerKey;
  } | null> {
    const paper = await this.repoWorksheetPaper.getByWorksheetAndStudent(
      worksheetId,
      studentNumber
    );
    if (!paper) return null;
    return {
      worksheetId: paper.worksheet_id,
      studentNumber: paper.student_number,
      paperCode: paper.paper_code,
      answerKey: paper.answer_key,
    };
  }

  async createWorksheet(
    teacherId: number | null,
    config: { lessonId: number; studentCount: number }
  ): Promise<{ worksheet: IWorksheet; zipPath: string }> {
    const sections = await this.repoLessonSection.getByLessonId(config.lessonId);
    if (!sections?.length) {
      throw new Error("No lesson sections found for this lesson");
    }

    const questionPools: Record<QuestionType, Question[]> = {
      MCQ: [],
      TRUE_FALSE: [],
      FILL_BLANK: [],
      SHORT_ANSWER: [],
      MATCH_COLUMNS: [],
      LONG_ANSWER: [],
    };

    for (const section of sections) {
      for (const type of QUESTION_TYPES) {
        const questions = parseQuestionArray(
          section[type.section],
          type.label.toLowerCase()
        );
        questions.forEach((question, index) => {
          questionPools[type.key].push({
            ...question,
            sectionId: section.Id!,
            index,
          });
        });
      }
    }

    for (const type of QUESTION_TYPES) {
      const available = questionPools[type.key].length;
      const required = QUESTIONS_PER_TYPE[type.key];
      if (available < required) {
        throw new InsufficientWorksheetQuestionsError(
          `Not enough ${type.label} questions for this lesson. ` +
            `The worksheet needs ${required}, but only ${available} are available.`
        );
      }
    }

    const selectedByType = {} as Record<QuestionType, Question[][]>;
    for (const type of QUESTION_TYPES) {
      selectedByType[type.key] = selectQuestions(
        questionPools[type.key],
        QUESTIONS_PER_TYPE[type.key],
        config.studentCount
      );
    }

    const lesson = await this.repoLesson.getById(config.lessonId);
    if (!lesson) {
      throw new Error("Lesson not found");
    }
    const subject = lesson.subject
      ? await this.repoSubject.getById(lesson.subject)
      : null;
    const lessonName = lesson.name || "Lesson";
    const subjectName = subject?.name || "Subject";
    const title = `${lessonName} Worksheet`;

    const studentPapers = Array.from({ length: config.studentCount }, (_, index) =>
      buildStudentPaper(index, selectedByType)
    );

    const contextProvider = container.get(RequestContextProvider);
    const tenantId = contextProvider.get()?.tenantId || "tenanta";
    const tenantService = container.get(ServiceTenant);
    const studentIdDigits = await getStudentIdDigitCount(
      tenantService.getConnection(tenantId),
      tenantId
    );
    const transaction = await tenantService.executeTransaction(tenantId);
    let worksheet: IWorksheet | null = null;

    try {
      worksheet = await this.repoWorksheet.create(
        {
          teacher_id: teacherId,
          lesson_id: config.lessonId,
          title,
          student_count: config.studentCount,
        },
        transaction
      );
      if (!worksheet?.Id) {
        throw new Error("Failed to save worksheet to history");
      }

      for (let studentIndex = 0; studentIndex < config.studentCount; studentIndex++) {
        const studentNumber = studentIndex + 1;
        const paper = studentPapers[studentIndex];
        const selectedQuestions: Array<[QuestionType, Question[]]> = QUESTION_TYPES.map(
          ({ key }) => [key, paper[key]]
        );

        for (const [type, questions] of selectedQuestions) {
          for (
            let questionPosition = 0;
            questionPosition < questions.length;
            questionPosition++
          ) {
            const question = questions[questionPosition];
            const reference: Partial<IWorksheetQuestion> = {
              worksheet_id: worksheet.Id,
              student_number: studentNumber,
              paper_question_number: questionPosition + 1,
              lessonsection_id: question.sectionId,
              question_type: type,
              question_index: question.index,
            };
            const saved = await this.repoWorksheetQuestion.create(
              reference,
              transaction
            );
            if (!saved) {
              throw new Error("Failed to save worksheet question reference");
            }
          }
        }

        const paperRecord: Partial<IWorksheetPaper> = {
          worksheet_id: worksheet.Id,
          student_number: studentNumber,
          paper_code: paper.paperCode,
          answer_key: paper.answerKey,
        };
        const savedPaper = await this.repoWorksheetPaper.create(
          paperRecord,
          transaction
        );
        if (!savedPaper) {
          throw new Error("Failed to save worksheet paper answer key");
        }
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }

    const downloadsDir = path.join(process.cwd(), "downloads");
    fs.mkdirSync(downloadsDir, { recursive: true });
    const zipPath = path.join(downloadsDir, `Worksheet_${worksheet.Id}.zip`);
    const output = fs.createWriteStream(zipPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const archiveFinished = new Promise<void>((resolve, reject) => {
      output.once("close", resolve);
      output.once("error", reject);
      archive.once("error", reject);
    });
    archive.pipe(output);

    const fonts = {
      Roboto: {
        normal: path.join(
          process.cwd(),
          "node_modules/pdfmake/fonts/Roboto/Roboto-Regular.ttf"
        ),
        bold: path.join(
          process.cwd(),
          "node_modules/pdfmake/fonts/Roboto/Roboto-Medium.ttf"
        ),
        italics: path.join(
          process.cwd(),
          "node_modules/pdfmake/fonts/Roboto/Roboto-Italic.ttf"
        ),
        bolditalics: path.join(
          process.cwd(),
          "node_modules/pdfmake/fonts/Roboto/Roboto-MediumItalic.ttf"
        ),
      },
    };
    const virtualfs = require("pdfmake/js/virtual-fs").default;
    const URLResolver = require("pdfmake/js/URLResolver").default;
    const printer = new PdfPrinter(
      fonts,
      virtualfs,
      new URLResolver(virtualfs),
      undefined
    );

    try {
      for (let index = 0; index < studentPapers.length; index++) {
        const paper = studentPapers[index];
        const studentNumber = String(index + 1).padStart(3, "0");
        const questionPaper = await createQuestionPaperPdf(
          printer,
          title,
          subjectName,
          lessonName,
          paper
        );
        archive.append(questionPaper, {
          name: `Student_${studentNumber}_Question_Paper_${paper.paperCode}.pdf`,
        });

      }

      const answerSheet = await printer.createPdfKitDocument(
        generateAnswerSheet({
          studentIdDigits,
          paperCodeLength: studentPapers[0].paperCode.length,
          questionCounts: {
            multipleChoice: studentPapers[0].MCQ.length,
            trueFalse: studentPapers[0].TRUE_FALSE.length,
            fillBlanks: studentPapers[0].FILL_BLANK.length,
            matchPairs: studentPapers[0].MATCH_COLUMNS.length,
            shortAnswer: studentPapers[0].SHORT_ANSWER.length,
            longAnswer: studentPapers[0].LONG_ANSWER.length,
          },
        })
      );
      archive.append(answerSheet, { name: "Answer_Sheet.pdf" });
      answerSheet.end();

      await archive.finalize();
      await archiveFinished;
    } catch (error) {
      archive.destroy();
      output.destroy();
      fs.rmSync(zipPath, { force: true });
      throw error;
    }

    return { worksheet, zipPath };
  }
}

async function getStudentIdDigitCount(
  connection: Sequelize | null,
  schemaName: string
): Promise<number> {
  if (!connection) {
    throw new Error("Database connection is unavailable for the answer sheet.");
  }

  const columns = await connection.query<{
    character_maximum_length: number | null;
  }>(
    `SELECT character_maximum_length
     FROM information_schema.columns
     WHERE table_schema = :schemaName
       AND table_name = 'student'
       AND column_name = 'unique_login_id'`,
    {
      type: QueryTypes.SELECT,
      replacements: { schemaName },
    }
  );
  const digitCount = Number(columns[0]?.character_maximum_length);

  if (!Number.isSafeInteger(digitCount) || digitCount < 1) {
    throw new Error(
      "Could not determine the student unique ID length from the database."
    );
  }

  return digitCount;
}

function parseQuestionArray(
  serialized: string | undefined,
  label: string
): Question[] {
  if (!serialized) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch (error) {
    throw new Error(`The lesson's ${label} question data is invalid JSON.`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`The lesson's ${label} question data is not an array.`);
  }
  return parsed;
}

function shuffleArray<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

function selectQuestions(
  pool: Question[],
  quantity: number,
  studentCount: number
): Question[][] {
  const usage = new Map<Question, number>(pool.map((question) => [question, 0]));
  const selected: Question[][] = [];

  for (let student = 0; student < studentCount; student++) {
    const ranked = shuffleArray(pool).sort(
      (left, right) => usage.get(left)! - usage.get(right)!
    );
    const questions = ranked.slice(0, quantity);
    questions.forEach((question) => usage.set(question, usage.get(question)! + 1));
    selected.push(questions);
  }
  return selected;
}

function buildStudentPaper(
  studentIndex: number,
  selections: Record<QuestionType, Question[][]>
): StudentPaper {
  const mcq = shuffleArray(selections.MCQ[studentIndex]).map((question) =>
    shuffleMcqOptions(question)
  );
  const trueFalse = shuffleArray(selections.TRUE_FALSE[studentIndex]);
  const fillBlank = shuffleArray(selections.FILL_BLANK[studentIndex]);
  const shortAnswer = shuffleArray(selections.SHORT_ANSWER[studentIndex]);
  const matchColumns = shuffleArray(selections.MATCH_COLUMNS[studentIndex]);
  const shuffledMatchOptions = shuffleArray(
    matchColumns.map((question) => ({
      question,
      text: String(question.column_b ?? ""),
    }))
  );
  const matchOptions = shuffledMatchOptions.map((option) => option.text);
  const matchLabels = new Map(
    shuffledMatchOptions.map((option, index) => [
      option.question,
      optionLabel(index),
    ])
  );
  const labeledMatchColumns: Question[] = matchColumns.map((question) => ({
    ...question,
    matchLabel: matchLabels.get(question) || "Unavailable",
  }));
  const longAnswer = shuffleArray(selections.LONG_ANSWER[studentIndex]);
  const paperCode = randomBytes(8).toString("hex").toUpperCase();

  const answerKey: WorksheetAnswerKey = {
    MCQ: mcq.map((question, index) => ({
      questionNumber: index + 1,
      questionType: "MCQ",
      question: String(question.question ?? ""),
      options: question.options.map(String),
      answer: String(question.options[question.answer - 1]),
      answerLabel: optionLabel(question.answer - 1),
    })),
    TRUE_FALSE: trueFalse.map((question, index) => ({
      questionNumber: index + 1,
      questionType: "TRUE_FALSE",
      question: String(question.question ?? ""),
      answer: normalizeBoolean(question.answer),
    })),
    FILL_BLANK: fillBlank.map((question, index) => ({
      questionNumber: index + 1,
      questionType: "FILL_BLANK",
      question: String(question.question ?? ""),
      answer: resolveAnswerText(question),
    })),
    SHORT_ANSWER: shortAnswer.map((question, index) => ({
      questionNumber: index + 1,
      questionType: "SHORT_ANSWER",
      question: String(question.question ?? ""),
      answer: String(question.answer ?? ""),
    })),
    MATCH_COLUMNS: labeledMatchColumns.map((question, index) => ({
      questionNumber: index + 1,
      questionType: "MATCH_COLUMNS",
      question: String(question.column_a ?? ""),
      answer: String(question.column_b ?? ""),
      answerLabel: String(question.matchLabel),
    })),
    LONG_ANSWER: longAnswer.map((question, index) => ({
      questionNumber: index + 1,
      questionType: "LONG_ANSWER",
      question: String(question.question ?? ""),
      answer: String(question.answer ?? ""),
    })),
  };

  return {
    paperCode,
    MCQ: mcq,
    TRUE_FALSE: trueFalse,
    FILL_BLANK: fillBlank,
    SHORT_ANSWER: shortAnswer,
    MATCH_COLUMNS: labeledMatchColumns,
    MATCH_OPTIONS: matchOptions,
    LONG_ANSWER: longAnswer,
    answerKey,
  };
}

function shuffleMcqOptions(question: Question): Question {
  if (!Array.isArray(question.options) || question.options.length !== 4) {
    throw new Error("Each multiple-choice question must have exactly four options.");
  }
  const correctAnswer = Number(question.answer);
  if (!Number.isInteger(correctAnswer) || correctAnswer < 1 || correctAnswer > 4) {
    throw new Error("A multiple-choice question has an invalid answer index.");
  }
  const correctOption = question.options[correctAnswer - 1];
  const options = shuffleArray(question.options);
  return {
    ...question,
    options,
    answer: options.indexOf(correctOption) + 1,
  };
}

function normalizeBoolean(answer: unknown): boolean {
  if (typeof answer === "boolean") return answer;
  if (typeof answer === "string") {
    if (answer.toLowerCase() === "true") return true;
    if (answer.toLowerCase() === "false") return false;
  }
  throw new Error("A true/false question has an invalid answer.");
}

function resolveAnswerText(question: Question): string {
  if (Array.isArray(question.options)) {
    const index = Number(question.answer) - 1;
    if (index >= 0 && index < question.options.length) {
      return String(question.options[index]);
    }
  }
  return String(question.answer ?? "");
}

function optionLabel(index: number): string {
  return index >= 0 && index < 26
    ? String.fromCharCode(65 + index)
    : "Unavailable";
}



import { QueryTypes, Sequelize } from "sequelize";
import { container } from "../../ioc/container";
import { RequestContextProvider } from "./request-context.service";

export interface TextbookTopic {
  topic: string;
  name: string;
}

export interface TextbookLesson {
  id: string;
  name: string;
  topic: string;
}

export interface TextbookSection {
  id: string;
  name: string;
}

export interface TextbookLessonAlias {
  Id: number;
  name: string;
  subject: number;
  textbook_id: string;
}

export interface TextbookSectionAlias {
  Id: number;
  name: string;
  subject: number;
  lesson: number;
  textbook_id: string;
}

export interface TextbookSectionContent {
  name: string;
  explanation: string;
  quiz: string;
  fillblanks: string;
  truefalse: string;
  shortquestion: string;
  matchcolumns: string;
  longanswers: string;
}

function getDatabaseContext(): { sequelize: Sequelize; schema: string } {
  const context = container.get(RequestContextProvider).get();
  if (!context?.databaseConnection || !context.tenantId) {
    throw new Error("Tenant database context is unavailable");
  }
  return {
    sequelize: context.databaseConnection as Sequelize,
    schema: context.tenantId,
  };
}

function qualifiedTable(schema: string, table: string): string {
  const { sequelize } = getDatabaseContext();
  const queryInterface = sequelize.getQueryInterface();
  return `${queryInterface.quoteIdentifier(schema)}.${queryInterface.quoteIdentifier(table)}`;
}

async function selectRows<T extends object>(
  sequelize: Sequelize,
  query: string,
  replacements: Record<string, unknown> = {}
): Promise<T[]> {
  return sequelize.query<T>(query, {
    type: QueryTypes.SELECT,
    replacements,
  });
}

export async function findTextbookTopicsForSubject(
  subjectId: number
): Promise<TextbookTopic[]> {
  const { sequelize, schema } = getDatabaseContext();
  const tables = await selectRows<{ available: boolean }>(
    sequelize,
    `SELECT EXISTS (
       SELECT 1
       FROM information_schema.tables
       WHERE table_schema = :schema AND table_name = 'topics'
     ) AS available`,
    { schema }
  );
  if (!tables[0]?.available) {
    return [];
  }

  const subjectRows = await selectRows<{ name: string }>(
    sequelize,
    `SELECT name FROM ${qualifiedTable(schema, "subject")} WHERE "Id" = :subjectId`,
    { subjectId }
  );
  const subjectName = subjectRows[0]?.name?.trim();
  if (!subjectName) {
    return [];
  }

  const topics = await selectRows<TextbookTopic>(
    sequelize,
    `SELECT topic, name
     FROM ${qualifiedTable(schema, "topics")}
     ORDER BY topic`
  );
  return findMatchingTextbookTopics(topics, subjectName);
}

export function findMatchingTextbookTopics(
  topics: TextbookTopic[],
  subjectName: string
): TextbookTopic[] {
  const normalizedSubject = normalizeTopicName(subjectName);
  const exactMatches = topics.filter(
    ({ name, topic }) =>
      normalizeTopicName(name) === normalizedSubject ||
      normalizeTopicName(topic) === normalizedSubject
  );
  if (exactMatches.length > 0) {
    return exactMatches;
  }

  const acronymMatches = topics.filter(
    ({ name, topic }) =>
      topicAcronym(name) === normalizedSubject ||
      topicAcronym(topic) === normalizedSubject
  );
  return acronymMatches.length === 1 ? acronymMatches : [];
}

function normalizeTopicName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function topicAcronym(value: string): string {
  return value
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .toLowerCase();
}

export async function getTextbookLessons(
  topic: string
): Promise<TextbookLesson[]> {
  const { sequelize, schema } = getDatabaseContext();
  return selectRows<TextbookLesson>(
    sequelize,
    `SELECT id, name, topic
     FROM ${qualifiedTable(schema, "lessons")}
     WHERE topic = :topic
     ORDER BY id`,
    { topic }
  );
}

export async function getTextbookLesson(
  textbookId: string
): Promise<TextbookLesson | null> {
  const { sequelize, schema } = getDatabaseContext();
  const rows = await selectRows<TextbookLesson>(
    sequelize,
    `SELECT id, name, topic
     FROM ${qualifiedTable(schema, "lessons")}
     WHERE id = :textbookId`,
    { textbookId }
  );
  return rows[0] ?? null;
}

export async function upsertTextbookLessonAlias(
  subjectId: number,
  lesson: TextbookLesson
): Promise<TextbookLessonAlias> {
  const { sequelize, schema } = getDatabaseContext();
  const rows = await selectRows<TextbookLessonAlias>(
    sequelize,
    `INSERT INTO ${qualifiedTable(schema, "lesson")}
       ("name", "subject", "textbook_id")
     VALUES (:name, :subjectId, :textbookId)
     ON CONFLICT ("subject", "textbook_id")
       WHERE "textbook_id" IS NOT NULL
     DO UPDATE SET "name" = EXCLUDED."name"
     RETURNING "Id", "name", "subject", "textbook_id"`,
    {
      name: lesson.name,
      subjectId,
      textbookId: lesson.id,
    }
  );
  const alias = rows[0];
  if (!alias) {
    throw new Error(`Could not map textbook lesson ${lesson.id}`);
  }
  return alias;
}

export async function getTextbookSections(
  lesson: TextbookLesson,
  subjectId: number,
  lessonAliasId: number
): Promise<Array<TextbookSectionAlias & TextbookSectionContent>> {
  const { sequelize, schema } = getDatabaseContext();
  const sections = await selectRows<TextbookSection>(
    sequelize,
    `SELECT id, name
     FROM ${qualifiedTable(schema, "sections")}
     WHERE lesson_id = :lessonId
     ORDER BY id`,
    { lessonId: lesson.id }
  );

  const result: Array<TextbookSectionAlias & TextbookSectionContent> = [];
  for (const section of sections) {
    const aliasRows = await selectRows<TextbookSectionAlias>(
      sequelize,
      `INSERT INTO ${qualifiedTable(schema, "lessonsection")}
         ("name", "explanation", "quiz", "fillblanks", "truefalse",
          "shortquestion", "subject", "lesson", "textbook_id")
       VALUES (:name, '', '[]', '[]', '[]', '[]', :subjectId, :lessonAliasId, :textbookId)
       ON CONFLICT ("subject", "textbook_id")
         WHERE "textbook_id" IS NOT NULL
       DO UPDATE SET
         "name" = EXCLUDED."name",
         "lesson" = EXCLUDED."lesson"
       RETURNING "Id", "name", "subject", "lesson", "textbook_id"`,
      {
        name: section.name,
        subjectId,
        lessonAliasId,
        textbookId: section.id,
      }
    );
    const alias = aliasRows[0];
    if (!alias) {
      throw new Error(`Could not map textbook section ${section.id}`);
    }
    result.push({
      ...alias,
      ...(await getTextbookSectionContent(section.id)),
    });
  }
  return result;
}

export async function getTextbookSectionContent(
  sectionId: string
): Promise<TextbookSectionContent> {
  const { sequelize, schema } = getDatabaseContext();
  const sectionRows = await selectRows<{ name: string }>(
    sequelize,
    `SELECT name
     FROM ${qualifiedTable(schema, "sections")}
     WHERE id = :sectionId`,
    { sectionId }
  );
  const sectionName = sectionRows[0]?.name;
  if (!sectionName) {
    throw new Error(`Textbook section ${sectionId} was not found`);
  }

  const paragraphs = await selectRows<{ id: string; content: string }>(
    sequelize,
    `SELECT id, content
     FROM ${qualifiedTable(schema, "paragraphs")}
     WHERE section_id = :sectionId
     ORDER BY id`,
    { sectionId }
  );
  const paragraphIds = paragraphs.map((paragraph) => paragraph.id);
  const paragraphFilter = `paragraph_id IN (:paragraphIds)`;
  const readExercises = async <T extends object>(
    table: string,
    columns: string
  ) => {
    if (paragraphIds.length === 0) {
      return [];
    }
    return selectRows<T>(
      sequelize,
      `SELECT ${columns}
       FROM ${qualifiedTable(schema, table)}
       WHERE ${paragraphFilter}
       ORDER BY id`,
      { paragraphIds }
    );
  };

  const [quizzes, fillBlanks, trueFalse, shortAnswers, matches, longAnswers] =
    await Promise.all([
      readExercises<{
        id: string;
        question: string;
        options: string[];
        answer: number;
      }>("quizzes", "id, question, options, answer"),
      readExercises<{ id: string; question: string; answer: string }>(
        "fill_in_the_blanks",
        "id, question, answer"
      ),
      readExercises<{ id: string; statement: string; answer: boolean }>(
        "true_false",
        "id, statement, answer"
      ),
      readExercises<{ id: string; question: string; answer: string }>(
        "short_answers",
        "id, question, answer"
      ),
      readExercises<{ id: string; column_a: string; column_b: string }>(
        "match_the_columns",
        "id, column_a, column_b"
      ),
      readExercises<{ id: string; question: string; answer: string }>(
        "long_answers",
        "id, question, answer"
      ),
    ]);

  return {
    name: sectionName,
    explanation: paragraphs
      .map(
        ({ content }) =>
          `<p>${escapeHtml(content).replace(/\r?\n/g, "<br>")}</p>`
      )
      .join(""),
    quiz: JSON.stringify(
      quizzes.map((quiz) => ({ ...quiz, answer: quiz.answer + 1 }))
    ),
    fillblanks: JSON.stringify(fillBlanks),
    truefalse: JSON.stringify(
      trueFalse.map(({ id, statement, answer }) => ({
        id,
        question: statement,
        answer,
      }))
    ),
    shortquestion: JSON.stringify(shortAnswers),
    matchcolumns: JSON.stringify(matches),
    longanswers: JSON.stringify(longAnswers),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface PrintableQuestion extends Record<string, any> {
  question?: string;
  options?: string[];
  column_a?: string;
}

interface PrintablePaper extends Record<string, any> {
  paperCode: string;
  MCQ: PrintableQuestion[];
  TRUE_FALSE: PrintableQuestion[];
  FILL_BLANK: PrintableQuestion[];
  MATCH_COLUMNS: PrintableQuestion[];
  MATCH_OPTIONS: string[];
  SHORT_ANSWER: PrintableQuestion[];
  LONG_ANSWER: PrintableQuestion[];
}

export function generateQuestionPaper(
  title: string,
  subjectName: string,
  lessonName: string,
  paper: PrintablePaper,
  fontSize = 8.5
): any {
  const content = [
    {
      columns: [
        { text: "LEARNZY", style: "brand", width: "*" },
        {
          text: `PAPER CODE  ${paper.paperCode}`,
          style: "paperCode",
          alignment: "right",
          width: "*",
        },
      ],
      margin: [0, 0, 0, 2],
    },
    { text: title, style: "title" },
    {
      text: `${subjectName}  |  ${lessonName}`,
      style: "meta",
      alignment: "center",
    },
    {
      canvas: [
        {
          type: "line",
          x1: 0,
          y1: 0,
          x2: 539,
          y2: 0,
          lineWidth: 1,
          lineColor: "#D0D5DD",
        },
      ],
      margin: [0, 4, 0, 3],
    },
    {
      columns: [
        { text: "Student Name: ______________________", width: "*" },
        { text: "Roll No: _______________", width: "*" },
        { text: "Date: ______________", width: "*" },
      ],
      columnGap: 6,
      margin: [0, 1, 0, 3],
    },
    sectionHeading("A. MULTIPLE CHOICE"),
    ...paper.MCQ.flatMap((question, index) => [
      { text: `${index + 1}. ${question.question ?? ""}`, style: "question" },
      {
        columns: (question.options ?? []).map((option, optionIndex) => ({
          text: `(${optionLabel(optionIndex)}) ${option}`,
          width: "*",
        })),
        columnGap: 6,
        style: "option",
      },
    ]),
    sectionHeading("B. TRUE / FALSE"),
    ...paper.TRUE_FALSE.map((question, index) => ({
      text: `${index + 1}. ${question.question ?? ""}    [ True / False ]`,
      style: "question",
    })),
    sectionHeading("C. FILL IN THE BLANKS"),
    ...paper.FILL_BLANK.map((question, index) => ({
      text: `${index + 1}. ${normalizeBlank(question.question ?? "")}`,
      style: "question",
    })),
    sectionHeading("D. MATCH THE PAIRS"),
    {
      columns: [
        {
          width: "*",
          stack: [
            { text: "Column A", style: "columnHeading" },
            ...paper.MATCH_COLUMNS.map((question, index) => ({
              text: `${index + 1}. ${question.column_a ?? ""}  __________`,
              style: "question",
            })),
          ],
        },
        {
          width: "*",
          stack: [
            { text: "Column B (shuffled)", style: "columnHeading" },
            ...paper.MATCH_OPTIONS.map((option, index) => ({
              text: `${optionLabel(index)}. ${option}`,
              style: "question",
            })),
          ],
        },
      ],
      columnGap: 12,
    },
    sectionHeading("E. SHORT ANSWER"),
    ...paper.SHORT_ANSWER.map((question, index) => ({
      text: `${index + 1}. ${question.question ?? ""}`,
      style: "question",
    })),
    sectionHeading("F. LONG ANSWER"),
    ...paper.LONG_ANSWER.map((question, index) => ({
      text: `${index + 1}. ${question.question ?? ""}`,
      style: "question",
    })),
  ];

  return {
    pageSize: "A4",
    pageMargins: [28, 24, 28, 30],
    defaultStyle: { fontSize },
    content,
    footer: (currentPage: number, pageCount: number) => ({
      text: `LEARNZY  |  ${paper.paperCode}  |  Page ${currentPage} of ${pageCount}`,
      alignment: "center",
      fontSize,
      color: "#667085",
      margin: [0, 8, 0, 0],
    }),
    styles: {
      brand: {
        fontSize,
        bold: true,
        color: "#183153",
        characterSpacing: 1,
      },
      paperCode: { fontSize, bold: true, color: "#344054" },
      title: {
        fontSize: fontSize + 4,
        bold: true,
        alignment: "center",
        color: "#183153",
        margin: [0, 0, 0, 1],
      },
      meta: { fontSize, color: "#475467", margin: [0, 0, 0, 2] },
      section: {
        fontSize: fontSize + 0.5,
        bold: true,
        color: "#183153",
        fillColor: "#EAF0F8",
        margin: [5, 3, 5, 3],
      },
      question: { fontSize, margin: [0, 1, 0, 1] },
      option: { fontSize, margin: [8, 0, 0, 1] },
      columnHeading: { fontSize, bold: true, margin: [0, 0, 0, 1] },
    },
  };
}

export async function createQuestionPaperPdf(
  printer: any,
  title: string,
  subjectName: string,
  lessonName: string,
  paper: PrintablePaper
): Promise<Buffer> {
  for (const fontSize of [8.5, 8, 7.5, 7, 6.5]) {
    const definition = generateQuestionPaper(
      title,
      subjectName,
      lessonName,
      paper,
      fontSize
    );
    const buffer = await renderPdfBuffer(printer, definition);
    const pageCount = (
      buffer.toString("latin1").match(/\/Type\s*\/Page\b/g) || []
    ).length;
    if (pageCount <= 2) {
      return buffer;
    }
  }
  throw new Error(
    "This question paper's content cannot fit within two pages, even at the minimum font size."
  );
}

function sectionHeading(text: string): any {
  return {
    table: {
      widths: ["*"],
      body: [[{ text, style: "section" }]],
    },
    layout: "noBorders",
    margin: [0, 3, 0, 1],
  };
}

function optionLabel(index: number): string {
  return index >= 0 && index < 26
    ? String.fromCharCode(65 + index)
    : "Unavailable";
}

function normalizeBlank(question: string): string {
  return /_{2,}/.test(question)
    ? question.replace(/_{2,}/g, "__________")
    : `${question} ____________________`;
}

async function renderPdfBuffer(printer: any, definition: any): Promise<Buffer> {
  const pdf = await printer.createPdfKitDocument(definition);
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    pdf.once("error", reject);
    pdf.once("end", () => resolve(Buffer.concat(chunks)));
    pdf.end();
  });
}

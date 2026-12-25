export interface AnswerSheetOptions {
  studentIdDigits: number;
  paperCodeLength: number;
  questionCounts: {
    multipleChoice: number;
    trueFalse: number;
    fillBlanks: number;
    matchPairs: number;
    shortAnswer: number;
    longAnswer: number;
  };
}

const CONTENT_WIDTH = 495;
const SECTION_COLUMN_WIDTH = 241;
const ANSWER_BOX_WIDTH = 470;
const ANSWER_BOX_COLOR = "#344054";

export function generateAnswerSheet(options: AnswerSheetOptions): any {
  const { questionCounts } = options;
  const content = [
    pageHeader(),
    studentIdFields(options.studentIdDigits, options.paperCodeLength),
    sectionHeading("A. QUIZ / MULTIPLE CHOICE", "Circle one answer"),
    mcqSection(questionCounts.multipleChoice),
    {
      columns: [
        {
          width: SECTION_COLUMN_WIDTH,
          stack: [
            sectionHeading(
              "B. TRUE / FALSE",
              "Circle T or F",
              SECTION_COLUMN_WIDTH
            ),
            trueFalseSection(questionCounts.trueFalse),
          ],
        },
        {
          width: "*",
          stack: [
            sectionHeading(
              "D. MATCH THE PAIRS",
              "Match number with letter",
              CONTENT_WIDTH - SECTION_COLUMN_WIDTH - 12
            ),
            matchSection(questionCounts.matchPairs),
          ],
        },
      ],
      columnGap: 12,
    },
    sectionHeading("C. FILL IN THE BLANKS", "Write the missing word(s)"),
    fillBlankSection(questionCounts.fillBlanks),
    sectionHeading("E. SHORT ANSWER", "One dividing line per box"),
    ...writtenAnswerSection(1, questionCounts.shortAnswer, 1),
    sectionHeading("F. LONG ANSWER", "Five writing lines per box"),
    ...writtenAnswerSection(1, questionCounts.longAnswer, 4),
  ];

  return {
    pageSize: "A4",
    pageMargins: [50, 50, 50, 36],
    content,
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: "LEARNZY | Please check all answers before submitting.",
          alignment: "left",
          width: "*",
        },
        {
          text: `Page ${currentPage} of ${pageCount}`,
          alignment: "right",
          width: "*",
        },
      ],
      margin: [50, 8, 50, 0],
      fontSize: 8,
      color: "#667085",
    }),
    styles: {
      brand: {
        fontSize: 18,
        bold: true,
        color: "#183153",
        characterSpacing: 1,
      },
      answerSheet: {
        fontSize: 9,
        bold: true,
        color: "#344054",
        characterSpacing: 1,
      },
      idLabel: {
        fontSize: 8,
        bold: true,
        color: "#183153",
        characterSpacing: 0.4,
      },
      section: {
        fontSize: 10,
        bold: true,
        color: "#183153",
      },
      sectionHint: {
        fontSize: 8,
        color: "#667085",
      },
      number: {
        fontSize: 9,
        color: "#1D2939",
      },
      option: {
        fontSize: 8.5,
        bold: true,
        color: "#1D2939",
      },
    },
  };
}

function pageHeader(): any {
  return {
    stack: [
      {
        columns: [
          { text: "LEARNZY", style: "brand", width: "*" },
          {
            text: "ANSWER SHEET",
            style: "answerSheet",
            alignment: "right",
            width: "*",
          },
        ],
        margin: [0, 0, 0, 7],
      },
      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 0,
            x2: CONTENT_WIDTH,
            y2: 0,
            lineWidth: 1,
            lineColor: "#183153",
          },
        ],
        margin: [0, 0, 0, 7],
      },
    ],
  };
}

function studentIdFields(studentIdDigits: number, paperCodeLength: number): any {
  return {
    columns: [
      {
        width: 205,
        stack: [
          { text: "STUDENT ID", style: "idLabel", margin: [0, 0, 0, 4] },
          idBoxes(studentIdDigits),
        ],
      },
      {
        width: "*",
        stack: [
          { text: "QUESTION SHEET ID", style: "idLabel", margin: [0, 0, 0, 4] },
          idBoxes(paperCodeLength),
        ],
      },
    ],
    columnGap: 18,
    margin: [0, 0, 0, 8],
  };
}

function idBoxes(count: number): any {
  return {
    table: {
      widths: Array.from({ length: count }, () => "*"),
      body: [
        Array.from({ length: count }, () => ({
          text: " ",
        })),
      ],
      heights: 20,
    },
    layout: {
      hLineWidth: () => 0.8,
      vLineWidth: () => 0.8,
      hLineColor: () => ANSWER_BOX_COLOR,
      vLineColor: () => ANSWER_BOX_COLOR,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => 0,
      paddingBottom: () => 0,
    },
  };
}

function sectionHeading(
  title: string,
  hint: string,
  ruleWidth = CONTENT_WIDTH
): any {
  return {
    stack: [
      {
        columns: [
          { text: title, style: "section", width: "*" },
          { text: hint, style: "sectionHint", alignment: "right", width: "*" },
        ],
      },
      {
        canvas: [
          {
            type: "line",
            x1: 0,
            y1: 0,
            x2: ruleWidth,
            y2: 0,
            lineWidth: 0.5,
            lineColor: "#D0D5DD",
          },
        ],
        margin: [0, 3, 0, 0],
      },
    ],
    margin: [0, 7, 0, 4],
  };
}

function mcqSection(questionCount: number): any {
  const columns = [];
  for (let start = 1; start <= questionCount; start += 4) {
    columns.push({
      width: "*",
      stack: [
        bubbleTable(
          start,
          Math.min(start + 3, questionCount),
          ["A", "B", "C", "D"],
          32
        ),
      ],
    });
  }

  return {
    columns,
    columnGap: 8,
    margin: [0, 0, 0, 3],
  };
}

function bubbleTable(
  start: number,
  end: number,
  labels: string[],
  choiceCellWidth: number
): any {
  const body = Array.from({ length: end - start + 1 }, (_, offset) => {
    const number = start + offset;
    return [
      { text: `${number}.`, style: "number", margin: [0, 3, 2, 0] },
      ...labels.map((label) => bubbleChoice(label, choiceCellWidth)),
    ];
  });

  return {
    table: {
      widths: [22, ...labels.map(() => choiceCellWidth)],
      body,
      heights: 25,
    },
    layout: plainLayout(),
  };
}

function bubbleChoice(label: string, cellWidth: number): any {
  return {
    stack: [
      {
        canvas: [
          {
            type: "ellipse",
            x: cellWidth / 2,
            y: 8,
            r1: 7,
            r2: 7,
            lineWidth: 0.8,
            lineColor: "#344054",
          },
        ],
      },
      {
        text: label,
        style: "option",
        alignment: "center",
        margin: [0, -13, 0, 0],
      },
    ],
    margin: [0, 1, 0, 1],
  };
}

function trueFalseSection(questionCount: number): any {
  const rowsPerColumn = Math.ceil(questionCount / 2);
  const columns = [];
  for (let start = 1; start <= questionCount; start += rowsPerColumn) {
    columns.push({
      width: "*",
      table: {
        widths: [20, 46, 46],
        body: tableRows(start, Math.min(start + rowsPerColumn - 1, questionCount), (number) => [
          { text: `${number}.`, style: "number" },
          bubbleChoice("T", 46),
          bubbleChoice("F", 46),
        ]),
        heights: 24,
      },
      layout: plainLayout(),
    });
  }

  return { columns, columnGap: 4 };
}

function matchSection(questionCount: number): any {
  const rowsPerColumn = Math.ceil(questionCount / 2);
  const columns = [];
  for (let start = 1; start <= questionCount; start += rowsPerColumn) {
    columns.push({
      width: "*",
      table: {
        widths: [24, 36, 32],
        body: tableRows(start, Math.min(start + rowsPerColumn - 1, questionCount), (number) => [
          { text: `${number}.`, style: "number" },
          {
            canvas: [
              {
                type: "line",
                x1: 1,
                y1: 9,
                x2: 25,
                y2: 9,
                lineWidth: 0.8,
                lineColor: "#667085",
              },
              {
                type: "line",
                x1: 20,
                y1: 5,
                x2: 25,
                y2: 9,
                lineWidth: 0.8,
                lineColor: "#667085",
              },
              {
                type: "line",
                x1: 20,
                y1: 13,
                x2: 25,
                y2: 9,
                lineWidth: 0.8,
                lineColor: "#667085",
              },
            ],
          },
          {
            canvas: [
              {
                type: "rect",
                x: 1,
                y: 1,
                w: 24,
                h: 22,
                lineWidth: 0.8,
                lineColor: ANSWER_BOX_COLOR,
              },
            ],
          },
        ]),
        heights: 24,
      },
      layout: plainLayout(),
    });
  }

  return { columns, columnGap: 4 };
}

function fillBlankSection(questionCount: number): any {
  const columnsPerRow = 5;
  const rows = [];
  for (let start = 1; start <= questionCount; start += columnsPerRow) {
    const row = Array.from({ length: columnsPerRow }, (_, offset) => {
      const number = start + offset;
      return {
        stack: number <= questionCount
          ? [{ text: `${number}.`, style: "number" }]
          : [],
      };
    });
    rows.push(row);
  }

  return {
    table: {
      widths: Array.from({ length: columnsPerRow }, () => "*"),
      body: rows,
      heights: 34,
    },
    layout: {
      hLineWidth: () => 0.8,
      vLineWidth: () => 0.8,
      hLineColor: () => ANSWER_BOX_COLOR,
      vLineColor: () => ANSWER_BOX_COLOR,
      paddingLeft: () => 4,
      paddingRight: () => 4,
      paddingTop: () => 4,
      paddingBottom: () => 2,
    },
  };
}

function writtenAnswerSection(
  start: number,
  end: number,
  dividingLineCount: number
): any {
  const boxHeight = dividingLineCount === 1 ? 38 : 78;
  const rowGap = dividingLineCount === 1 ? 4 : 4;
  const rows = [];

  for (let number = start; number <= end; number++) {
    const lines = Array.from({ length: dividingLineCount }, (_, index) => ({
      type: "line",
      x1: 1,
      y1: Math.round((boxHeight * (index + 1)) / (dividingLineCount + 1)),
      x2: ANSWER_BOX_WIDTH - 1,
      y2: Math.round((boxHeight * (index + 1)) / (dividingLineCount + 1)),
      lineWidth: 0.5,
      lineColor: "#98A2B3",
    }));

    rows.push({
      columns: [
        { text: `${number}.`, style: "number", width: 20, margin: [0, 4, 0, 0] },
        {
          canvas: [
            {
              type: "rect",
              x: 0,
              y: 0,
              w: ANSWER_BOX_WIDTH,
              h: boxHeight,
              lineWidth: 0.8,
              lineColor: ANSWER_BOX_COLOR,
            },
            ...lines,
          ],
          width: "*",
        },
      ],
      columnGap: 4,
      margin: [0, 1, 0, rowGap],
    });
  }

  return rows;
}

function tableRows(
  start: number,
  end: number,
  makeRow: (number: number) => any[]
): any[] {
  return Array.from({ length: end - start + 1 }, (_, offset) =>
    makeRow(start + offset)
  );
}

function plainLayout(): any {
  return {
    hLineWidth: () => 0,
    vLineWidth: () => 0,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0,
  };
}

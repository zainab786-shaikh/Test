export interface IWorksheet {
  Id?: number;
  teacher_id: number | null;
  lesson_id: number;
  title: string;
  generated_at?: Date;
  student_count: number;
}

export interface IWorksheetQuestion {
  Id?: number;
  worksheet_id: number;
  student_number: number;
  paper_question_number?: number | null;
  lessonsection_id: number;
  question_type: string;
  question_index: number;
}

export interface IWorksheetPaper {
  Id?: number;
  worksheet_id: number;
  student_number: number;
  paper_code: string;
  answer_key: WorksheetAnswerKey;
  generated_at?: Date;
}

export interface WorksheetAnswerKey {
  MCQ: Array<{
    questionNumber: number;
    questionType: "MCQ";
    question: string;
    options: string[];
    answer: string;
    answerLabel: string;
  }>;
  TRUE_FALSE: Array<{
    questionNumber: number;
    questionType: "TRUE_FALSE";
    question: string;
    answer: boolean;
  }>;
  FILL_BLANK: Array<{
    questionNumber: number;
    questionType: "FILL_BLANK";
    question: string;
    answer: string;
  }>;
  SHORT_ANSWER: Array<{
    questionNumber: number;
    questionType: "SHORT_ANSWER";
    question: string;
    answer: string;
  }>;
  MATCH_COLUMNS: Array<{
    questionNumber: number;
    questionType: "MATCH_COLUMNS";
    question: string;
    answer: string;
    answerLabel: string;
  }>;
  LONG_ANSWER: Array<{
    questionNumber: number;
    questionType: "LONG_ANSWER";
    question: string;
    answer: string;
  }>;
}

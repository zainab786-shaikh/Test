export interface IFillInTheBlank {
  id: number | string;
  question: string;
  options?: string[];
  answer: number | string;
}
export interface ITrueFalse {
  id: number | string;
  question: string;
  answer: boolean;
}

export interface IQuiz {
  id: number | string;
  question: string;
  options: string[];
  answer: number;
}export interface IShortQuestion {
  id: number;
  question: string;
  answer: string;
}

export interface IMatchColumn {
  id: number | string;
  column_a: string;
  column_b: string;
}

export interface ILongAnswer {
  id: number | string;
  question: string;
  answer: string;
}

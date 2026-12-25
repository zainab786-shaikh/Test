export interface IProgress {
  Id?: number;
  quiz: number;
  fillblanks: number;
  truefalse: number;
  shortquestion: number;
  matchcolumns?: number | null;
  longanswer?: number | null;
  school?: number;
  standard?: number;
  student?: number;
  teacher?: number;
  subject?: number;
  lesson?: number;
  lessonsection?: number;
}

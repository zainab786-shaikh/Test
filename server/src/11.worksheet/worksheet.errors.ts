export class InsufficientWorksheetQuestionsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientWorksheetQuestionsError";
  }
}

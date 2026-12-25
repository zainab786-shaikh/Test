import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
} from '@angular/common/http';
import { Injectable } from '@angular/core';
import { EMPTY, from, Observable, of, throwError, BehaviorSubject } from 'rxjs';
import {
  catchError,
  concatMap,
  map,
  reduce,
  switchMap,
  tap,
} from 'rxjs/operators';
import {
  IFillInTheBlank,
  ILongAnswer,
  IMatchColumn,
  IQuiz,
  IShortQuestion,
  ITrueFalse,
} from './evaluation.service.model';
import { WebAiService } from '../core/ai/web-ai.service';

@Injectable({
  providedIn: 'root',
})
export class EvaluationService {
  private apiBaseUrl = 'http://localhost:3000/v1';
  private apiUrl = 'http://localhost:3000/v1/lessonsection';
  private baseUrl = `http://localhost:11434/api/generate`;
  private isGenerating = false;
  private chatContextSource = new BehaviorSubject<string>('');
  chatContext$ = this.chatContextSource.asObservable();

  triggerChatbotWithContext(context: string) {
    this.chatContextSource.next(context);
  }


  NUMBER_OF_QUESTIONS = 3;

  
  private headers = new HttpHeaders({
    'Content-Type': 'application/json',
    tenantid: 'tenanta',
    traceparent: '12345',
    Authorization: 'Bearer Token', 
  });

  constructor(private http: HttpClient, private webAi: WebAiService) {}

  getLessonExplanation(lessonSectionId: number): Observable<string> {
    return this.http.get<string>(
      `${this.apiUrl}/${lessonSectionId}/explanation`,
      {
        headers: this.headers,
      }
    );
  }

  private shuffleQZFBArray(
    quizArray: (IQuiz | IFillInTheBlank | ITrueFalse)[]
  ): (IQuiz | IFillInTheBlank | ITrueFalse)[] {
    const shuffledArray = [...quizArray];

    for (let i = shuffledArray.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledArray[i], shuffledArray[j]] = [
        shuffledArray[j],
        shuffledArray[i],
      ];
    }
    return shuffledArray;
  }

  private shuffleArray<T>(values: T[]): T[] {
    const shuffled = [...values];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const otherIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[otherIndex]] = [
        shuffled[otherIndex],
        shuffled[index],
      ];
    }
    return shuffled;
  }

  private shuffleOptions<T extends { options: string[]; answer: number }>(
    qzfb: T
  ): T {
    const options = [...qzfb.options];
    const correctAnswer = options[qzfb.answer];

    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }

    return { ...qzfb, options, answer: options.indexOf(correctAnswer) };
  }

  getQuizzes(lessonSectionId: number): Observable<IQuiz[]> {
    return this.http
      .get<string>(`${this.apiUrl}/${lessonSectionId}/quiz`, {
        headers: this.headers,
      })
      .pipe(
        map((response) => {
          let quizzes: IQuiz[] = JSON.parse(response);
          quizzes = quizzes.map((q) => { q.answer = q.answer - 1; return q; }); 
          console.log(quizzes);

          const shuffledQuizzes = this.shuffleQZFBArray(quizzes) as IQuiz[];
          return shuffledQuizzes
            .map((quiz) => this.shuffleOptions(quiz))
            .slice(0, this.NUMBER_OF_QUESTIONS); 
        })
      );
  }

  getFillBlanks(lessonSectionId: number): Observable<IFillInTheBlank[]> {
    return this.http
      .get<string>(`${this.apiUrl}/${lessonSectionId}/fillblank`, {
        headers: this.headers,
      })
      .pipe(
        map((response) => {
          const fillBlanks: IFillInTheBlank[] = JSON.parse(response).map(
            (question: IFillInTheBlank) => ({
              ...question,
              answer:
                typeof question.answer === 'number'
                  ? question.answer - 1
                  : question.answer,
            })
          );
          const shuffled = this.shuffleQZFBArray(fillBlanks);
          return shuffled
            .map((question) => {
              if (
                'options' in question &&
                question.options?.length &&
                typeof question.answer === 'number'
              ) {
                return this.shuffleOptions(
                  question as IFillInTheBlank & {
                    options: string[];
                    answer: number;
                  }
                );
              }
              return question;
            })
            .slice(0, this.NUMBER_OF_QUESTIONS) as IFillInTheBlank[];
        })
      );
  }

  getTrueFalse(lessonSectionId: number): Observable<ITrueFalse[]> {
    return this.http
      .get<string>(`${this.apiUrl}/${lessonSectionId}/truefalse`, {
        headers: this.headers,
      })
      .pipe(
        map((response) => {
          const truefalse: ITrueFalse[] = JSON.parse(response);
          const shuffledTrueFalse = this.shuffleQZFBArray(
            truefalse
          ) as ITrueFalse[];
          return shuffledTrueFalse.slice(0, this.NUMBER_OF_QUESTIONS); 
        })
      );
  }

  getShortQuestions(lessonSectionId: number): Observable<IShortQuestion[]> {
    return this.http
      .get<string>(`${this.apiUrl}/${lessonSectionId}/shortquestion`, {
        headers: this.headers,
      })
      .pipe(
        map((response) => {
          const shortQuestions: IShortQuestion[] = JSON.parse(response);
          const shuffledShortQuestions = (this.shuffleQZFBArray(
            shortQuestions as any
          ) as unknown) as IShortQuestion[];
          return shuffledShortQuestions.slice(0, this.NUMBER_OF_QUESTIONS);
        })
      );
  }

  getMatchColumns(lessonSectionId: number): Observable<IMatchColumn[]> {
    return this.http
      .get<string>(`${this.apiUrl}/${lessonSectionId}/matchcolumns`, {
        headers: this.headers,
      })
      .pipe(
        map((response) =>
          this.shuffleArray(JSON.parse(response) as IMatchColumn[]).slice(0, 6)
        )
      );
  }

  getLongAnswers(lessonSectionId: number): Observable<ILongAnswer[]> {
    return this.http
      .get<string>(`${this.apiUrl}/${lessonSectionId}/longanswers`, {
        headers: this.headers,
      })
      .pipe(
        map((response) =>
          this.shuffleArray(JSON.parse(response) as ILongAnswer[]).slice(
            0,
            this.NUMBER_OF_QUESTIONS
          )
        )
      );
  }

  private handleError(error: HttpErrorResponse) {
    if (error.error instanceof ErrorEvent) {
      
      console.error('An error occurred:', error.error.message);
    } else {
      
      console.error(
        `Backend returned code ${error.status}, ` + `body was: ${error.error}`
      );
    }

    
    return throwError(
      () => new Error('Something bad happened; please try again later.')
    );
  }

  generateResponse(prompt: string): Observable<string> {
    return new Observable((observer) => {
      this.stopGeneration();
      this.isGenerating = true;

      const context = this.chatContextSource.value;

      (async () => {
        try {
          for await (const chunk of this.webAi.chatStream([], prompt, context)) {
            if (!this.isGenerating) {
              console.log('⛔ Request aborted by user');
              break;
            }
            observer.next(chunk);
          }
          observer.complete();
        } catch (error) {
          if (!this.isGenerating) {
            console.log('⛔ Request aborted by user');
            observer.complete();
          } else {
            observer.error('WebAI streaming error: ' + error);
          }
        } finally {
          this.isGenerating = false;
        }
      })();
    });
  }

  stopGeneration() {
    if (this.isGenerating) {
      this.isGenerating = false;
      console.log('⛔ Generation stopped.');
    }
  }

  aiCompareText(answer: string, user_answer: string): Observable<{ match: boolean }> {
    return from(this.webAi.compareAnswers(answer, user_answer)).pipe(
      map((res) => {
        console.log(`[WebAI] Embeddings compare (${res.device}): similarity=${res.similarity.toFixed(3)}`);
        return { match: res.similarity >= 0.72 };
      }),
      catchError((err) => {
        console.warn('[WebAI] Embeddings compare failed, falling back to /ai/compare:', err);
        return this.http.post<{ match: boolean }>(
          `${this.apiBaseUrl}/ai/compare`,
          { answer, user_answer },
          { headers: this.headers }
        );
      })
    );
  }

  ngOnDestroy() {
    this.stopGeneration();
  }
}

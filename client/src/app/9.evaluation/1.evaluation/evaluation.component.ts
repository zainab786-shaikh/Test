import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ExplanationComponent } from '../2.explanation/explanation.component';
import { FillBlankComponent } from '../4.fillblank/fillblank.component';
import { QuizComponent } from '../3.quiz/quiz.component';
import { TrueFalseComponent } from '../5.truefalse/truefalse.component';
import { ShortQuestionComponent } from '../6.shortquestion/shortquestion.component';
import { ActivatedRoute, Router } from '@angular/router';
import { ProgressService } from '../../4.progress/progress.service';
import { MatchColumnsComponent } from '../7.matchcolumns/matchcolumns.component';
import { LongAnswerComponent } from '../8.longanswer/longanswer.component';
import { LessonSectionService } from '../../7.lessonsection/lessonsection.service';
import { ILessonSection } from '../../7.lessonsection/lessonsection.model';

type EvaluationStep =
  | 'Explanation'
  | 'Quiz'
  | 'TrueFalse'
  | 'FillBlank'
  | 'ShortQuestion'
  | 'MatchColumns'
  | 'LongAnswer';

@Component({
  selector: 'app-evaluation',
  imports: [
    CommonModule,
    MatCardModule,
    MatIconModule,
    FormsModule,
    MatProgressBarModule,
    ExplanationComponent,
    FillBlankComponent,
    QuizComponent,
    TrueFalseComponent,
    ShortQuestionComponent,
    MatchColumnsComponent,
    LongAnswerComponent,
  ],
  templateUrl: './evaluation.component.html',
  styleUrls: ['./evaluation.component.css'],
})
export class EvaluationComponent {
  schoolId = 1;
  standardId = 1;
  studentId = 1;
  subjectId = 1;
  lessonId = 1;
  lessonsectionId = 1;

  steps: EvaluationStep[] = [
    'Explanation',
    'Quiz',
    'TrueFalse',
    'FillBlank',
    'ShortQuestion',
  ];
  currentStep = 0;
  progress = 0;
  loading = true;
  errorMessage = '';

  quizScore = 0;
  trueFalseScore = 0;
  fillBlankScore = 0;
  shortQuestionScore = 0;
  matchColumnsScore = 0;
  longAnswerScore = 0;
  hasMatchColumns = false;
  hasLongAnswers = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private progressService: ProgressService,
    private lessonSectionService: LessonSectionService
  ) {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.studentId = +params['studentId'];
      this.subjectId = +params['subjectId'];
      this.lessonId = +params['lessonId'];
      this.lessonsectionId = +params['lessonsectionId'];
      this.loadAssessmentTypes();
    });
  }

  get currentAssessmentStep(): EvaluationStep {
    return this.steps[this.currentStep];
  }

  get isLastStep(): boolean {
    return this.currentStep === this.steps.length - 1;
  }

  canAdvance(): boolean {
    switch (this.currentAssessmentStep) {
      case 'Explanation':
        return true;
      case 'Quiz':
        return this.quizScore >= 90;
      case 'TrueFalse':
        return this.trueFalseScore >= 90;
      case 'FillBlank':
        return this.fillBlankScore >= 90;
      case 'ShortQuestion':
        return this.shortQuestionScore >= 90;
      case 'MatchColumns':
        return this.matchColumnsScore >= 90;
      case 'LongAnswer':
        return this.longAnswerScore >= 90;
    }
  }

  private loadAssessmentTypes(): void {
    this.loading = true;
    this.errorMessage = '';
    this.lessonSectionService.get(this.lessonsectionId).subscribe({
      next: (section: ILessonSection) => {
        try {
          this.hasMatchColumns = this.parseQuestions(
            section.matchcolumns,
            'matching questions'
          ).length > 0;
          this.hasLongAnswers = this.parseQuestions(
            section.longanswers,
            'long-answer questions'
          ).length > 0;
          this.steps = [
            'Explanation',
            'Quiz',
            'TrueFalse',
            'FillBlank',
            'ShortQuestion',
            ...(this.hasMatchColumns ? (['MatchColumns'] as const) : []),
            ...(this.hasLongAnswers ? (['LongAnswer'] as const) : []),
          ];
          this.currentStep = 0;
          this.updateProgress();
          this.loading = false;
        } catch (error) {
          console.error('Unable to read assessment types.', error);
          this.errorMessage =
            'Unable to load this section’s assessment content.';
          this.loading = false;
        }
      },
      error: (error: unknown) => {
        console.error('Unable to load lesson section.', error);
        this.errorMessage = 'Unable to load this section. Please try again.';
        this.loading = false;
      },
    });
  }

  private parseQuestions(serialized: string | undefined, label: string): unknown[] {
    if (!serialized) {
      return [];
    }
    const questions: unknown = JSON.parse(serialized);
    if (!Array.isArray(questions)) {
      throw new Error(`The section’s ${label} payload is not an array.`);
    }
    return questions;
  }

  doneStep() {
    const progressData = {
      quiz: this.quizScore,
      fillblanks: this.fillBlankScore,
      truefalse: this.trueFalseScore,
      shortquestion: this.shortQuestionScore,
      ...(this.hasMatchColumns
        ? { matchcolumns: this.matchColumnsScore }
        : {}),
      ...(this.hasLongAnswers ? { longanswer: this.longAnswerScore } : {}),
      school: this.schoolId,
      standard: this.standardId,
      student: this.studentId,
      subject: this.subjectId,
      lesson: this.lessonId,
      lessonsection: this.lessonsectionId,
    };
    this.progressService
      .add(progressData)
      .subscribe((data) => {
        this.router.navigate([
          'student-dashboard',
          'school',
          this.schoolId,
          'standard',
          this.standardId,
          'student',
          this.studentId,
        ]);
      });
  }
  nextStep() {
    if (this.loading || !this.canAdvance()) {
      return;
    }

    if (this.isLastStep) {
      this.progress = 100;
      this.doneStep();
      return;
    }

    this.currentStep++;
    this.updateProgress();
  }

  updateProgress() {
    this.progress = Math.round((this.currentStep / this.steps.length) * 100);
  }

  updateScore(component: string, score: number) {
    if (component === 'Quiz') {
      this.quizScore = score;
      this.nextStep();
    } else if (component === 'TrueFalse') {
      this.trueFalseScore = score;
      this.nextStep();
    } else if (component === 'FillBlank') {
      this.fillBlankScore = score;
      this.nextStep();
    } else if (component === 'ShortQuestion') {
      this.shortQuestionScore = score;
      this.nextStep();
    } else if (component === 'MatchColumns') {
      this.matchColumnsScore = score;
    } else if (component === 'LongAnswer') {
      this.longAnswerScore = score;
    }
  }
}

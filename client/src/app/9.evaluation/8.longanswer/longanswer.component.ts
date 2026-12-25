import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { EvaluationService } from '../evaluation.service';
import { ILongAnswer } from '../evaluation.service.model';
import { VoiceService } from '../voice.service';

@Component({
  selector: 'app-longanswer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  templateUrl: './longanswer.component.html',
  styleUrls: ['./longanswer.component.css'],
})
export class LongAnswerComponent implements OnInit {
  @Input({ required: true }) sectionId!: number;
  @Output() score = new EventEmitter<number>();

  questions: Array<ILongAnswer & { userAnswer: string }> = [];
  loading = true;
  checking = false;
  submitted = false;
  errorMessage = '';
  resultMessage = '';
  voiceMessage = '';
  isInteractiveMode = false;
  currentVoiceSelectionIndex = 0;

  constructor(
    private evaluationService: EvaluationService,
    private voiceService: VoiceService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadQuestions();
  }

  private loadQuestions(): void {
    this.loading = true;
    this.errorMessage = '';
    this.evaluationService.getLongAnswers(this.sectionId).subscribe({
      next: (questions) => {
        this.questions = questions.map((question) => ({
          ...question,
          userAnswer: '',
        }));
        this.loading = false;
      },
      error: (error: unknown) => {
        console.error('Unable to load long-answer questions.', error);
        this.errorMessage = 'Unable to load long-answer questions. Please try again.';
        this.loading = false;
      },
    });
  }

  get canSubmit(): boolean {
    return this.questions.some(({ userAnswer }) => userAnswer.trim().length > 0);
  }

  isControlEnabled(index: number): boolean {
    return !this.isInteractiveMode || index === this.currentVoiceSelectionIndex;
  }

  toggleInteractiveMode(): void {
    this.isInteractiveMode = !this.isInteractiveMode;
    if (this.isInteractiveMode) {
      this.currentVoiceSelectionIndex = 0;
      this.readCurrentQuestion(0);
    } else {
      this.voiceService.stopSpeaking();
    }
  }

  readCurrentQuestion(index: number): void {
    const question = this.questions[index];
    if (question) {
      this.voiceService.speak(`${index + 1}. ${question.question}`);
    }
  }

  submitAnswerVoice(index: number): void {
    this.voiceMessage = '';
    this.voiceService.listen((heard) => {
      if (!heard.trim()) {
        this.voiceMessage = 'I did not catch a response. Please try again.';
      } else {
        this.questions[index].userAnswer = heard.trim();
        this.currentVoiceSelectionIndex = index + 1;
      }
      this.cdr.detectChanges();
      if (
        heard.trim() &&
        this.currentVoiceSelectionIndex < this.questions.length
      ) {
        this.readCurrentQuestion(this.currentVoiceSelectionIndex);
      }
    });
  }

  submit(): void {
    if (!this.canSubmit || this.checking || this.submitted) {
      return;
    }

    this.checking = true;
    this.errorMessage = '';
    this.voiceService.stopSpeaking();
    this.isInteractiveMode = false;
    forkJoin(
      this.questions.map((question) => {
        const userAnswer = question.userAnswer.trim();
        return userAnswer
          ? this.evaluationService.aiCompareText(question.answer, userAnswer)
          : of({ match: false });
      })
    ).subscribe({
      next: (results) => {
        const correct = results.filter(({ match }) => match).length;
        const result = Math.round((correct / this.questions.length) * 100);
        this.submitted = true;
        this.checking = false;
        this.resultMessage = `${correct} of ${this.questions.length} answers met the expected response criteria.`;
        this.score.emit(result);
      },
      error: (error: unknown) => {
        console.error('Unable to grade long answers.', error);
        this.errorMessage = 'Unable to grade your answers. Please try again.';
        this.checking = false;
      },
    });
  }

  reset(): void {
    this.voiceService.stopSpeaking();
    this.isInteractiveMode = false;
    this.score.emit(0);
    this.submitted = false;
    this.resultMessage = '';
    this.voiceMessage = '';
    this.currentVoiceSelectionIndex = 0;
    this.loadQuestions();
  }
}

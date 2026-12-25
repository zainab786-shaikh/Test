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
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { EvaluationService } from '../evaluation.service';
import { IMatchColumn } from '../evaluation.service.model';
import { VoiceService } from '../voice.service';

@Component({
  selector: 'app-matchcolumns',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  templateUrl: './matchcolumns.component.html',
  styleUrls: ['./matchcolumns.component.css'],
})
export class MatchColumnsComponent implements OnInit {
  @Input({ required: true }) sectionId!: number;
  @Output() score = new EventEmitter<number>();

  questions: IMatchColumn[] = [];
  options: string[] = [];
  answers: Record<string, string> = {};
  loading = true;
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

  get hasAnyAnswer(): boolean {
    return Object.values(this.answers).some((answer) => Boolean(answer));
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
    if (!question) {
      return;
    }
    this.voiceService.speak(
      `${index + 1}. Match ${question.column_a}. Choose one of these answers: ${this.options.join(', ')}.`
    );
  }

  submitAnswerVoice(index: number): void {
    this.voiceMessage = '';
    this.voiceService.listen((heard) => {
      const normalizedHeard = this.normalizeVoiceText(heard);
      const selectedOption = this.options.find(
        (option) => this.normalizeVoiceText(option) === normalizedHeard
      );
      if (!selectedOption) {
        this.voiceMessage = 'I could not match that response to an option. Please try again.';
        this.cdr.detectChanges();
        return;
      }

      this.answers[this.questions[index].id] = selectedOption;
      this.currentVoiceSelectionIndex = index + 1;
      this.cdr.detectChanges();
      if (this.currentVoiceSelectionIndex < this.questions.length) {
        this.readCurrentQuestion(this.currentVoiceSelectionIndex);
      }
    });
  }

  private normalizeVoiceText(value: string): string {
    return value.toLowerCase().replace(/[.,!?]/g, '').trim();
  }

  ngOnInit(): void {
    this.loadQuestions();
  }

  private loadQuestions(): void {
    this.loading = true;
    this.errorMessage = '';
    this.evaluationService.getMatchColumns(this.sectionId).subscribe({
      next: (questions) => {
        this.questions = questions;
        this.options = this.shuffle(questions.map(({ column_b }) => column_b));
        this.loading = false;
      },
      error: (error: unknown) => {
        console.error('Unable to load matching questions.', error);
        this.errorMessage = 'Unable to load matching questions. Please try again.';
        this.loading = false;
      },
    });
  }

  submit(): void {
    if (this.submitted || !this.hasAnyAnswer || !this.questions.length) {
      return;
    }

    this.voiceService.stopSpeaking();
    this.isInteractiveMode = false;
    const correct = this.questions.filter(
      ({ id, column_b }) => this.answers[id] === column_b
    ).length;
    const result = Math.round((correct / this.questions.length) * 100);
    this.submitted = true;
    this.resultMessage = `${correct} of ${this.questions.length} matches correct.`;
    this.score.emit(result);
  }

  reset(): void {
    this.voiceService.stopSpeaking();
    this.isInteractiveMode = false;
    this.answers = {};
    this.submitted = false;
    this.resultMessage = '';
    this.voiceMessage = '';
    this.currentVoiceSelectionIndex = 0;
    this.score.emit(0);
    this.loadQuestions();
  }

  private shuffle(values: string[]): string[] {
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
}

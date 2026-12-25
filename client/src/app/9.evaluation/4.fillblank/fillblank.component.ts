import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { EvaluationService } from '../evaluation.service';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { FormsModule } from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { IFillBlankComponent } from './fillblank.component.model';
import { VoiceService } from '../voice.service';
import { NavigationStart, Router } from '@angular/router';
import { MarkdownModule } from 'ngx-markdown';

@Component({
  selector: 'app-fillblank',
  imports: [
    CommonModule,
    MatCardModule,
    MatIconModule,
    FormsModule,
    MatSelectModule,
    MarkdownModule
  ],
  templateUrl: './fillblank.component.html',
  styleUrl: './fillblank.component.css',
})
export class FillBlankComponent implements OnInit {
  @Input() lessonId!: number;
  @Input() lessonsectionId!: number;
  @Output() score = new EventEmitter<number>(); 

  fillBlanks: IFillBlankComponent[] = [];
  currentVoiceSelectionIndex = 0;
  constructor(
    private router: Router,
    private evaluationService: EvaluationService,
    private voiceService: VoiceService,
    private cdr: ChangeDetectorRef
    ) {
      this.router.events.subscribe(event => {
        if (event instanceof NavigationStart) {
          this.voiceService.stopSpeaking();
        }
      });
    }

  private validate_data (data: any){
    return data.every((q: any) =>
      typeof q.answer === 'string' ||
      (typeof q.answer === 'number' && q.answer >= 0 && q.answer <= 3)
    );
  }
  private load() {
    this.evaluationService.getFillBlanks(this.lessonsectionId).subscribe((data) => {
      if (!this.validate_data(data)) {
        console.error('Invalid fill in blanks data received:', data);
        return;
      }
      this.fillBlanks = data.map((q) => ({
        ...q,
        selectedAnswer: null,
        answered: false,
        feedback: undefined,
        user_answer: undefined
      }));
    });
  }

  ngOnInit() {
    this.voiceService.stopSpeaking();
    this.load();
  }

  resetFillBlank() {
    this.load();
  }

  submitAnswers() {
    let calculatedScore = 0;
    this.fillBlanks.forEach((eachFillBlanks) => {
      const isCorrect =
        typeof eachFillBlanks.answer === 'string'
        ? eachFillBlanks.user_answer?.trim().toLowerCase() ===
          eachFillBlanks.answer.trim().toLowerCase()
        : eachFillBlanks.answer === eachFillBlanks.selectedAnswer;
      calculatedScore += +isCorrect; 
      eachFillBlanks.answered = true;

      eachFillBlanks.feedback = isCorrect
        ? "Great job! That's the correct answer."
        : `The correct answer was "${this.getCorrectAnswer(eachFillBlanks)}". Keep practicing!`;
    });

    this.score.emit((calculatedScore / this.fillBlanks.length) * 100);
  }

  getCorrectAnswer(question: IFillBlankComponent): string {
    if (typeof question.answer === 'string') {
      return question.answer;
    }
    return question.options?.[question.answer] ?? '';
  }

  isCorrectAnswer(question: IFillBlankComponent): boolean {
    if (typeof question.answer === 'string') {
      return (
        question.user_answer?.trim().toLowerCase() ===
        question.answer.trim().toLowerCase()
      );
    }
    return question.selectedAnswer === question.answer;
  }

  questionParts(question: string): [string, string] {
    const blankIndex = question.search(/_{3,}/);
    if (blankIndex < 0) {
      return [question, ''];
    }
    const blankMatch = question.slice(blankIndex).match(/^_+/)?.[0] ?? '';
    return [
      question.slice(0, blankIndex),
      question.slice(blankIndex + blankMatch.length),
    ];
  }

  isAnyAnswerSelected(): boolean {
    return this.fillBlanks.some(
      (question) =>
        question.selectedAnswer !== null ||
        Boolean(question.user_answer?.trim())
    );
  }

  showBot = false;
  botQuestion = '';
  botResponse = '';
  userQuery = '';
  isLoading = false;
  errorMessage = '';

  
  askBot(question: string) {
    this.botQuestion = question;
    this.showBot = true;
    this.getBotResponse(question);
  }

  
  closeBot() {
    this.showBot = false;
    this.botQuestion = '';
    this.botResponse = '';
  }

  
  sendBotQuery() {
    if (this.userQuery.trim()) {
      this.getBotResponse(this.userQuery);
      this.userQuery = '';
    }
  }

  getBotResponse(query: string) {
    this.isLoading = true;
    this.errorMessage = '';
    this.botResponse = ''; 

    const currentQuestion = this.fillBlanks.find(q => q.question === this.botQuestion);

    if (!currentQuestion) {
      this.botResponse = "Error: Question not found.";
      this.isLoading = false;
      return;
    }

    const correctAnswer = this.getCorrectAnswer(currentQuestion);
    const options = currentQuestion.options?.join(', ') ?? 'free-text answer';

    const contextPrompt = `
    You are an AI tutor assisting students with fill in the blanks questions with multiple options. Your role is to:
      - Explain the question in simple terms.
      - Provide the correct answer.
      - Explain WHY it is correct.
      - Compare the given options to clarify misunderstandings.

      **Question:** "${this.botQuestion}"
      **Options:** ${options}
      **Correct Answer:** "${correctAnswer}"

      Guidelines:
      1. First, explain what the question means.
      2. Don't give away the correct answer.
      3. Finally, give the hint about the correct answer by comparing it to other options.
      4. If the user asks an unrelated question, respond with: "You are asking outside the context."

      **User's Query:** "${query}"
    `;

    this.evaluationService.generateResponse(contextPrompt).subscribe({
      next: (response) => {
        this.botResponse += response; 
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error fetching bot response:', error);
        this.errorMessage = 'Error getting response. Try again!';
        this.isLoading = false;
      }
    });
  }

  stopBotResponse() {
    this.botResponse = "Chat stopped.";
  }

  
  isInteractiveMode = false;
  isInteractive(): boolean {
    return this.isInteractiveMode;
  }

  isControlEnabled(currentIndex: number): boolean {
    let isEnabled = true;
    if (this.isInteractiveMode) {
      isEnabled = (currentIndex === this.currentVoiceSelectionIndex)
    }
    return isEnabled;
  }

  toggleInteractiveMode() {
    this.isInteractiveMode = !this.isInteractiveMode;
    if (this.isInteractiveMode) {
      this.currentVoiceSelectionIndex = 0;
      this.readCurrentQuestion(this.currentVoiceSelectionIndex);
    } else {
      this.voiceService.stopSpeaking();
    }
  }

  formatQuestionForSpeech(currentIndex: number): string {
    const q = this.fillBlanks[currentIndex];
    if (q == null) return '';

    let speech = `${currentIndex + 1}. ${q.question.replace(/_+/g, "---")}. `;
    q.options?.forEach((opt: string, index: number) => {
      speech += `${index + 1}: ${opt}. `;
    });
    return speech;
  }

  readCurrentQuestion(currentIndex: number) {
    if (!this.fillBlanks) return;
    let text = this.formatQuestionForSpeech(currentIndex);
    if (text.trim() === '') return; 
    this.voiceService.speak(text);
  }

  submitAnswerVoice(currentIndex: number) {
    this.voiceService.stopSpeaking();
    this.voiceService.listen((heard) => {
      if (heard != null && heard.trim() !== '') {
        this.fillBlanks[currentIndex].user_answer = heard;
        this.processAnswer(this.currentVoiceSelectionIndex, heard);
      } else {
        
        console.warn('Voice input was empty or whitespace.');
      }
    });
  }

  processAnswer(currentIndex: number, userAnswer: string) {
    const currentQ = this.fillBlanks[currentIndex];
    const answer = this.getCorrectAnswer(currentQ).toLowerCase();
    const spoken = userAnswer.toLowerCase();

    this.evaluationService.aiCompareText(spoken, answer).subscribe(response => {
      const isCorrect = response.match;
      currentQ.answered = isCorrect;
      currentQ.selectedAnswer =
        isCorrect && typeof currentQ.answer === 'number'
          ? currentQ.answer
          : null;
      let text = isCorrect
        ? `Correct. ${spoken}`
        : `That is incorrect. Try again.`;
      this.fillBlanks[currentIndex].feedback = text;
      this.fillBlanks[currentIndex].user_answer = spoken;
      this.cdr.detectChanges();
      this.readExplanation(currentIndex, text, isCorrect);
    })
  }

  readExplanation(currentIndex: number, text: string, isCorrect: boolean) {
    if (!this.fillBlanks) return;
    this.voiceService.speak(text, () => {
      if (currentIndex < this.fillBlanks.length) {
          if (isCorrect) {
            this.currentVoiceSelectionIndex++;
          }
          this.readCurrentQuestion(this.currentVoiceSelectionIndex);
          this.cdr.detectChanges();
      }
    });
    
  }

}

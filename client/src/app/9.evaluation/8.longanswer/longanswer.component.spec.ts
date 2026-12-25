import { of, throwError } from 'rxjs';
import { LongAnswerComponent } from './longanswer.component';

describe('LongAnswerComponent', () => {
  const voiceService = {
    listen: jasmine.createSpy('listen'),
    speak: jasmine.createSpy('speak'),
    stopSpeaking: jasmine.createSpy('stopSpeaking'),
  };
  const changeDetector = { detectChanges: jasmine.createSpy('detectChanges') };

  it('emits a score after grading the generated answers', () => {
    const component = new LongAnswerComponent({
      getLongAnswers: () =>
        of([{ id: 'l1', question: 'Explain', answer: 'Expected' }]),
      aiCompareText: () => of({ match: true }),
    } as any, voiceService as any, changeDetector as any);
    const score = jasmine.createSpy('score');
    component.sectionId = 3;
    component.score.subscribe(score);

    component.ngOnInit();
    component.questions[0].userAnswer = 'My response';
    component.submit();

    expect(score).toHaveBeenCalledOnceWith(100);
    expect(component.submitted).toBeTrue();
  });

  it('keeps grading errors visible for retry', () => {
    spyOn(console, 'error');
    const component = new LongAnswerComponent({
      getLongAnswers: () =>
        of([{ id: 'l1', question: 'Explain', answer: 'Expected' }]),
      aiCompareText: () => throwError(() => new Error('grading unavailable')),
    } as any, voiceService as any, changeDetector as any);
    component.sectionId = 3;

    component.ngOnInit();
    component.questions[0].userAnswer = 'My response';
    component.submit();

    expect(component.errorMessage).toContain('Unable to grade');
    expect(component.submitted).toBeFalse();
    expect(component.questions.length).toBe(1);
  });

  it('reloads and reshuffles long-answer prompts when reset is used', () => {
    const getLongAnswers = jasmine
      .createSpy('getLongAnswers')
      .and.returnValues(
        of([{ id: 'l1', question: 'First', answer: 'Expected one' }]),
        of([{ id: 'l2', question: 'Second', answer: 'Expected two' }])
      );
    const component = new LongAnswerComponent({
      getLongAnswers,
    } as any, voiceService as any, changeDetector as any);
    const score = jasmine.createSpy('score');
    component.sectionId = 3;
    component.score.subscribe(score);

    component.ngOnInit();
    component.submitted = true;
    component.reset();

    expect(getLongAnswers).toHaveBeenCalledTimes(2);
    expect(component.questions.map(({ id }) => id)).toEqual(['l2']);
    expect(score).toHaveBeenCalledOnceWith(0);
  });

  it('submits a partial response and counts unanswered prompts as incorrect', () => {
    const aiCompareText = jasmine
      .createSpy('aiCompareText')
      .and.returnValue(of({ match: true }));
    const component = new LongAnswerComponent({
      getLongAnswers: () =>
        of([
          { id: 'l1', question: 'First', answer: 'Expected one' },
          { id: 'l2', question: 'Second', answer: 'Expected two' },
        ]),
      aiCompareText,
    } as any, voiceService as any, changeDetector as any);
    const score = jasmine.createSpy('score');
    component.sectionId = 3;
    component.score.subscribe(score);

    component.ngOnInit();
    component.questions[0].userAnswer = 'My response';
    component.submit();

    expect(aiCompareText).toHaveBeenCalledTimes(1);
    expect(score).toHaveBeenCalledOnceWith(50);
  });
});

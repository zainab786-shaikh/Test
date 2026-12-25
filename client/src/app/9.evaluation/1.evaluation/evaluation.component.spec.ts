import { of } from 'rxjs';
import { EvaluationComponent } from './evaluation.component';

describe('EvaluationComponent', () => {
  it('adds generated assessment steps only when the section has those questions', () => {
    const component = new EvaluationComponent(
      { params: of({}) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
      { add: jasmine.createSpy('add') } as any,
      {
        get: () =>
          of({
            matchcolumns: JSON.stringify([{ id: 'm1' }]),
            longanswers: '[]',
          }),
      } as any
    );

    expect(component.steps).toEqual([
      'Explanation',
      'Quiz',
      'TrueFalse',
      'FillBlank',
      'ShortQuestion',
      'MatchColumns',
    ]);
  });

  it('reports malformed generated assessment data instead of hiding the failure', () => {
    spyOn(console, 'error');
    const component = new EvaluationComponent(
      { params: of({}) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
      { add: jasmine.createSpy('add') } as any,
      {
        get: () => of({ matchcolumns: '{invalid', longanswers: '[]' }),
      } as any
    );

    expect(component.errorMessage).toContain('Unable to load');
    expect(component.loading).toBeFalse();
  });

  it('keeps generated answer keys visible until the student presses Next', () => {
    const component = new EvaluationComponent(
      { params: of({}) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
      { add: jasmine.createSpy('add') } as any,
      {
        get: () =>
          of({
            matchcolumns: JSON.stringify([{ id: 'm1' }]),
            longanswers: JSON.stringify([{ id: 'l1' }]),
          }),
      } as any
    );
    component.currentStep = component.steps.indexOf('MatchColumns');

    component.updateScore('MatchColumns', 100);

    expect(component.currentAssessmentStep).toBe('MatchColumns');
    expect(component.canAdvance()).toBeTrue();
  });
});

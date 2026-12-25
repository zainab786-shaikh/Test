import { of } from 'rxjs';
import { EvaluationService } from './evaluation.service';

describe('EvaluationService generated question selection', () => {
  it('randomizes the matching-question sample', () => {
    spyOn(Math, 'random').and.returnValue(0);
    const matches = Array.from({ length: 8 }, (_, index) => ({
      id: `m${index + 1}`,
      column_a: `Term ${index + 1}`,
      column_b: `Definition ${index + 1}`,
    }));
    const service = new EvaluationService(
      { get: () => of(JSON.stringify(matches)) } as any,
      {} as any
    );
    let selected: string[] = [];

    service.getMatchColumns(3).subscribe((questions) => {
      selected = questions.map(({ id }) => String(id));
    });

    expect(selected).toHaveSize(6);
    expect(selected).not.toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']);
  });

  it('shuffles long-answer prompts while retaining both prompts', () => {
    spyOn(Math, 'random').and.returnValue(0);
    const prompts = [
      { id: 'l1', question: 'First prompt', answer: 'First answer' },
      { id: 'l2', question: 'Second prompt', answer: 'Second answer' },
    ];
    const service = new EvaluationService(
      { get: () => of(JSON.stringify(prompts)) } as any,
      {} as any
    );
    let selected: string[] = [];

    service.getLongAnswers(3).subscribe((questions) => {
      selected = questions.map(({ id }) => String(id));
    });

    expect(selected).toEqual(['l2', 'l1']);
  });
});

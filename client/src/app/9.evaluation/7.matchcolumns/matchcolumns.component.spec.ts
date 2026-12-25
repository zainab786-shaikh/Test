import { of } from 'rxjs';
import { MatchColumnsComponent } from './matchcolumns.component';

describe('MatchColumnsComponent', () => {
  const voiceService = {
    listen: jasmine.createSpy('listen'),
    speak: jasmine.createSpy('speak'),
    stopSpeaking: jasmine.createSpy('stopSpeaking'),
  };
  const changeDetector = { detectChanges: jasmine.createSpy('detectChanges') };

  it('scores matching answers against each generated pair', () => {
    const component = new MatchColumnsComponent({
      getMatchColumns: () =>
        of([
          { id: 'm1', column_a: 'A', column_b: 'One' },
          { id: 'm2', column_a: 'B', column_b: 'Two' },
        ]),
    } as any, voiceService as any, changeDetector as any);
    const score = jasmine.createSpy('score');
    component.sectionId = 3;
    component.score.subscribe(score);

    component.ngOnInit();
    component.answers = { m1: 'One', m2: 'Wrong' };
    component.submit();

    expect(score).toHaveBeenCalledOnceWith(50);
    expect(component.resultMessage).toContain('1 of 2');
  });

  it('reloads a fresh question sample when reset is used', () => {
    const getMatchColumns = jasmine
      .createSpy('getMatchColumns')
      .and.returnValues(
        of([{ id: 'm1', column_a: 'A', column_b: 'One' }]),
        of([{ id: 'm2', column_a: 'B', column_b: 'Two' }])
      );
    const component = new MatchColumnsComponent(
      { getMatchColumns } as any,
      voiceService as any,
      changeDetector as any
    );
    const score = jasmine.createSpy('score');
    component.sectionId = 3;
    component.score.subscribe(score);

    component.ngOnInit();
    component.submitted = true;
    component.reset();

    expect(getMatchColumns).toHaveBeenCalledTimes(2);
    expect(component.questions.map(({ id }) => id)).toEqual(['m2']);
    expect(score).toHaveBeenCalledOnceWith(0);
  });

  it('allows submission after at least one match has been answered', () => {
    const component = new MatchColumnsComponent({
      getMatchColumns: () =>
        of([
          { id: 'm1', column_a: 'A', column_b: 'One' },
          { id: 'm2', column_a: 'B', column_b: 'Two' },
        ]),
    } as any, voiceService as any, changeDetector as any);
    const score = jasmine.createSpy('score');
    component.sectionId = 3;
    component.score.subscribe(score);

    component.ngOnInit();
    component.answers = { m1: 'One' };

    expect(component.hasAnyAnswer).toBeTrue();
    component.submit();

    expect(score).toHaveBeenCalledOnceWith(50);
  });
});

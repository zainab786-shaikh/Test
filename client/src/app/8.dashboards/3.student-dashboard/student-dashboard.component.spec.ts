import { of } from 'rxjs';
import { StudentDashboardComponent } from './student-dashboard.component';

describe('StudentDashboardComponent', () => {
  it('shows standard subjects when the student has no progress records', () => {
    const component = new StudentDashboardComponent(
      { params: of({ schoolId: '1', standardId: '2', studentId: '3' }) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
      { getAllStudent: () => of([]) } as any,
      {
        initializeDashboardData: () => of(undefined),
        lessons: [{ Id: 9, name: 'Fractions', subject: 7 }],
        lessonsections: [],
        getOverallPerformance: () => 0,
        getPerfPerSubject: () => [],
        getPerfPerLesson: () => [],
        getPerfPerLessonSection: () => [],
      } as any,
      { get: () => of({ name: 'Standard 2' }) } as any,
      { get: () => of({ name: 'Student', uniqueLoginId: '123456' }) } as any,
      {
        getAll: () => of([{ Id: 7, name: 'Mathematics', standard: 2 }]),
      } as any
    );

    component.ngOnInit();

    expect(component.subjectData.map((subject) => subject.name)).toEqual([
      'Mathematics',
    ]);
    expect(component.subjectData[0].score).toBe(0);
    expect(component.totalSubjects).toBe(1);
    expect(component.nextLessonSectionData[0].childList?.[0].name).toBe(
      'Fractions'
    );
  });
});

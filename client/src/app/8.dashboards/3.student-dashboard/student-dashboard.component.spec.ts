import { of } from 'rxjs';
import { DashboardServiceHelper } from '../dashboard.component.servicehelper';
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
        getCurriculumSections: () => [],
        getCurriculumPerformance: () => 0,
        getSubjectProgressScore: () => 0,
        getSectionScore: () => 0,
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

  it('calculates topic and subject completion from the curriculum, not progress rows', () => {
    const helper = Object.create(
      DashboardServiceHelper.prototype
    ) as DashboardServiceHelper;
    helper.lessons = [{ Id: 9, name: 'Environment', subject: 7 }];
    helper.lessonsections = [
      { Id: 41, name: 'Topic one', lesson: 9 } as any,
      { Id: 42, name: 'Topic two', lesson: 9 } as any,
    ];
    helper.subjects = [{ Id: 7, name: 'Environmental Studies' } as any];
    helper.initializeDashboardData = () => of(undefined);

    const component = new StudentDashboardComponent(
      { params: of({ schoolId: '1', standardId: '2', studentId: '3' }) } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
      {
        getAllStudent: () =>
          of([
            {
              quiz: 100,
              fillblanks: 100,
              truefalse: 100,
              shortquestion: 100,
              school: 1,
              standard: 2,
              student: 3,
              subject: 7,
              lesson: 9,
              lessonsection: 41,
            },
          ]),
      } as any,
      helper,
      { get: () => of({ name: 'Standard 2' }) } as any,
      { get: () => of({ name: 'Student', uniqueLoginId: '123456' }) } as any,
      {
        getAll: () => of([{ Id: 7, name: 'Environmental Studies', standard: 2 }]),
      } as any
    );

    component.ngOnInit();

    expect(component.totalLessons).toBe(2);
    expect(component.completedLessons).toBe(1);
    expect(component.overallProgress).toBe(50);
    expect(component.coveredSubjects).toBe(0);
    expect(component.perfPerSubject[0].score).toBe(50);
    expect(component.perfOverall).toBe(50);
  });
});

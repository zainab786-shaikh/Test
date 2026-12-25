import { of } from 'rxjs';
import { SubjectDashboard2Component } from './subject-dashboard2.component';

describe('SubjectDashboard2Component', () => {
  it('shows generated sections even before the student has progress records', () => {
    const component = new SubjectDashboard2Component(
      {
        params: of({ schoolId: '1', standardId: '2', studentId: '3' }),
      } as any,
      { navigate: jasmine.createSpy('navigate') } as any,
      { getAllStudent: () => of([]) } as any,
      {
        initializeDashboardData: () => of(undefined),
        lessons: [
          { Id: 22, name: 'Memory Management', subject: 13 },
        ],
        lessonsections: [
          { Id: 31, name: 'Paging', lesson: 22 },
          { Id: 32, name: 'Segmentation', lesson: 22 },
          { Id: 33, name: 'Virtual Memory', lesson: 22 },
        ],
        getOverallPerformance: () => 0,
        getPerfPerSubject: () => [],
        getPerfPerLesson: () => [],
        getPerfPerLessonSection: () => [],
        getSubjectProgressScore: () => 0,
      } as any,
      { get: () => of({ name: 'Standard 2' }) } as any,
      { get: () => of({ name: 'Student', uniqueLoginId: '123456' }) } as any,
      {
        getAll: () => of([{ Id: 13, name: 'Operating Systems' }]),
      } as any,
      { detectChanges: jasmine.createSpy('detectChanges') } as any
    );

    component.ngOnInit();

    const lesson = component.subjectData[0].childList?.[0];
    expect(lesson?.childList?.map((section) => section.name)).toEqual([
      'Paging',
      'Segmentation',
      'Virtual Memory',
    ]);
    expect(component.pendingLessonSectionData[0].childList?.[0].childList)
      .toHaveSize(3);
    expect(component.completedLessonSectionData[0].childList).toEqual([]);
  });
});

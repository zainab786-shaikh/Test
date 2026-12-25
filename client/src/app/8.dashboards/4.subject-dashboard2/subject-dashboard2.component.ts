import { Component, ChangeDetectorRef } from '@angular/core';
import { MatTableModule } from '@angular/material/table';
import { MatCardModule } from '@angular/material/card';
import { CommonModule } from '@angular/common';

import { DashboardServiceHelper } from '../dashboard.component.servicehelper';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  IChildNode,
  UtilProgressBarComponent,
} from '../0.utils/1.progress-bar/progress-bar.component';
import { ProgressService } from '../../4.progress/progress.service';
import { ActivatedRoute, Router } from '@angular/router';
import { IProgress } from '../../4.progress/progress.model';
import { RouterModule } from '@angular/router'; 
import { StandardService } from '../../5.standard/standard.service';
import { StudentService } from '../../3.1.student/student.service';
import { StudentLayoutComponent } from '../0.utils/3.student-layout/student-layout.component';
import { SubjectService } from '../../6.subject/subject.service';
import { forkJoin } from 'rxjs';

enum tagChildList {
  completed,
  next,
  pending,
}
@Component({
  selector: 'app-subject-dashboard2',
  imports: [
    CommonModule,
    MatCardModule,
    MatTableModule,
    MatExpansionModule,
    MatProgressBarModule,
    MatTooltipModule,
    RouterModule,
    StudentLayoutComponent,
  ],
  templateUrl: './subject-dashboard2.component.html',
  styleUrls: [
    '../0.utils/3.student-layout/student-shared.css',
    './subject-dashboard2.component.css',
  ],
})
export class SubjectDashboard2Component {
  schoolId!: number;
  standardId!: number;
  studentId!: number;

  perfOverall!: number;

  perfPerSubject!: IChildNode[];
  perfPerLesson!: IChildNode[];

  subjectData!: IChildNode[];
  completedLessonSectionData!: IChildNode[] | [];
  nextLessonSectionData!: IChildNode[] | [];
  pendingLessonSectionData!: IChildNode[] | [];

  showDashboard: boolean = false;

  studentName = 'John Doe';
  adhaarNumber = '2222-2222-2222';
  standardName = '3rd';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private progressService: ProgressService,
    private serviceHelper: DashboardServiceHelper,
    private standardService: StandardService,
    private studentService: StudentService,
    private subjectService: SubjectService,
    private cdr: ChangeDetectorRef
  ) {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.studentId = +params['studentId'];
      this.studentService.get(this.studentId).subscribe((data) => {
        this.studentName = data.name;
        this.adhaarNumber = data.uniqueLoginId || '';
      });
      this.standardService.get(this.standardId).subscribe((data) => {
        this.standardName = data.name;
      });
    });
  }

  ngOnInit(): void {
    this.cdr.detectChanges();

    this.serviceHelper.initializeDashboardData(this.schoolId, false).subscribe(() => {
      forkJoin({
        progress: this.progressService.getAllStudent(
          this.schoolId,
          this.standardId,
          this.studentId
        ),
        subjects: this.subjectService.getAll(this.standardId),
      }).subscribe(({ progress: data, subjects }) => {
          this.perfOverall = data.length
            ? this.serviceHelper.getOverallPerformance(data)
            : 0;

          this.perfPerSubject = subjects.map((subject) => {
            const subjectId = subject.Id ?? 0;
            return {
              Id: subjectId,
              name: subject.name,
              score: 0,
              expanded: false,
              childList: [],
            };
          });
          this.subjectData = this.perfPerSubject.map((eachSubject) => {
            const subjectProgress = data.filter(
              (progress) => progress.subject === eachSubject.Id
            );

            eachSubject.childList = this.serviceHelper.lessons
              .filter((lesson) => lesson.subject === eachSubject.Id)
              .map((lesson) => {
                const lessonProgress = subjectProgress.filter(
                  (progress) => progress.lesson === lesson.Id
                );
                const progressBySection = new Map(
                  this.serviceHelper
                    .getPerfPerLessonSection(lessonProgress)
                    .map((section) => [section.Id, section])
                );
                const lessonSections = this.serviceHelper.lessonsections
                  .filter((section) => section.lesson === lesson.Id)
                  .map((section) => {
                    const sectionProgress = progressBySection.get(
                      section.Id ?? 0
                    );
                    return {
                      Id: section.Id ?? 0,
                      name: section.name,
                      score: sectionProgress?.score ?? 0,
                      quiz: sectionProgress?.quiz,
                      fillblanks: sectionProgress?.fillblanks,
                      truefalse: sectionProgress?.truefalse,
                      shortquestion: sectionProgress?.shortquestion,
                      matchcolumns: sectionProgress?.matchcolumns,
                      longanswer: sectionProgress?.longanswer,
                      expanded: false,
                    };
                  });
                const lessonScore = lessonSections.length
                  ? lessonSections.reduce(
                      (total, section) => total + section.score,
                      0
                    ) / lessonSections.length
                  : 0;
                return {
                  Id: lesson.Id ?? 0,
                  name: lesson.name,
                  score: lessonScore,
                  expanded: false,
                  childList: lessonSections,
                };
              });

            eachSubject.score = this.serviceHelper.getSubjectProgressScore(
              eachSubject.Id,
              data
            );
            return eachSubject;
          });


          let copiedSubjectData: IChildNode[] = JSON.parse(
            JSON.stringify(this.subjectData)
          );
          this.completedLessonSectionData = copiedSubjectData.map(
            (eachSubject) => {
              eachSubject.childList = (eachSubject.childList ?? [])
                .map((eachLesson) => ({
                  ...eachLesson,
                  childList: (eachLesson.childList ?? []).filter(
                    (section) => section.score === 100
                  ),
                }))
                .filter((eachLesson) => eachLesson.childList?.length);

              return eachSubject;
            }
          );

          copiedSubjectData = JSON.parse(JSON.stringify(this.subjectData));
          this.pendingLessonSectionData = copiedSubjectData.map(
            (eachSubject) => {
              let pendingLessonList = eachSubject.childList?.filter(
                (eachLesson) => eachLesson.score < 100
              );
              if (pendingLessonList && pendingLessonList?.length > 0) {
                pendingLessonList.map((eachLesson) => {
                  let pendingLessonSectionList = eachLesson.childList?.filter(
                    (eachLessonSection) => eachLessonSection.score < 100
                  );
                  eachLesson.childList = pendingLessonSectionList?.sort((a, b) => a.Id - b.Id);
                });
              }
              eachSubject.childList = pendingLessonList?.sort((a, b) => a.Id - b.Id);

              return eachSubject;
            }
          );

          copiedSubjectData = JSON.parse(
            JSON.stringify(this.pendingLessonSectionData)
          );
          this.nextLessonSectionData = copiedSubjectData.map((eachSubject) => {
            let firstLesson = eachSubject.childList?.slice(0, 1);
            if (firstLesson && firstLesson?.length > 0) {
              let firstLessonSection = firstLesson[0].childList?.slice(0, 1);
              firstLesson[0].childList = firstLessonSection;
            }
            eachSubject.childList = firstLesson;

            return eachSubject;
          });
        });
    });
  }
  selectedLessonId: number | null = null;

  get selectedLessonSections() {
    return [
      ...this.nextLessonSectionData ?? [],
      ...this.completedLessonSectionData ?? [],
      ...this.pendingLessonSectionData ?? []
    ].find(l => l.Id === this.selectedLessonId)?.childList ?? [];
  }

  get filteredCompletedLessons() {
    return this.completedLessonSectionData
      ?.find(l => l.Id === this.selectedLessonId)?.childList ?? [];
  }

  get filteredPendingLessons() {
    return this.pendingLessonSectionData
      ?.find(l => l.Id === this.selectedLessonId)?.childList ?? [];
  }

  toggleDashboard(lessonId: number) {
    this.selectedLessonId = this.selectedLessonId === lessonId ? null : lessonId;
    this.showDashboard = this.selectedLessonId !== null;
  }

  clickByLessonSection(event: {
    parentId: number;
    childId: number;
    grandChildId: number;
  }) {
    console.log(
      'Subject Id: ' +
      event.parentId +
      ' Lesson Id: ' +
      event.childId +
      'Lesson Section Id: ',
      event.grandChildId
    );
    let subjectId = event.parentId;
    let lessonId = event.childId;
    let lessonSectionId = event.grandChildId;
    
    this.router.navigate([
      'evaluation',
      'school',
      this.schoolId,
      'standard',
      this.standardId,
      'student',
      this.studentId,
      'subject',
      subjectId,
      'lesson',
      lessonId,
      'lessonsection',
      lessonSectionId,
    ]);
  }
}

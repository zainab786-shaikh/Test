import { Component } from '@angular/core';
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
import { PerformanceBarComponent } from '../0.utils/2.performance-bar/performance-bar.component';
import { StudentLayoutComponent } from '../0.utils/3.student-layout/student-layout.component';
import { ProgressService } from '../../4.progress/progress.service';
import { ActivatedRoute, Router } from '@angular/router';
import { IProgress } from '../../4.progress/progress.model';
import { RouterModule } from '@angular/router'; 
import { StandardService } from '../../5.standard/standard.service';
import { StudentService } from '../../3.1.student/student.service';

enum tagChildList {
  completed,
  next,
  pending,
}
@Component({
  selector: 'app-student-dashboard',
  imports: [
    CommonModule,
    MatCardModule,
    MatTableModule,
    MatExpansionModule,
    MatProgressBarModule,
    MatTooltipModule,
    RouterModule,
    PerformanceBarComponent,
    StudentLayoutComponent,
  ],
  templateUrl: './student-dashboard.component.html',
  styleUrls: [
    '../0.utils/3.student-layout/student-shared.css',
    './student-dashboard.component.css',
  ],
})
export class StudentDashboardComponent {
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

  totalLessons: number = 0;
  completedLessons: number = 0;
  totalSubjects: number = 0;
  coveredSubjects: number = 0;
  overallProgress: number = 0;
  studentName = 'John Doe';
  adhaarNumber = '2222-2222-2222';
  standardName = '3rd';
  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private progressService: ProgressService,
    private serviceHelper: DashboardServiceHelper,
    private standardService: StandardService,
    private studentService: StudentService
  ) {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.studentId = +params['studentId'];
      this.studentService.get(this.studentId).subscribe((data) => {
        this.studentName = data.name;
        this.adhaarNumber = data.adhaar;
      });
      this.standardService.get(this.standardId).subscribe((data) => {
        this.standardName = data.name;
      });
    });
  }

  ngOnInit(): void {
    this.serviceHelper.initializeDashboardData(this.schoolId).subscribe(() => {
      this.progressService
        .getAllStudent(this.schoolId, this.standardId, this.studentId)
        .subscribe((data) => {
          this.perfOverall = this.serviceHelper.getOverallPerformance(data);

          this.perfPerSubject = this.serviceHelper.getPerfPerSubject(data);
          this.subjectData = this.perfPerSubject.map((eachSubject) => {
            let lessonDataProgressList = data.filter(
              (eachProgress) => eachProgress.subject == eachSubject.Id
            );

            eachSubject.childList = this.serviceHelper.getPerfPerLesson(
              lessonDataProgressList
            );

            eachSubject.childList?.map((eachLesson) => {
              let lessonSectionDataProgressList = data.filter(
                (eachProgress) =>
                  eachProgress.subject == eachSubject.Id &&
                  eachProgress.lesson == eachLesson.Id
              );

              eachLesson.childList = this.serviceHelper.getPerfPerLessonSection(
                lessonSectionDataProgressList
              );
            });

            return eachSubject;
          });

          this.completedLessonSectionData = this.filterSubjectData(
            this.subjectData,
            (lessonSection) => lessonSection.score === 100
          );

          this.pendingLessonSectionData = this.filterSubjectData(
            this.subjectData,
            (lessonSection) => lessonSection.score < 100
          );

          let copiedSubjectData: IChildNode[] = JSON.parse(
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

          
          
          this.totalLessons = data.length; 
          this.completedLessons = data.filter(
            (lesson) => lesson.score === 100
          ).length;

          
          this.totalSubjects = this.perfPerSubject.length;
          this.coveredSubjects = this.perfPerSubject.filter((subject) =>
            subject.childList?.some((lesson) => lesson.score === 100)
          ).length;

          
          this.overallProgress =
            this.totalLessons > 0
              ? Math.round((this.completedLessons / this.totalLessons) * 100)
              : 0;
        });
    });
  }

  private filterSubjectData(
    subjectData: IChildNode[],
    comparisonFn: (lessonSection: IChildNode) => boolean
  ) {
    let copiedSubjectData: IChildNode[] = JSON.parse(
      JSON.stringify(subjectData)
    );

    let filteredSubjectData = copiedSubjectData
      
      .filter((subject) =>
        subject.childList?.some((lesson) =>
          lesson.childList?.some((lessonSection) => comparisonFn(lessonSection))
        )
      )
      
      .map((subject) => {
        
        return {
          ...subject,
          childList: subject.childList
            ?.filter((lesson: IChildNode) =>
              lesson.childList?.some((lessonSection: IChildNode) =>
                comparisonFn(lessonSection)
              )
            )
            
            .map((lesson: IChildNode) => {
              return {
                ...lesson,
                childList: lesson.childList?.filter((lessonSection) =>
                  comparisonFn(lessonSection)
                ),
              };
            }),
        };
      });

    return filteredSubjectData;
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

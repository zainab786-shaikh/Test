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
import { SubjectService } from '../../6.subject/subject.service';
import { forkJoin } from 'rxjs';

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
    private studentService: StudentService,
    private subjectService: SubjectService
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
    this.serviceHelper.initializeDashboardData(this.schoolId, false).subscribe(() => {
      forkJoin({
        progress: this.progressService.getAllStudent(
          this.schoolId,
          this.standardId,
          this.studentId
        ),
        subjects: this.subjectService.getAll(this.standardId),
      }).subscribe(({ progress: data, subjects }) => {
          const subjectIds = subjects.map((subject) => subject.Id ?? 0);
          const curriculumSections =
            this.serviceHelper.getCurriculumSections(subjectIds);
          this.perfOverall = this.serviceHelper.getCurriculumPerformance(
            subjectIds,
            data
          );

          this.perfPerSubject = subjects.map((subject) => {
            const subjectId = subject.Id ?? 0;
            return {
              Id: subjectId,
              name: subject.name,
              score: this.serviceHelper.getSubjectProgressScore(
                subjectId,
                data
              ),
              expanded: false,
              childList: [],
            };
          });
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

          this.nextLessonSectionData = this.perfPerSubject.flatMap((subject) => {
            const nextLesson = this.serviceHelper.lessons.find((lesson) => {
              if (lesson.subject !== subject.Id) return false;
              const sections = this.serviceHelper.lessonsections.filter(
                (section) => section.lesson === lesson.Id
              );
              return (
                sections.length === 0 ||
                sections.some((section) => {
                  const sectionProgress = data.find(
                    (progress) => progress.lessonsection === section.Id
                  );
                  return !sectionProgress || sectionProgress.score !== 100;
                })
              );
            });
            if (!nextLesson) return [];

            return [{
              ...subject,
              childList: [{
                Id: nextLesson.Id ?? 0,
                name: nextLesson.name,
                score: 0,
                expanded: false,
                childList: [],
              }],
            }];
          });

          
          
          this.totalLessons = curriculumSections.length;
          this.completedLessons = curriculumSections.filter(
            (section) =>
              this.serviceHelper.getSectionScore(section.Id ?? 0, data) ===
              100
          ).length;

          this.totalSubjects = this.perfPerSubject.length;
          this.coveredSubjects = this.perfPerSubject.filter((subject) => {
            const subjectSections =
              this.serviceHelper.getCurriculumSections([subject.Id]);
            return (
              subjectSections.length > 0 &&
              subjectSections.every(
                (section) =>
                  this.serviceHelper.getSectionScore(
                    section.Id ?? 0,
                    data
                  ) === 100
              )
            );
          }).length;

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

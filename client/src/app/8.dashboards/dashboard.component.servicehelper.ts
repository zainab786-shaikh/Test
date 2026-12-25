import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import {
  filter,
  forkJoin,
  from,
  map,
  mergeMap,
  of,
  switchMap,
  toArray,
} from 'rxjs';
import { ISchool } from '../1.school/school.model';
import { ISchoolStandard } from '../2.schoolstandard/schoolstandard.model';
import { IStudent } from '../3.1.student/student.model';
import { IProgress } from '../4.progress/progress.model';
import { IStandard } from '../5.standard/standard.model';
import { ISubject } from '../6.subject/subject.model';
import { ILesson } from '../7.lesson/lesson.model';
import { SchoolService } from '../1.school/school.service';
import { SchoolStandardService } from '../2.schoolstandard/schoolstandard.service';
import { SubjectService } from '../6.subject/subject.service';
import { LessonService } from '../7.lesson/lesson.service';
import { StudentService } from '../3.1.student/student.service';
import { StandardService } from '../5.standard/standard.service';
import { LessonSectionService } from '../7.lessonsection/lessonsection.service';
import { ILessonSection } from '../7.lessonsection/lessonsection.model';
import { IChildNode } from './0.utils/1.progress-bar/progress-bar.component';

@Injectable({
  providedIn: 'root',
})
export class DashboardServiceHelper {
  schools!: ISchool[];
  schoolStandard!: ISchoolStandard[];
  students!: IStudent[];
  standards!: IStandard[];
  subjects!: ISubject[];
  lessons!: ILesson[];
  lessonsections!: ILessonSection[];

  
  constructor(
    private schoolService: SchoolService,
    private schoolStandardService: SchoolStandardService,
    private standardService: StandardService,
    private studentService: StudentService,
    private subjectService: SubjectService,
    private lessonService: LessonService,
    private lessonSectionService: LessonSectionService
  ) {}

  public initializeDashboardData(
    inSchoolId: number,
    includeStudents = true
  ): Observable<void> {
    return this.schoolService.get(inSchoolId).pipe(
      switchMap((school) => {
        this.schools = [school];
        return this.schoolStandardService.getAll(inSchoolId);
      }),
      switchMap((schoolStandards) => {
        this.schoolStandard = schoolStandards;
        return forkJoin({
          standards: this.getStandards(schoolStandards),
          subjects: this.getSubjects(schoolStandards),
          students: includeStudents
            ? this.getStudents(inSchoolId, schoolStandards)
            : of([] as IStudent[]),
        });
      }),
      switchMap(({ standards, subjects, students }) => {
        this.standards = standards;
        this.subjects = subjects;
        this.students = students;
        return this.getLessons(subjects);
      }),
      switchMap((lessons) => {
        this.lessons = lessons;
        return this.getLessonSections(lessons);
      }),
      map((lessonSections) => {
        this.lessonsections = lessonSections;
      })
    );
  }

  private getStandards(schoolStandards: ISchoolStandard[]) {
    return from(schoolStandards).pipe(
      mergeMap((standard) => this.standardService.getAll()),
      toArray(),
      map((standardLists) => standardLists.flat())
    );
  }

  private getSubjects(schoolStandards: ISchoolStandard[]) {
    return from(schoolStandards).pipe(
      mergeMap((standard) => this.subjectService.getAll(standard.standard!)),
      toArray(),
      map((subjectLists) => subjectLists.flat())
    );
  }

  private getStudents(inSchoolId: number, schoolStandards: ISchoolStandard[]) {
    return from(schoolStandards).pipe(
      mergeMap((standard) =>
        this.studentService.getAll(inSchoolId, standard.standard!)
      ),
      toArray(),
      map((studentLists) => studentLists.flat())
    );
  }

  private getLessons(subjects: ISubject[]) {
    return from(subjects).pipe(
      mergeMap((subject) => this.lessonService.getAll(subject.Id!)),
      toArray(),
      map((lessonLists) => lessonLists.flat())
    );
  }

  private getLessonSections(lessons: ILesson[]) {
    return from(lessons).pipe(
      mergeMap((lessons) =>
        this.lessonSectionService.getAll(lessons.subject!, lessons.Id!)
      ),
      toArray(),
      map((lessonSectionList) => lessonSectionList.flat())
    );
  }

  
  public getOverallPerformance(progressList: IProgress[]): number {
    const scores = progressList.flatMap((progress) =>
      this.getAssessmentScores(progress)
    );
    return scores.length
      ? scores.reduce((sum, score) => sum + score, 0) / scores.length
      : 0;
  }

  public getCurriculumSections(subjectIds: number[]): ILessonSection[] {
    const lessonIds = new Set(
      this.lessons
        .filter((lesson) => subjectIds.includes(lesson.subject ?? 0))
        .map((lesson) => lesson.Id)
    );
    return this.lessonsections.filter((section) =>
      lessonIds.has(section.lesson)
    );
  }

  public getSectionScore(
    sectionId: number,
    progressList: IProgress[]
  ): number {
    const scores = progressList
      .filter((progress) => progress.lessonsection === sectionId)
      .flatMap((progress) => this.getAssessmentScores(progress));
    return scores.length
      ? scores.reduce((sum, score) => sum + score, 0) / scores.length
      : 0;
  }

  public getSubjectProgressScore(
    subjectId: number,
    progressList: IProgress[]
  ): number {
    const sections = this.getCurriculumSections([subjectId]);
    return sections.length
      ? sections.reduce(
          (total, section) =>
            total + this.getSectionScore(section.Id ?? 0, progressList),
          0
        ) / sections.length
      : 0;
  }

  public getCurriculumPerformance(
    subjectIds: number[],
    progressList: IProgress[]
  ): number {
    const sections = this.getCurriculumSections(subjectIds);
    return sections.length
      ? sections.reduce(
          (total, section) =>
            total + this.getSectionScore(section.Id ?? 0, progressList),
          0
        ) / sections.length
      : 0;
  }

  public getPerfPerStandard(progressList: IProgress[]): IChildNode[] {
    const standardMap = new Map<number, { score: number; count: number }>();
    progressList.forEach((p) => {
      if (!standardMap.has(p.standard!)) {
        standardMap.set(p.standard!, { score: 0, count: 0 });
      }
      let std = standardMap.get(p.standard!)!;

      const scores = this.getAssessmentScores(p);
      std.score += scores.reduce((sum, score) => sum + score, 0);
      std.count += scores.length;
    });

    return Array.from(standardMap.entries()).map(([standard, data]) => ({
      Id: standard,
      name: this.standards.find((s) => s.Id === standard)?.name || 'Unknown',
      score: data.score / data.count,
      expanded: false,
    }));
  }

  public getPerfPerSubject(progressList: IProgress[]): IChildNode[] {
    const subjectMap = new Map<number, { score: number; count: number }>();
    progressList.forEach((p) => {
      if (!subjectMap.has(p.subject!)) {
        subjectMap.set(p.subject!, { score: 0, count: 0 });
      }
      let subj = subjectMap.get(p.subject!)!;

      const scores = this.getAssessmentScores(p);
      subj.score += scores.reduce((sum, score) => sum + score, 0);
      subj.count += scores.length;
    });

    return Array.from(subjectMap.entries()).map(([subject, data]) => ({
      Id: subject,
      name: this.subjects.find((s) => s.Id === subject)?.name || 'Unknown',
      score: data.score / data.count,
      expanded: false,
    }));
  }

  public getPerfPerStudent(progressList: IProgress[]): IChildNode[] {
    const studentMap = new Map<number, { score: number; count: number }>();
    progressList.forEach((p) => {
      if (!studentMap.has(p.student!)) {
        studentMap.set(p.student!, { score: 0, count: 0 });
      }
      let student = studentMap.get(p.student!)!;
      const scores = this.getAssessmentScores(p);
      student.score += scores.reduce((sum, score) => sum + score, 0);
      student.count += scores.length;
    });

    return Array.from(studentMap.entries()).map(([student, data]) => ({
      Id: student,
      name: this.students.find((s) => s.Id === student)?.name || 'Unknown',
      score: data.score / data.count,
      expanded: false,
    }));
  }

  public getPerfPerLesson(progressList: IProgress[]): IChildNode[] {
    const lessonMap = new Map<number, { score: number; count: number }>();
    progressList.forEach((p) => {
      if (!lessonMap.has(p.lesson!)) {
        lessonMap.set(p.lesson!, { score: 0, count: 0 });
      }
      let lesson = lessonMap.get(p.lesson!)!;
      const scores = this.getAssessmentScores(p);
      lesson.score += scores.reduce((sum, score) => sum + score, 0);
      lesson.count += scores.length;
    });

    return Array.from(lessonMap.entries()).map(([lessonId, data]) => {
      return {
        Id: lessonId || 0,
        name: this.lessons.find((s) => s.Id === lessonId)?.name || 'Unknown',
        score: data.score / data.count,
        expanded: false,
      };
    });
  }

  public getPerfPerLessonSection(progressList: IProgress[]): IChildNode[] {
    const lessonSectionMap = new Map<
      number,
      {
        score: number;
        count: number;
        quiz?: number;
        fillblanks?: number;
        truefalse?: number;
        shortquestion?: number;
        matchcolumns?: number;
        longanswer?: number;
      }
    >();
    progressList.forEach((p) => {
      if (!lessonSectionMap.has(p.lessonsection!)) {
        lessonSectionMap.set(p.lessonsection!, { score: 0, count: 0 });
      }
      let lessonsection = lessonSectionMap.get(p.lessonsection!)!;
      const scores = this.getAssessmentScores(p);
      lessonsection.score += scores.reduce((sum, score) => sum + score, 0);
      lessonsection.count += scores.length;
      
      lessonsection.quiz = p.quiz;
      lessonsection.fillblanks = p.fillblanks;
      lessonsection.truefalse = p.truefalse;
      lessonsection.shortquestion = p.shortquestion;
      if (typeof p.matchcolumns === 'number') {
        lessonsection.matchcolumns = p.matchcolumns;
      }
      if (typeof p.longanswer === 'number') {
        lessonsection.longanswer = p.longanswer;
      }
    });

    return Array.from(lessonSectionMap.entries()).map(
      ([lessonsectionId, data]) => {
        return {
          Id: lessonsectionId || 0,
          name:
            this.lessonsections.find((s) => s.Id === lessonsectionId)?.name ||
            'Unknown',
          score: data.score / data.count,
          quiz: data.quiz,
          fillblanks: data.fillblanks,
          truefalse: data.truefalse,
          shortquestion: data.shortquestion,
          matchcolumns: data.matchcolumns,
          longanswer: data.longanswer,
          expanded: false,
        };
      }
    );
  }

  private getAssessmentScores(progress: IProgress): number[] {
    return [
      progress.quiz,
      progress.fillblanks,
      progress.truefalse,
      progress.shortquestion,
      ...(typeof progress.matchcolumns === 'number'
        ? [progress.matchcolumns]
        : []),
      ...(typeof progress.longanswer === 'number'
        ? [progress.longanswer]
        : []),
    ].filter(
      (score): score is number =>
        typeof score === 'number' && Number.isFinite(score)
    );
  }
  
  
  
  
  
  
  
  
  
  
  
  

  
  
  
  

  
  
  
  
  
  
  
  
  

  
  
  
  
  
  
  
  

  
  
  
  
  
  
  
  
  

  
  
  
  
  
  
  

  
  
  
  
  
  
  
  

  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
}

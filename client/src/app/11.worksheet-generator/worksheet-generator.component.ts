import { Component, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute } from '@angular/router';

import { WorksheetService } from '../core/services/worksheet.service';
import { LessonService } from '../7.lesson/lesson.service';
import { SubjectService } from '../6.subject/subject.service';

@Component({
  selector: 'app-worksheet-generator',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './worksheet-generator.component.html',
  styleUrls: ['./worksheet-generator.component.css'],
})
export class WorksheetGeneratorComponent implements OnInit {
  subjectId = 0;
  lessonId = 0;
  subjectName = '';
  lessonName = '';

  worksheetForm!: FormGroup;
  isGenerating = false;
  generationSuccess = false;
  zipUrl = '';
  errorMessage = '';

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private location: Location,
    private worksheetService: WorksheetService,
    private lessonService: LessonService,
    private subjectService: SubjectService
  ) {}

  ngOnInit(): void {
    this.initForm();
    this.route.params.subscribe((params) => {
      this.subjectId = +params['subjectId'];
      this.lessonId = +params['lessonId'];
      this.loadMetaDetails();
    });
  }

  loadMetaDetails(): void {
    this.lessonService.get(this.lessonId).subscribe({
      next: (lesson) => {
        this.lessonName = lesson.name;
      },
    });

    this.subjectService.get(this.subjectId).subscribe({
      next: (subject) => {
        this.subjectName = subject.name;
      },
    });
  }

  initForm(): void {
    this.worksheetForm = this.fb.group({
      studentCount: [
        10,
        [Validators.required, Validators.min(1), Validators.max(500)],
      ],
    });
  }

  goBack(): void {
    this.location.back();
  }

  onSubmit(): void {
    if (this.worksheetForm.invalid) {
      this.worksheetForm.markAllAsTouched();
      return;
    }

    this.errorMessage = '';
    this.isGenerating = true;

    this.worksheetService
      .createWorksheet({
        lessonId: this.lessonId,
        studentCount: Number(this.worksheetForm.value.studentCount),
      })
      .subscribe({
        next: (response) => {
          this.isGenerating = false;
          if (!response?.zipUrl) {
            this.errorMessage =
              'The server did not return a worksheet download. Please try again.';
            return;
          }
          this.generationSuccess = true;
          this.zipUrl = response.zipUrl;
        },
        error: (error) => {
          this.isGenerating = false;
          this.errorMessage =
            error.error?.message || 'Failed to generate worksheets. Please try again.';
        },
      });
  }

  downloadZip(): void {
    if (!this.zipUrl) return;

    this.worksheetService.downloadZip(this.zipUrl).subscribe({
      next: (blob: Blob) => {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `Worksheet_${this.lessonId}.zip`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      },
      error: (error) => {
        console.error('Download failed:', error);
        this.errorMessage = 'Failed to download the worksheet ZIP file.';
      },
    });
  }

  resetForm(): void {
    this.generationSuccess = false;
    this.zipUrl = '';
    this.errorMessage = '';
    this.initForm();
  }
}

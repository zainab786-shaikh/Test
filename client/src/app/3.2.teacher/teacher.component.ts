import { CommonModule, Location } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import {
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';
import { ITeacher } from './teacher.model';
import { TeacherService } from './teacher.service';
import {
  BulkRowResult,
  downloadCredentials,
  downloadCsvTemplate,
  parseRegistrationFile,
  readRegistrationField,
} from '../shared/bulk-registration';
import { catchError, concatMap, finalize, from, of, tap } from 'rxjs';

@Component({
  selector: 'app-teacher',
  imports: [
    CommonModule,
    FormsModule,
    MatTableModule,
    MatCardModule,
    MatIconModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatTooltipModule,
  ],
  templateUrl: './teacher.component.html',
  styleUrls: ['./teacher.component.css'],
})
export class TeacherComponent implements OnInit {
  schoolId = 0;
  standardId = 0;

  displayedColumns: string[] = [
    'uniqueLoginId',
    'name',
    'email',
    'phoneNumber',
    'accountStatus',
    'actions',
  ];
  dataSource: ITeacher[] = [];
  searchQuery = '';
  isFormVisible = false;
  isEditMode = false;
  isSubmitting = false;
  currentTeacherId: number | null = null;
  teacherForm!: FormGroup;
  errorMessage = '';
  bulkResults: BulkRowResult<Partial<ITeacher>>[] = [];
  isImporting = false;

  credentialsBanner: {
    title: string;
    name?: string;
    uniqueLoginId: string;
    initialPassword: string;
  } | null = null;

  private readonly aadhaarPattern = /^(\d{4}-\d{4}-\d{4}|\d{12}|\d{4}\s\d{4}\s\d{4})$/;
  private readonly phonePattern = /^[+]?[\d\s-]{8,15}$/;

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private teacherService: TeacherService,
    private location: Location
  ) {}

  goBack(): void {
    this.location.back();
  }

  ngOnInit(): void {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.loadTeachers();
      this.initForm();
    });
  }

  loadTeachers(): void {
    this.teacherService
      .getAll(this.schoolId, this.standardId, this.searchQuery)
      .subscribe({
        next: (data) => {
          this.dataSource = data;
        },
        error: (err) => {
          this.errorMessage =
            err?.error?.message || 'Unable to load teachers. Please ensure you are signed in as Admin.';
        },
      });
  }

  onSearchChange(): void {
    this.loadTeachers();
  }

  initForm(): void {
    this.teacherForm = this.fb.group({
      Id: [null],
      firstName: [
        '',
        [Validators.required, Validators.maxLength(100), Validators.pattern(/^[A-Za-z' -]+$/)],
      ],
      middleName: [
        '',
        [Validators.maxLength(100), Validators.pattern(/^[A-Za-z' -]*$/)],
      ],
      lastName: [
        '',
        [Validators.required, Validators.maxLength(100), Validators.pattern(/^[A-Za-z' -]+$/)],
      ],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
      phoneNumber: ['', [Validators.required, Validators.pattern(this.phonePattern)]],
      adhaar: ['', [Validators.required, Validators.pattern(this.aadhaarPattern)]],
    });
  }

  toggleForm(): void {
    this.isFormVisible = !this.isFormVisible;
    this.isEditMode = false;
    this.currentTeacherId = null;
    this.errorMessage = '';
    this.teacherForm.reset();
    this.teacherForm.get('adhaar')?.setValidators([
      Validators.required,
      Validators.pattern(this.aadhaarPattern),
    ]);
    this.teacherForm.get('adhaar')?.updateValueAndValidity();
  }

  editTeacher(teacher: ITeacher): void {
    this.isFormVisible = true;
    this.isEditMode = true;
    this.currentTeacherId = teacher.Id ?? null;
    this.errorMessage = '';

    const parts = (teacher.name || '').trim().split(/\s+/);
    this.teacherForm.patchValue({
      Id: teacher.Id,
      firstName: teacher.firstName || parts[0] || '',
      middleName: teacher.middleName || '',
      lastName: teacher.lastName || parts.slice(1).join(' ') || '',
      email: teacher.email || '',
      phoneNumber: teacher.phoneNumber || '',
      adhaar: '',
    });

    this.teacherForm.get('adhaar')?.setValidators([
      Validators.pattern(this.aadhaarPattern),
    ]);
    this.teacherForm.get('adhaar')?.updateValueAndValidity();
  }

  toggleStatus(teacher: ITeacher): void {
    if (!teacher.Id) return;
    const nextStatus = teacher.accountStatus === 'inactive' ? 'active' : 'inactive';
    this.teacherService.updateStatus(teacher.Id, nextStatus).subscribe({
      next: () => this.loadTeachers(),
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Failed to update account status.';
      },
    });
  }

  resetTeacherPassword(teacher: ITeacher): void {
    if (!teacher.Id) return;
    this.errorMessage = '';
    this.teacherService.resetPassword(teacher.Id).subscribe({
      next: (resp) => {
        this.credentialsBanner = {
          title: 'Teacher Password Reset',
          name: teacher.name,
          uniqueLoginId: resp.uniqueLoginId,
          initialPassword: resp.temporaryPassword,
        };
      },
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Failed to reset password.';
      },
    });
  }

  dismissCredentials(): void {
    this.credentialsBanner = null;
  }

  get createdCount(): number {
    return this.bulkResults.filter((row) => row.status === 'created').length;
  }

  get failedCount(): number {
    return this.bulkResults.filter((row) => row.status === 'failed').length;
  }

  get pendingCount(): number {
    return this.bulkResults.filter((row) => row.status === 'ready').length;
  }

  get hasDownloadableCredentials(): boolean {
    return this.bulkResults.some((row) => row.status === 'created' && row.credential);
  }

  discardPendingRows(): void {
    this.bulkResults = this.bulkResults.filter((row) => row.status !== 'ready');
  }

  downloadImportTemplate(): void {
    downloadCsvTemplate(
      ['firstName', 'middleName', 'lastName', 'email', 'phoneNumber', 'adhaar'],
      'teacher-registration-template.csv'
    );
  }

  downloadBulkCredentials(): void {
    const credentials = this.bulkResults
      .filter((row) => row.status === 'created' && row.credential)
      .map((row) => row.credential!);
    if (credentials.length) downloadCredentials(credentials, 'teacher-login-credentials.csv');
  }

  async onBulkFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.isImporting) return;

    this.errorMessage = '';
    try {
      const rows = await parseRegistrationFile(file, [
        'firstName',
        'middleName',
        'lastName',
        'email',
        'phoneNumber',
        'adhaar',
      ]);
      if (!rows.length) throw new Error('The file has no teacher records.');
      const newResults: BulkRowResult<Partial<ITeacher>>[] = rows.map(({ values: row, rowNumber }) => {
        const firstName = readRegistrationField(row, 'firstName', 'first name');
        const middleName = readRegistrationField(row, 'middleName', 'middle name');
        const lastName = readRegistrationField(row, 'lastName', 'last name');
        const email = readRegistrationField(row, 'email', 'email address');
        const phoneNumber = readRegistrationField(row, 'phoneNumber', 'phone', 'phone no', 'mobile number');
        const adhaar = readRegistrationField(row, 'adhaar', 'aadhaar', 'aadhaar number', 'aadhar', 'aadhar number');
        const missing = [
          !firstName && 'first name',
          !lastName && 'last name',
          !email && 'email',
          !phoneNumber && 'phone number',
          !adhaar && 'Aadhaar number',
        ].filter(Boolean);
        return {
          rowNumber,
          sourceFile: file.name,
          name: [firstName, middleName, lastName].filter(Boolean).join(' '),
          payload: {
            firstName,
            middleName: middleName || null,
            lastName,
            email,
            phoneNumber,
            adhaar,
            school: this.schoolId,
            standard: this.standardId,
          },
          status: missing.length ? 'failed' : 'ready',
          message: missing.length ? `Missing ${missing.join(', ')}.` : undefined,
        };
      });
      this.bulkResults = [...this.bulkResults, ...newResults];
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'Unable to read the selected file.';
    }
  }

  startBulkImport(): void {
    const readyRows = this.bulkResults.filter((row) => row.status === 'ready');
    if (!readyRows.length) return;
    this.isImporting = true;
    from(readyRows)
      .pipe(
        concatMap((row) => {
          row.status = 'creating';
          return this.teacherService.add(row.payload).pipe(
            tap((response) => {
              row.status = 'created';
              row.credential = response.generatedCredentials;
            }),
            catchError((error) => {
              row.status = 'failed';
              row.message = error?.error?.message || 'Registration failed.';
              return of(null);
            })
          );
        }),
        finalize(() => {
          this.isImporting = false;
          this.loadTeachers();
        })
      )
      .subscribe();
  }

  deleteTeacher(teacherId: number): void {
    this.teacherService.delete(teacherId).subscribe({
      next: () => this.loadTeachers(),
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Failed to delete teacher.';
      },
    });
  }

  onSubmit(): void {
    if (this.teacherForm.invalid || this.isSubmitting) return;

    this.isSubmitting = true;
    this.errorMessage = '';
    const raw = this.teacherForm.value;
    const payload: Partial<ITeacher> = {
      Id: raw.Id || undefined,
      firstName: raw.firstName?.trim(),
      middleName: raw.middleName?.trim() || null,
      lastName: raw.lastName?.trim(),
      email: raw.email?.trim(),
      phoneNumber: raw.phoneNumber?.trim(),
      school: this.schoolId,
      standard: this.standardId,
    };

    if (raw.adhaar && String(raw.adhaar).trim()) {
      payload.adhaar = String(raw.adhaar).trim();
    }

    const req$ = this.isEditMode
      ? this.teacherService.edit(payload)
      : this.teacherService.add(payload);

    req$.subscribe({
      next: (resp) => {
        this.isSubmitting = false;
        if (!this.isEditMode && resp?.generatedCredentials) {
          this.credentialsBanner = {
            title: 'Teacher Account Created — Save These Credentials',
            name: resp.generatedCredentials.name,
            uniqueLoginId: resp.generatedCredentials.uniqueLoginId,
            initialPassword: resp.generatedCredentials.initialPassword,
          };
        }
        this.loadTeachers();
        this.toggleForm();
      },
      error: (err) => {
        this.isSubmitting = false;
        this.errorMessage =
          err?.error?.message || 'Failed to save teacher record.';
      },
    });
  }

  getErrorMessages(controlName: string): string[] {
    const control = this.teacherForm.get(controlName);
    if (control?.touched && control?.invalid) {
      const errors: { [key: string]: string } = {
        required: 'This field is required.',
        minlength: 'Too short.',
        maxlength: 'Too long.',
        email: 'Enter a valid email address.',
        pattern: 'Invalid format.',
      };
      return Object.keys(control.errors || {}).map((key) => errors[key]);
    }
    return [];
  }
}

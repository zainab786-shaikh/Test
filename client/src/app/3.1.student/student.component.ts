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
import { ActivatedRoute, Router } from '@angular/router';
import { IStudent } from './student.model';
import { StudentService } from './student.service';
import {
  BulkRowResult,
  downloadCredentials,
  downloadCsvTemplate,
  parseRegistrationFile,
  readRegistrationField,
} from '../shared/bulk-registration';
import { catchError, concatMap, finalize, from, of, tap } from 'rxjs';

@Component({
  selector: 'app-student',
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
  templateUrl: './student.component.html',
  styleUrls: ['./student.component.css'],
})
export class StudentComponent implements OnInit {
  schoolId = 0;
  standardId = 0;

  displayedColumns: string[] = [
    'uniqueLoginId',
    'name',
    'rollNumber',
    'phoneNumber',
    'aadhaarMasked',
    'actions',
  ];
  dataSource: IStudent[] = [];
  searchQuery = '';
  isFormVisible = false;
  isEditMode = false;
  isSubmitting = false;
  currentStudentId: number | null = null;
  studentForm!: FormGroup;
  errorMessage = '';
  bulkResults: BulkRowResult<Partial<IStudent>>[] = [];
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
    private router: Router,
    private studentService: StudentService,
    private location: Location
  ) {}

  goBack(): void {
    this.location.back();
  }

  ngOnInit(): void {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.loadStudents();
      this.initForm();
    });
  }

  loadStudents(): void {
    this.studentService
      .getAll(this.schoolId, this.standardId, this.searchQuery)
      .subscribe({
        next: (data) => {
          this.dataSource = data;
        },
        error: (err) => {
          this.errorMessage =
            err?.error?.message || 'Unable to load students. Please ensure you are signed in as Admin.';
        },
      });
  }

  onSearchChange(): void {
    this.loadStudents();
  }

  initForm(): void {
    this.studentForm = this.fb.group({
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
      rollNumber: ['', [Validators.required, Validators.maxLength(50)]],
      phoneNumber: ['', [Validators.required, Validators.pattern(this.phonePattern)]],
      adhaar: ['', [Validators.required, Validators.pattern(this.aadhaarPattern)]],
    });
  }

  toggleForm(): void {
    this.isFormVisible = !this.isFormVisible;
    this.isEditMode = false;
    this.currentStudentId = null;
    this.errorMessage = '';
    this.studentForm.reset();
    // Require Aadhaar for new registrations
    this.studentForm.get('adhaar')?.setValidators([
      Validators.required,
      Validators.pattern(this.aadhaarPattern),
    ]);
    this.studentForm.get('adhaar')?.updateValueAndValidity();
  }

  editStudent(student: IStudent): void {
    this.isFormVisible = true;
    this.isEditMode = true;
    this.currentStudentId = student.Id ?? null;
    this.errorMessage = '';

    const parts = (student.name || '').trim().split(/\s+/);
    this.studentForm.patchValue({
      Id: student.Id,
      firstName: student.firstName || parts[0] || '',
      middleName: student.middleName || '',
      lastName: student.lastName || parts.slice(1).join(' ') || '',
      rollNumber: student.rollNumber || '',
      phoneNumber: student.phoneNumber || '',
      adhaar: '',
    });

    // Aadhaar is optional on edit — leave blank to keep existing encrypted Aadhaar
    this.studentForm.get('adhaar')?.setValidators([
      Validators.pattern(this.aadhaarPattern),
    ]);
    this.studentForm.get('adhaar')?.updateValueAndValidity();
  }

  toggleStatus(student: IStudent): void {
    if (!student.Id) return;
    const nextStatus = student.accountStatus === 'inactive' ? 'active' : 'inactive';
    this.studentService.updateStatus(student.Id, nextStatus).subscribe({
      next: () => this.loadStudents(),
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Failed to update account status.';
      },
    });
  }

  resetStudentPassword(student: IStudent): void {
    if (!student.Id) return;
    this.errorMessage = '';
    this.studentService.resetPassword(student.Id).subscribe({
      next: (resp) => {
        this.credentialsBanner = {
          title: 'Student Password Reset',
          name: student.name,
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
      ['firstName', 'middleName', 'lastName', 'rollNumber', 'phoneNumber', 'adhaar'],
      'student-registration-template.csv'
    );
  }

  downloadBulkCredentials(): void {
    const credentials = this.bulkResults
      .filter((row) => row.status === 'created' && row.credential)
      .map((row) => row.credential!);
    if (credentials.length) downloadCredentials(credentials, 'student-login-credentials.csv');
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
        'rollNumber',
        'phoneNumber',
        'adhaar',
      ]);
      if (!rows.length) throw new Error('The file has no student records.');
      const newResults: BulkRowResult<Partial<IStudent>>[] = rows.map(({ values: row, rowNumber }) => {
        const firstName = readRegistrationField(row, 'firstName', 'first name');
        const middleName = readRegistrationField(row, 'middleName', 'middle name');
        const lastName = readRegistrationField(row, 'lastName', 'last name');
        const rollNumber = readRegistrationField(row, 'rollNumber', 'roll no', 'roll number');
        const phoneNumber = readRegistrationField(row, 'phoneNumber', 'phone', 'phone no', 'mobile number');
        const adhaar = readRegistrationField(row, 'adhaar', 'aadhaar', 'aadhaar number', 'aadhar', 'aadhar number');
        const missing = [
          !firstName && 'first name',
          !lastName && 'last name',
          !rollNumber && 'roll number',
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
            rollNumber,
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
          return this.studentService.add(row.payload).pipe(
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
          this.loadStudents();
        })
      )
      .subscribe();
  }

  deleteStudent(studentId: number): void {
    this.studentService.delete(studentId).subscribe({
      next: () => this.loadStudents(),
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Failed to delete student.';
      },
    });
  }

  onProgresss(studentId: number) {
    this.router.navigate([
      '/progress/school',
      this.schoolId,
      'standard',
      this.standardId,
      'student',
      studentId,
    ]);
  }

  onSubmit(): void {
    if (this.studentForm.invalid || this.isSubmitting) return;

    this.isSubmitting = true;
    this.errorMessage = '';
    const raw = this.studentForm.value;
    const payload: Partial<IStudent> = {
      Id: raw.Id || undefined,
      firstName: raw.firstName?.trim(),
      middleName: raw.middleName?.trim() || null,
      lastName: raw.lastName?.trim(),
      rollNumber: raw.rollNumber?.trim(),
      phoneNumber: raw.phoneNumber?.trim(),
      school: this.schoolId,
      standard: this.standardId,
    };

    if (raw.adhaar && String(raw.adhaar).trim()) {
      payload.adhaar = String(raw.adhaar).trim();
    }

    const req$ = this.isEditMode
      ? this.studentService.edit(payload)
      : this.studentService.add(payload);

    req$.subscribe({
      next: (resp) => {
        this.isSubmitting = false;
        if (!this.isEditMode && resp?.generatedCredentials) {
          this.credentialsBanner = {
            title: 'Student Account Created — Save These Credentials',
            name: resp.generatedCredentials.name,
            uniqueLoginId: resp.generatedCredentials.uniqueLoginId,
            initialPassword: resp.generatedCredentials.initialPassword,
          };
        }
        this.loadStudents();
        this.toggleForm();
      },
      error: (err) => {
        this.isSubmitting = false;
        this.errorMessage =
          err?.error?.message || 'Failed to save student record.';
      },
    });
  }

  getErrorMessages(controlName: string): string[] {
    const control = this.studentForm.get(controlName);
    if (control?.touched && control?.invalid) {
      const errors: { [key: string]: string } = {
        required: 'This field is required.',
        minlength: 'Too short.',
        maxlength: 'Too long.',
        pattern: 'Invalid format.',
      };
      return Object.keys(control.errors || {}).map((key) => errors[key]);
    }
    return [];
  }
}

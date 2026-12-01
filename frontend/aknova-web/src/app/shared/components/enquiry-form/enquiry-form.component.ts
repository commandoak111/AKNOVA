import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideAngularModule, Send, CheckCircle2, AlertTriangle } from 'lucide-angular';
import { EnquiryService } from '../../../core/services/enquiry.service';
import { ToastService } from '../../../core/services/toast.service';
import { EnquiryType } from '../../../core/models/enquiry.model';

@Component({
  selector: 'app-enquiry-form',
  standalone: true,
  imports: [ReactiveFormsModule, LucideAngularModule],
  template: `
    @if (submitted()) {
      <div class="enquiry-success">
        <div class="success-icon">
          <lucide-icon [img]="CheckCircle2" [size]="28" />
        </div>
        <h4>Enquiry Received</h4>
        <p>Thank you, {{ submittedName() }}. Our AKNOVA team will reach out shortly via phone or email.</p>
        <button type="button" class="btn btn-outline btn-sm" (click)="resetForm()">
          Submit Another Enquiry
        </button>
      </div>
    } @else {
      <form [formGroup]="form" (ngSubmit)="onSubmit()" novalidate>
        <div class="grid-2">
          <div class="form-group">
            <label for="enq-name">Full Name *</label>
            <input
              id="enq-name"
              type="text"
              class="form-control"
              [class.is-invalid]="isInvalid('name')"
              formControlName="name"
              placeholder="e.g. Karthik Sharma" />
            @if (isInvalid('name')) {
              <span class="field-error">Please enter your full name.</span>
            }
          </div>

          <div class="form-group">
            <label for="enq-phone">Phone / WhatsApp *</label>
            <input
              id="enq-phone"
              type="tel"
              class="form-control"
              [class.is-invalid]="isInvalid('phone')"
              formControlName="phone"
              placeholder="+91 98765 43210" />
            @if (isInvalid('phone')) {
              <span class="field-error">Please enter a valid 10+ digit phone number.</span>
            }
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label for="enq-email">Work Email *</label>
            <input
              id="enq-email"
              type="email"
              class="form-control"
              [class.is-invalid]="isInvalid('email')"
              formControlName="email"
              placeholder="you@business.in" />
            @if (isInvalid('email')) {
              <span class="field-error">Please enter a valid email address.</span>
            }
          </div>

          <div class="form-group">
            <label for="enq-company">Business / Shop Name</label>
            <input
              id="enq-company"
              type="text"
              class="form-control"
              formControlName="companyName"
              placeholder="e.g. Sri Lakshmi Mart" />
          </div>
        </div>

        @if (packageOptions.length > 0) {
          <div class="form-group">
            <label for="enq-package">{{ packageLabel }}</label>
            <select id="enq-package" class="form-control" formControlName="selectedPackage">
              <option value="">Select an option (optional)</option>
              @for (opt of packageOptions; track opt) {
                <option [value]="opt">{{ opt }}</option>
              }
            </select>
          </div>
        }

        <div class="form-group">
          <label for="enq-message">Project / Requirement Details *</label>
          <textarea
            id="enq-message"
            rows="4"
            class="form-control"
            [class.is-invalid]="isInvalid('message')"
            formControlName="message"
            [placeholder]="messagePlaceholder"></textarea>
          @if (isInvalid('message')) {
            <span class="field-error">Please share a brief description (at least 10 characters).</span>
          }
        </div>

        @if (errorMessage()) {
          <div class="api-error">
            <lucide-icon [img]="AlertTriangle" [size]="16" />
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <button type="submit" class="btn btn-primary btn-lg submit-btn" [disabled]="submitting()">
          <lucide-icon [img]="Send" [size]="17" />
          <span>{{ submitting() ? 'Submitting...' : submitLabel }}</span>
        </button>
      </form>
    }
  `,
  styles: [`
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.9rem;

      @media (max-width: 640px) {
        grid-template-columns: 1fr;
      }
    }

    .submit-btn {
      width: 100%;
      margin-top: 0.25rem;
    }

    .api-error {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem 0.9rem;
      border-radius: 10px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #b91c1c;
      font-size: 0.85rem;
      margin-bottom: 1rem;
    }

    .enquiry-success {
      text-align: center;
      padding: 2rem 1rem;

      .success-icon {
        width: 52px;
        height: 52px;
        margin: 0 auto 1rem;
        border-radius: 999px;
        background: #ecfdf5;
        color: #059669;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      h4 {
        margin: 0 0 0.5rem;
        font-size: 1.2rem;
        color: #0f172a;
      }

      p {
        margin: 0 0 1.25rem;
        color: #475569;
        font-size: 0.95rem;
      }
    }
  `]
})
export class EnquiryFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);
  private readonly enquiryService = inject(EnquiryService);
  private readonly toastService = inject(ToastService);

  @Input() enquiryType: EnquiryType = 'ContactSupport';
  @Input() selectedPackage = '';
  @Input() packageLabel = 'Interested Package / Plan';
  @Input() packageOptions: string[] = [];
  @Input() submitLabel = 'Submit Enquiry';
  @Input() messagePlaceholder = 'Tell us about your business goals, timeline, or questions...';
  @Output() completed = new EventEmitter<void>();

  readonly Send = Send;
  readonly CheckCircle2 = CheckCircle2;
  readonly AlertTriangle = AlertTriangle;

  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly submittedName = signal('');
  readonly errorMessage = signal('');

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.pattern(/^[+\d\s()-]{8,20}$/)]],
    email: ['', [Validators.required, Validators.email]],
    companyName: [''],
    selectedPackage: [''],
    message: ['', [Validators.required, Validators.minLength(10)]]
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['selectedPackage'] && this.selectedPackage) {
      this.form.patchValue({ selectedPackage: this.selectedPackage });
    }
  }

  isInvalid(controlName: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.dirty || control.touched);
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set('');
    const value = this.form.getRawValue();

    this.enquiryService
      .submit({
        enquiryType: this.enquiryType,
        name: value.name.trim(),
        phone: value.phone.trim(),
        email: value.email.trim(),
        companyName: value.companyName.trim() || undefined,
        selectedPackage: value.selectedPackage || undefined,
        message: value.message.trim()
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.submittedName.set(value.name.trim());
          this.submitted.set(true);
          this.toastService.success('Enquiry submitted', 'We have received your request.');
          this.completed.emit();
        },
        error: () => {
          this.submitting.set(false);
          this.errorMessage.set(
            'Unable to reach the AKNOVA API right now. Ensure the backend server is running or contact us directly via WhatsApp.'
          );
          this.toastService.error('Submission failed', 'Could not reach the backend API.');
        }
      });
  }

  resetForm(): void {
    this.submitted.set(false);
    this.errorMessage.set('');
    this.form.reset({
      name: '',
      phone: '',
      email: '',
      companyName: '',
      selectedPackage: this.selectedPackage || '',
      message: ''
    });
  }
}


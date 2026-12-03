import { HttpErrorResponse } from '@angular/common/http';
import { extractApiError } from './api-error';

describe('extractApiError', () => {
  it('extracts ValidationProblemDetails errors dictionary messages', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'One or more validation errors occurred.',
        errors: {
          LoyaltyPointValue: ['Value must be between 0 and 1000.'],
          InvoicePrefix: ['Invoice prefix is required.']
        }
      }
    });

    expect(extractApiError(err, 'Fallback')).toBe(
      'Value must be between 0 and 1000. Invoice prefix is required.'
    );
  });

  it('prefers ProblemDetails detail when present', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        title: 'Bad Request',
        detail: 'GSTIN is required when GST registration is enabled.'
      }
    });

    expect(extractApiError(err, 'Fallback')).toBe(
      'GSTIN is required when GST registration is enabled.'
    );
  });

  it('handles offline, forbidden, server error, and fallback strings', () => {
    expect(extractApiError(new HttpErrorResponse({ status: 0 }))).toContain('Cannot reach the server');
    expect(extractApiError(new HttpErrorResponse({ status: 403 }))).toContain('permission');
    expect(extractApiError(new HttpErrorResponse({ status: 500 }))).toContain('Server error');
    expect(extractApiError({}, 'Custom fallback')).toBe('Custom fallback');
  });
});

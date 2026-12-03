import { HttpErrorResponse } from '@angular/common/http';

/**
 * Extracts a user-friendly message from ASP.NET Core ProblemDetails,
 * ValidationProblemDetails (errors dictionary), or generic HttpErrorResponse objects.
 */
export function extractApiError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!(err instanceof HttpErrorResponse)) {
    const anyErr = err as { error?: { detail?: string; title?: string; errors?: Record<string, string[]> }; message?: string } | null;
    if (anyErr?.error?.detail) return anyErr.error.detail;
    const validation = formatValidationErrors(anyErr?.error?.errors);
    if (validation) return validation;
    return anyErr?.error?.title || anyErr?.message || fallback;
  }

  if (err.status === 0) {
    return 'Cannot reach the server. Please check your connection and try again.';
  }

  const body = err.error;
  if (typeof body === 'string' && body.trim().length > 0 && !body.trim().startsWith('<')) {
    return body.trim();
  }

  if (body && typeof body === 'object') {
    const validation = formatValidationErrors(body.errors);
    if (validation) return validation;
    if (typeof body.detail === 'string' && body.detail.trim()) return body.detail.trim();
    if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
    if (typeof body.title === 'string' && body.title.trim() && body.title !== 'Bad Request') {
      return body.title.trim();
    }
  }

  if (err.status === 401) return 'Session expired. Please sign in again.';
  if (err.status === 403) return 'You do not have permission to perform this action.';
  if (err.status >= 500) return 'Server error occurred while saving. Please try again.';

  return fallback;
}

function formatValidationErrors(errors?: Record<string, unknown>): string | null {
  if (!errors || typeof errors !== 'object') return null;
  const messages: string[] = [];
  for (const [, value] of Object.entries(errors)) {
    if (Array.isArray(value)) {
      for (const msg of value) {
        if (typeof msg === 'string' && msg.trim()) {
          messages.push(msg.trim());
        }
      }
    } else if (typeof value === 'string' && value.trim()) {
      messages.push(value.trim());
    }
  }
  return messages.length > 0 ? messages.join(' ') : null;
}

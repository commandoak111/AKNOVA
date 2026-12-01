import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CreateEnquiryRequest, EnquiryResponse } from '../models/enquiry.model';

@Injectable({ providedIn: 'root' })
export class EnquiryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/enquiries`;

  submit(payload: CreateEnquiryRequest): Observable<EnquiryResponse> {
    return this.http.post<EnquiryResponse>(this.baseUrl, payload);
  }
}


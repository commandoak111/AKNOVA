import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AdminBusiness,
  AdminBusinessDetail,
  AdminClientUser,
  AdminEnquiry,
  AdminFeatureModule,
  AdminSubscription,
  PlatformSettings,
  PlatformStats,
  SubscriptionPlan,
  WebsitePackageConfig
} from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  getStats(): Observable<PlatformStats> {
    return this.http.get<PlatformStats>(`${this.api}/admin/stats`);
  }

  getBusinesses(): Observable<AdminBusiness[]> {
    return this.http.get<AdminBusiness[]>(`${this.api}/admin/businesses`);
  }

  getBusinessDetail(id: string): Observable<AdminBusinessDetail> {
    return this.http.get<AdminBusinessDetail>(`${this.api}/admin/businesses/${id}`);
  }

  updateBusinessStatus(id: string, isActive: boolean): Observable<AdminBusiness> {
    return this.http.patch<AdminBusiness>(`${this.api}/admin/businesses/${id}/status`, { isActive });
  }

  updateBusinessControls(id: string, payload: Record<string, unknown>): Observable<AdminBusinessDetail> {
    return this.http.put<AdminBusinessDetail>(`${this.api}/admin/businesses/${id}/controls`, payload);
  }

  updateBusinessSubscription(id: string, payload: Record<string, unknown>): Observable<AdminBusinessDetail> {
    return this.http.put<AdminBusinessDetail>(`${this.api}/admin/businesses/${id}/subscription`, payload);
  }

  updateBusinessSettings(id: string, payload: Record<string, unknown>): Observable<AdminBusinessDetail> {
    return this.http.put<AdminBusinessDetail>(`${this.api}/admin/businesses/${id}/settings`, payload);
  }

  updateClientUserStatus(businessId: string, userId: string, isActive: boolean): Observable<AdminClientUser> {
    return this.http.patch<AdminClientUser>(`${this.api}/admin/businesses/${businessId}/users/${userId}/status`, { isActive });
  }

  resetClientUserPassword(businessId: string, userId: string, newPassword: string): Observable<AdminClientUser> {
    return this.http.post<AdminClientUser>(`${this.api}/admin/businesses/${businessId}/users/${userId}/reset-password`, { newPassword });
  }

  updateClientUserAccess(businessId: string, userId: string, payload: Record<string, unknown>): Observable<AdminClientUser> {
    return this.http.patch<AdminClientUser>(`${this.api}/admin/businesses/${businessId}/users/${userId}/access`, payload);
  }

  getSubscriptions(): Observable<AdminSubscription[]> {
    return this.http.get<AdminSubscription[]>(`${this.api}/admin/subscriptions`);
  }

  getPlans(): Observable<SubscriptionPlan[]> {
    return this.http.get<SubscriptionPlan[]>(`${this.api}/admin/plans`);
  }

  getFeatureModules(): Observable<AdminFeatureModule[]> {
    return this.http.get<AdminFeatureModule[]>(`${this.api}/admin/feature-modules`);
  }

  createPlan(payload: Record<string, unknown>): Observable<SubscriptionPlan> {
    return this.http.post<SubscriptionPlan>(`${this.api}/admin/plans`, payload);
  }

  updatePlan(id: string, payload: Record<string, unknown>): Observable<SubscriptionPlan> {
    return this.http.put<SubscriptionPlan>(`${this.api}/admin/plans/${id}`, payload);
  }

  getEnquiries(): Observable<AdminEnquiry[]> {
    return this.http.get<AdminEnquiry[]>(`${this.api}/enquiries`);
  }

  updateEnquiryStatus(id: string, status: string, adminNotes?: string): Observable<AdminEnquiry> {
    return this.http.patch<AdminEnquiry>(`${this.api}/enquiries/${id}`, { status, adminNotes });
  }

  getPlatformConfig(): Observable<PlatformSettings> {
    return this.http.get<PlatformSettings>(`${this.api}/admin/config`);
  }

  updatePlatformConfig(payload: PlatformSettings): Observable<PlatformSettings> {
    return this.http.put<PlatformSettings>(`${this.api}/admin/config`, payload);
  }

  getWebsitePackages(): Observable<WebsitePackageConfig[]> {
    return this.http.get<WebsitePackageConfig[]>(`${this.api}/admin/website-packages`);
  }

  createWebsitePackage(payload: Record<string, unknown>): Observable<WebsitePackageConfig> {
    return this.http.post<WebsitePackageConfig>(`${this.api}/admin/website-packages`, payload);
  }

  updateWebsitePackage(id: string, payload: Record<string, unknown>): Observable<WebsitePackageConfig> {
    return this.http.put<WebsitePackageConfig>(`${this.api}/admin/website-packages/${id}`, payload);
  }

  deleteWebsitePackage(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/admin/website-packages/${id}`);
  }
}


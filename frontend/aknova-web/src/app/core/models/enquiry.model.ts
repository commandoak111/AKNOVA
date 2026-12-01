export type EnquiryType = 'WebsiteProject' | 'BillingDemo' | 'ContactSupport';

export interface CreateEnquiryRequest {
  enquiryType: EnquiryType;
  name: string;
  email: string;
  phone: string;
  companyName?: string;
  selectedPackage?: string;
  message: string;
}

export interface EnquiryResponse {
  id: string;
  enquiryType: EnquiryType;
  name: string;
  status: string;
  createdAt: string;
}


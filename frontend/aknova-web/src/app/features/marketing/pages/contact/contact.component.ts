import { Component, computed, inject } from '@angular/core';
import { LucideAngularModule, Mail, Phone, MapPin, MessageCircle } from 'lucide-angular';
import { EnquiryFormComponent } from '../../../../shared/components/enquiry-form/enquiry-form.component';
import { SiteConfigService } from '../../../../core/services/site-config.service';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [LucideAngularModule, EnquiryFormComponent],
  template: `
    <section class="page-hero section-subtle">
      <div class="container hero-box">
        <span class="badge badge-purple">Contact {{ brand().brandName }}</span>
        <h1>Let's Build Your Website or Set Up Your Billing Software</h1>
        <p>Reach out for website development quotes, billing software demos, or technical support.</p>
      </div>
    </section>

    <section class="section">
      <div class="container contact-grid">
        <div class="contact-info">
          <div class="card info-card">
            <h2>Direct Channels</h2>
            <p>Speak directly with our team during business hours ({{ brand().businessHours }}).</p>

            <div class="channel-list">
              <div class="channel-item">
                <div class="channel-icon"><lucide-icon [img]="Mail" [size]="18" /></div>
                <div>
                  <small>Email</small>
                  <a [href]="'mailto:' + brand().email">{{ brand().email }}</a>
                </div>
              </div>

              <div class="channel-item">
                <div class="channel-icon"><lucide-icon [img]="Phone" [size]="18" /></div>
                <div>
                  <small>Phone</small>
                  <span>{{ brand().phone }}</span>
                </div>
              </div>

              <div class="channel-item">
                <div class="channel-icon"><lucide-icon [img]="MapPin" [size]="18" /></div>
                <div>
                  <small>Location</small>
                  <span>{{ brand().location }}</span>
                </div>
              </div>
            </div>

            <a [href]="whatsappUrl" target="_blank" rel="noopener noreferrer" class="btn btn-accent whatsapp-btn">
              <lucide-icon [img]="MessageCircle" [size]="18" />
              <span>Chat on WhatsApp</span>
            </a>
          </div>
        </div>

        <div class="card form-card">
          <h2>Send an Enquiry</h2>
          <app-enquiry-form
            enquiryType="ContactSupport"
            packageLabel="Service of Interest"
            [packageOptions]="allOptions()"
            submitLabel="Send Message"
            messagePlaceholder="Tell us how we can help your business..." />
        </div>
      </div>
    </section>
  `,
  styles: [`
    .page-hero {
      padding-block: 3.75rem; text-align: center;
      .hero-box { max-width: 720px; }
      h1 { margin: 0.75rem 0 0.85rem; font-size: clamp(1.85rem, 3vw, 2.55rem); color: #0f172a; }
      p { margin: 0; color: #475569; }
    }
    .contact-grid { display: grid; grid-template-columns: 0.85fr 1.15fr; gap: 2rem; align-items: start; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .info-card { h2 { margin: 0 0 0.45rem; font-size: 1.25rem; color: #0f172a; } p { margin: 0 0 1.5rem; color: #475569; font-size: 0.92rem; } }
    .channel-list { display: flex; flex-direction: column; gap: 1.1rem; margin-bottom: 1.75rem; }
    .channel-item {
      display: flex; align-items: center; gap: 0.85rem;
      .channel-icon { width: 40px; height: 40px; border-radius: 10px; background: #f5f3ff; color: #6d28d9; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
      small { display: block; font-size: 0.76rem; color: #64748b; }
      a, span { font-weight: 600; color: #0f172a; font-size: 0.95rem; }
    }
    .whatsapp-btn { width: 100%; }
    .form-card h2 { margin: 0 0 1.25rem; font-size: 1.25rem; color: #0f172a; }
  `]
})
export class ContactComponent {
  private readonly siteConfig = inject(SiteConfigService);
  readonly brand = this.siteConfig.brand;
  readonly Mail = Mail;
  readonly Phone = Phone;
  readonly MapPin = MapPin;
  readonly MessageCircle = MessageCircle;

  readonly allOptions = computed(() => [
    ...this.siteConfig.websitePackages().map((p) => `Website: ${p.name} (₹${p.price.toLocaleString('en-IN')})`),
    ...this.siteConfig.billingPlans().map((p) => `Billing: ${p.name} (₹${p.monthlyPrice}/mo)`),
    'Custom Software / General Support'
  ]);

  get whatsappUrl(): string {
    return `${this.siteConfig.whatsappBaseUrl()}?text=${encodeURIComponent(
      `Hello ${this.brand().brandName}, I would like to discuss a website or billing software requirement.`
    )}`;
  }
}

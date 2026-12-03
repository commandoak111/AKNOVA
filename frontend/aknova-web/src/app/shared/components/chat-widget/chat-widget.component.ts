import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  LucideAngularModule,
  MessageSquare,
  X,
  Send,
  MessageCircle,
  Sparkles,
  CheckCircle2,
  PhoneCall
} from 'lucide-angular';
import { EnquiryService } from '../../../core/services/enquiry.service';
import { SiteConfigService } from '../../../core/services/site-config.service';
import { ToastService } from '../../../core/services/toast.service';

interface ChatMsg {
  sender: 'bot' | 'user';
  text: string;
  time: string;
}

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  template: `
    <div class="chat-launcher-wrap no-print">
      @if (!isOpen()) {
        <button
          type="button"
          class="chat-launcher"
          (click)="toggleOpen()"
          aria-label="Open AKNOVA live chat assistant">
          <span class="pulse-dot"></span>
          <lucide-icon [img]="MessageSquare" [size]="19" />
          <span>Chat with {{ brand().brandName }}</span>
        </button>
      }
    </div>

    @if (isOpen()) {
      <aside class="chat-panel no-print" aria-label="AKNOVA Interactive Assistant">
        <div class="chat-head">
          <div class="chat-head-info">
            <div class="avatar">
              <lucide-icon [img]="Sparkles" [size]="16" />
            </div>
            <div>
              <strong>{{ brand().brandName }} Concierge</strong>
              <small><span class="online-dot"></span> Replies &amp; captures enquiries</small>
            </div>
          </div>
          <button type="button" class="close-btn" (click)="toggleOpen()" aria-label="Close chat">
            <lucide-icon [img]="X" [size]="17" />
          </button>
        </div>

        @if (view() === 'chat') {
          <div class="chat-messages">
            @for (m of messages(); track $index) {
              <div class="msg" [class.user]="m.sender === 'user'" [class.bot]="m.sender === 'bot'">
                <div class="bubble">{{ m.text }}</div>
                <small>{{ m.time }}</small>
              </div>
            }
          </div>

          <div class="quick-chips">
            <button type="button" (click)="askPreset('Website packages & pricing')">Website Pricing</button>
            <button type="button" (click)="askPreset('Billing software demo')">Billing Demo</button>
            <button type="button" (click)="askPreset('Delivery timeline')">Delivery Time</button>
            <button type="button" class="accent-chip" (click)="openCallbackForm()">
              <lucide-icon [img]="PhoneCall" [size]="12" />
              <span>Request Callback</span>
            </button>
          </div>

          <form class="chat-input-bar" (ngSubmit)="sendText()">
            <input
              type="text"
              placeholder="Ask about websites or billing..."
              [ngModel]="draft()"
              (ngModelChange)="draft.set($event)"
              name="chatDraft" />
            <button type="submit" class="send-btn" [disabled]="!draft().trim()" aria-label="Send message">
              <lucide-icon [img]="Send" [size]="16" />
            </button>
          </form>

          <div class="chat-foot">
            <a [href]="whatsappUrl" target="_blank" rel="noopener noreferrer">
              <lucide-icon [img]="MessageCircle" [size]="14" />
              <span>Continue on WhatsApp</span>
            </a>
            <button type="button" (click)="openCallbackForm()">Leave Contact Details &rarr;</button>
          </div>
        } @else {
          <div class="callback-body">
            @if (callbackSent()) {
              <div class="cb-success">
                <lucide-icon [img]="CheckCircle2" [size]="30" />
                <h4>Callback Request Sent!</h4>
                <p>Our team has received your details and will contact you shortly.</p>
                <button type="button" class="btn btn-outline btn-sm" (click)="backToChat()">Back to Chat</button>
              </div>
            } @else {
              <div class="cb-header">
                <strong>Request a Quick Callback</strong>
                <button type="button" class="back-link" (click)="view.set('chat')">&larr; Back</button>
              </div>
              <form (ngSubmit)="submitCallback()" class="cb-form">
                <div class="cb-field">
                  <label class="cb-lbl">Your Name *</label>
                  <input type="text" class="form-control" placeholder="e.g. Ramesh Nair" [ngModel]="cbName()" (ngModelChange)="cbName.set($event)" name="cbName" />
                </div>
                <div class="cb-field">
                  <label class="cb-lbl">Phone / WhatsApp *</label>
                  <input type="tel" class="form-control" placeholder="+91 98765 43210" [ngModel]="cbPhone()" (ngModelChange)="cbPhone.set($event)" name="cbPhone" />
                </div>
                <div class="cb-field">
                  <label class="cb-lbl">Email Address *</label>
                  <input type="email" class="form-control" placeholder="you@shop.in" [ngModel]="cbEmail()" (ngModelChange)="cbEmail.set($event)" name="cbEmail" />
                </div>
                <div class="cb-field">
                  <label class="cb-lbl">Topic / Package</label>
                  <select class="form-control" [ngModel]="cbTopic()" (ngModelChange)="cbTopic.set($event)" name="cbTopic">
                    @for (pkg of siteConfig.websitePackages(); track pkg.code) {
                      <option [value]="'Website: ' + pkg.name + ' (₹' + pkg.price + ')'">
                        {{ pkg.name }} ({{ pkg.pricePrefix ? pkg.pricePrefix + ' ' : '' }}₹{{ pkg.price }})
                      </option>
                    }
                    <option value="Billing Software Demo">Billing Software Demo</option>
                  </select>
                </div>
                <div class="cb-field">
                  <label class="cb-lbl">Short Note *</label>
                  <textarea rows="2" class="form-control" placeholder="Tell us your requirement..." [ngModel]="cbMessage()" (ngModelChange)="cbMessage.set($event)" name="cbMessage"></textarea>
                </div>
                @if (cbError()) {
                  <small class="cb-err">{{ cbError() }}</small>
                }
                <button type="submit" class="btn btn-accent btn-sm cb-submit" [disabled]="sendingCb()">
                  {{ sendingCb() ? 'Sending...' : 'Send Request' }}
                </button>
              </form>
            }
          </div>
        }
      </aside>
    }
  `,
  styles: [`
    .chat-launcher-wrap {
      position: fixed;
      right: 1.35rem;
      bottom: 1.35rem;
      z-index: 1400;
    }

    .chat-launcher {
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.78rem 1.2rem;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #0f172a;
      color: #ffffff;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.25);
      transition: transform 0.15s ease, background-color 0.15s ease;

      &:hover {
        background: #1e3a8a;
        transform: translateY(-2px);
      }

      .pulse-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #10b981;
        box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.25);
      }
    }

    .chat-panel {
      position: fixed;
      right: 1.35rem;
      bottom: 1.35rem;
      width: 370px;
      max-width: calc(100 * var(--app-vw) - 2rem);
      height: 500px;
      max-height: calc(100 * var(--app-vh) - 3rem);
      z-index: 1450;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 18px;
      box-shadow: 0 22px 50px rgba(15, 23, 42, 0.24);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .chat-head {
      background: #0f172a;
      color: #ffffff;
      padding: 0.9rem 1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;

      &-info {
        display: flex;
        align-items: center;
        gap: 0.65rem;
      }

      .avatar {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        background: #6d28d9;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      strong { display: block; font-size: 0.92rem; line-height: 1.1; }
      small { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.74rem; color: #cbd5e1; }
      .online-dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; display: inline-block; }

      .close-btn {
        background: rgba(255, 255, 255, 0.1);
        border: none;
        border-radius: 8px;
        padding: 0.3rem;
        color: #ffffff;
        cursor: pointer;
      }
    }

    .chat-messages {
      flex: 1;
      overflow-y: auto;
      padding: 0.9rem;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }

    .msg {
      display: flex;
      flex-direction: column;
      max-width: 85%;

      .bubble {
        padding: 0.6rem 0.85rem;
        border-radius: 12px;
        font-size: 0.84rem;
        line-height: 1.45;
        white-space: pre-line;
      }

      small { font-size: 0.68rem; color: #94a3b8; margin-top: 0.2rem; }

      &.bot {
        align-self: flex-start;
        .bubble { background: #ffffff; border: 1px solid #e2e8f0; color: #0f172a; border-bottom-left-radius: 4px; }
      }

      &.user {
        align-self: flex-end;
        align-items: flex-end;
        .bubble { background: #1e3a8a; color: #ffffff; border-bottom-right-radius: 4px; }
      }
    }

    .quick-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      padding: 0.55rem 0.75rem;
      border-top: 1px solid #e2e8f0;
      background: #ffffff;

      button {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        padding: 0.28rem 0.6rem;
        border-radius: 999px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        font-size: 0.74rem;
        font-weight: 600;
        color: #1e293b;
        cursor: pointer;

        &:hover { border-color: #6d28d9; color: #6d28d9; }
        &.accent-chip { background: #f5f3ff; border-color: #ddd6fe; color: #5b21b6; }
      }
    }

    .chat-input-bar {
      display: flex;
      gap: 0.4rem;
      padding: 0.55rem 0.75rem;
      border-top: 1px solid #e2e8f0;

      input {
        flex: 1;
        border: 1px solid #cbd5e1;
        border-radius: 9px;
        padding: 0.45rem 0.75rem;
        font-size: 0.85rem;
        outline: none;

        &:focus { border-color: #6d28d9; }
      }

      .send-btn {
        background: #6d28d9;
        color: #ffffff;
        border: none;
        border-radius: 9px;
        padding: 0.45rem 0.7rem;
        cursor: pointer;
        &:disabled { opacity: 0.45; cursor: not-allowed; }
      }
    }

    .chat-foot {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.45rem 0.85rem;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      font-size: 0.75rem;

      a {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        color: #059669;
        font-weight: 600;
      }

      button {
        background: transparent;
        border: none;
        color: #1e3a8a;
        font-weight: 600;
        font-size: 0.75rem;
        cursor: pointer;
      }
    }

    .callback-body {
      flex: 1;
      padding: 1rem;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }

    .cb-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.85rem;
      strong { color: #0f172a; }
      .back-link { background: transparent; border: none; color: #6d28d9; font-weight: 600; cursor: pointer; font-size: 0.82rem; }
    }

    .cb-form {
      display: flex;
      flex-direction: column;
      gap: 0.55rem;

      .cb-field { display: flex; flex-direction: column; gap: 0.18rem; }
      .cb-lbl { font-size: 0.72rem; font-weight: 700; color: #334155; margin: 0; }
      .form-control { padding: 0.48rem 0.68rem; font-size: 0.84rem; }
      .cb-err { color: #dc2626; font-size: 0.78rem; }
      .cb-submit { width: 100%; margin-top: 0.25rem; }
    }

    .cb-success {
      margin: auto;
      text-align: center;
      color: #059669;
      h4 { margin: 0.65rem 0 0.35rem; color: #0f172a; }
      p { margin: 0 0 1rem; color: #475569; font-size: 0.86rem; }
    }
  `]
})
export class ChatWidgetComponent {
  private readonly enquiryService = inject(EnquiryService);
  readonly siteConfig = inject(SiteConfigService);
  private readonly toast = inject(ToastService);

  readonly brand = this.siteConfig.brand;
  readonly isOpen = signal(false);
  readonly view = signal<'chat' | 'callback'>('chat');
  readonly draft = signal('');

  readonly cbName = signal('');
  readonly cbPhone = signal('');
  readonly cbEmail = signal('');
  readonly cbTopic = signal('Billing Software Demo');
  readonly cbMessage = signal('');
  readonly cbError = signal('');
  readonly sendingCb = signal(false);
  readonly callbackSent = signal(false);

  readonly messages = signal<ChatMsg[]>([
    {
      sender: 'bot',
      text: `Hi! Welcome to ${this.siteConfig.brand().brandName}. Looking for a website package or a Cloud Billing demo? Pick a topic below or ask anything.`,
      time: this.nowLabel()
    }
  ]);

  readonly MessageSquare = MessageSquare;
  readonly X = X;
  readonly Send = Send;
  readonly MessageCircle = MessageCircle;
  readonly Sparkles = Sparkles;
  readonly CheckCircle2 = CheckCircle2;
  readonly PhoneCall = PhoneCall;

  get whatsappUrl(): string {
    return `${this.siteConfig.whatsappBaseUrl()}?text=${encodeURIComponent(
      `Hi ${this.brand().brandName}, I'm chatting from your website and would like to connect.`
    )}`;
  }

  toggleOpen(): void {
    this.isOpen.update((v) => !v);
  }

  askPreset(topic: string): void {
    this.pushMessage('user', topic);
    const reply = this.generateReply(topic);
    setTimeout(() => this.pushMessage('bot', reply), 180);
  }

  sendText(): void {
    const text = this.draft().trim();
    if (!text) return;
    this.draft.set('');
    this.pushMessage('user', text);
    const reply = this.generateReply(text);
    setTimeout(() => this.pushMessage('bot', reply), 200);
  }

  openCallbackForm(): void {
    this.callbackSent.set(false);
    this.cbError.set('');
    this.view.set('callback');
  }

  backToChat(): void {
    this.callbackSent.set(false);
    this.view.set('chat');
  }

  submitCallback(): void {
    const name = this.cbName().trim();
    const phone = this.cbPhone().trim();
    const email = this.cbEmail().trim();
    const message = this.cbMessage().trim();

    if (name.length < 2 || phone.length < 8 || !email.includes('@') || message.length < 6) {
      this.cbError.set('Please enter your name, valid phone, email, and a short note.');
      return;
    }

    this.sendingCb.set(true);
    this.cbError.set('');

    const isDemo = this.cbTopic().includes('Billing');
    this.enquiryService
      .submit({
        enquiryType: isDemo ? 'BillingDemo' : 'WebsiteProject',
        name,
        phone,
        email,
        selectedPackage: this.cbTopic(),
        message: message.length < 10 ? `${message} (via website chat)` : message
      })
      .subscribe({
        next: () => {
          this.sendingCb.set(false);
          this.callbackSent.set(true);
          this.cbName.set('');
          this.cbPhone.set('');
          this.cbEmail.set('');
          this.cbMessage.set('');
          this.toast.success('Request received', 'AKNOVA team will contact you shortly.');
        },
        error: () => {
          this.sendingCb.set(false);
          this.cbError.set('API unreachable right now. Please tap "Continue on WhatsApp" below.');
        }
      });
  }

  private pushMessage(sender: 'bot' | 'user', text: string): void {
    this.messages.update((list) => [...list, { sender, text, time: this.nowLabel() }]);
  }

  private generateReply(input: string): string {
    const q = input.toLowerCase();
    if (q.includes('price') || q.includes('pricing') || q.includes('website') || q.includes('basic') || q.includes('professional')) {
      const pkgs = this.siteConfig.websitePackages()
        .map((p) => `• ${p.name}: ${p.pricePrefix ? p.pricePrefix + ' ' : ''}₹${p.price.toLocaleString('en-IN')}`)
        .join('\n');
      return `Website Packages:\n${pkgs}\nTap "Request Callback" to lock in a quote!`;
    }
    if (q.includes('billing') || q.includes('demo') || q.includes('pos') || q.includes('gst')) {
      const plans = this.siteConfig.billingPlans()
        .map((p) => `${p.name} ₹${p.monthlyPrice}/mo`)
        .join(', ');
      return `${this.brand().brandName} Cloud Billing plans: ${plans}. Supports GST & non-GST shops, split Cash/UPI/Card, thermal/PDF bills, and stock alerts. Tap "Request Callback" for a live demo!`;
    }
    if (q.includes('time') || q.includes('delivery') || q.includes('days')) {
      const times = this.siteConfig.websitePackages()
        .map((p) => `• ${p.name}: ${p.deliveryEstimate}`)
        .join('\n');
      return `Typical turnaround:\n${times}\n• Cloud Billing SaaS: Instant self-signup!`;
    }
    return `Thanks for asking! Our team can help directly—tap "Request Callback" to send your enquiry to our dashboard, or click "Continue on WhatsApp" for instant chat.`;
  }

  private nowLabel(): string {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}


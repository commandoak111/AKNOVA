import { Component, EventEmitter, HostListener, Input, NgZone, OnDestroy, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  LucideAngularModule,
  Sparkles,
  Send,
  X,
  Bot,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  CheckCircle2,
  ShieldAlert
} from 'lucide-angular';
import { AuthService } from '../../../core/services/auth.service';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { BranchContextService } from '../../../core/services/branch-context.service';
import { ShopProfileService } from '../../../core/services/shop-profile.service';
import { ToastService } from '../../../core/services/toast.service';
import { AiChatResponse } from '../../../core/models/api.models';
import { downloadBlob } from '../../../core/utils/download-blob';
import { toLocalDateInputValue } from '../../../core/utils/date-input';
import { extractApiError } from '../../../core/utils/api-error';
import { CopilotActionIntent, parseCopilotCommand } from '../../../core/utils/voice-command-parser';

interface CopilotMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  highlights?: { label: string; value: string }[];
  followUps?: string[];
  llmEnhanced?: boolean;
  pendingAction?: CopilotActionIntent;
  actionStatus?: 'pending' | 'running' | 'done' | 'cancelled' | 'error';
}

@Component({
  selector: 'app-ai-copilot-drawer',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  template: `
    @if (open) {
      <div class="copilot-backdrop no-print" (click)="closeDrawer()">
        <aside class="copilot-panel" (click)="$event.stopPropagation()" role="dialog" aria-label="AKNOVA AI Voice & Action Copilot">
          <div class="copilot-head">
            <div class="head-title">
              <span class="ai-badge"><lucide-icon [img]="Sparkles" [size]="16" /></span>
              <div>
                <strong>AI Voice &amp; Action Copilot</strong>
                <small>Speak or type to download reports, update settings, log expenses &amp; ask Q&amp;A</small>
              </div>
            </div>
            <div class="head-btns">
              <button
                type="button"
                class="close-btn"
                [class.active-tts]="speakReplies()"
                [attr.aria-label]="speakReplies() ? 'Mute voice replies' : 'Enable voice replies'"
                [title]="speakReplies() ? 'Voice Replies: ON' : 'Voice Replies: OFF'"
                (click)="toggleSpeakReplies()">
                <lucide-icon [img]="speakReplies() ? Volume2 : VolumeX" [size]="16" />
              </button>
              <button type="button" class="close-btn" (click)="closeDrawer()" aria-label="Close AI Copilot">
                <lucide-icon [img]="X" [size]="17" />
              </button>
            </div>
          </div>

          <div class="quick-prompts">
            @for (q of quickQuestions; track q) {
              <button type="button" class="prompt-chip" [disabled]="asking()" (click)="sendQuestion(q)">
                {{ q }}
              </button>
            }
          </div>

          <div class="messages-body">
            @for (msg of messages(); track msg.id) {
              <div class="msg-row" [class.user]="msg.role === 'user'">
                @if (msg.role === 'assistant') {
                  <span class="bot-avatar"><lucide-icon [img]="Bot" [size]="14" /></span>
                }
                <div class="msg-bubble">
                  <p>{{ msg.text }}</p>

                  @if (msg.pendingAction) {
                    <div class="action-card" [class.done]="msg.actionStatus === 'done'" [class.cancelled]="msg.actionStatus === 'cancelled'">
                      <div class="action-card-head">
                        <lucide-icon [img]="msg.actionStatus === 'done' ? CheckCircle2 : ShieldAlert" [size]="15" />
                        <strong>
                          {{ msg.actionStatus === 'done' ? 'Action Applied' : msg.actionStatus === 'cancelled' ? 'Action Cancelled' : 'Confirm Action' }}
                        </strong>
                      </div>
                      <small class="action-summary">
                        {{ msg.pendingAction.kind === 'update_settings' || msg.pendingAction.kind === 'create_expense' ? msg.pendingAction.summary : '' }}
                      </small>
                      @if (msg.actionStatus === 'pending') {
                        <div class="action-btns">
                          <button type="button" class="btn btn-primary btn-sm" (click)="confirmAction(msg.id)">
                            Confirm &amp; Apply
                          </button>
                          <button type="button" class="btn btn-outline btn-sm" (click)="cancelAction(msg.id)">
                            Cancel
                          </button>
                        </div>
                      } @else if (msg.actionStatus === 'running') {
                        <div class="action-running">
                          <lucide-icon [img]="Loader2" [size]="14" class="spin" />
                          <span>Applying change...</span>
                        </div>
                      }
                    </div>
                  }

                  @if (msg.highlights && msg.highlights.length > 0) {
                    <div class="highlights-grid">
                      @for (h of msg.highlights; track h.label) {
                        <div class="hl-chip">
                          <small>{{ h.label }}</small>
                          <strong>{{ h.value }}</strong>
                        </div>
                      }
                    </div>
                  }
                  @if (msg.followUps && msg.followUps.length > 0 && $last) {
                    <div class="followups">
                      @for (f of msg.followUps; track f) {
                        <button type="button" class="followup-btn" [disabled]="asking()" (click)="sendQuestion(f)">
                          {{ f }}
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            }

            @if (asking()) {
              <div class="msg-row">
                <span class="bot-avatar"><lucide-icon [img]="Bot" [size]="14" /></span>
                <div class="msg-bubble loading-bubble">
                  <lucide-icon [img]="Loader2" [size]="15" class="spin" />
                  <span>Processing request...</span>
                </div>
              </div>
            }
          </div>

          @if (listening()) {
            <div class="voice-banner">
              <span class="pulse-dot"></span>
              <span>Listening... speak your command (e.g. "Download today's sales report")</span>
            </div>
          }

          <form class="copilot-input" (ngSubmit)="submitInput()">
            <button
              type="button"
              class="btn btn-icon mic-btn"
              [class.btn-danger]="listening()"
              [class.btn-outline]="!listening()"
              [attr.aria-label]="listening() ? 'Stop voice listening' : 'Start voice command'"
              [title]="listening() ? 'Stop Listening' : 'Speak Command (en-IN)'"
              (click)="toggleVoice()">
              <lucide-icon [img]="listening() ? MicOff : Mic" [size]="16" />
            </button>
            <input
              type="text"
              class="form-control"
              placeholder="Speak or type (e.g. Download GST report, Set target 2 lakh)..."
              [ngModel]="question()"
              (ngModelChange)="question.set($event)"
              name="copilotQuestion"
              [disabled]="asking()" />
            <button type="submit" class="btn btn-accent btn-icon" [disabled]="asking() || !question().trim()" aria-label="Send command">
              <lucide-icon [img]="Send" [size]="16" />
            </button>
          </form>
        </aside>
      </div>
    }
  `,
  styles: [`
    .copilot-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1900;
      background: rgba(15, 23, 42, 0.45);
      backdrop-filter: blur(2px);
      display: flex;
      justify-content: flex-end;
    }

    .copilot-panel {
      width: min(450px, calc(100 * var(--app-vw)));
      height: calc(100 * var(--app-vh));
      background: #ffffff;
      border-left: 1px solid #cbd5e1;
      box-shadow: -12px 0 36px rgba(15, 23, 42, 0.22);
      display: flex;
      flex-direction: column;
    }

    .copilot-head {
      background: linear-gradient(135deg, #0f172a 0%, #312e81 100%);
      color: #ffffff;
      padding: 0.95rem 1.05rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
    }

    .head-title {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      min-width: 0;
      strong { display: block; font-size: 0.98rem; color: #ffffff; }
      small { display: block; font-size: 0.72rem; color: #c7d2fe; }
    }

    .head-btns { display: inline-flex; gap: 0.35rem; flex-shrink: 0; }

    .ai-badge {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.16);
      color: #e9d5ff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .close-btn {
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 8px;
      padding: 0.32rem;
      color: #ffffff;
      cursor: pointer;
      display: inline-flex;
      &:hover { background: rgba(255, 255, 255, 0.22); }
      &.active-tts { background: #10b981; border-color: #10b981; }
    }

    .quick-prompts {
      padding: 0.6rem 0.9rem;
      border-bottom: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      gap: 0.4rem;
      overflow-x: auto;
      flex-shrink: 0;
    }

    .prompt-chip {
      flex-shrink: 0;
      padding: 0.26rem 0.65rem;
      border-radius: 999px;
      border: 1px solid #ddd6fe;
      background: #f5f3ff;
      color: #5b21b6;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      &:hover:not(:disabled) { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
      &:disabled { opacity: 0.55; cursor: not-allowed; }
    }

    .messages-body {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0.95rem;
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      background: #ffffff;
    }

    .msg-row {
      display: flex;
      align-items: flex-start;
      gap: 0.55rem;
      &.user {
        justify-content: flex-end;
        .msg-bubble {
          background: #1e3a8a;
          color: #ffffff;
          border-color: #1e3a8a;
          border-bottom-right-radius: 4px;
        }
      }
    }

    .bot-avatar {
      width: 26px;
      height: 26px;
      border-radius: 999px;
      background: #ede9fe;
      color: #5b21b6;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
    }

    .msg-bubble {
      max-width: 86%;
      padding: 0.65rem 0.85rem;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      color: #0f172a;
      font-size: 0.85rem;
      line-height: 1.48;
      p { margin: 0; white-space: pre-line; }
    }

    .action-card {
      margin-top: 0.55rem;
      padding: 0.6rem 0.75rem;
      border-radius: 10px;
      border: 1px solid #c7d2fe;
      background: #eef2ff;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;

      &.done { border-color: #a7f3d0; background: #ecfdf5; .action-card-head { color: #047857; } }
      &.cancelled { border-color: #cbd5e1; background: #f1f5f9; .action-card-head { color: #64748b; } }
    }

    .action-card-head {
      display: flex;
      align-items: center;
      gap: 0.38rem;
      font-size: 0.78rem;
      color: #3730a3;
    }

    .action-summary { font-size: 0.8rem; color: #1e293b; font-weight: 600; }
    .action-btns { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .action-running { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.76rem; color: #4338ca; font-weight: 600; }

    .loading-bubble { display: inline-flex; align-items: center; gap: 0.5rem; color: #475569; }
    .spin { animation: spin 0.9s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .highlights-grid {
      margin-top: 0.55rem;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.4rem;
    }

    .hl-chip {
      padding: 0.35rem 0.55rem;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      small { display: block; font-size: 0.68rem; color: #64748b; }
      strong { display: block; font-size: 0.82rem; color: #0f172a; }
    }

    .followups {
      margin-top: 0.55rem;
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }

    .followup-btn {
      padding: 0.22rem 0.55rem;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 0.72rem;
      font-weight: 600;
      cursor: pointer;
      &:hover:not(:disabled) { border-color: #4f46e5; color: #4f46e5; }
    }

    .voice-banner {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.45rem 0.9rem;
      background: #fef2f2;
      border-top: 1px solid #fecaca;
      color: #991b1b;
      font-size: 0.76rem;
      font-weight: 600;
    }

    .pulse-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: #dc2626;
      animation: pulse 1.1s ease-in-out infinite;
    }
    @keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.8); } }

    .copilot-input {
      padding: 0.7rem 0.9rem;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      gap: 0.45rem;
      align-items: center;
      input { flex: 1; }
      .mic-btn { width: 34px; height: 34px; flex-shrink: 0; }
    }
  `]
})
export class AiCopilotDrawerComponent implements OnDestroy {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthService);
  private readonly branchCtx = inject(BranchContextService);
  private readonly shopProfile = inject(ShopProfileService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly zone = inject(NgZone);

  @Input() open = false;
  @Output() closed = new EventEmitter<void>();

  private nextMsgId = 1;
  private speechRec: { stop: () => void; abort: () => void } | null = null;

  readonly question = signal('');
  readonly asking = signal(false);
  readonly listening = signal(false);
  readonly speakReplies = signal(false);

  readonly messages = signal<CopilotMessage[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Hi! Tap the Mic or type a command to download reports, update store settings, log expenses, navigate screens, or ask live questions about sales and stock.'
    }
  ]);

  readonly quickQuestions = [
    "Download today's sales CSV",
    'Download GST HSN CSV',
    'Switch shop type to Textile',
    'Turn on auto round-off',
    'Add expense 500 cash for electricity',
    "What are today's sales?"
  ];

  readonly Sparkles = Sparkles;
  readonly Send = Send;
  readonly X = X;
  readonly Bot = Bot;
  readonly Loader2 = Loader2;
  readonly Mic = Mic;
  readonly MicOff = MicOff;
  readonly Volume2 = Volume2;
  readonly VolumeX = VolumeX;
  readonly CheckCircle2 = CheckCircle2;
  readonly ShieldAlert = ShieldAlert;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open) this.closeDrawer();
  }

  ngOnDestroy(): void {
    this.stopVoice();
  }

  closeDrawer(): void {
    this.stopVoice();
    this.closed.emit();
  }

  toggleSpeakReplies(): void {
    this.speakReplies.update((v) => !v);
    if (!this.speakReplies() && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  toggleVoice(): void {
    if (this.listening()) {
      this.stopVoice();
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      this.toast.error('Voice unavailable', 'Use Chrome or Edge on desktop/Android for voice commands.');
      return;
    }

    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
      this.zone.run(() => {
        this.listening.set(false);
        this.speechRec = null;
        if (transcript) {
          this.sendQuestion(transcript, true);
        }
      });
    };
    rec.onerror = () => {
      this.zone.run(() => {
        this.listening.set(false);
        this.speechRec = null;
      });
    };
    rec.onend = () => {
      this.zone.run(() => {
        this.listening.set(false);
        this.speechRec = null;
      });
    };

    try {
      this.speechRec = rec;
      this.listening.set(true);
      rec.start();
    } catch {
      this.listening.set(false);
      this.speechRec = null;
    }
  }

  private stopVoice(): void {
    if (this.speechRec) {
      try { this.speechRec.abort(); } catch { /* ignore */ }
      this.speechRec = null;
    }
    this.listening.set(false);
  }

  submitInput(): void {
    const q = this.question().trim();
    if (!q || this.asking()) return;
    this.question.set('');
    this.sendQuestion(q, false);
  }

  sendQuestion(q: string, fromVoice = false): void {
    const trimmed = q.trim();
    if (!trimmed || this.asking()) return;
    this.pushMessage({ role: 'user', text: trimmed });

    const intent = parseCopilotCommand(trimmed);
    if (intent) {
      this.handleActionIntent(intent, fromVoice);
      return;
    }

    this.asking.set(true);
    this.api.askAiAssistant(trimmed).subscribe({
      next: (res: AiChatResponse) => {
        this.asking.set(false);
        this.pushMessage({
          role: 'assistant',
          text: res.answer,
          highlights: res.highlights,
          followUps: res.suggestedFollowUps,
          llmEnhanced: res.llmEnhanced
        });
        this.maybeSpeak(res.answer, fromVoice);
      },
      error: () => {
        this.asking.set(false);
        this.pushMessage({
          role: 'assistant',
          text: 'Could not reach the AI Copilot right now. Please try again.'
        });
      }
    });
  }

  private handleActionIntent(intent: CopilotActionIntent, fromVoice: boolean): void {
    if (intent.kind === 'navigate') {
      if (intent.permission && !this.auth.hasPermission(intent.permission)) {
        const msg = `You don't have permission (${intent.permission}) to open ${intent.label}.`;
        this.pushMessage({ role: 'assistant', text: msg });
        this.maybeSpeak(msg, fromVoice);
        return;
      }
      this.router.navigate([intent.route]);
      const msg = `Opened ${intent.label}.`;
      this.pushMessage({ role: 'assistant', text: msg });
      this.maybeSpeak(msg, fromVoice);
      return;
    }

    if (intent.kind === 'download') {
      const requiredPerm = intent.reportKind === 'backup_json' ? 'reports.edit' : 'reports.view';
      if (!this.auth.hasPermission(requiredPerm)) {
        const msg = `You don't have permission (${requiredPerm}) to download ${intent.label}.`;
        this.pushMessage({ role: 'assistant', text: msg });
        this.maybeSpeak(msg, fromVoice);
        return;
      }
      this.executeDownload(intent, fromVoice);
      return;
    }

    if (intent.kind === 'update_settings') {
      if (!this.auth.hasPermission('settings.edit')) {
        const msg = 'Only users with Settings Edit permission can update store settings.';
        this.pushMessage({ role: 'assistant', text: msg });
        this.maybeSpeak(msg, fromVoice);
        return;
      }
      const msg = 'Please review and confirm this settings update:';
      this.pushMessage({ role: 'assistant', text: msg, pendingAction: intent, actionStatus: 'pending' });
      this.maybeSpeak(`Ready to ${intent.summary}. Tap confirm to apply.`, fromVoice);
      return;
    }

    if (intent.kind === 'create_expense') {
      if (!this.auth.hasPermission('expenses.edit')) {
        const msg = 'You need Expense Edit permission to record store expenses.';
        this.pushMessage({ role: 'assistant', text: msg });
        this.maybeSpeak(msg, fromVoice);
        return;
      }
      const msg = 'Please confirm this store expense entry:';
      this.pushMessage({ role: 'assistant', text: msg, pendingAction: intent, actionStatus: 'pending' });
      this.maybeSpeak(`Ready to ${intent.summary}. Tap confirm to save.`, fromVoice);
    }
  }

  private executeDownload(intent: Extract<CopilotActionIntent, { kind: 'download' }>, fromVoice: boolean): void {
    this.asking.set(true);
    const today = toLocalDateInputValue(new Date());
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const dateArg = intent.period === 'today' ? today : undefined;
    const yearArg = intent.period === 'month' ? year : undefined;
    const monthArg = intent.period === 'month' ? month : undefined;
    const branchId = this.branchCtx.isBranchLocked() ? (this.branchCtx.selectedBranchId() || undefined) : undefined;
    const suffix = intent.period === 'today' ? today : `${year}-${month}`;

    let req$;
    let fileName: string;
    switch (intent.reportKind) {
      case 'backup_json':
        req$ = this.api.downloadBackup();
        fileName = `aknova-backup-${today}.json`;
        break;
      case 'gstr1_json':
        req$ = this.api.exportGstr1Json(dateArg, yearArg, monthArg, undefined, undefined, branchId);
        fileName = `aknova-gstr1-${suffix}.json`;
        break;
      case 'tally_xml':
        req$ = this.api.exportTallyXml(dateArg, yearArg, monthArg, undefined, undefined, branchId);
        fileName = `aknova-tally-${suffix}.xml`;
        break;
      case 'b2b_csv':
        req$ = this.api.exportB2BCsv(dateArg, yearArg, monthArg, undefined, undefined, branchId);
        fileName = `aknova-b2b-gstin-${suffix}.csv`;
        break;
      case 'purchase_itc_csv':
        req$ = this.api.exportPurchaseItcCsv(dateArg, yearArg, monthArg, undefined, undefined, branchId);
        fileName = `aknova-purchase-itc-${suffix}.csv`;
        break;
      case 'gst_hsn_csv':
        req$ = this.api.exportGstSummaryCsv(dateArg, yearArg, monthArg, undefined, undefined, branchId);
        fileName = `aknova-gst-hsn-${suffix}.csv`;
        break;
      default:
        req$ = this.api.exportSalesCsv(dateArg, yearArg, monthArg, undefined, undefined, branchId);
        fileName = `aknova-sales-${suffix}.csv`;
        break;
    }

    req$.subscribe({
      next: (blob) => {
        this.asking.set(false);
        downloadBlob(blob, fileName);
        const msg = `Downloaded ${intent.label} (${fileName}).`;
        this.pushMessage({ role: 'assistant', text: msg });
        this.maybeSpeak(msg, fromVoice);
      },
      error: (err) => {
        this.asking.set(false);
        this.pushMessage({ role: 'assistant', text: extractApiError(err, `Could not download ${intent.label}.`) });
      }
    });
  }

  confirmAction(msgId: number): void {
    const target = this.messages().find((m) => m.id === msgId);
    if (!target?.pendingAction || target.actionStatus !== 'pending') return;
    const action = target.pendingAction;
    this.setActionStatus(msgId, 'running');

    if (action.kind === 'update_settings') {
      this.api.getBusinessSettings().subscribe({
        next: (current) => {
          const payload = {
            businessDisplayName: current.businessDisplayName,
            address: current.address,
            phone: current.phone,
            email: current.email,
            logoUrl: current.logoUrl ?? null,
            isGstRegistered: current.isGstRegistered,
            isTaxInclusive: current.isTaxInclusive,
            gstin: current.gstin ?? null,
            taxLabel: current.taxLabel,
            defaultTaxRate: current.defaultTaxRate,
            invoicePrefix: action.patch.invoicePrefix ?? current.invoicePrefix,
            invoiceFooterNote: current.invoiceFooterNote,
            timeZoneId: current.timeZoneId,
            city: current.city,
            state: current.state,
            upiId: action.patch.upiId ?? current.upiId ?? null,
            enableLoyaltyPoints: action.patch.enableLoyaltyPoints ?? current.enableLoyaltyPoints ?? true,
            loyaltyEarnPer100: current.loyaltyEarnPer100 ?? 1,
            loyaltyPointValue: current.loyaltyPointValue ?? 1,
            maxCashierDiscountPercent: action.patch.maxCashierDiscountPercent ?? current.maxCashierDiscountPercent ?? 10,
            managerOverridePin: null,
            autoDueRemindersEnabled: action.patch.autoDueRemindersEnabled ?? current.autoDueRemindersEnabled ?? false,
            enableAutoRoundOff: action.patch.enableAutoRoundOff ?? current.enableAutoRoundOff ?? false,
            monthlySalesTarget: action.patch.monthlySalesTarget !== undefined ? action.patch.monthlySalesTarget : (current.monthlySalesTarget ?? null),
            shopType: action.patch.shopType ?? current.shopType ?? 'general'
          };
          this.api.updateBusinessSettings(payload).subscribe({
            next: (saved) => {
              this.setActionStatus(msgId, 'done');
              if (saved.shopType) this.shopProfile.applyFromServer(saved.shopType);
              this.toast.success('Settings updated', action.summary);
              this.maybeSpeak(`Done. ${action.summary}`, false);
            },
            error: (err) => {
              this.setActionStatus(msgId, 'pending');
              this.toast.error('Update failed', extractApiError(err, 'Could not update settings.'));
            }
          });
        },
        error: () => {
          this.setActionStatus(msgId, 'pending');
          this.toast.error('Load failed', 'Could not load current settings.');
        }
      });
      return;
    }

    if (action.kind === 'create_expense') {
      this.api.createExpense({
        category: action.category,
        description: action.description,
        amount: action.amount,
        paymentMethod: action.paymentMethod,
        branchId: this.branchCtx.selectedBranchId() || null
      }).subscribe({
        next: () => {
          this.setActionStatus(msgId, 'done');
          this.toast.success('Expense recorded', action.summary);
          this.maybeSpeak(`Saved. ${action.summary}`, false);
        },
        error: (err) => {
          this.setActionStatus(msgId, 'pending');
          this.toast.error('Save failed', extractApiError(err, 'Could not save expense.'));
        }
      });
    }
  }

  cancelAction(msgId: number): void {
    this.setActionStatus(msgId, 'cancelled');
  }

  private setActionStatus(msgId: number, status: CopilotMessage['actionStatus']): void {
    this.messages.update((list) => list.map((m) => (m.id === msgId ? { ...m, actionStatus: status } : m)));
  }

  private pushMessage(msg: Omit<CopilotMessage, 'id'>): void {
    this.messages.update((list) => [...list, { ...msg, id: ++this.nextMsgId }]);
  }

  private maybeSpeak(text: string, fromVoice: boolean): void {
    if (!this.speakReplies() && !fromVoice) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.slice(0, 260));
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch { /* ignore */ }
  }
}

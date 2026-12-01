import { Component, EventEmitter, HostListener, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule, Sparkles, Send, X, Bot, Loader2 } from 'lucide-angular';
import { BillingApiService } from '../../../core/services/billing-api.service';
import { AiChatResponse } from '../../../core/models/api.models';

interface CopilotMessage {
  role: 'user' | 'assistant';
  text: string;
  highlights?: { label: string; value: string }[];
  followUps?: string[];
  llmEnhanced?: boolean;
}

@Component({
  selector: 'app-ai-copilot-drawer',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  template: `
    @if (open) {
      <div class="copilot-backdrop no-print" (click)="closed.emit()">
        <aside class="copilot-panel" (click)="$event.stopPropagation()" role="dialog" aria-label="AKNOVA AI Store Copilot">
          <div class="copilot-head">
            <div class="head-title">
              <span class="ai-badge"><lucide-icon [img]="Sparkles" [size]="16" /></span>
              <div>
                <strong>AI Store Copilot</strong>
                <small>Ask live questions about sales, stock, customers &amp; GST</small>
              </div>
            </div>
            <button type="button" class="close-btn" (click)="closed.emit()" aria-label="Close AI Copilot">
              <lucide-icon [img]="X" [size]="17" />
            </button>
          </div>

          <div class="quick-prompts">
            @for (q of quickQuestions; track q) {
              <button type="button" class="prompt-chip" [disabled]="asking()" (click)="sendQuestion(q)">
                {{ q }}
              </button>
            }
          </div>

          <div class="messages-body">
            @for (msg of messages(); track $index) {
              <div class="msg-row" [class.user]="msg.role === 'user'">
                @if (msg.role === 'assistant') {
                  <span class="bot-avatar"><lucide-icon [img]="Bot" [size]="14" /></span>
                }
                <div class="msg-bubble">
                  <p>{{ msg.text }}</p>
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
                  <span>Analyzing live store data...</span>
                </div>
              </div>
            }
          </div>

          <form class="copilot-input" (ngSubmit)="submitInput()">
            <input
              type="text"
              class="form-control"
              placeholder="Ask anything (e.g. Today's sales, items to reorder)..."
              [ngModel]="question()"
              (ngModelChange)="question.set($event)"
              name="copilotQuestion"
              [disabled]="asking()" />
            <button type="submit" class="btn btn-accent btn-icon" [disabled]="asking() || !question().trim()" aria-label="Ask AI">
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
      width: min(440px, calc(100 * var(--app-vw)));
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
      padding: 0.95rem 1.1rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .head-title {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      min-width: 0;

      strong { display: block; font-size: 1rem; color: #ffffff; }
      small { display: block; font-size: 0.74rem; color: #c7d2fe; }
    }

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
    }

    .quick-prompts {
      padding: 0.65rem 0.95rem;
      border-bottom: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      gap: 0.4rem;
      overflow-x: auto;
      flex-shrink: 0;
    }

    .prompt-chip {
      flex-shrink: 0;
      padding: 0.28rem 0.65rem;
      border-radius: 999px;
      border: 1px solid #ddd6fe;
      background: #f5f3ff;
      color: #5b21b6;
      font-size: 0.76rem;
      font-weight: 600;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: #6d28d9;
        border-color: #6d28d9;
        color: #ffffff;
      }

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
      border-radius: 8px;
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
      color: #6d28d9;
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
      font-size: 0.86rem;
      line-height: 1.48;

      p { margin: 0; white-space: pre-line; }
    }

    .loading-bubble {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      color: #475569;
    }

    .highlights-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.4rem;
      margin-top: 0.6rem;
    }

    .hl-chip {
      padding: 0.35rem 0.55rem;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid #e2e8f0;

      small { display: block; font-size: 0.7rem; color: #64748b; }
      strong { font-size: 0.85rem; color: #0f172a; }
    }

    .followups {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: 0.6rem;
    }

    .followup-btn {
      padding: 0.22rem 0.55rem;
      border-radius: 7px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 0.74rem;
      font-weight: 500;
      cursor: pointer;
      text-align: left;

      &:hover:not(:disabled) { border-color: #6d28d9; color: #5b21b6; }
    }

    .copilot-input {
      padding: 0.75rem 0.95rem;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      display: flex;
      align-items: center;
      gap: 0.55rem;

      input { flex: 1; }
    }

    .spin { animation: spin 1s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `]
})
export class AiCopilotDrawerComponent {
  private readonly api = inject(BillingApiService);

  @Input() open = false;
  @Output() closed = new EventEmitter<void>();

  readonly Sparkles = Sparkles;
  readonly Send = Send;
  readonly X = X;
  readonly Bot = Bot;
  readonly Loader2 = Loader2;

  readonly question = signal('');
  readonly asking = signal(false);
  readonly quickQuestions = [
    "Today's sales briefing",
    'What needs restocking?',
    'Top selling items',
    'Slow-moving stock',
    '7-day forecast'
  ];

  readonly messages = signal<CopilotMessage[]>([
    {
      role: 'assistant',
      text: 'Hi! Ask me about today’s sales, 7-day forecasts, urgent stockouts, slow-moving inventory, or top customers.'
    }
  ]);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open) {
      this.closed.emit();
    }
  }

  submitInput(): void {
    const q = this.question().trim();
    if (!q || this.asking()) return;
    this.question.set('');
    this.sendQuestion(q);
  }

  sendQuestion(q: string): void {
    if (this.asking()) return;
    this.messages.update((list) => [...list, { role: 'user', text: q }]);
    this.asking.set(true);

    this.api.askAiAssistant(q).subscribe({
      next: (res: AiChatResponse) => {
        this.asking.set(false);
        this.messages.update((list) => [
          ...list,
          {
            role: 'assistant',
            text: res.answer,
            highlights: res.highlights,
            followUps: res.suggestedFollowUps,
            llmEnhanced: res.llmEnhanced
          }
        ]);
      },
      error: () => {
        this.asking.set(false);
        this.messages.update((list) => [
          ...list,
          { role: 'assistant', text: 'Could not reach the AI assistant right now. Please try again in a moment.' }
        ]);
      }
    });
  }
}

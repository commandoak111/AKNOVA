import { ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, ViewChild, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-pos-scanner-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ModalComponent],
  template: `
    <app-modal
      [open]="open()"
      title="Camera Barcode Scanner"
      subtitle="Point camera at product barcode / QR, or type/paste barcode below."
      maxWidth="460px"
      (closed)="handleClose()">
      <div class="scanner-box">
        @if (scannerError()) {
          <div class="scanner-error">
            <small>{{ scannerError() }}</small>
          </div>
        }
        @if (hasCameraStream()) {
          <div class="scanner-viewport">
            <video #scannerVideo autoplay playsinline muted class="scanner-video"></video>
          </div>
        }
        <div class="form-group" style="margin-bottom:0">
          <label for="manual-barcode-input">Manual Barcode / SKU Entry</label>
          <div style="display:flex;gap:0.5rem">
            <input
              id="manual-barcode-input"
              type="text"
              class="form-control"
              placeholder="Scan or type barcode..."
              [ngModel]="manualBarcode()"
              (ngModelChange)="manualBarcode.set($event)"
              (keydown.enter)="submitManual()" />
            <button type="button" class="btn btn-primary btn-sm" (click)="submitManual()">Add</button>
          </div>
        </div>
      </div>
    </app-modal>
  `,
  styles: [`
    .scanner-box { display: flex; flex-direction: column; gap: 0.85rem; }
    .scanner-error { padding: 0.65rem 0.8rem; border-radius: 8px; background: #fef3c7; border: 1px solid #fde68a; color: #92400e; }
    .scanner-viewport { border-radius: 10px; overflow: hidden; border: 1px solid #e2e8f0; background: #0f172a; aspect-ratio: 4 / 3; }
    .scanner-video { width: 100%; height: 100%; object-fit: cover; }
  `]
})
export class PosScannerModalComponent implements OnDestroy {
  private readonly ngZone = inject(NgZone);
  readonly open = input.required<boolean>();
  readonly closed = output<void>();
  readonly codeScanned = output<string>();

  @ViewChild('scannerVideo') scannerVideo?: ElementRef<HTMLVideoElement>;

  readonly scannerError = signal('');
  readonly hasCameraStream = signal(true);
  readonly manualBarcode = signal('');
  private cameraStream: MediaStream | null = null;
  private barcodePollTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    effect(() => {
      if (this.open()) {
        void this.startCamera();
      } else {
        this.stopCameraStream();
      }
    });
  }

  ngOnDestroy(): void {
    this.stopCameraStream();
  }

  handleClose(): void {
    this.stopCameraStream();
    this.closed.emit();
  }

  submitManual(): void {
    const code = this.manualBarcode().trim();
    if (!code) return;
    this.codeScanned.emit(code);
    this.manualBarcode.set('');
  }

  private async startCamera(): Promise<void> {
    this.scannerError.set('');
    this.hasCameraStream.set(true);
    this.manualBarcode.set('');
    if (!navigator.mediaDevices?.getUserMedia) {
      this.hasCameraStream.set(false);
      this.scannerError.set('Camera access is unavailable here. Use manual barcode entry below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (!this.open()) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.cameraStream = stream;
      setTimeout(() => {
        const videoEl = this.scannerVideo?.nativeElement;
        if (!videoEl || !this.cameraStream) return;
        videoEl.srcObject = this.cameraStream;
        void videoEl.play();
        this.startBarcodePolling(videoEl);
      }, 60);
    } catch {
      this.hasCameraStream.set(false);
      this.scannerError.set('Camera permission denied or no camera found. Use manual barcode entry below.');
    }
  }

  private startBarcodePolling(videoEl: HTMLVideoElement): void {
    const Detector = (window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => {
        detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
      };
    }).BarcodeDetector;

    if (!Detector) {
      this.scannerError.set('Camera live preview active (browser lacks BarcodeDetector). Enter barcode below.');
      return;
    }

    const detector = new Detector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
    });
    let lastCode = '';
    let lastScannedAt = 0;

    this.ngZone.runOutsideAngular(() => {
      this.barcodePollTimer = setInterval(async () => {
        if (videoEl.readyState < 2) return;
        try {
          const codes = await detector.detect(videoEl);
          const raw = codes[0]?.rawValue?.trim();
          if (!raw) return;
          const now = Date.now();
          if (raw === lastCode && now - lastScannedAt < 1200) return;
          lastCode = raw;
          lastScannedAt = now;
          this.ngZone.run(() => this.codeScanned.emit(raw));
        } catch {
          // Ignore transient decode frame failures
        }
      }, 260);
    });
  }

  private stopCameraStream(): void {
    if (this.barcodePollTimer) {
      clearInterval(this.barcodePollTimer);
      this.barcodePollTimer = null;
    }
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach((t) => t.stop());
      this.cameraStream = null;
    }
  }
}

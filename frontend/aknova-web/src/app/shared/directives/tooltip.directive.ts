import { Directive, ElementRef, HostListener, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';

@Directive({
  selector: '[appTooltip]',
  standalone: true
})
export class TooltipDirective implements OnChanges, OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private tooltipEl: HTMLDivElement | null = null;
  private managedAriaLabel = false;

  @Input('appTooltip') text = '';
  @Input() tooltipPosition: 'top' | 'bottom' = 'top';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['text']) {
      this.syncAriaLabel();
    }
  }

  private syncAriaLabel(): void {
    const label = this.text?.trim();
    const host = this.el.nativeElement;
    if (!label) {
      if (this.managedAriaLabel) {
        host.removeAttribute('aria-label');
        this.managedAriaLabel = false;
      }
      return;
    }
    if (!host.hasAttribute('aria-label') || this.managedAriaLabel) {
      host.setAttribute('aria-label', label);
      this.managedAriaLabel = true;
    }
  }

  @HostListener('mouseenter')
  @HostListener('focusin')
  onShow(): void {
    const label = this.text?.trim();
    if (!label) return;

    this.syncAriaLabel();
    this.destroyTooltip();

    const tip = document.createElement('div');
    tip.className = 'app-floating-tooltip';
    tip.textContent = label;
    document.documentElement.appendChild(tip);
    this.tooltipEl = tip;

    const hostRect = this.el.nativeElement.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 8;

    let placeTop = this.tooltipPosition === 'top';
    if (placeTop && hostRect.top - tipRect.height - margin < 8) {
      placeTop = false;
    } else if (!placeTop && hostRect.bottom + tipRect.height + margin > window.innerHeight - 8) {
      placeTop = true;
    }

    const top = placeTop
      ? hostRect.top - tipRect.height - margin
      : hostRect.bottom + margin;

    const rawLeft = hostRect.left + hostRect.width / 2 - tipRect.width / 2;
    const left = Math.min(Math.max(8, rawLeft), window.innerWidth - tipRect.width - 8);

    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
    tip.classList.add('visible');
  }

  @HostListener('mouseleave')
  @HostListener('focusout')
  @HostListener('click')
  onHide(): void {
    this.destroyTooltip();
  }

  ngOnDestroy(): void {
    this.destroyTooltip();
  }

  private destroyTooltip(): void {
    if (this.tooltipEl) {
      this.tooltipEl.remove();
      this.tooltipEl = null;
    }
  }
}

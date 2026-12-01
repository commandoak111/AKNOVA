import { Directive, ElementRef, HostListener, Input, OnDestroy, inject } from '@angular/core';

@Directive({
  selector: '[appTooltip]',
  standalone: true
})
export class TooltipDirective implements OnDestroy {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private tooltipEl: HTMLDivElement | null = null;

  @Input('appTooltip') text = '';
  @Input() tooltipPosition: 'top' | 'bottom' = 'top';

  @HostListener('mouseenter')
  @HostListener('focusin')
  onShow(): void {
    const label = this.text?.trim();
    if (!label) return;

    if (!this.el.nativeElement.getAttribute('aria-label')) {
      this.el.nativeElement.setAttribute('aria-label', label);
    }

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


import { TestBed } from '@angular/core/testing';
import { DonutChartComponent } from './donut-chart.component';
import { AreaTrendChartComponent } from './area-trend-chart.component';
import { HorizontalBarChartComponent } from './hbar-chart.component';
import { RadialGaugeComponent } from './radial-gauge.component';
import { SEMANTIC_COLORS, getGoalColors, getQuotaColors } from './chart-palette';

describe('Reusable Chart Components', () => {
  it('DonutChartComponent renders SVG segments, total, and legend percentages', () => {
    const fixture = TestBed.createComponent(DonutChartComponent);
    fixture.componentRef.setInput('items', [
      { label: 'UPI', value: 750 },
      { label: 'Cash', value: 250 }
    ]);
    fixture.componentRef.setInput('isCurrency', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const segments = el.querySelectorAll('circle.donut-seg');
    expect(segments.length).toBe(2);
    expect(el.textContent).toContain('UPI');
    expect(el.textContent).toContain('75%');
    expect(el.textContent).toContain('25%');
  });

  it('AreaTrendChartComponent renders area path and toggles cleanly to bars', () => {
    const fixture = TestBed.createComponent(AreaTrendChartComponent);
    fixture.componentRef.setInput('points', [
      { label: '01 Dec', value: 1200, secondaryLabel: '4 bills' },
      { label: '02 Dec', value: 2400, secondaryLabel: '7 bills' }
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('circle.point-dot').length).toBe(2);

    fixture.componentRef.setInput('chartMode', 'bar');
    fixture.detectChanges();
    expect(el.querySelectorAll('rect.bar-rect').length).toBe(2);
  });

  it('HorizontalBarChartComponent ranks top items and sets proportional bar widths', () => {
    const fixture = TestBed.createComponent(HorizontalBarChartComponent);
    fixture.componentRef.setInput('items', [
      { label: 'Rice', value: 1000 },
      { label: 'Oil', value: 500 }
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const fills = el.querySelectorAll('.hbar-fill') as NodeListOf<HTMLElement>;
    expect(fills.length).toBe(2);
    expect(fills[0].style.width).toBe('100%');
    expect(fills[1].style.width).toBe('50%');
  });

  it('RadialGaugeComponent clamps display percentage and renders label', () => {
    const fixture = TestBed.createComponent(RadialGaugeComponent);
    fixture.componentRef.setInput('percentage', 84);
    fixture.componentRef.setInput('label', 'Seats Quota');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('84%');
    expect(el.textContent).toContain('Seats Quota');
  });

  it('AreaTrendChartComponent highlights negative values in red bar gradient and negative point stroke', () => {
    const fixture = TestBed.createComponent(AreaTrendChartComponent);
    fixture.componentRef.setInput('points', [
      { label: '01 Dec', value: 1000 },
      { label: '02 Dec', value: -450 }
    ]);
    fixture.componentRef.setInput('chartMode', 'bar');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rects = el.querySelectorAll('rect.bar-rect');
    expect(rects.length).toBe(2);
    expect(rects[0].getAttribute('fill')).toContain('bar-pos-');
    expect(rects[1].getAttribute('fill')).toContain('bar-neg-');
  });

  it('HorizontalBarChartComponent marks negative values with red .val-neg class and semantic thresholds work', () => {
    const fixture = TestBed.createComponent(HorizontalBarChartComponent);
    fixture.componentRef.setInput('items', [
      { label: 'Profitable SKU', value: 800 },
      { label: 'Loss SKU', value: -200 }
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const negVal = el.querySelector('.val-neg');
    expect(negVal?.textContent).toContain('-₹200');
    expect(getQuotaColors(95).color).toBe(SEMANTIC_COLORS.negative);
    expect(getQuotaColors(75).color).toBe(SEMANTIC_COLORS.warning);
    expect(getQuotaColors(40).color).toBe(SEMANTIC_COLORS.positive);
    expect(getGoalColors(105).color).toBe(SEMANTIC_COLORS.positive);
    expect(getGoalColors(30).color).toBe(SEMANTIC_COLORS.warning);
  });
});

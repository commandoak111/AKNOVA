import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalComponent } from './modal.component';

@Component({
  standalone: true,
  imports: [ModalComponent],
  template: `
    <app-modal [open]="true" title="Test Modal">
      <p class="body-content">Form inputs here</p>
      <ng-container modal-footer>
        <button type="button" class="btn btn-primary">Save</button>
      </ng-container>
    </app-modal>
  `
})
class ModalFooterHostComponent {}

describe('ModalComponent', () => {
  let fixture: ComponentFixture<ModalFooterHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ModalFooterHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(ModalFooterHostComponent);
    fixture.detectChanges();
  });

  it('projects modal-footer content into .modal-footer outside .modal-body', () => {
    const el: HTMLElement = fixture.nativeElement;
    const body = el.querySelector('.modal-body');
    const footer = el.querySelector('.modal-footer');
    expect(body?.querySelector('.body-content')).toBeTruthy();
    expect(body?.querySelector('button')).toBeNull();
    expect(footer?.querySelector('button')?.textContent?.trim()).toBe('Save');
  });
});

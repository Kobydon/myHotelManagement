import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PrintOutReportComponent } from './print-out-report.component';

describe('PrintOutReportComponent', () => {
  let component: PrintOutReportComponent;
  let fixture: ComponentFixture<PrintOutReportComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ PrintOutReportComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PrintOutReportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

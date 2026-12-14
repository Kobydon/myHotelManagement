import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ComparisonPrintReportComponent } from './comparison-print-report.component';

describe('ComparisonPrintReportComponent', () => {
  let component: ComparisonPrintReportComponent;
  let fixture: ComponentFixture<ComparisonPrintReportComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ ComparisonPrintReportComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ComparisonPrintReportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

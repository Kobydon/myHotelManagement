import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { Router } from '@angular/router';
import { GuestService } from 'app/services/guest.service';
import { userService } from 'app/user.service';
import { ToastrService } from 'ngx-toastr';
import { BlockUI, NgBlockUI } from 'ng-block-ui';
import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { saveAs } from 'file-saver';

export interface DailyRow   { date: string; jobs: number; pages: number; bytes: number; }
export interface PrinterRow { printer_name: string; jobs: number; pages: number; bytes: number; last_print: string | null; }
export interface ComputerRow { computer_name: string; jobs: number; pages: number; last_print: string | null; }
export interface UserRow    { user_name: string; jobs: number; pages: number; }
export interface DetailRow {
  id: number; event_time: string; computer_name: string; printer_name: string;
  document_name: string; user_name: string; pages_printed: number; size_bytes: number;
}

@Component({
  selector: 'comparison-print-report',
  templateUrl: './comparison-print-report.component.html',
  styleUrls: [
    '../print-out-report/print-out-report.component.css',
    './comparison-print-report.component.css'
  ]
})
export class ComparisonPrintReportComponent implements OnInit, OnDestroy {
  @BlockUI() blockUI!: NgBlockUI;

  reportForm!: FormGroup;
  dateFrom = '';
  dateTo = '';
  selectedRangePreset = '';

  isLoading = false;
  showFilters = true;
  hasRun = false;
  searchTerm = '';

  daily: DailyRow[] = [];
  printers: PrinterRow[] = [];
  computers: ComputerRow[] = [];
  users: UserRow[] = [];
  rows: DetailRow[] = [];
  viewRows: DetailRow[] = [];
  rowsTruncated = false;

  printerOptions: string[] = [];
  computerOptions: string[] = [];

  totJobs = 0;
  totPages = 0;
  totBytes = 0;

  user: any;
  currentDateTime: string = new Date().toLocaleString();
  private clockInterval: any;

  constructor(
    private fb: FormBuilder,
    private guestService: GuestService,
    private userService: userService,
    private toastr: ToastrService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {
    this.reportForm = this.fb.group({
      date_from: [''],
      date_to: [''],
      printer: [''],
      computer: [''],
      user: [''],
      document: [''],
      ignore_test_pages: [true]
    });
  }

  ngOnInit(): void {
    this.getUser();
    this.setDefaultDateRange();

    this.reportForm.get('date_from')?.valueChanges.subscribe(v => this.dateFrom = v || '');
    this.reportForm.get('date_to')?.valueChanges.subscribe(v => this.dateTo = v || '');

    this.clockInterval = setInterval(() => {
      this.currentDateTime = new Date().toLocaleString();
      this.cdr.detectChanges();
    }, 60000);
  }

  ngOnDestroy(): void { if (this.clockInterval) clearInterval(this.clockInterval); }

  getCurrentDateTime(): string { return this.currentDateTime; }
  get hasData(): boolean { return this.daily.length > 0 || this.printers.length > 0; }

  async getUser() {
    try {
      const res = await this.userService.getUser();
      if (res && res.length > 0) this.user = res;
    } catch (err) { console.error('Error loading user:', err); }
  }

  setDefaultDateRange(): void {
    const today = new Date();
    this.dateFrom = this.formatDate(today);
    this.dateTo = this.formatDate(today);
    this.reportForm.patchValue({ date_from: this.dateFrom, date_to: this.dateTo }, { emitEvent: true });
  }

  setDateRange(preset: 'daily' | 'weekly' | 'monthly' | 'yearly'): void {
    this.selectedRangePreset = preset;
    const today = new Date();
    let from = new Date(today);
    const to = new Date(today);
    switch (preset) {
      case 'daily':   break;
      case 'weekly':  from.setDate(from.getDate() - 6); break;
      case 'monthly': from = new Date(today.getFullYear(), today.getMonth(), 1); break;
      case 'yearly':  from = new Date(today.getFullYear(), 0, 1); break;
    }
    this.dateFrom = this.formatDate(from);
    this.dateTo = this.formatDate(to);
    this.reportForm.patchValue({ date_from: this.dateFrom, date_to: this.dateTo }, { emitEvent: true });
    this.cdr.detectChanges();
  }

  onManualDateChange(): void { this.selectedRangePreset = ''; }

  formatDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  async generateReport(): Promise<void> {
    const f = this.reportForm.value;
    const dateFrom = f.date_from || this.dateFrom;
    const dateTo   = f.date_to   || this.dateTo;

    if (!dateFrom && !dateTo) {
      this.toastr.warning('Please select a date range', 'Warning');
      return;
    }

    this.isLoading = true;
    this.blockUI.start('Loading printer log...');

    try {
      const res = await this.guestService.getPrintJobReport({
        date_from: dateFrom,
        date_to: dateTo,
        printer: f.printer || '',
        computer: f.computer || '',
        user: f.user || '',
        document: f.document || '',
        ignore_test_pages: !!f.ignore_test_pages
      });

      if (res && res.success) {
        this.daily         = res.daily || [];
        this.printers      = res.printers || [];
        this.computers     = res.computers || [];
        this.users         = res.users || [];
        this.rows          = res.rows || [];
        this.rowsTruncated = !!res.rows_truncated;
        this.printerOptions  = res.options?.printers || [];
        this.computerOptions = res.options?.computers || [];
        this.totJobs  = res.totals?.jobs  || 0;
        this.totPages = res.totals?.pages || 0;
        this.totBytes = res.totals?.bytes || 0;
        this.hasRun = true;

        this.applySearch();

        if (!this.hasData) {
          this.toastr.info('No printer jobs for this period', 'Info');
        } else {
          this.toastr.success('Report ready', 'Success');
        }
      } else {
        this.toastr.error(res?.error || 'Failed to load report', 'Error');
      }
    } catch (err) {
      console.error('Error loading report:', err);
      this.toastr.error('Failed to load report', 'Error');
    } finally {
      this.isLoading = false;
      this.blockUI.stop();
      this.cdr.detectChanges();
    }
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.selectedRangePreset = '';
    this.reportForm.reset({
      printer: '', computer: '', user: '', document: '', ignore_test_pages: true
    });
    this.setDefaultDateRange();
    this.toastr.info('Filters cleared', 'Info');
  }

  onSearchChange(event: any): void {
    this.searchTerm = event.target.value;
    this.applySearch();
  }

  applySearch(): void {
    const t = (this.searchTerm || '').toLowerCase().trim();
    if (!t) { this.viewRows = [...this.rows]; return; }
    this.viewRows = this.rows.filter(r =>
      [r.document_name, r.printer_name, r.computer_name, r.user_name]
        .some(v => (v || '').toLowerCase().includes(t)));
  }

  fmtBytes(n: number): string {
    if (!n) return '0 B';
    const u = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(n) / Math.log(1024));
    return `${(n / Math.pow(1024, i)).toFixed(1)} ${u[i]}`;
  }

  exportToExcel(): void {
    if (!this.hasData) { this.toastr.warning('No data to export', 'Warning'); return; }

    const wb = XLSX.utils.book_new();

    const summary: any[][] = [
      ['PRINT JOB REPORT'],
      [],
      ['Period', `${this.dateFrom} → ${this.dateTo}`],
      ['Total jobs', this.totJobs],
      ['Total pages', this.totPages],
      ['Total size', this.fmtBytes(this.totBytes)],
      ['Printers', this.printers.length],
      ['Computers', this.computers.length],
      ['Users', this.users.length],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.daily.map(r => ({
      'Date': r.date, 'Jobs': r.jobs, 'Pages': r.pages, 'Size': this.fmtBytes(r.bytes)
    }))), 'Daily');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.printers.map(p => ({
      'Printer': p.printer_name, 'Jobs': p.jobs, 'Pages': p.pages,
      'Size': this.fmtBytes(p.bytes), 'Last Print': p.last_print || ''
    }))), 'Printers');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.computers.map(c => ({
      'Computer': c.computer_name, 'Jobs': c.jobs, 'Pages': c.pages, 'Last Print': c.last_print || ''
    }))), 'Computers');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.users.map(u => ({
      'User': u.user_name, 'Jobs': u.jobs, 'Pages': u.pages
    }))), 'Users');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.rows.map(r => ({
      'Time (UTC)': r.event_time, 'Computer': r.computer_name, 'Printer': r.printer_name,
      'Document': r.document_name, 'User': r.user_name,
      'Pages': r.pages_printed, 'Size': this.fmtBytes(r.size_bytes)
    }))), 'Printer Log');

    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    saveAs(blob, `print_job_report_${new Date().toISOString().split('T')[0]}.xlsx`);
    this.toastr.success('Exported to Excel', 'Success');
  }

  printReport(): void {
    const printArea = document.getElementById('reportContent');
    if (!printArea) { this.toastr.error('Print area not found', 'Error'); return; }

    const printWindow = window.open('', 'PRINT', 'height=800,width=1000');
    if (!printWindow) { this.toastr.error('Please allow popups', 'Error'); return; }

    const styles = `
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 20px; color: #2c3e50; }
        .report-print-header { text-align: center; margin-bottom: 24px; border-bottom: 2px solid #2c3e50; padding-bottom: 12px; }
        .summary-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
        .summary-card { background: #f8f9fa; padding: 12px; border-radius: 8px; text-align: center; border-left: 4px solid #3498db; }
        .summary-value { font-size: 20px; font-weight: bold; }
        .summary-label { font-size: 11px; color: #7f8c8d; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0 24px; font-size: 12px; }
        th { background: #2c3e50; color: #fff; padding: 8px; text-align: left; }
        td { padding: 7px 8px; border-bottom: 1px solid #ecf0f1; }
        h4 { margin: 18px 0 4px; }
        .report-footer { text-align: center; margin-top: 24px; color: #7f8c8d; font-size: 12px; border-top: 1px solid #ecf0f1; padding-top: 14px; }
      </style>`;

    printWindow.document.write(`
      <html><head><title>Print Job Report</title>${styles}</head>
      <body>${printArea.innerHTML}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 500);
  }

  downloadPDF(): void {
    const printArea = document.getElementById('reportContent');
    if (!printArea) { this.toastr.error('Report content not found', 'Error'); return; }

    html2canvas(printArea, { scale: 2, backgroundColor: '#ffffff', logging: false })
      .then(canvas => {
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const imgWidth = 210;
        const pageHeight = 295;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
          position -= pageHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
          heightLeft -= pageHeight;
        }

        pdf.save(`print_job_report_${new Date().toISOString().split('T')[0]}.pdf`);
        this.toastr.success('PDF downloaded', 'Success');
      })
      .catch(err => {
        console.error('PDF error:', err);
        this.toastr.error('Failed to generate PDF', 'Error');
      });
  }

  goBack(): void { this.router.navigate(['/dashboard']); }
}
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

/* ============================================================
   Types
   ============================================================ */

export interface PrintJobItem {
  id?: number;
  name?: string;
  item_name?: string;
  qty?: number;
  price?: number;
  total?: number;
  line_total?: number;
  category?: string;
  family?: string;
  description?: string;
  checked_by?: string;          // ← operator / printer
  printed_by?: string;          // ← alternate field name
  status?: string;              // ← line-level production status
  product?: { category?: string; family?: string; };
  [key: string]: any;
}

export interface PrintJobRow {
  id: number;
  items: PrintJobItem[];
  total: number;
  waiter?: string;
  customer?: string;
  note?: string;
  status?: string;
  paid_status?: string;
  created_at?: string;
  table?: string;
}

export interface OperatorStat {
  name: string;
  jobs: number;
  orders: number;
  quantity: number;
  revenue: number;
  categories: { [key: string]: number };
  categoryLabelList: string[];
}

export interface CategoryStat {
  key: string;
  label: string;
  jobs: number;
  quantity: number;
  revenue: number;
}

export interface DailyStat {
  date: string;
  jobs: number;
  quantity: number;
  revenue: number;
}

@Component({
  selector: 'print-out-report',
  templateUrl: './print-out-report.component.html',
  styleUrls: ['./print-out-report.component.css']
})
export class PrintOutReportComponent implements OnInit, OnDestroy {
  @BlockUI() blockUI!: NgBlockUI;

  /* ============================================================
     DATA
     ============================================================ */
  reportData: PrintJobRow[] = [];
  filteredData: PrintJobRow[] = [];
  summary: any = {};

  /* ============================================================
     FORM / FILTERS
     ============================================================ */
  reportForm!: FormGroup;

  dateFrom: string = '';
  dateTo: string = '';
  selectedOperator: string = '';
  selectedDepartment: string = '';
  selectedStatus: string = '';
  searchTerm: string = '';

  selectedRangePreset: string = '';

  /* ============================================================
     UI STATE
     ============================================================ */
  isLoading: boolean = false;
  showFilters: boolean = true;
  expandedOrderId: number | null = null;

  showOperatorSummary: boolean = true;
  showCategorySummary: boolean = true;
  showDailySummary: boolean = true;
  selectedOperatorFilter: string = '';

  /* ============================================================
     STATS
     ============================================================ */
  totalJobs: number = 0;
  totalQuantity: number = 0;
  totalOrders: number = 0;
  totalOperators: number = 0;
  totalRevenue: number = 0;
  averagePerJob: number = 0;
  averageQuantityPerJob: number = 0;

  /* ============================================================
     USER + DATES
     ============================================================ */
  user: any;
  currentYear: number = new Date().getFullYear();
  currentDate: Date = new Date();
  currentDateTime: string = new Date().toLocaleString();

  private clockInterval: any;

  /* ============================================================
     LOOKUPS
     ============================================================ */
  operators: string[] = [];

  departments = [
    { value: 'all',              label: 'All Departments' },
    { value: 'dtf',              label: '🖨️ DTF' },
    { value: 'digital_printing', label: '🖥️ Digital Printing' },
    { value: 'large_format',     label: '📐 Large Format' },
    { value: 'label',            label: '🏷️ Label' },
    { value: 'uvdtf',            label: '🌈 UV DTF' },
  ];

  statusOptions = [
    { value: 'all',       label: 'All Status' },
    { value: 'paid',      label: '✅ Paid' },
    { value: 'partial',   label: '⚠️ Partial' },
    { value: 'pending',   label: '⏳ Pending' },
    { value: 'confirmed', label: '📋 Confirmed' }
  ];

  /* ============================================================
     AGGREGATED BREAKDOWNS
     ============================================================ */
  operatorStats: OperatorStat[] = [];
  categoryStats: CategoryStat[] = [];
  dailyStats: DailyStat[] = [];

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
      date_to:   [''],
      operator:  [''],
      department:[''],
      status:    ['']
    });
  }

  /* ============================================================
     LIFECYCLE
     ============================================================ */
  ngOnInit(): void {
    this.getUser();
    this.setDefaultDateRange();
    this.loadOperators();

    // Keep local fields in sync with the reactive form
    this.reportForm.get('date_from')?.valueChanges.subscribe(v => this.dateFrom = v || '');
    this.reportForm.get('date_to')?.valueChanges.subscribe(v   => this.dateTo   = v || '');
    this.reportForm.get('status')?.valueChanges.subscribe(v    => this.selectedStatus = v || '');

    // Live clock
    this.clockInterval = setInterval(() => {
      this.currentDate = new Date();
      this.currentDateTime = new Date().toLocaleString();
      this.cdr.detectChanges();
    }, 60000);
  }

  ngOnDestroy(): void {
    if (this.clockInterval) clearInterval(this.clockInterval);
  }

  /* ============================================================
     TEMPLATE HELPERS
     ============================================================ */
  getCurrentYear(): number { return this.currentYear; }
  getCurrentDateTime(): string { return this.currentDateTime; }
  isOrderExpanded(id: number): boolean { return this.expandedOrderId === id; }

  /* ============================================================
     USER / LOOKUPS
     ============================================================ */
  async getUser() {
    try {
      const res = await this.userService.getUser();
      if (res && res.length > 0) this.user = res;
    } catch (err) {
      console.error('Error loading user:', err);
    }
  }

  loadOperators(): void {
    this.operators = [];
  }

  refreshOperators(): void {
    const set = new Set<string>();
    this.reportData.forEach(o => {
      (o.items || []).forEach(it => {
        const op = this.getOperator(it);
        if (op) set.add(op);
      });
    });
    this.operators = Array.from(set).sort();
  }

  /* ============================================================
     DATE HELPERS
     ============================================================ */
  setDefaultDateRange(): void {
    const today = new Date();
    this.dateFrom = this.formatDate(today);
    this.dateTo   = this.formatDate(today);
    this.reportForm.patchValue(
      { date_from: this.dateFrom, date_to: this.dateTo },
      { emitEvent: true }
    );
  }

  setDateRange(preset: 'daily' | 'weekly' | 'monthly' | 'yearly'): void {
    this.selectedRangePreset = preset;
    const today = new Date();
    let from: Date = new Date(today);
    let to: Date   = new Date(today);

    switch (preset) {
      case 'daily':
        from = new Date(today); to = new Date(today); break;
      case 'weekly':
        from = new Date(today); from.setDate(from.getDate() - 6);
        to = new Date(today); break;
      case 'monthly':
        from = new Date(today.getFullYear(), today.getMonth(), 1);
        to = new Date(today); break;
      case 'yearly':
        from = new Date(today.getFullYear(), 0, 1);
        to = new Date(today); break;
    }

    this.dateFrom = this.formatDate(from);
    this.dateTo   = this.formatDate(to);

    this.reportForm.patchValue(
      { date_from: this.dateFrom, date_to: this.dateTo },
      { emitEvent: true }
    );

    this.cdr.detectChanges();
  }

  onManualDateChange(): void {
    this.selectedRangePreset = '';
  }

  formatDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  formatDisplayDate(dateString: string): string {
    if (!dateString) return 'N/A';
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch { return dateString; }
  }

  /* ============================================================
     REPORT GENERATION
     ============================================================ */
  async generateReport(): Promise<void> {
    const dateFrom = this.reportForm.get('date_from')?.value || this.dateFrom;
    const dateTo   = this.reportForm.get('date_to')?.value   || this.dateTo;

    if (!dateFrom && !dateTo) {
      this.toastr.warning('Please select a date range', 'Warning');
      return;
    }

    this.isLoading = true;
    this.blockUI.start('Generating print-out report...');

    try {
      const payload = {
        date_from: dateFrom,
        date_to:   dateTo,
        waiter:    '',
        cashier:   '',
        method:    '',
        department:'',
        status:    this.reportForm.get('status')?.value || '',
        user_id:   this.user?.id || null
      };

      const res = await this.guestService.getHeldCartReport(payload);

      if (res && res.success) {
        this.reportData = (res.data || []) as PrintJobRow[];
        this.summary    = res.summary || {};

        this.selectedOperatorFilter = '';
        this.refreshOperators();
        this.applyFilters();

        this.toastr.success(
          `Print-out report generated! ${this.totalJobs} jobs found`,
          'Success'
        );
      } else {
        this.toastr.error(res?.error || 'Failed to generate report', 'Error');
      }
    } catch (error) {
      console.error('Error generating report:', error);
      this.toastr.error('Failed to generate report', 'Error');
    } finally {
      this.isLoading = false;
      this.blockUI.stop();
      this.cdr.detectChanges();
    }
  }

  /* ============================================================
     OPERATOR / CATEGORY HELPERS
     ============================================================ */
  private normalizeCategory(raw: any): string {
    if (raw === undefined || raw === null) return '';
    return String(raw).trim().toLowerCase().replace(/\s+/g, '_');
  }

  getItemCategory(item: PrintJobItem): string {
    if (!item) return 'uncategorized';
    const direct = this.normalizeCategory(item.category);
    if (direct) return direct;
    const fam = this.normalizeCategory(item.family);
    if (fam) return fam;
    const prod = item.product;
    if (prod) {
      const pc = this.normalizeCategory(prod.category || prod.family);
      if (pc) return pc;
    }
    return 'uncategorized';
  }

  getOrderCategories(order: PrintJobRow): string[] {
    const set = new Set<string>();
    (order.items || []).forEach(it => {
      const c = this.getItemCategory(it);
      if (c) set.add(c);
    });
    return Array.from(set);
  }

  getOperator(item: PrintJobItem | undefined): string {
    if (!item) return '';
    const raw = item.checked_by ?? item.printed_by ?? '';
    return String(raw).trim();
  }

  getOperatorLabel(item: PrintJobItem): string {
    const op = this.getOperator(item);
    return op || 'Unassigned';
  }

  getCategoryLabel(cat: string): string {
    const key = (cat || '').toLowerCase().replace(/\s+/g, '_');
    const map: { [k: string]: string } = {
      dtf:              '🖨️ DTF',
      digital_printing: '🖥️ Digital Printing',
      large_format:     '📐 Large Format',
      label:            '🏷️ Label',
      uvdtf:            '🌈 UV DTF',
      uv_dtf:           '🌈 UV DTF',
      uncategorized:    '📦 Uncategorized'
    };
    return map[key] || ('📦 ' + key.replace(/_/g, ' '));
  }

  private orderMatchesDepartment(order: PrintJobRow, dept: string): boolean {
    if (!dept || dept === 'all') return true;
    const wanted = dept.toLowerCase().replace(/\s+/g, '_');
    const cats = this.getOrderCategories(order);
    const aliases: { [k: string]: string } = { uv_dtf: 'uvdtf' };
    return cats.some(c => (aliases[c] || c) === wanted);
  }

  private orderHasOperator(order: PrintJobRow, operator: string): boolean {
    if (!operator) return true;
    return (order.items || []).some(it => this.getOperatorLabel(it) === operator);
  }

  private getItemLineTotal(item: PrintJobItem): number {
    const direct = Number(item.total ?? item.line_total);
    if (!isNaN(direct) && direct > 0) return direct;
    return (Number(item.price) || 0) * (Number(item.qty) || 0);
  }

  /* ============================================================
     FILTERS
     ============================================================ */
  applyFilters(): void {
    let filtered = [...this.reportData];

    // Search
    if (this.searchTerm && this.searchTerm.trim() !== '') {
      const term = this.searchTerm.toLowerCase().trim();
      filtered = filtered.filter(order => {
        if (order.id?.toString().includes(term)) return true;
        if (order.customer?.toLowerCase().includes(term)) return true;
        if (order.waiter?.toLowerCase().includes(term)) return true;
        if (order.note?.toLowerCase().includes(term)) return true;
        if (order.items && Array.isArray(order.items)) {
          return order.items.some((item: any) =>
            item.name?.toLowerCase().includes(term) ||
            item.item_name?.toLowerCase().includes(term) ||
            this.getOperatorLabel(item).toLowerCase().includes(term)
          );
        }
        return false;
      });
    }

    // Operator
    if (this.selectedOperatorFilter && this.selectedOperatorFilter !== '') {
      filtered = filtered.filter(o => this.orderHasOperator(o, this.selectedOperatorFilter));
    }

    // Department
    if (this.selectedDepartment
        && this.selectedDepartment !== ''
        && this.selectedDepartment !== 'all') {
      filtered = filtered.filter(o => this.orderMatchesDepartment(o, this.selectedDepartment));
    }

    this.filteredData = filtered;
    this.rebuildBreakdowns();
    this.updateStatsFromFilteredData();
    this.cdr.detectChanges();
  }

  onSearchChange(event: any): void {
    this.searchTerm = event.target.value;
    this.applyFilters();
  }

  onDepartmentChange(value: string): void {
    this.selectedDepartment = value;
    this.applyFilters();
  }

  onOperatorChange(value: string): void {
    this.selectedOperatorFilter = value;
    this.applyFilters();
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.selectedOperatorFilter = '';
    this.selectedDepartment = '';
    this.selectedRangePreset = '';
    this.reportForm.reset();
    this.setDefaultDateRange();
    this.filteredData = [...this.reportData];
    this.rebuildBreakdowns();
    this.updateStatsFromFilteredData();
    this.toastr.info('Filters cleared', 'Info');
    this.cdr.detectChanges();
  }

  /* ============================================================
     STATS
     ============================================================ */
  updateStatsFromFilteredData(): void {
    if (!this.filteredData || this.filteredData.length === 0) {
      this.totalJobs = 0;
      this.totalQuantity = 0;
      this.totalOrders = 0;
      this.totalOperators = 0;
      this.totalRevenue = 0;
      this.averagePerJob = 0;
      this.averageQuantityPerJob = 0;
      return;
    }

    let jobs = 0;
    let qty = 0;
    let revenue = 0;
    const operators = new Set<string>();

    this.filteredData.forEach(order => {
      (order.items || []).forEach(it => {
        jobs++;
        qty += Number(it.qty) || 0;
        revenue += this.getItemLineTotal(it);
        operators.add(this.getOperatorLabel(it));
      });
    });

    this.totalJobs = jobs;
    this.totalQuantity = qty;
    this.totalOrders = this.filteredData.length;
    this.totalOperators = operators.size;
    this.totalRevenue = revenue;
    this.averagePerJob = jobs > 0 ? revenue / jobs : 0;
    this.averageQuantityPerJob = jobs > 0 ? qty / jobs : 0;
  }

  /* ============================================================
     BREAKDOWNS
     ============================================================ */
  rebuildBreakdowns(): void {
    this.rebuildOperatorStats();
    this.rebuildCategoryStats();
    this.rebuildDailyStats();
  }

  rebuildOperatorStats(): void {
    const map = new Map<string, OperatorStat>();

    (this.filteredData || []).forEach(order => {
      (order.items || []).forEach(it => {
        const name = this.getOperatorLabel(it);
        if (!map.has(name)) {
          map.set(name, {
            name,
            jobs: 0,
            orders: 0,
            quantity: 0,
            revenue: 0,
            categories: {},
            categoryLabelList: []
          });
        }
        const s = map.get(name)!;
        s.jobs += 1;
        s.quantity += Number(it.qty) || 0;
        s.revenue += this.getItemLineTotal(it);

        const cat = this.getItemCategory(it);
        s.categories[cat] = (s.categories[cat] || 0) + (Number(it.qty) || 0);
      });
    });

    const opOrders = new Map<string, Set<number>>();
    (this.filteredData || []).forEach(order => {
      (order.items || []).forEach(it => {
        const name = this.getOperatorLabel(it);
        if (!opOrders.has(name)) opOrders.set(name, new Set());
        opOrders.get(name)!.add(order.id);
      });
    });
    opOrders.forEach((set, name) => {
      if (map.has(name)) map.get(name)!.orders = set.size;
    });

    this.operatorStats = Array.from(map.values())
      .map(s => {
        s.revenue = Math.round(s.revenue * 100) / 100;
        s.categoryLabelList = Object.keys(s.categories)
          .sort((a, b) => s.categories[b] - s.categories[a])
          .map(k => this.getCategoryLabel(k));
        return s;
      })
      .sort((a, b) => b.jobs - a.jobs);
  }

  rebuildCategoryStats(): void {
    const map = new Map<string, CategoryStat>();

    (this.filteredData || []).forEach(order => {
      (order.items || []).forEach(it => {
        const key = this.getItemCategory(it);
        if (!map.has(key)) {
          map.set(key, {
            key,
            label: this.getCategoryLabel(key),
            jobs: 0,
            quantity: 0,
            revenue: 0
          });
        }
        const s = map.get(key)!;
        s.jobs += 1;
        s.quantity += Number(it.qty) || 0;
        s.revenue += this.getItemLineTotal(it);
      });
    });

    this.categoryStats = Array.from(map.values())
      .map(s => ({ ...s, revenue: Math.round(s.revenue * 100) / 100 }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  rebuildDailyStats(): void {
    const map = new Map<string, DailyStat>();

    (this.filteredData || []).forEach(order => {
      const d = order.created_at ? new Date(order.created_at) : null;
      if (!d || isNaN(d.getTime())) return;
      const key = this.formatDate(d);

      if (!map.has(key)) {
        map.set(key, { date: key, jobs: 0, quantity: 0, revenue: 0 });
      }
      const s = map.get(key)!;
      (order.items || []).forEach(it => {
        s.jobs += 1;
        s.quantity += Number(it.qty) || 0;
        s.revenue += this.getItemLineTotal(it);
      });
    });

    this.dailyStats = Array.from(map.values())
      .map(s => ({ ...s, revenue: Math.round(s.revenue * 100) / 100 }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /* ============================================================
     OPERATOR FILTER
     ============================================================ */
  filterByOperator(name: string): void {
    if (!name) return;
    this.selectedOperatorFilter = name;
    this.applyFilters();
    this.toastr.success(`Showing print jobs by ${name}`, 'Filter Applied');
  }

  resetOperatorFilter(): void {
    this.selectedOperatorFilter = '';
    this.applyFilters();
    this.toastr.info('Operator filter cleared', 'Info');
  }

  /* ============================================================
     TABLE INTERACTION
     ============================================================ */
  toggleOrderExpand(id: number): void {
    this.expandedOrderId = this.expandedOrderId === id ? null : id;
  }

  getTotalItems(order: PrintJobRow): number {
    if (!order || !order.items) return 0;
    return order.items.reduce((t, it) => t + (Number(it.qty) || 0), 0);
  }

  getStatusClass(order: any): string {
    const status = order.paid_status || order.status;
    switch (status) {
      case 'Success':
      case 'paid':      return 'status-paid';
      case 'Partial':
      case 'partial':   return 'status-partial';
      case 'Pending':
      case 'pending':   return 'status-pending';
      case 'Confirmed':
      case 'confirmed': return 'status-confirmed';
      default:          return 'status-unknown';
    }
  }

  getStatusIcon(status: string): string {
    switch (status) {
      case 'Success':
      case 'paid':      return 'fa-check-circle';
      case 'Partial':
      case 'partial':   return 'fa-exclamation-triangle';
      case 'Pending':
      case 'pending':   return 'fa-clock-o';
      case 'Confirmed':
      case 'confirmed': return 'fa-check';
      default:          return 'fa-circle-o';
    }
  }

  getDepartmentBadges(order: any): string[] {
    return this.getOrderCategories(order).map(c => this.getCategoryLabel(c));
  }

  /* ============================================================
     EXPORT TO EXCEL
     ============================================================ */
  exportToExcel(): void {
    if (!this.filteredData || this.filteredData.length === 0) {
      this.toastr.warning('No data to export', 'Warning');
      return;
    }

    const rows: any[] = [];
    this.filteredData.forEach(order => {
      (order.items || []).forEach(it => {
        rows.push({
          'Order #':     order.id,
          'Date':        this.formatDisplayDate(order.created_at || ''),
          'Customer':    order.customer || 'Walk-in',
          'Item':        it.name || it.item_name || '',
          'Description': it.description || '',
          'Category':    this.getCategoryLabel(this.getItemCategory(it)),
          'Quantity':    Number(it.qty) || 0,
          'Unit Price':  Number(it.price) || 0,
          'Line Total':  this.getItemLineTotal(it),
          'Printed By':  this.getOperatorLabel(it),
          'Note':        order.note || ''
        });
      });
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Print Jobs');

    const summaryRows: any[][] = [
      ['PRINT-OUT PRODUCTION SUMMARY'],
      [],
      ['Metric', 'Value'],
      ['Period',             `${this.dateFrom} → ${this.dateTo}`],
      ['Total Jobs',         this.totalJobs],
      ['Total Quantity',     this.totalQuantity],
      ['Total Orders',       this.totalOrders],
      ['Total Operators',    this.totalOperators],
      ['Total Production Value', this.totalRevenue],
      ['Avg Value / Job',    this.averagePerJob],
      ['Avg Qty / Job',      this.averageQuantityPerJob],
    ];
    const summaryWS = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, summaryWS, 'Summary');

    const opRows: any[][] = [
      ['OPERATOR BREAKDOWN'],
      [],
      ['Operator', 'Jobs', 'Orders', 'Quantity', 'Value']
    ];
    this.operatorStats.forEach(o => {
      opRows.push([o.name, o.jobs, o.orders, o.quantity, o.revenue]);
    });
    const opWS = XLSX.utils.aoa_to_sheet(opRows);
    XLSX.utils.book_append_sheet(wb, opWS, 'Operators');

    const catRows: any[][] = [
      ['CATEGORY BREAKDOWN'],
      [],
      ['Category', 'Jobs', 'Quantity', 'Value']
    ];
    this.categoryStats.forEach(c => {
      catRows.push([c.label, c.jobs, c.quantity, c.revenue]);
    });
    const catWS = XLSX.utils.aoa_to_sheet(catRows);
    XLSX.utils.book_append_sheet(wb, catWS, 'Categories');

    const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    saveAs(blob, `print_out_report_${new Date().toISOString().split('T')[0]}.xlsx`);

    this.toastr.success('Report exported to Excel', 'Success');
  }

  /* ============================================================
     PRINT
     ============================================================ */
  printReport(): void {
    const printArea = document.getElementById('reportContent');
    if (!printArea) {
      this.toastr.error('Print area not found', 'Error');
      return;
    }

    const printWindow = window.open('', 'PRINT', 'height=800,width=1000');
    if (!printWindow) {
      this.toastr.error('Please allow popups for this site', 'Error');
      return;
    }

    const styles = `
      <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 20px; color: #2c3e50; }
        .report-header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #2c3e50; padding-bottom: 15px; }
        .report-header h1 { margin-bottom: 4px; }
        .report-header p { color: #7f8c8d; margin: 2px 0; }
        .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-bottom: 30px; }
        .summary-card { background: #f8f9fa; padding: 15px; border-radius: 8px; text-align: center; border-left: 4px solid #3498db; }
        .summary-card .value { font-size: 22px; font-weight: bold; color: #2c3e50; }
        .summary-card .label { font-size: 12px; color: #7f8c8d; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
        th { background: #2c3e50; color: white; padding: 10px; text-align: left; }
        td { padding: 8px 10px; border-bottom: 1px solid #ecf0f1; }
        .footer { text-align: center; margin-top: 30px; color: #7f8c8d; font-size: 12px; border-top: 1px solid #ecf0f1; padding-top: 20px; }
        @media print { .no-print { display: none; } body { padding: 10px; } }
      </style>
    `;

    printWindow.document.write(`
      <html>
        <head><title>Print-Out Report</title>${styles}</head>
        <body>${printArea.innerHTML}</body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 500);
  }

  /* ============================================================
     PDF
     ============================================================ */
  downloadPDF(): void {
    const printArea = document.getElementById('reportContent');
    if (!printArea) {
      this.toastr.error('Report content not found', 'Error');
      return;
    }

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

        pdf.save(`print_out_report_${new Date().toISOString().split('T')[0]}.pdf`);
        this.toastr.success('PDF downloaded successfully', 'Success');
      })
      .catch(error => {
        console.error('PDF generation error:', error);
        this.toastr.error('Failed to generate PDF', 'Error');
      });
  }

  /* ============================================================
     NAV
     ============================================================ */
  goBack(): void {
    this.router.navigate(['/dashboard']);
  }

  trackByOrderId(index: number, order: any): number { return order.id; }
  trackByItemId(index: number, item: any): number { return item.id || index; }
}
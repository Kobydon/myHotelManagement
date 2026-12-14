import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

import { AdminLayoutRoutes } from './admin-layout.routing';

import { DashboardComponent }       from '../../pages/dashboard/dashboard.component';
import { UserComponent }            from '../../pages/user/user.component';
import { TableComponent }           from '../../pages/table/table.component';
import { TypographyComponent }      from '../../pages/typography/typography.component';
import { IconsComponent }           from '../../pages/icons/icons.component';
import { MapsComponent }            from '../../pages/maps/maps.component';
import { NotificationsComponent }   from '../../pages/notifications/notifications.component';
import { UpgradeComponent }         from '../../pages/upgrade/upgrade.component';

import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { HttpClientModule } from '@angular/common/http';
import { AllUsersComponent } from 'app/pages/all-users/all-users.component';
import { BrowserModule } from '@angular/platform-browser';
import { BlockUIModule } from 'ng-block-ui';
import { LoadingTemplate } from 'app/loading-template';
import { RoomTypesComponent } from 'app/pages/room-types/room-types.component';
import { AllRoomsComponent } from 'app/pages/all-rooms/all-rooms.component';
import { RoomStatusComponent } from 'app/room-status/room-status.component';
import { GuestComponent } from 'app/pages/guest/guest.component';
import { routeAnimations } from 'app/shared/animation';
import { BookingsComponent } from 'app/pages/bookings/bookings.component';
import { PaymentComponent } from 'app/pages/payment/payment.component';
import { EmployeeService } from 'app/services/employee.service';
import { EmployeesComponent } from 'app/pages/employees/employees.component';
import { AttendanceComponent } from 'app/pages/attendance/attendance.component';
import { AllReservationsComponent } from 'app/all-reservations/all-reservations.component';
import { TodoListComponent } from 'app/todo-list/todo-list.component';
import { HouseKeepingComponent } from 'app/house-keeping/house-keeping.component';
import { RefundComponent } from 'app/refund/refund.component';
import { DetailedReportComponent } from 'app/detailed-report/detailed-report.component';
import { PurchaseRequestComponent } from 'app/purchase-request/purchase-request.component';
import { AddPurchaseRequestComponent } from 'app/add-purchase-request/add-purchase-request.component';
import { ExpensesComponent } from 'app/expenses/expenses.component';
import { IncomeComponent } from '../../income/income.component';
import { BudgetComponent } from 'app/budget/budget.component';
import { BudgetReportComponent } from 'app/budget-report/budget-report.component';
import { DailyIncomeReportComponent } from 'app/daily-income-report/daily-income-report.component';
import { DailyIncomeReportDatesBetweenComponent } from 'app/daily-income-report-dates-between/daily-income-report-dates-between.component';
import { ItemComponent } from 'app/item/item.component';
import { ItemCategoryComponent } from 'app/item-category/item-category.component';
import { ItemGroupComponent } from 'app/item-group/item-group.component';
import { ItemFamilyComponent } from 'app/item-family/item-family.component';
import { StoreComponent } from 'app/store/store.component';
import { StockComponent } from 'app/stock/stock.component';
import { DepartmentsComponent } from 'app/departments/departments.component';
import { TransferStockComponent } from 'app/transfer-stock/transfer-stock.component';
import { VendorComponent } from 'app/vendor/vendor.component';
import { PurchaseOrderComponent } from 'app/purchase-order/purchase-order.component';
import { ReceivedItemsComponent } from 'app/received-items/received-items.component';
import { ReturnRequestComponent } from 'app/return-request/return-request.component';
import { GeneralLedgerComponent } from 'app/general-ledger/general-ledger.component';
import { AccountReceivableComponent } from 'app/account-receivable/account-receivable.component';
import { LedgerPagesComponent } from 'app/ledger-pages/ledger-pages.component';
import { AccountReceivablePagesComponent } from 'app/account-receivable-pages/account-receivable-pages.component';
import { GopDeductionComponent } from 'app/gop-deduction/gop-deduction.component';
import { FinancialOverviewComponent } from 'app/financial-overview/financial-overview.component';
import { AllSessionsComponent } from 'app/all-sessions/all-sessions.component';
import { TodaysFoodChefComponent } from 'app/todays-food-chef/todays-food-chef.component';
import { DetailedSummaryTwoComponent } from 'app/detailed-summary-two/detailed-summary-two.component';
import { AddEventPaymentComponent } from 'app/add-event-payment/add-event-payment.component';
import { OutsideStockSideComponent } from 'app/outside-stock-side/outside-stock-side.component';
import { StockSheetComponent } from 'app/stock-sheet/stock-sheet.component';
import { PrintVorcherComponent } from 'app/print-vorcher/print-vorcher.component';
import { CanceledOrderComponent } from 'app/canceled-order/canceled-order.component';
import { CocktailSetupComponent } from 'app/cocktail-setup/cocktail-setup.component';
import { AddAccountComponent } from 'app/add-account/add-account.component';
import { AccountGroupComponent } from 'app/account-group/account-group.component';
import { BalancesheetComponent } from 'app/balancesheet/balancesheet.component';
import { SalaryTemplateComponent } from 'app/salary-template/salary-template.component';
import { SalaryPaymentComponent } from 'app/salary-payment/salary-payment.component';
import { CustomersComponent } from 'app/customers/customers.component';
import { HeldCartReportComponent } from 'app/held-cart-report/held-cart-report.component';
import { SendBulkMessageComponent } from 'app/send-bulk-message/send-bulk-message.component';
import { MessageReportComponent } from 'app/message-report/message-report.component';

// ============================================================
// TAX FEATURE IMPORTS
// ============================================================
import { TaxDashboardComponent } from 'app/tax/tax-dashboard/tax-dashboard.component';
import { TaxSettingsComponent } from 'app/tax/tax-settings/tax-settings.component';
import { TaxService } from 'app/tax/tax.service';
import { PrintOutReportComponent } from 'app/print-out-report/print-out-report.component';
import { ComparisonPrintReportComponent } from 'app/comparison-print-report/comparison-print-report.component';


@NgModule({
  imports: [
    RouterModule.forChild(AdminLayoutRoutes),
    HttpClientModule,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    NgbModule,
    BlockUIModule.forRoot({
      template: LoadingTemplate,
      // delayStart: 50,
      // delayStop: 300
    }),
  ],
  declarations: [
    GuestComponent,
    DashboardComponent,
    UserComponent,
    TableComponent,
    UpgradeComponent,
    TypographyComponent,
    IconsComponent,
    MapsComponent,
    NotificationsComponent,
    UserComponent,
    AllUsersComponent,
    RoomTypesComponent,
    AllRoomsComponent,
    RoomStatusComponent,
    ExpensesComponent,
    GeneralLedgerComponent,
    AccountReceivableComponent,
    LedgerPagesComponent,
    AccountReceivablePagesComponent,
    GopDeductionComponent,
    StockSheetComponent,
    BookingsComponent,
    PaymentComponent,

    EmployeesComponent,
    AttendanceComponent,
    AllReservationsComponent,
    TodoListComponent,
    HouseKeepingComponent,
    RefundComponent,
    DetailedReportComponent,
    PurchaseRequestComponent,
    AddPurchaseRequestComponent,
    IncomeComponent,
    CustomersComponent,
    BudgetComponent,
    AddAccountComponent,
    AccountGroupComponent,
    BalancesheetComponent,
    SalaryTemplateComponent,
    BudgetReportComponent,
    TodaysFoodChefComponent,
    DailyIncomeReportComponent,
    ReceivedItemsComponent,
    DetailedSummaryTwoComponent,
    PrintVorcherComponent,

    DailyIncomeReportDatesBetweenComponent,
    ItemComponent,
    ItemCategoryComponent,
    ItemGroupComponent,
    ItemFamilyComponent,
    FinancialOverviewComponent,
    AllSessionsComponent,
    StoreComponent,
    StockComponent,
    DepartmentsComponent,
    TransferStockComponent,
    VendorComponent,
    PurchaseOrderComponent,
    ReturnRequestComponent,
    AddEventPaymentComponent,
    OutsideStockSideComponent,
    CanceledOrderComponent,
    CocktailSetupComponent,
    SalaryPaymentComponent,
    HeldCartReportComponent,
    SendBulkMessageComponent,
    MessageReportComponent,

    // ✅ TAX FEATURE
    TaxDashboardComponent,
    TaxSettingsComponent,
    PrintOutReportComponent,
    ComparisonPrintReportComponent,
  ],
  providers: [
    // ✅ TAX SERVICE
    TaxService,
  ]
})
export class AdminLayoutModule {}
// app.module.ts - Updated with ChatModule
import { BrowserAnimationsModule } from "@angular/platform-browser/animations";
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ToastrModule } from "ngx-toastr";

import { SidebarModule } from './sidebar/sidebar.module';
import { FooterModule } from './shared/footer/footer.module';
import { NavbarModule} from './shared/navbar/navbar.module';
import { FixedPluginModule} from './shared/fixedplugin/fixedplugin.module';

import { AppComponent } from './app.component';
import { AppRoutes } from './app.routing';

import { AdminLayoutComponent } from './layouts/admin-layout/admin-layout.component';
import { LoginModule } from "./login/login.module";
import { HTTP_INTERCEPTORS, HttpClientModule } from "@angular/common/http";
import { userService } from "./user.service";
import { AuthInterceptor } from "./auth.interceptor";
import { BrowserModule } from "@angular/platform-browser";
import { CommonModule } from "@angular/common";
import { BlockUIModule } from 'ng-block-ui';
import { RoomTypesComponent } from './pages/room-types/room-types.component';
import { AllRoomsComponent } from './pages/all-rooms/all-rooms.component';
import { RoomStatusComponent } from './room-status/room-status.component';
import { GuestComponent } from './pages/guest/guest.component';
import { BookingsComponent } from './pages/bookings/bookings.component';
import { PaymentComponent } from './pages/payment/payment.component';
import { EmployeesComponent } from './pages/employees/employees.component';
import { AttendanceComponent } from './pages/attendance/attendance.component';
import { FeaturesModule } from "./features/features.module";
import { AllReservationsComponent } from './all-reservations/all-reservations.component';
import { TodoListComponent } from './todo-list/todo-list.component';
import { HouseKeepingComponent } from './house-keeping/house-keeping.component';
import { RefundComponent } from './refund/refund.component';
import { DetailedReportComponent } from './detailed-report/detailed-report.component';
import { ResLayoutComponent } from './res-layout/res-layout.component';
import { RestaurantModule } from "./restaurant/restaurant.module";
import { CalenderComponent } from './calender/calender.component';
import { PurchaseRequestComponent } from './purchase-request/purchase-request.component';
import { AddPurchaseRequestComponent } from './add-purchase-request/add-purchase-request.component';
import { VendorComponent } from './vendor/vendor.component';
import { PushNotificationComponent } from './push-notification/push-notification.component';
import { ExpensesComponent } from './expenses/expenses.component';
import { BudgetComponent } from './budget/budget.component';
import { IncomeComponent } from './income/income.component';
import { DailyIncomeReportDatesBetweenComponent } from './daily-income-report-dates-between/daily-income-report-dates-between.component';
import { DailyIncomeReportComponent } from './daily-income-report/daily-income-report.component';
import { ItemComponent } from './item/item.component';
import { StockComponent } from './stock/stock.component';
import { ItemCategoryComponent } from './item-category/item-category.component';
import { ItemFamilyComponent } from './item-family/item-family.component';
import { ItemGroupComponent } from './item-group/item-group.component';
import { StoreComponent } from './store/store.component';
import { TransferStockComponent } from './transfer-stock/transfer-stock.component';
import { DepartmentsComponent } from './departments/departments.component';
import { VendorsComponent } from './vendors/vendors.component';
import { PurchaseOrderComponent } from './purchase-order/purchase-order.component';
import { ReceivedItemsComponent } from './received-items/received-items.component';
import { ReturnRequestComponent } from './return-request/return-request.component';
import { GeneralLedgerComponent } from './general-ledger/general-ledger.component';
import { AccountReceivableComponent } from './account-receivable/account-receivable.component';
import { LedgerPagesComponent } from './ledger-pages/ledger-pages.component';
import { AccountReceivablePagesComponent } from './account-receivable-pages/account-receivable-pages.component';
import { GopDeductionComponent } from './gop-deduction/gop-deduction.component';
import { FinancialOverviewComponent } from './financial-overview/financial-overview.component';
import { AllSessionsComponent } from './all-sessions/all-sessions.component';
import { PosModule } from "./pos/pos.module";
import { PosLayoutComponent } from "./pos-layout/pos-layout.component";

import { ViewOrderComponent } from './view-order/view-order.component';
import { ViewDrinkOrderComponent } from './view-drink-order/view-drink-order.component';
import { TodaysFoodChefComponent } from './todays-food-chef/todays-food-chef.component';
import { ItemListVipComponent } from './item-list-vip/item-list-vip.component';
import { DetailedSummaryTwoComponent } from './detailed-summary-two/detailed-summary-two.component';
import { CheckTodaysOrdersComponent } from './check-todays-orders/check-todays-orders.component';
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { CheckDrinkOrdersComponent } from './check-drink-orders/check-drink-orders.component';
import { AddEventPaymentComponent } from './add-event-payment/add-event-payment.component';
import { OutsideStockSideComponent } from './outside-stock-side/outside-stock-side.component';
import { StockSheetComponent } from './stock-sheet/stock-sheet.component';
import { PrintVorcherComponent } from './print-vorcher/print-vorcher.component';
import { SearchPropertyComponent } from './search-property/search-property.component';
import { CanceledOrderComponent } from './canceled-order/canceled-order.component';
import { CocktailSetupComponent } from './cocktail-setup/cocktail-setup.component';
import { SalaryTemplateComponent } from './salary-template/salary-template.component';
import { AllowanceComponent } from './allowance/allowance.component';
import { DeductionComponent } from './deduction/deduction.component';
import { SalaryPaymentComponent } from './salary-payment/salary-payment.component';
import { ViewLabelOrderComponent } from './view-label-order/view-label-order.component';
import { ViewDtfOrderComponent } from './view-dtf-order/view-dtf-order.component';
import { CustomersComponent } from './customers/customers.component';
import { GiversTabComponent } from './givers-tab/givers-tab.component';
import { HeldCartReportComponent } from './held-cart-report/held-cart-report.component';
import { CustomerLayoutComponent } from './customer-layout/customer-layout.component';
import { CategoryComponent } from './cutomer/category/category.component';

// ✅ Import ChatModule
// import { ChatModule } from './chat/chat.module';

// ✅ Import Chat Component (if needed for declarations)
// import { ChatComponent } from './chat/chat.component';
import { SendBulkMessageComponent } from './send-bulk-message/send-bulk-message.component';
import { MessageReportComponent } from './message-report/message-report.component';
// import { ViewUvDtfComponent } from './view-uv-dtf/view-uv-dtf.component';
import { BundlePackagesComponent } from './bundle-packages/bundle-packages.component';
import { TrackOrderComponent } from './track-order/track-order.component';
import { PrintOutReportComponent } from './print-out-report/print-out-report.component';
import { ComparisonPrintReportComponent } from './comparison-print-report/comparison-print-report.component';
import { ChatWidgetComponent } from './chat-widget/chat-widget.component';

@NgModule({
  declarations: [
    AppComponent,
    PosLayoutComponent,
    AdminLayoutComponent,
    ResLayoutComponent,
    VendorsComponent,
    ViewOrderComponent,
    ViewDrinkOrderComponent,
    CheckTodaysOrdersComponent,
    CheckDrinkOrdersComponent,
    SearchPropertyComponent,
    AllowanceComponent,
    DeductionComponent,
    ViewLabelOrderComponent,
    ViewDtfOrderComponent,
    GiversTabComponent,
    CustomerLayoutComponent,

    BundlePackagesComponent,
    TrackOrderComponent,
    ChatWidgetComponent,     // team chat bubble (app.component.html)
  

   
    
    // ❌ Remove ChatComponent from declarations if it's already in ChatModule
  ],
  imports: [
    BrowserModule,
    BrowserAnimationsModule,
    FeaturesModule,
    FormsModule,
    ReactiveFormsModule,
    LoginModule,
    HttpClientModule,
    RestaurantModule,
    PosModule,
    // ✅ Add ChatModule here
  
    RouterModule.forRoot(AppRoutes,{
      // useHash: true
    }),
    SidebarModule,
    NavbarModule,
    ToastrModule.forRoot({
      // timeOut: 10000,
      // positionClass: 'toast-bottom-right',
      // preventDuplicates: true,
    }),
    FooterModule,
    FixedPluginModule
  ],
  providers: [
    userService,
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true
    }
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }
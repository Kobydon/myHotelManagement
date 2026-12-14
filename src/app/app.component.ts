import { Component, OnInit, OnDestroy } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { userService } from './user.service';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit, OnDestroy {

  isUserLoggedIn = false;
  isAdmin = false;
  showChat = false;          // team chat bubble
  checking = false;

  private routerSubscription?: Subscription;

  constructor(
    private toastr: ToastrService,
    private router: Router,
    private userService: userService
  ) {}

  ngOnInit(): void {
    // Link from the desktop app ("…/?chat=<user id>"): remember it so the chat bubble
    // opens that person even if the page first has to go through sign-in.
    try {
      const chatWith = new URLSearchParams(window.location.search).get('chat');
      if (chatWith) sessionStorage.setItem('openChatWith', chatWith);
    } catch (e) {}
    // Check login status when app starts
    this.checkLoginStatus();

    // Check login status whenever navigation finishes
    this.routerSubscription = this.router.events
      .pipe(
        filter(event => event instanceof NavigationEnd)
      )
      .subscribe(() => {
        this.checkLoginStatus();
      });
  }

  private checkLoginStatus(): void {
    this.isUserLoggedIn =
      localStorage.getItem('isUserLoggedIn') === 'true';

    this.isAdmin =
      localStorage.getItem('isAdmin') === 'true';

    // chat bubble: only when signed in (a token exists) and not on the sign-in / sign-up pages
    const url = (this.router.url || '').toLowerCase();
    this.showChat = !!localStorage.getItem('id_token') &&
      !url.includes('login') && !url.includes('signup') && !url.includes('register');
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe();
  }
}

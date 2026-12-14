import { Component, OnInit, OnDestroy, ViewChild, ElementRef, ChangeDetectorRef, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, lastValueFrom } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { ChatService } from '../chat.service';
import { userService } from '../user.service';

/**
 * Live chat: a floating chat bubble on every page after sign-in.
 * - List of everyone in the app, who is online, unread counts.
 * - New messages, read ticks, who is online and call set-up all come from ONE quick
 *   check (/api/chat/updates) every 3 s (every second during a call set-up). This works
 *   however the server is hosted (Render, several workers...), unlike a live socket.
 */
@Component({
  selector: 'app-chat-widget',
  templateUrl: './chat-widget.component.html',
  styleUrls: ['./chat-widget.component.css']
})
export class ChatWidgetComponent implements OnInit, OnDestroy {
  private apiUrl = 'https://renderdemo-pnzm.onrender.com/api/chat';

  open = false;
  me: any = null;
  users: any[] = [];
  search = '';
  active: any = null;            // person whose conversation is open
  messages: any[] = [];
  draft = '';
  sending = false;
  loadingMessages = false;
  connected = false;
  typingUser = false;
  pendingFile: any = null;       // { data, name, type, size }
  readonly maxFileMB = 10;

  // small "live chat is now active" banner (closes for good)
  showBanner = localStorage.getItem('chatBannerClosed') !== 'yes';

  // ---- calls (WebRTC; the server only passes the call set-up messages)
  call: any = null;              // { state: 'calling'|'incoming'|'active', peer, video, startedAt }
  callSeconds = 0;
  muted = false;
  cameraOff = false;
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private pendingOffer: any = null;
  private pendingIce: any[] = [];
  private callTimer: any = null;
  private ringTimer: any = null;
  private ringTone: any = null;
  @ViewChild('remoteVideo') remoteVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('localVideo') localVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('remoteAudio') remoteAudio?: ElementRef<HTMLAudioElement>;
  private readonly iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];

  private subs: Subscription[] = [];
  private pollTimer: any = null;
  private lastId: number | null = null;     // newest message id we know about
  private ticking = false;
  private failures = 0;
  private stopped = false;
  private typingTimer: any = null;
  private seenIds = new Set<number>();

  @ViewChild('scrollBox') scrollBox?: ElementRef<HTMLDivElement>;

  constructor(
    private http: HttpClient,
    private chat: ChatService,
    private userSvc: userService,
    private toastr: ToastrService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone
  ) {}

  // ------------------------------------------------------------------ start / stop
  async ngOnInit(): Promise<void> {
    try {
      const res: any = await this.userSvc.getUser();
      this.me = Array.isArray(res) ? res[0] : res;
    } catch (e) {
      console.error('Chat: could not load the signed-in user', e);
      return;
    }
    if (!this.me?.id) return;

    await this.loadUsers();
    this.loadGroups();
    await this.tick();               // learns the newest message id
    this.schedule();
    this.openLinkedChat();
  }

  /** Opened from the desktop app's call button: show that person's conversation ready to call. */
  private openLinkedChat(): void {
    let id: string | null = null;
    try {
      id = sessionStorage.getItem('openChatWith');
      sessionStorage.removeItem('openChatWith');
    } catch (e) {}
    if (!id) return;
    const u = this.users.find(x => String(x.id) === id);
    if (!u) return;
    this.open = true;
    this.openConversation(u);
    this.toastr.info('Press 📞 for a voice call or 🎥 for a video call', `Call ${this.fullName(u)}`, { timeOut: 8000 });
  }

  /** Next quick check: 1 s while a call is being set up, 3 s normally, 10 s in a hidden tab. */
  private schedule(): void {
    if (this.stopped) return;
    clearTimeout(this.pollTimer);
    const settingUp = (this.call && this.call.state !== 'active') || (this.gcall && !this.gcall.startedAt);
    const ms = settingUp ? 1000 : (document.hidden ? 10000 : 3000);
    this.pollTimer = setTimeout(async () => { await this.tick(); this.schedule(); }, ms);
  }

  private async tick(): Promise<void> {
    if (this.ticking || !this.me) return;
    this.ticking = true;
    try {
      let url = `${this.apiUrl}/updates?`;
      if (this.lastId !== null) url += `since=${this.lastId}&`;
      if (this.active) url += `with=${this.active.id}`;
      const r: any = await lastValueFrom(this.http.get(url));
      this.zone.run(() => this.applyUpdates(r));
      this.failures = 0;
      this.connected = true;
    } catch (e) {
      this.failures++;
      if (this.failures >= 2) this.connected = false;
    } finally {
      this.ticking = false;
      this.cdr.detectChanges();
    }
  }

  private applyUpdates(r: any): void {
    if (!r) return;
    const first = this.lastId === null;
    if (typeof r.last_id === 'number') this.lastId = Math.max(this.lastId || 0, r.last_id);
    if (!first) (r.messages || []).forEach((m: any) => this.onIncoming(m));
    if (r.read_ids?.length) this.onRead({ message_ids: r.read_ids });
    const unread = r.unread || {};
    let unknown = false;
    this.users.forEach(u => {
      if (this.open && this.active && u.id === this.active.id) return;
      const n = unread[String(u.id)] || 0;
      if (n !== (u.unread || 0)) u.unread = n;
    });
    Object.keys(unread).forEach(k => { if (!this.users.some(u => String(u.id) === k)) unknown = true; });
    if (unknown) this.loadUsers();
    this.onOnline(r.online_ids || []);
    this.applyGroupUpdates(r.groups);
    (r.signals || []).forEach((s: any) => this.onSignal(s));
  }

  private onSignal(s: any): void {
    if (s?.data?.call_id || s?.kind === 'invite' || s?.kind === 'join' || s?.kind === 'leave') {
      this.onGroupSignal(s);
      return;
    }
    const d = { ...(s.data || {}), from: s.from };
    switch (s.kind) {
      case 'offer': this.onCallOffer(d); break;
      case 'answer': this.onCallAnswer(d); break;
      case 'ice': this.onCallIce(d); break;
      case 'decline': this.onCallGone(d, 'declined the call'); break;
      case 'end': this.onCallGone(d, 'ended the call'); break;
    }
  }

  /** Send a call set-up message to the other person (through the server). */
  private async signal(to: number, kind: string, data: any = {}): Promise<any> {
    try {
      return await lastValueFrom(this.http.post(`${this.apiUrl}/signal`, { to, kind, data }));
    } catch (e) {
      return null;
    }
  }

  ngOnDestroy(): void {
    this.stopped = true;
    if (this.call) this.hangUp(); else this.endCall(true);
    if (this.gcall) this.leaveGroupCall();
    this.subs.forEach(s => s.unsubscribe());
    clearTimeout(this.pollTimer);
    clearTimeout(this.typingTimer);
  }

  // ------------------------------------------------------------------ data
  async loadUsers(): Promise<void> {
    try {
      const list: any = await lastValueFrom(this.http.get(`${this.apiUrl}/users/online`));
      this.users = Array.isArray(list) ? list : [];
      if (this.active) {
        const fresh = this.users.find(u => u.id === this.active.id);
        if (fresh) this.active = { ...fresh, unread: 0 };
      }
      this.cdr.detectChanges();
    } catch (e) {
      console.error('Chat: could not load people', e);
    }
  }

  get totalUnread(): number {
    return this.users.reduce((n, u) => n + (u.unread || 0), 0) + this.groupUnread;
  }

  get filteredUsers(): any[] {
    const q = this.search.trim().toLowerCase();
    let list = this.isCustomer ? this.users : (this.tab === 'customers' ? this.customerUsers : this.staffUsers);
    if (!this.isCustomer && this.tab === 'staff' && this.dept) list = list.filter(u => (u.role || '') === this.dept);
    if (!q) return list;
    return list.filter(u =>
      this.fullName(u).toLowerCase().includes(q) || (u.role || '').toLowerCase().includes(q));
  }

  // ------------------------------------------------------------------ open / close
  toggle(): void {
    this.open = !this.open;
    if (this.open) {
      this.loadUsers();
      if (this.active) this.scrollDown();
    }
  }

  async openConversation(u: any): Promise<void> {
    this.activeGroup = null;
    this.active = { ...u };
    this.messages = [];
    this.typingUser = false;
    this.pendingFile = null;
    await this.loadMessages(true);
  }

  backToList(): void {
    this.active = null;
    this.messages = [];
    this.loadUsers();
  }

  private async loadMessages(showSpinner: boolean): Promise<void> {
    if (!this.active) return;
    const id = this.active.id;
    if (showSpinner) this.loadingMessages = true;
    try {
      const list: any = await lastValueFrom(this.http.get(`${this.apiUrl}/messages/${id}`));
      if (!this.active || this.active.id !== id) return;
      this.messages = Array.isArray(list) ? list : [];
      this.messages.forEach(m => this.seenIds.add(m.id));
      await this.markRead();
      this.scrollDown();
    } catch (e) {
      this.toastr.error('Could not load the conversation', 'Chat');
    } finally {
      this.loadingMessages = false;
      this.cdr.detectChanges();
    }
  }

  private async markRead(): Promise<void> {
    if (!this.active) return;
    const hasUnread = this.messages.some(m => m.sender_id === this.active.id && !m.read);
    const u = this.users.find(x => x.id === this.active.id);
    if (u) u.unread = 0;
    if (!hasUnread) return;
    try {
      await lastValueFrom(this.http.put(`${this.apiUrl}/messages/read-all/${this.active.id}`, {}));
      this.messages.forEach(m => { if (m.sender_id === this.active.id) m.read = true; });
    } catch (e) { /* not important */ }
  }

  // ------------------------------------------------------------------ live events
  private onIncoming(m: any): void {
    if (!m || !this.me) return;
    if (m.id && this.seenIds.has(m.id)) return;          // the same message can arrive twice
    if (m.id) this.seenIds.add(m.id);
    const other = m.sender_id === this.me.id ? m.receiver_id : m.sender_id;

    if (this.active && other === this.active.id) {
      this.messages.push(m);
      this.messages.sort((a, b) => (a.id || 0) - (b.id || 0));
      if (m.sender_id !== this.me.id) {
        this.typingUser = false;
        if (this.open) this.markRead(); else this.bumpUnread(other, m);
      }
      this.scrollDown();
    } else if (m.sender_id !== this.me.id) {
      this.bumpUnread(other, m);
    }
    this.cdr.detectChanges();
  }

  private bumpUnread(senderId: number, m: any): void {
    let u = this.users.find(x => x.id === senderId);
    if (!u) { this.loadUsers(); u = null; }
    if (u) {
      u.unread = (u.unread || 0) + 1;
      u.last_message_at = m.timestamp;
      this.users = [u, ...this.users.filter(x => x.id !== senderId)];
    }
    const who = m.sender_name || (u ? this.fullName(u) : 'someone');
    this.toastr.info(m.message ? this.preview(m.message) : '📎 sent you a file', `💬 ${who}`, { timeOut: 5000 });
    this.beep();
  }

  private onOnline(ids: any): void {
    const set = new Set((ids || []).map((x: any) => String(x)));
    this.users.forEach(u => u.online = set.has(String(u.id)) || !!u.recent);
    if (this.active) this.active.online = set.has(String(this.active.id)) || !!this.active.recent;
    this.cdr.detectChanges();
  }

  private onTyping(t: any): void {
    if (!this.active || !t || String(t.user_id) !== String(this.active.id)) return;
    this.typingUser = !!t.is_typing;
    clearTimeout(this.typingTimer);
    if (this.typingUser) this.typingTimer = setTimeout(() => { this.typingUser = false; this.cdr.detectChanges(); }, 4000);
    this.cdr.detectChanges();
  }

  private onRead(r: any): void {
    const ids: number[] = r?.message_ids || (r?.message_id ? [r.message_id] : []);
    this.messages.forEach(m => { if (ids.includes(m.id)) m.read = true; });
    this.cdr.detectChanges();
  }

  // ------------------------------------------------------------------ sending
  onDraftKey(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      this.send();
      return;
    }
  }

  async send(): Promise<void> {
    if (!this.active || this.sending) return;
    const text = this.draft.trim();
    if (!text && !this.pendingFile) return;
    const payload: any = { receiver_id: this.active.id, message: text };
    if (this.pendingFile) {
      payload.attachment_data = this.pendingFile.data;
      payload.attachment_name = this.pendingFile.name;
      payload.attachment_type = this.pendingFile.type;
      payload.attachment_size = this.pendingFile.size;
    }
    this.sending = true;
    try {
      const saved: any = await lastValueFrom(this.http.post(`${this.apiUrl}/messages`, payload));
      this.draft = '';
      this.pendingFile = null;
      this.onIncoming(saved);      // show it now (the live copy is ignored when it arrives)
    } catch (e: any) {
      this.toastr.error(e?.error?.error || 'Message not sent', 'Chat');
    } finally {
      this.sending = false;
      this.cdr.detectChanges();
    }
  }

  pickFile(ev: any): void {
    const f: File = ev?.target?.files?.[0];
    if (ev?.target) ev.target.value = '';
    if (!f) return;
    if (f.size > this.maxFileMB * 1024 * 1024) {
      this.toastr.warning(`${f.name} is larger than ${this.maxFileMB} MB`, 'File not added');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => this.zone.run(() => {
      this.pendingFile = { data: reader.result as string, name: f.name, type: f.type || 'application/octet-stream', size: f.size };
      this.cdr.detectChanges();
    });
    reader.readAsDataURL(f);
  }

  async openAttachment(m: any): Promise<void> {
    try {
      const a: any = await lastValueFrom(this.http.get(`${this.apiUrl}/messages/${m.id}/attachment`));
      const link = document.createElement('a');
      link.href = a.data;
      link.download = a.name || 'file';
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      this.toastr.error('Could not open the file', 'Chat');
    }
  }

  closeBanner(): void {
    this.showBanner = false;
    localStorage.setItem('chatBannerClosed', 'yes');
  }

  // ------------------------------------------------------------------ calls
  get inCall(): boolean { return !!this.call; }

  callTimeText(): string {
    const m = Math.floor(this.callSeconds / 60), s = this.callSeconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  private newPeer(peerId: number): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    pc.onicecandidate = ev => {
      if (ev.candidate) this.signal(peerId, 'ice', { candidate: ev.candidate.toJSON() });
    };
    pc.ontrack = ev => this.zone.run(() => {
      const stream = ev.streams[0];
      setTimeout(() => {
        if (this.remoteVideo?.nativeElement) this.remoteVideo.nativeElement.srcObject = stream;
        if (this.remoteAudio?.nativeElement) this.remoteAudio.nativeElement.srcObject = stream;
      }, 50);
    });
    pc.onconnectionstatechange = () => this.zone.run(() => {
      if (!this.call) return;
      if (pc.connectionState === 'connected' && this.call.state !== 'active') this.startTimer();
      if (pc.connectionState === 'failed') {
        this.toastr.error('The call could not connect. The network may be blocking calls.', 'Call');
        this.hangUp();
      }
    });
    return pc;
  }

  private async getMedia(video: boolean): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { width: 640, height: 480 } : false });
  }

  async startCall(video: boolean): Promise<void> {
    if (!this.active || this.call) return;
    if (!navigator.mediaDevices || !window.isSecureContext) {
      this.toastr.error('The browser blocks the microphone/camera on this address. Open the site with https:// '
        + 'or as http://localhost (an address like http://192.168.x.x will not work).', 'Call', { timeOut: 10000 });
      return;
    }
    if (!this.connected) {
      this.toastr.warning('Chat cannot reach the server right now - check the internet and try again', 'Call');
      return;
    }
    const peer = { ...this.active };
    this.call = { state: 'calling', peer, video };
    this.muted = false; this.cameraOff = false;
    try {
      this.localStream = await this.getMedia(video);
    } catch (e) {
      this.call = null;
      this.toastr.error(video ? 'Camera or microphone not available / not allowed' : 'Microphone not available / not allowed', 'Call');
      return;
    }
    this.showLocal();
    this.pc = this.newPeer(peer.id);
    this.localStream.getTracks().forEach(t => this.pc!.addTrack(t, this.localStream!));
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    const res: any = await this.signal(peer.id, 'offer',
      { from_name: this.fullName(this.me), sdp: { type: offer.type, sdp: offer.sdp }, video });
    if (!res || res.online === false) {
      this.endCall(false);
      this.toastr.warning(res ? `${this.fullName(peer)} is not online right now` : 'Could not reach the server', 'Call');
      return;
    }
    this.schedule();               // check every second while it rings
    this.ringTimer = setTimeout(() => this.zone.run(() => {
      if (this.call?.state === 'calling') {
        this.toastr.info(`${this.fullName(peer)} did not answer`, 'Call');
        this.hangUp();
      }
    }), 40000);
    this.cdr.detectChanges();
  }

  private onCallOffer(d: any): void {
    if (!d || !this.me) return;
    if (this.call || this.gcall) {                         // already on a call: busy
      if (this.gcall || !this.call.peer || this.call.peer.id !== d.from) this.signal(d.from, 'decline', { busy: true });
      return;
    }
    const peer = this.users.find(u => u.id === d.from) || { id: d.from, firstname: d.from_name || 'Someone' };
    this.pendingOffer = d;
    this.pendingIce = [];
    this.call = { state: 'incoming', peer, video: !!d.video };
    this.startRinging();
    this.schedule();
    this.cdr.detectChanges();
  }

  async acceptCall(): Promise<void> {
    if (!this.call || this.call.state !== 'incoming' || !this.pendingOffer) return;
    this.stopRinging();
    const d = this.pendingOffer;
    if (!navigator.mediaDevices || !window.isSecureContext) {
      this.toastr.error('This browser blocks the microphone on this address - open the site with https:// or localhost', 'Call');
      this.declineCall();
      return;
    }
    try {
      this.localStream = await this.getMedia(!!d.video);
    } catch (e) {
      this.toastr.error('Microphone/camera not available / not allowed', 'Call');
      this.declineCall();
      return;
    }
    this.call.state = 'connecting';
    this.showLocal();
    this.pc = this.newPeer(d.from);
    this.localStream.getTracks().forEach(t => this.pc!.addTrack(t, this.localStream!));
    await this.pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
    for (const c of this.pendingIce) { try { await this.pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
    this.pendingIce = [];
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.signal(d.from, 'answer', { sdp: { type: answer.type, sdp: answer.sdp } });
    this.cdr.detectChanges();
  }

  declineCall(): void {
    if (this.call && this.pendingOffer) {
      this.signal(this.pendingOffer.from, 'decline');
    }
    this.endCall(false);
  }

  private async onCallAnswer(d: any): Promise<void> {
    if (!this.pc || !this.call || d.from !== this.call.peer.id) return;
    clearTimeout(this.ringTimer);
    this.call.state = 'connecting';
    await this.pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
    for (const c of this.pendingIce) { try { await this.pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
    this.pendingIce = [];
    this.cdr.detectChanges();
  }

  private async onCallIce(d: any): Promise<void> {
    if (!d?.candidate || !this.call || d.from !== this.call.peer.id) return;
    if (this.pc && this.pc.remoteDescription) {
      try { await this.pc.addIceCandidate(new RTCIceCandidate(d.candidate)); } catch (e) {}
    } else {
      this.pendingIce.push(d.candidate);
    }
  }

  private onCallGone(d: any, what: string): void {
    if (!this.call || d?.from !== this.call.peer.id) return;
    const name = this.fullName(this.call.peer);
    this.endCall(false);
    this.toastr.info(d?.busy ? `${name} is on another call` : `${name} ${what}`, 'Call');
  }

  hangUp(): void {
    if (this.call) {
      this.signal(this.call.peer.id, 'end');
    }
    this.endCall(false);
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.localStream?.getAudioTracks().forEach(t => t.enabled = !this.muted);
  }

  toggleCamera(): void {
    this.cameraOff = !this.cameraOff;
    this.localStream?.getVideoTracks().forEach(t => t.enabled = !this.cameraOff);
  }

  private showLocal(): void {
    setTimeout(() => {
      if (this.localVideo?.nativeElement && this.localStream) this.localVideo.nativeElement.srcObject = this.localStream;
    }, 50);
  }

  private startTimer(): void {
    if (!this.call) return;
    this.call.state = 'active';
    this.call.startedAt = Date.now();
    this.callSeconds = 0;
    clearInterval(this.callTimer);
    this.callTimer = setInterval(() => this.zone.run(() => {
      this.callSeconds = Math.floor((Date.now() - (this.call?.startedAt || Date.now())) / 1000);
      this.cdr.detectChanges();
    }), 1000);
  }

  private startRinging(): void {
    this.stopRinging();
    this.beep();
    this.ringTone = setInterval(() => this.beep(), 1500);
    this.ringTimer = setTimeout(() => this.zone.run(() => {
      if (this.call?.state === 'incoming') this.endCall(false);
    }), 45000);
  }

  private stopRinging(): void {
    clearInterval(this.ringTone);
    this.ringTone = null;
  }

  private endCall(silent: boolean): void {
    this.stopRinging();
    clearTimeout(this.ringTimer);
    clearInterval(this.callTimer);
    try { this.pc?.close(); } catch (e) {}
    this.pc = null;
    this.localStream?.getTracks().forEach(t => t.stop());
    this.localStream = null;
    this.pendingOffer = null;
    this.pendingIce = [];
    this.call = null;
    this.callSeconds = 0;
    if (!silent) this.cdr.detectChanges();
  }


  // ==================================================================================
  // STAFF / CUSTOMERS TABS and GROUP CHATS (staff only)
  // ==================================================================================
  tab: 'staff' | 'customers' | 'groups' = 'staff';
  dept = '';                         // staff list: '' = all departments, else a role
  groupDept = '';                    // same, when picking people for a group

  /** Departments = the staff roles present, e.g. digital_printing, large_format, accountant… */
  get departments(): string[] {
    return Array.from(new Set(this.staffUsers.map(u => u.role || '').filter(r => !!r))).sort();
  }
  groups: any[] = [];
  activeGroup: any = null;           // group whose conversation is open
  groupMessages: any[] = [];
  groupForm: any = null;             // { id?: number, name: string, ids: Set<number> } while creating / editing
  groupSearch = '';
  private groupLast: { [gid: string]: number } = {};
  private groupSeen = new Set<number>();

  get isCustomer(): boolean { return (this.me?.roles || this.me?.role || '') === 'customer'; }
  get staffUsers(): any[] { return this.users.filter(u => !u.is_customer && u.role !== 'customer'); }
  get customerUsers(): any[] { return this.users.filter(u => u.is_customer || u.role === 'customer'); }
  get staffUnread(): number { return this.staffUsers.reduce((n, u) => n + (u.unread || 0), 0); }
  get customerUnread(): number { return this.customerUsers.reduce((n, u) => n + (u.unread || 0), 0); }
  get groupUnread(): number { return this.groups.reduce((n, g) => n + (g.unread || 0), 0); }

  setTab(t: 'staff' | 'customers' | 'groups'): void {
    this.tab = t;
    if (t === 'groups') this.loadGroups();
  }

  async loadGroups(): Promise<void> {
    if (this.isCustomer) return;
    try {
      const list: any = await lastValueFrom(this.http.get(`${this.apiUrl}/groups`));
      this.groups = Array.isArray(list) ? list : [];
      this.groups.forEach(g => { if (this.groupLast[g.id] === undefined) this.groupLast[g.id] = g.last_id || 0; });
      if (this.activeGroup) {
        const fresh = this.groups.find(g => g.id === this.activeGroup.id);
        if (fresh) this.activeGroup = { ...fresh, unread: 0 }; else this.closeGroup();
      }
      this.cdr.detectChanges();
    } catch (e) {
      console.error('Chat: could not load groups', e);
    }
  }

  private applyGroupUpdates(map: any): void {
    if (!map || this.isCustomer) return;
    let unknown = false;
    Object.keys(map).forEach(k => {
      const info = map[k] || {};
      const g = this.groups.find(x => String(x.id) === k);
      if (!g) { unknown = true; return; }
      const before = this.groupLast[k] ?? (info.last_id || 0);
      if (this.activeGroup && String(this.activeGroup.id) === k && this.open) {
        if ((info.last_id || 0) > before) this.loadGroupMessages(false);
        g.unread = 0;
      } else {
        if ((info.unread || 0) > (g.unread || 0) && (info.last_id || 0) > before) {
          this.toastr.info('New message', `👥 ${g.name}`, { timeOut: 4000 });
          this.beep();
        }
        g.unread = info.unread || 0;
      }
      this.groupLast[k] = info.last_id || 0;
    });
    if (unknown || this.groups.some(g => map[String(g.id)] === undefined)) this.loadGroups();
  }

  async openGroup(g: any): Promise<void> {
    this.active = null;
    this.activeGroup = { ...g };
    this.groupMessages = [];
    this.pendingFile = null;
    this.draft = '';
    await this.loadGroupMessages(true);
  }

  closeGroup(): void {
    this.activeGroup = null;
    this.groupMessages = [];
    this.loadGroups();
  }

  private async loadGroupMessages(showSpinner: boolean): Promise<void> {
    if (!this.activeGroup) return;
    const gid = this.activeGroup.id;
    const lastHave = this.groupMessages.length ? this.groupMessages[this.groupMessages.length - 1].id : 0;
    if (showSpinner) this.loadingMessages = true;
    try {
      const list: any = await lastValueFrom(this.http.get(
        `${this.apiUrl}/groups/${gid}/messages` + (lastHave ? `?after=${lastHave}` : '')));
      if (!this.activeGroup || this.activeGroup.id !== gid) return;
      (Array.isArray(list) ? list : []).forEach((m: any) => {
        if (!this.groupSeen.has(m.id)) { this.groupSeen.add(m.id); this.groupMessages.push(m); }
      });
      this.groupMessages.sort((a, b) => a.id - b.id);
      const last = this.groupMessages.length ? this.groupMessages[this.groupMessages.length - 1].id : 0;
      this.groupLast[gid] = Math.max(this.groupLast[gid] || 0, last);
      const g = this.groups.find(x => x.id === gid);
      if (g) g.unread = 0;
      this.http.put(`${this.apiUrl}/groups/${gid}/read`, {}).subscribe({ error: () => {} });
      this.scrollDown();
    } catch (e) {
      this.toastr.error('Could not load the group conversation', 'Chat');
    } finally {
      this.loadingMessages = false;
      this.cdr.detectChanges();
    }
  }

  async sendGroup(): Promise<void> {
    if (!this.activeGroup || this.sending) return;
    const text = this.draft.trim();
    if (!text && !this.pendingFile) return;
    const payload: any = { message: text };
    if (this.pendingFile) {
      payload.attachment_data = this.pendingFile.data;
      payload.attachment_name = this.pendingFile.name;
      payload.attachment_type = this.pendingFile.type;
      payload.attachment_size = this.pendingFile.size;
    }
    this.sending = true;
    try {
      const saved: any = await lastValueFrom(this.http.post(`${this.apiUrl}/groups/${this.activeGroup.id}/messages`, payload));
      this.draft = '';
      this.pendingFile = null;
      if (saved?.id && !this.groupSeen.has(saved.id)) { this.groupSeen.add(saved.id); this.groupMessages.push(saved); }
      this.groupLast[this.activeGroup.id] = Math.max(this.groupLast[this.activeGroup.id] || 0, saved?.id || 0);
      this.scrollDown();
    } catch (e: any) {
      this.toastr.error(e?.error?.error || 'Message not sent', 'Chat');
    } finally {
      this.sending = false;
      this.cdr.detectChanges();
    }
  }

  onGroupDraftKey(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); this.sendGroup(); }
  }

  async openGroupAttachment(m: any): Promise<void> {
    try {
      const a: any = await lastValueFrom(this.http.get(`${this.apiUrl}/group_messages/${m.id}/attachment`));
      const link = document.createElement('a');
      link.href = a.data; link.download = a.name || 'file'; link.target = '_blank';
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
    } catch (e) {
      this.toastr.error('Could not open the file', 'Chat');
    }
  }

  memberNames(g: any): string {
    return (g?.members || []).filter((m: any) => m.id !== this.me?.id).map((m: any) => this.fullName(m)).join(', ');
  }

  // ---- create / edit a group
  newGroup(): void {
    this.groupForm = { name: '', ids: new Set<number>() };
    this.groupSearch = '';
    this.groupDept = '';
  }

  editGroup(): void {
    if (!this.activeGroup) return;
    this.groupForm = { id: this.activeGroup.id, name: this.activeGroup.name,
      ids: new Set<number>((this.activeGroup.members || []).map((m: any) => m.id).filter((id: number) => id !== this.me?.id)) };
    this.groupSearch = '';
  }

  get groupCandidates(): any[] {
    const q = this.groupSearch.trim().toLowerCase();
    return this.staffUsers.filter(u => (!this.groupDept || (u.role || '') === this.groupDept) &&
      (!q || this.fullName(u).toLowerCase().includes(q) || (u.role || '').toLowerCase().includes(q)));
  }

  toggleMember(u: any): void {
    if (!this.groupForm) return;
    if (this.groupForm.ids.has(u.id)) this.groupForm.ids.delete(u.id); else this.groupForm.ids.add(u.id);
  }

  async saveGroup(): Promise<void> {
    const f = this.groupForm;
    if (!f) return;
    if (!f.name.trim()) { this.toastr.warning('Give the group a name', 'Group'); return; }
    try {
      if (!f.id) {
        if (!f.ids.size) { this.toastr.warning('Pick at least one person', 'Group'); return; }
        const g: any = await lastValueFrom(this.http.post(`${this.apiUrl}/groups`, { name: f.name.trim(), member_ids: Array.from(f.ids) }));
        this.groupForm = null;
        await this.loadGroups();
        this.tab = 'groups';
        if (g?.id) this.openGroup(g);
      } else {
        const before = new Set<number>((this.activeGroup?.members || []).map((m: any) => m.id));
        const add = Array.from(f.ids).filter((id: any) => !before.has(id));
        const remove = Array.from(before).filter((id: any) => id !== this.me?.id && !f.ids.has(id));
        const g: any = await lastValueFrom(this.http.put(`${this.apiUrl}/groups/${f.id}`, { name: f.name.trim(), add, remove }));
        this.groupForm = null;
        if (g?.id) this.activeGroup = { ...g, unread: 0 };
        await this.loadGroups();
        this.loadGroupMessages(false);
      }
    } catch (e: any) {
      this.toastr.error(e?.error?.error || 'Could not save the group', 'Group');
    }
  }

  async leaveGroup(): Promise<void> {
    if (!this.activeGroup || !confirm(`Leave the group "${this.activeGroup.name}"?`)) return;
    try {
      await lastValueFrom(this.http.post(`${this.apiUrl}/groups/${this.activeGroup.id}/leave`, {}));
      this.closeGroup();
    } catch (e) {
      this.toastr.error('Could not leave the group', 'Group');
    }
  }

  // ==================================================================================
  // GROUP CALLS (up to 10 people; everyone connects to everyone)
  // Signals carry data.call_id, so they never mix with one-to-one calls.
  //   invite -> (others) join -> people already in the call send offer -> answer, ice
  //   leave  -> drop that person;  decline -> "X declined"
  // ==================================================================================
  gcall: any = null;      // { id, group, video, state: 'ringing'|'active', from, fromName, startedAt }
  gpeers: any[] = [];     // [{ id, name, pc, stream, pendingIce, remoteSet }]
  gmuted = false;
  gcamOff = false;
  private gstream: MediaStream | null = null;
  private gRingTimer: any = null;
  private gTimer: any = null;
  gSeconds = 0;

  get inGroupCall(): boolean { return !!this.gcall; }

  private groupMemberIds(g: any): number[] {
    return (g?.members || []).map((m: any) => m.id).filter((id: number) => id !== this.me?.id);
  }

  private async gMedia(video: boolean): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({ audio: true,
      video: video ? { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 } } : false });
  }

  async startGroupCall(video: boolean): Promise<void> {
    const g = this.activeGroup;
    if (!g || this.call || this.gcall) return;
    if (!navigator.mediaDevices || !window.isSecureContext) {
      this.toastr.error('The browser blocks the microphone/camera on this address - use https:// or localhost', 'Call');
      return;
    }
    try { this.gstream = await this.gMedia(video); } catch (e) {
      this.toastr.error(video ? 'Camera or microphone not available / not allowed' : 'Microphone not available / not allowed', 'Call');
      return;
    }
    const id = `g${g.id}-${Date.now()}-${this.me.id}`;
    this.gcall = { id, group: { id: g.id, name: g.name, members: g.members }, video, state: 'active', startedAt: 0 };
    this.gpeers = []; this.gmuted = false; this.gcamOff = false;
    this.gShowLocal();
    const data = { call_id: id, group_id: g.id, group_name: g.name, from_name: this.fullName(this.me), video };
    await Promise.all(this.groupMemberIds(g).map(uid => this.signal(uid, 'invite', data)));
    this.toastr.info('Calling the group… people join as they answer', `👥 ${g.name}`, { timeOut: 4000 });
    this.schedule();
    this.cdr.detectChanges();
  }

  private onGroupSignal(s: any): void {
    const d = s.data || {};
    const from = s.from;
    if (s.kind === 'invite') {
      if (this.call || this.gcall) { this.signal(from, 'decline', { call_id: d.call_id, busy: true }); return; }
      this.gcall = { id: d.call_id, group: { id: d.group_id, name: d.group_name }, video: !!d.video,
                     state: 'ringing', from, fromName: d.from_name };
      this.startRinging();
      clearTimeout(this.gRingTimer);
      this.gRingTimer = setTimeout(() => this.zone.run(() => {
        if (this.gcall?.state === 'ringing') this.gEnd(false);
      }), 45000);
      this.schedule();
      this.cdr.detectChanges();
      return;
    }
    if (!this.gcall || d.call_id !== this.gcall.id) {
      if (s.kind === 'offer') this.signal(from, 'decline', { call_id: d.call_id, busy: true });
      return;
    }
    if (s.kind === 'join' && this.gcall.state === 'active') this.gOnJoin(from, d);
    else if (s.kind === 'offer' && this.gcall.state === 'active') this.gOnOffer(from, d);
    else if (s.kind === 'answer') this.gOnAnswer(from, d);
    else if (s.kind === 'ice') this.gOnIce(from, d);
    else if (s.kind === 'leave') this.gDrop(from);
    else if (s.kind === 'decline') {
      if (d.full) { this.toastr.warning('The group call is full (10 people)', 'Call'); this.gEnd(false); }
      else this.toastr.info(`${this.gName(from, d)} ${d.busy ? 'is busy' : 'declined'}`, 'Group call');
    }
  }

  private gName(id: number, d?: any): string {
    const u = this.users.find(x => x.id === id) || (this.gcall?.group?.members || []).find((m: any) => m.id === id);
    return u ? this.fullName(u) : (d?.from_name || 'Someone');
  }

  async joinGroupCall(): Promise<void> {
    const c = this.gcall;
    if (!c || c.state !== 'ringing') return;
    this.stopRinging();
    clearTimeout(this.gRingTimer);
    try { this.gstream = await this.gMedia(c.video); } catch (e) {
      this.toastr.error('Microphone/camera not available / not allowed', 'Call');
      this.declineGroupCall();
      return;
    }
    c.state = 'active';
    this.gShowLocal();
    let members = this.groups.find(g => g.id === c.group.id)?.members;
    if (!members) { await this.loadGroups(); members = this.groups.find(g => g.id === c.group.id)?.members || []; }
    c.group.members = members;
    const data = { call_id: c.id, from_name: this.fullName(this.me), video: c.video };
    await Promise.all(this.groupMemberIds(c.group).map(uid => this.signal(uid, 'join', data)));
    this.schedule();
    this.cdr.detectChanges();
  }

  declineGroupCall(): void {
    if (this.gcall?.from) this.signal(this.gcall.from, 'decline', { call_id: this.gcall.id });
    this.gEnd(false);
  }

  private gPeer(id: number, name: string): any {
    let p = this.gpeers.find(x => x.id === id);
    if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    p = { id, name, pc, stream: null, pendingIce: [], remoteSet: false };
    this.gstream?.getTracks().forEach(t => pc.addTrack(t, this.gstream!));
    pc.onicecandidate = ev => {
      if (ev.candidate && this.gcall) this.signal(id, 'ice', { call_id: this.gcall.id, candidate: ev.candidate.toJSON() });
    };
    pc.ontrack = ev => this.zone.run(() => {
      p.stream = ev.streams[0];
      this.cdr.detectChanges();
      setTimeout(() => this.gAttach(), 30);
    });
    pc.onconnectionstatechange = () => this.zone.run(() => {
      if (pc.connectionState === 'connected' && this.gcall && !this.gcall.startedAt) this.gStartTimer();
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.gDrop(id, true);
      this.cdr.detectChanges();
    });
    this.gpeers.push(p);
    return p;
  }

  private async gOnJoin(from: number, d: any): Promise<void> {
    if (this.gpeers.some(x => x.id === from)) return;
    if (this.gpeers.length + 1 >= 10) { this.signal(from, 'decline', { call_id: this.gcall.id, full: true }); return; }
    const p = this.gPeer(from, d.from_name || this.gName(from));
    const offer = await p.pc.createOffer();
    await p.pc.setLocalDescription(offer);
    this.signal(from, 'offer', { call_id: this.gcall.id, from_name: this.fullName(this.me),
                                 sdp: { type: offer.type, sdp: offer.sdp } });
    this.toastr.info(`${p.name} joined`, 'Group call', { timeOut: 2500 });
  }

  private async gOnOffer(from: number, d: any): Promise<void> {
    const p = this.gPeer(from, d.from_name || this.gName(from));
    if (p.pc.signalingState === 'have-local-offer') {
      // both sent an offer at the same moment: the lower id keeps its own offer
      if (this.me.id < from) return;
      await p.pc.setLocalDescription({ type: 'rollback' } as any);
    }
    await p.pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
    p.remoteSet = true;
    for (const c of p.pendingIce) { try { await p.pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
    p.pendingIce = [];
    const answer = await p.pc.createAnswer();
    await p.pc.setLocalDescription(answer);
    this.signal(from, 'answer', { call_id: this.gcall.id, sdp: { type: answer.type, sdp: answer.sdp } });
  }

  private async gOnAnswer(from: number, d: any): Promise<void> {
    const p = this.gpeers.find(x => x.id === from);
    if (!p || p.remoteSet) return;
    await p.pc.setRemoteDescription(new RTCSessionDescription(d.sdp));
    p.remoteSet = true;
    for (const c of p.pendingIce) { try { await p.pc.addIceCandidate(new RTCIceCandidate(c)); } catch (e) {} }
    p.pendingIce = [];
  }

  private async gOnIce(from: number, d: any): Promise<void> {
    if (!d.candidate) return;
    const p = this.gpeers.find(x => x.id === from);
    if (!p) return;
    if (p.remoteSet) { try { await p.pc.addIceCandidate(new RTCIceCandidate(d.candidate)); } catch (e) {} }
    else p.pendingIce.push(d.candidate);
  }

  private gDrop(id: number, quiet = false): void {
    const p = this.gpeers.find(x => x.id === id);
    if (!p) return;
    try { p.pc.close(); } catch (e) {}
    this.gpeers = this.gpeers.filter(x => x.id !== id);
    if (!quiet) this.toastr.info(`${p.name} left`, 'Group call', { timeOut: 2500 });
    this.cdr.detectChanges();
  }

  leaveGroupCall(): void {
    const c = this.gcall;
    if (!c) return;
    const ids = new Set<number>(this.gpeers.map(p => p.id));
    this.groupMemberIds(c.group).forEach(id => ids.add(id));
    ids.forEach(id => this.signal(id, 'leave', { call_id: c.id }));
    this.gEnd(false);
  }

  toggleGroupMute(): void {
    this.gmuted = !this.gmuted;
    this.gstream?.getAudioTracks().forEach(t => t.enabled = !this.gmuted);
  }

  toggleGroupCamera(): void {
    this.gcamOff = !this.gcamOff;
    this.gstream?.getVideoTracks().forEach(t => t.enabled = !this.gcamOff);
  }

  gTimeText(): string {
    const m = Math.floor(this.gSeconds / 60), s = this.gSeconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  private gStartTimer(): void {
    this.gcall.startedAt = Date.now();
    clearInterval(this.gTimer);
    this.gTimer = setInterval(() => this.zone.run(() => {
      this.gSeconds = Math.floor((Date.now() - (this.gcall?.startedAt || Date.now())) / 1000);
      this.cdr.detectChanges();
    }), 1000);
  }

  private gShowLocal(): void {
    setTimeout(() => {
      const el = document.getElementById('gLocalVideo') as HTMLVideoElement | null;
      if (el && this.gstream) el.srcObject = this.gstream;
    }, 50);
  }

  private gAttach(): void {
    this.gpeers.forEach(p => {
      const el = document.getElementById('gPeer' + p.id) as HTMLMediaElement | null;
      if (el && p.stream && el.srcObject !== p.stream) el.srcObject = p.stream;
    });
  }

  private gEnd(silent: boolean): void {
    this.stopRinging();
    clearTimeout(this.gRingTimer);
    clearInterval(this.gTimer);
    this.gpeers.forEach(p => { try { p.pc.close(); } catch (e) {} });
    this.gpeers = [];
    this.gstream?.getTracks().forEach(t => t.stop());
    this.gstream = null;
    this.gcall = null;
    this.gSeconds = 0;
    if (!silent) this.cdr.detectChanges();
  }

  // ------------------------------------------------------------------ helpers
  roomFor(otherId: number): string {
    const a = Math.min(this.me.id, otherId), b = Math.max(this.me.id, otherId);
    return `chat_${a}_${b}`;
  }

  fullName(u: any): string {
    return `${u?.firstname || ''} ${u?.lastname || ''}`.trim() || u?.email || 'User';
  }

  initials(u: any): string {
    const n = this.fullName(u).split(' ').filter(Boolean);
    return ((n[0]?.[0] || '') + (n[1]?.[0] || '')).toUpperCase() || '?';
  }

  roleLabel(role: string): string {
    return (role || '').replace(/_/g, ' ');
  }

  preview(text: string): string {
    return text.length > 60 ? text.slice(0, 57) + '…' : text;
  }

  timeOf(ts: string): string {
    if (!ts) return '';
    const d = new Date(ts.endsWith('Z') || ts.includes('+') ? ts : ts + 'Z');   // server time is UTC
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    return sameDay
      ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString([], { day: '2-digit', month: 'short' }) + ' ' +
        d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  sizeText(n: number): string {
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }

  trackById(_: number, m: any): any { return m.id; }

  private scrollDown(): void {
    setTimeout(() => {
      const el = this.scrollBox?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  private beep(): void {
    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.05;
      o.connect(g); g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.15);
    } catch (e) { /* sound is optional */ }
  }
}

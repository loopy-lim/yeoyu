#import "BrowserRuntime.h"
#import "YeoyuWebSessions.h"
#import "YeoyuWindow.h"
#import <WebKit/WebKit.h>
#import <sqlite3.h>

namespace {
using Operation = int (^)(sqlite3 *db, NSString **result);

int query(sqlite3 *db, const char *sql, NSArray<NSString *> *args, NSString **result = nullptr) {
  sqlite3_stmt *statement = nullptr;
  int rc = sqlite3_prepare_v2(db, sql, -1, &statement, nullptr);
  int index = 1;
  for (NSString *arg in args) {
    if (rc != SQLITE_OK) break;
    rc = sqlite3_bind_text64(statement, index++, arg.UTF8String, [arg lengthOfBytesUsingEncoding:NSUTF8StringEncoding],
                             SQLITE_TRANSIENT, SQLITE_UTF8);
  }
  if (rc == SQLITE_OK) {
    rc = sqlite3_step(statement);
    if (rc == SQLITE_ROW && result) {
      const unsigned char *bytes = sqlite3_column_text(statement, 0);
      *result = bytes ? [[NSString alloc] initWithBytes:bytes length:sqlite3_column_bytes(statement, 0)
                                               encoding:NSUTF8StringEncoding] : nil;
      rc = *result ? SQLITE_OK : SQLITE_CORRUPT;
    } else if (rc == SQLITE_DONE) rc = SQLITE_OK;
  }
  sqlite3_finalize(statement);
  return rc;
}

int put(sqlite3 *db, NSString *key, NSString *value) {
  return query(db, "INSERT OR REPLACE INTO browser(k,v) VALUES(?,?)", @[key, value]);
}

bool protectSnapshotSpaces(NSMutableSet<NSString *> *retired, NSString *snapshot) {
  NSDictionary *root = [NSJSONSerialization JSONObjectWithData:[snapshot dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nullptr];
  if (![root isKindOfClass:NSDictionary.class]) return false;
  NSArray *spaces = root[@"workspaces"];
  if (![spaces isKindOfClass:NSArray.class] || !spaces.count) return false;
  for (NSDictionary *space in spaces) {
    if (![space isKindOfClass:NSDictionary.class]) return false;
    NSString *identifier = space[@"id"], *context = space[@"contextKey"] ?: @"";
    if (![identifier isKindOfClass:NSString.class] || !identifier.length || ![context isKindOfClass:NSString.class]) return false;
    [retired removeObject:[NSString stringWithFormat:@"%@:%@", identifier, context]];
  }
  return true;
}

int transaction(sqlite3 *db, int (^body)(void)) {
  int rc = sqlite3_exec(db, "BEGIN IMMEDIATE", nullptr, nullptr, nullptr);
  if (rc != SQLITE_OK) return rc;
  rc = body();
  if (rc == SQLITE_OK) rc = sqlite3_exec(db, "COMMIT", nullptr, nullptr, nullptr);
  if (rc != SQLITE_OK) sqlite3_exec(db, "ROLLBACK", nullptr, nullptr, nullptr);
  return rc;
}
}

@implementation BrowserRuntime {
  dispatch_queue_t _storage;
  sqlite3 *_database;
  BOOL _scanningStores, _invalidated;
  NSUInteger _retentionGeneration;
}

RCT_EXPORT_MODULE(BrowserRuntime)

+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

- (instancetype)init {
  if ((self = [super initWithDisabledObservation])) {
    _storage = dispatch_queue_create("dev.yeoyu.browser.storage", DISPATCH_QUEUE_SERIAL);
    for (NSString *event in @[UIKeyboardDidChangeFrameNotification, UIKeyboardDidHideNotification]) {
      [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(keyboardChanged:) name:event object:nil];
    }
    for (NSString *event in @[YeoyuLinkMenuRequested, YeoyuPageLoadFailed]) {
      [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(browserEvent:) name:event object:nil];
    }
  }
  return self;
}

- (void)dealloc {
  if (_database) sqlite3_close(_database);
}

- (NSArray<NSString *> *)supportedEvents {
  return @[@"BrowserCommand", @"BrowserInputKey", @"BrowserInputViewportChanged", YeoyuLinkMenuRequested, YeoyuPageLoadFailed];
}

- (NSDictionary *)inputViewport {
  UIWindow *window = YeoyuWindow.browserWindow;
  CGFloat bottom = CGRectGetMaxY(window.bounds) - window.safeAreaInsets.bottom;
  CGRect frame = window.keyboardLayoutGuide.layoutFrame;
  CGFloat top = CGRectIsEmpty(frame) ? bottom : CGRectGetMinY(frame);
  return @{@"scope": @"main", @"keyboardInset": @(MAX(0, bottom - top)), @"visibleHeight": @(MIN(bottom, top))};
}

- (void)keyboardChanged:(NSNotification *)note {
  [self sendEventWithName:@"BrowserInputViewportChanged" body:[self inputViewport]];
}

RCT_EXPORT_METHOD(getInputViewport:(NSString *)scope resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  NSData *data = [NSJSONSerialization dataWithJSONObject:[self inputViewport] options:0 error:nullptr];
  resolve([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]);
}

- (void)browserEvent:(NSNotification *)event { [self sendEventWithName:event.name body:event.userInfo]; }

- (void)invalidate {
  _invalidated = YES;
  ++_retentionGeneration;
  [NSNotificationCenter.defaultCenter removeObserver:self];
  [YeoyuWebSessions reconcileTabs:@[] workspaces:@[]];
  [super invalidate];
}

RCT_EXPORT_METHOD(consumeContentContext:(NSString *)requestID target:(NSString *)target resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  NSString *url = [target isEqualToString:@"link"] ? [YeoyuWebSessions consumeLink:requestID] : nil;
  if (url) resolve(url);
  else reject(@"CONTEXT", @"This link is no longer available", nil);
}

- (BOOL)openStore:(NSError **)error {
  if (_database) return YES;
  NSFileManager *fm = NSFileManager.defaultManager;
  NSURL *base = [fm URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask
                  appropriateForURL:nil create:YES error:error];
  if (!base) return NO;
  NSURL *dir = [base URLByAppendingPathComponent:@"Yeoyu" isDirectory:YES];
  if (![fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:error]) return NO;
  NSURL *file = [dir URLByAppendingPathComponent:@"browser.sqlite3"];
  int rc = sqlite3_open_v2(file.fileSystemRepresentation, &_database,
                           SQLITE_OPEN_CREATE | SQLITE_OPEN_READWRITE, nullptr);
  if (rc == SQLITE_OK) {
    sqlite3_busy_timeout(_database, 3000);
    rc = sqlite3_exec(_database, "PRAGMA synchronous=FULL; PRAGMA fullfsync=ON;"
                      "CREATE TABLE IF NOT EXISTS browser(k TEXT PRIMARY KEY NOT NULL,v TEXT NOT NULL)",
                      nullptr, nullptr, nullptr);
  }
  if (rc == SQLITE_OK) return YES;
  *error = [NSError errorWithDomain:@"YeoyuStorage" code:rc userInfo:@{NSLocalizedDescriptionKey: @(sqlite3_errstr(rc))}];
  sqlite3_close(_database);
  _database = nullptr;
  return NO;
}

- (void)store:(Operation)operation resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  dispatch_async(_storage, ^{
    NSError *error = nil;
    if (![self openStore:&error]) {
      reject(@"STORAGE", error.localizedDescription, error);
      return;
    }
    NSString *result = nil;
    int rc = operation(self->_database, &result);
    if (rc == SQLITE_OK) resolve(result);
    else reject(@"STORAGE", @(sqlite3_errstr(rc)), nil);
  });
}

- (void)readKey:(NSString *)key resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  [self store:^int(sqlite3 *db, NSString **result) {
    return query(db, "SELECT v FROM browser WHERE k=?", @[key], result);
  } resolve:resolve reject:reject];
}

- (void)writeKey:(NSString *)key value:(NSString *)value resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  [self store:^int(sqlite3 *db, NSString **result) { return put(db, key, value); } resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(readSnapshot:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self readKey:@"snapshot" resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(readLastGoodSnapshot:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self readKey:@"snapshot.lastGood" resolve:resolve reject:reject];
}
- (void)pruneRetiredStores {
  if (_invalidated) return;
  NSUInteger generation = ++_retentionGeneration;
  if (_scanningStores) return;
  NSMutableSet *retired = [[YeoyuWebSessions retiredSpaces] mutableCopy];
  if (!retired.count) return;
  _scanningStores = YES;
  dispatch_async(_storage, ^{
    NSString *primary = nil, *backup = nil;
    NSError *error = nil;
    bool valid = [self openStore:&error] &&
      query(self->_database, "SELECT v FROM browser WHERE k='snapshot'", @[], &primary) == SQLITE_OK && primary &&
      query(self->_database, "SELECT v FROM browser WHERE k='snapshot.lastGood'", @[], &backup) == SQLITE_OK &&
      protectSnapshotSpaces(retired, primary) && (!backup || protectSnapshotSpaces(retired, backup));
    dispatch_async(dispatch_get_main_queue(), ^{
      self->_scanningStores = NO;
      if (generation != self->_retentionGeneration) [self pruneRetiredStores];
      else if (valid) [YeoyuWebSessions removeRetiredSpaces:retired];
    });
  });
}

RCT_EXPORT_METHOD(saveSnapshot:(NSString *)json resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self store:^int(sqlite3 *db, NSString **result) {
    return transaction(db, ^int{
      int rc = query(db, "INSERT OR REPLACE INTO browser(k,v) SELECT 'snapshot.lastGood',v FROM browser WHERE k='snapshot'", @[]);
      return rc == SQLITE_OK ? put(db, @"snapshot", json) : rc;
    });
  } resolve:^(id value) {
    dispatch_async(dispatch_get_main_queue(), ^{ [self pruneRetiredStores]; });
    resolve(value);
  } reject:reject];
}
RCT_EXPORT_METHOD(quarantineSnapshot:(NSString *)json resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self store:^int(sqlite3 *db, NSString **result) {
    return transaction(db, ^int{
      int rc = put(db, [@"snapshot.corrupt." stringByAppendingString:NSUUID.UUID.UUIDString], json);
      return rc == SQLITE_OK ? query(db, "DELETE FROM browser WHERE k='snapshot' AND v=?", @[json]) : rc;
    });
  } resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(readUiPreferences:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self readKey:@"preferences" resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(saveUiPreferences:(NSString *)json resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self writeKey:@"preferences" value:json resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(readHistory:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self readKey:@"history" resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(saveHistory:(NSString *)json resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self writeKey:@"history" value:json resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(readSitePermissions:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self readKey:@"site.permissions" resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(saveSitePermissions:(NSString *)json resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self writeKey:@"site.permissions" value:json resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(readFavicon:(NSString *)host resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self readKey:[@"favicon." stringByAppendingString:host] resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(saveFavicon:(NSString *)host data:(NSString *)data resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  [self writeKey:[@"favicon." stringByAppendingString:host] value:data resolve:resolve reject:reject];
}
RCT_EXPORT_METHOD(clearFavicon:(NSString *)host) {
  [self store:^int(sqlite3 *db, NSString **result) {
    return query(db, "DELETE FROM browser WHERE k=?", @[[@"favicon." stringByAppendingString:host]]);
  } resolve:^(id value) {} reject:^(NSString *code, NSString *message, NSError *error) { NSLog(@"Yeoyu favicon removal: %@", message); }];
}

RCT_EXPORT_METHOD(getDeviceLanguage:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  resolve(NSLocale.preferredLanguages.firstObject ?: @"en");
}
RCT_EXPORT_METHOD(configureKeys:(NSString *)json) {
  NSArray *bindings = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nullptr];
  if (![bindings isKindOfClass:NSArray.class]) return;
  YeoyuWindow *window = YeoyuWindow.browserWindow;
  __weak BrowserRuntime *weakSelf = self;
  window.emitKeyEvent = ^(NSString *name, NSDictionary *body) { [weakSelf sendEventWithName:name body:body]; };
  [window configureBindings:bindings];
}
RCT_EXPORT_METHOD(setAddressInputActive:(BOOL)enabled) { YeoyuWindow.browserWindow.addressInputActive = enabled; }
RCT_EXPORT_METHOD(setChromeModalActive:(BOOL)enabled) { YeoyuWindow.browserWindow.chromeModalActive = enabled; }
RCT_EXPORT_METHOD(reconcileTabs:(NSArray<NSDictionary *> *)tabs workspaces:(NSArray<NSString *> *)workspaces) {
  [YeoyuWebSessions reconcileTabs:tabs workspaces:workspaces];
  [self pruneRetiredStores];
}
RCT_EXPORT_METHOD(loadTabUrl:(NSString *)tabID url:(NSString *)url) {
  [YeoyuWebSessions loadURL:url forTab:tabID];
}
RCT_EXPORT_METHOD(retryTab:(NSString *)tabID resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  WKWebView *view = [YeoyuWebSessions webViewForTab:tabID];
  if (!view || ![view reload]) reject(@"NAVIGATION", @"No page available to reload", nil);
  else resolve(nil);
}
RCT_EXPORT_METHOD(zoom:(NSString *)tabID direction:(NSString *)direction) {
  WKWebView *view = [YeoyuWebSessions webViewForTab:tabID];
  if ([direction isEqualToString:@"reset"]) view.pageZoom = 1;
  else if ([direction isEqualToString:@"in"]) view.pageZoom = MIN(3, view.pageZoom + 0.1);
  else if ([direction isEqualToString:@"out"]) view.pageZoom = MAX(0.5, view.pageZoom - 0.1);
}
RCT_EXPORT_METHOD(findInPage:(NSString *)tabID text:(NSString *)text backward:(BOOL)backward) {
  WKFindConfiguration *config = [WKFindConfiguration new];
  config.backwards = backward;
  config.wraps = YES;
  [[YeoyuWebSessions webViewForTab:tabID] findString:text withConfiguration:config completionHandler:^(WKFindResult *result) {}];
}
RCT_EXPORT_METHOD(findClose:(NSString *)tabID) {
  [[YeoyuWebSessions webViewForTab:tabID] findString:@"" withConfiguration:nil completionHandler:^(WKFindResult *result) {}];
}
RCT_EXPORT_METHOD(pauseMedia:(NSString *)tabID) {
  [[YeoyuWebSessions webViewForTab:tabID] pauseAllMediaPlaybackWithCompletionHandler:nil];
}
RCT_EXPORT_METHOD(exitContentFullscreen:(NSString *)tabID) {
  WKWebView *view = [YeoyuWebSessions webViewForTab:tabID];
  [view closeAllMediaPresentationsWithCompletionHandler:nil];
  [view evaluateJavaScript:@"if(document.fullscreenElement){document.exitFullscreen()}" inFrame:nil
            inContentWorld:WKContentWorld.defaultClientWorld completionHandler:nil];
}
RCT_EXPORT_METHOD(copyToClipboard:(NSString *)text) { UIPasteboard.generalPasteboard.string = text; }
RCT_EXPORT_METHOD(haptic:(NSString *)kind) {
  if ([kind isEqualToString:@"tick"]) [[UISelectionFeedbackGenerator new] selectionChanged];
  else [[[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight] impactOccurred];
}
RCT_EXPORT_METHOD(shareUrl:(NSString *)url resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  UIViewController *presenter = YeoyuWindow.browserWindow.rootViewController;
  while (presenter.presentedViewController) presenter = presenter.presentedViewController;
  if (!presenter.view.window || presenter.isBeingDismissed || !url.length) {
    reject(@"SHARE", @"Cannot present the share sheet", nil);
    return;
  }
  NSURL *link = [NSURL URLWithString:url];
  UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[link ?: (id)url] applicationActivities:nil];
  sheet.popoverPresentationController.sourceView = presenter.view;
  CGRect bounds = presenter.view.bounds;
  sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(bounds), CGRectGetMidY(bounds), 1, 1);
  sheet.popoverPresentationController.permittedArrowDirections = 0;
  [presenter presentViewController:sheet animated:YES completion:^{ resolve(nil); }];
}
RCT_EXPORT_METHOD(setAppearance:(NSString *)mode resolvedMode:(NSString *)resolved chromeColor:(NSString *)chromeColor
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject) {
  YeoyuWindow.browserWindow.overrideUserInterfaceStyle = [mode isEqualToString:@"dark"] ? UIUserInterfaceStyleDark :
    [mode isEqualToString:@"light"] ? UIUserInterfaceStyleLight : UIUserInterfaceStyleUnspecified;
  resolve(nil);
}
@end

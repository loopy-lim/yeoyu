#import "YeoyuWebSessions.h"
#import <CommonCrypto/CommonDigest.h>
#import <WebKit/WebKit.h>

NSNotificationName const YeoyuWebSessionsDidReconcile = @"YeoyuWebSessionsDidReconcile";

NSNotificationName const YeoyuLinkMenuRequested = @"BrowserContentContextMenu";
NSNotificationName const YeoyuPageLoadFailed = @"BrowserLoadError";

static NSUUID *StoreIdentifier(NSString *space) {
  NSData *data = [[@"dev.yeoyu.browser.space:" stringByAppendingString:space] dataUsingEncoding:NSUTF8StringEncoding];
  unsigned char digest[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, digest);
  digest[6] = (digest[6] & 0x0f) | 0x80;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  return [[NSUUID alloc] initWithUUIDBytes:digest];
}

static NSURL *BrowserURL(NSString *string) {
  if (![string isKindOfClass:NSString.class] || !string.length) return nil;
  NSURL *url = [NSURL URLWithString:string];
  NSString *scheme = url.scheme.lowercaseString;
  if (([scheme isEqual:@"http"] || [scheme isEqual:@"https"]) && url.host.length) return url;
  return [string isEqual:@"about:blank"] ? url : nil;
}

@interface YeoyuWebSessions () <WKUIDelegate, WKNavigationDelegate>
@end

@implementation YeoyuWebSessions {
  NSSet<NSString *> *_spaces;
  NSMutableSet<NSString *> *_knownStores;
  NSMutableSet<NSString *> *_removingStores;
  NSDictionary<NSString *, NSDictionary *> *_tabs;
  NSDictionary<NSString *, NSString *> *_linkMenu;
  __weak WKWebView *_linkSource;
  NSMutableDictionary<NSString *, WKWebView *> *_views;
  NSMutableDictionary<NSString *, WKWebsiteDataStore *> *_persistentStores;
  NSMutableDictionary<NSString *, WKWebsiteDataStore *> *_privateStores;
}

+ (instancetype)shared {
  NSAssert(NSThread.isMainThread, @"Web sessions must run on the main thread");
  static YeoyuWebSessions *instance;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ instance = [YeoyuWebSessions new]; });
  return instance;
}

- (instancetype)init {
  if ((self = [super init])) {
    _knownStores = [NSMutableSet setWithArray:[NSUserDefaults.standardUserDefaults stringArrayForKey:@"YeoyuWebKitSpaces"] ?: @[]];
    _removingStores = [NSMutableSet new];
    _views = [NSMutableDictionary new];
    _persistentStores = [NSMutableDictionary new];
    _privateStores = [NSMutableDictionary new];
  }
  return self;
}

+ (void)reconcileTabs:(NSArray<NSDictionary *> *)tabs workspaces:(NSArray<NSString *> *)workspaces {
  [[self shared] reconcile:tabs workspaces:[NSSet setWithArray:workspaces]];
}

- (void)reconcile:(NSArray<NSDictionary *> *)tabs workspaces:(NSSet<NSString *> *)spaces {
  NSMutableDictionary *next = [NSMutableDictionary new];
  NSMutableSet *privateSpaces = [NSMutableSet new];
  NSMutableSet *seen = [NSMutableSet new];
  for (NSDictionary *tab in tabs) {
    if (![tab isKindOfClass:NSDictionary.class]) continue;
    NSString *tabID = tab[@"id"], *space = tab[@"spaceKey"];
    NSNumber *mode = tab[@"private"];
    if (![tabID isKindOfClass:NSString.class] || !tabID.length) continue;
    if ([seen containsObject:tabID]) {
      [next removeObjectForKey:tabID];
      continue;
    }
    [seen addObject:tabID];
    if (![space isKindOfClass:NSString.class] || !space.length || ![spaces containsObject:space] ||
        ![mode isKindOfClass:NSNumber.class]) continue;
    next[tabID] = @{@"spaceKey": space, @"private": @(mode.boolValue)};
  }
  for (NSDictionary *entry in next.allValues) if ([entry[@"private"] boolValue]) [privateSpaces addObject:entry[@"spaceKey"]];
  for (NSString *tabID in _views.allKeys) {
    if (![_tabs[tabID] isEqual:next[tabID]]) {
      WKWebView *view = _views[tabID];
      if (_linkSource == view) _linkMenu = nil;
      view.navigationDelegate = nil;
      view.UIDelegate = nil;
      [view stopLoading];
      [view removeFromSuperview];
      [_views removeObjectForKey:tabID];
    }
  }
  _tabs = [next copy];
  _spaces = spaces;
  for (NSString *key in _privateStores.allKeys) if (![privateSpaces containsObject:key]) [_privateStores removeObjectForKey:key];
  for (NSString *key in _persistentStores.allKeys) if (![spaces containsObject:key]) [_persistentStores removeObjectForKey:key];
  [[NSNotificationCenter defaultCenter] postNotificationName:YeoyuWebSessionsDidReconcile object:self];
}

+ (NSSet<NSString *> *)retiredSpaces {
  YeoyuWebSessions *registry = [self shared];
  if (!registry->_spaces.count) return [NSSet set];
  NSMutableSet *retired = [registry->_knownStores mutableCopy];
  [retired minusSet:registry->_spaces];
  [retired minusSet:registry->_removingStores];
  return retired;
}

+ (void)removeRetiredSpaces:(NSSet<NSString *> *)spaces {
  YeoyuWebSessions *registry = [self shared];
  for (NSString *space in [self retiredSpaces]) {
    if (![spaces containsObject:space]) continue;
    [registry->_removingStores addObject:space];
    [WKWebsiteDataStore removeDataStoreForIdentifier:StoreIdentifier(space) completionHandler:^(NSError *error) {
      [registry->_removingStores removeObject:space];
      if (!error && ![registry->_spaces containsObject:space]) {
        [registry->_knownStores removeObject:space];
        [NSUserDefaults.standardUserDefaults setObject:registry->_knownStores.allObjects forKey:@"YeoyuWebKitSpaces"];
      }
    }];
  }
}

+ (WKWebView *)webViewForTab:(NSString *)tabID {
  return tabID.length ? [self shared]->_views[tabID] : nil;
}

- (WKWebView *)createForTab:(NSString *)tabID {
  if (!tabID.length) return nil;
  NSDictionary *tab = _tabs[tabID];
  if (!tab) return nil;
  BOOL ephemeral = [tab[@"private"] boolValue];
  NSString *key = tab[@"spaceKey"];
  NSMutableDictionary *stores = ephemeral ? _privateStores : _persistentStores;
  WKWebsiteDataStore *store = stores[key];
  if (!store) {
    store = ephemeral ? [WKWebsiteDataStore nonPersistentDataStore] : [WKWebsiteDataStore dataStoreForIdentifier:StoreIdentifier(key)];
    stores[key] = store;
    if (!ephemeral && ![_knownStores containsObject:key]) {
      [_knownStores addObject:key];
      [NSUserDefaults.standardUserDefaults setObject:_knownStores.allObjects forKey:@"YeoyuWebKitSpaces"];
    }
  }
  WKWebViewConfiguration *config = [WKWebViewConfiguration new];
  config.websiteDataStore = store;
  config.defaultWebpagePreferences.preferredContentMode = WKContentModeDesktop;
  config.allowsInlineMediaPlayback = YES;
  config.preferences.elementFullscreenEnabled = YES;
  WKWebView *view = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
  view.UIDelegate = self;
  view.navigationDelegate = self;
  _views[tabID] = view;
  return view;
}

+ (void)loadURL:(NSString *)url forTab:(NSString *)tabID {
  NSURL *target = BrowserURL(url);
  if (!target) return;
  WKWebView *view = [self webViewForTab:tabID] ?: [[self shared] createForTab:tabID];
  [view loadRequest:[NSURLRequest requestWithURL:target]];
}

+ (WKWebView *)attachTab:(NSString *)tabID initialURL:(NSString *)url {
  WKWebView *view = [self webViewForTab:tabID];
  if (view) return view;
  [self loadURL:BrowserURL(url) ? url : @"about:blank" forTab:tabID];
  return [self webViewForTab:tabID];
}

- (void)webView:(WKWebView *)view contextMenuConfigurationForElement:(WKContextMenuElementInfo *)element completionHandler:(void (^)(UIContextMenuConfiguration *))completion {
  NSString *url = element.linkURL.absoluteString;
  NSString *tabID = [_views allKeysForObject:view].firstObject;
  if (!tabID || !view.window || !BrowserURL(url) || [url isEqual:@"about:blank"]) {
    completion(nil);
    return;
  }
  completion([UIContextMenuConfiguration configurationWithIdentifier:nil previewProvider:nil actionProvider:^UIMenu *(NSArray<UIMenuElement *> *suggested) {
    return [UIMenu menuWithChildren:@[]];
  }]);
  _linkSource = view;
  _linkMenu = @{@"tabId": tabID, @"requestId": NSUUID.UUID.UUIDString, @"linkUri": url};
  [[NSNotificationCenter defaultCenter] postNotificationName:YeoyuLinkMenuRequested object:self userInfo:_linkMenu];
}

+ (NSString *)consumeLink:(NSString *)requestID {
  YeoyuWebSessions *registry = [self shared];
  NSDictionary *menu = registry->_linkMenu;
  if (![menu[@"requestId"] isEqual:requestID]) return nil;
  registry->_linkMenu = nil;
  WKWebView *view = registry->_views[menu[@"tabId"]];
  return view.window && view == registry->_linkSource ? menu[@"linkUri"] : nil;
}

- (void)webView:(WKWebView *)view didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
  NSString *tabID = [_views allKeysForObject:view].firstObject;
  if (!tabID || ([error.domain isEqual:NSURLErrorDomain] && error.code == NSURLErrorCancelled)) return;
  [[NSNotificationCenter defaultCenter] postNotificationName:YeoyuPageLoadFailed object:self userInfo:@{@"tabId": tabID, @"code": @(error.code)}];
}

- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
  [self webView:view didFailNavigation:navigation withError:error];
}

- (WKWebView *)webView:(WKWebView *)view createWebViewWithConfiguration:(WKWebViewConfiguration *)config
    forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)features {
  if (!action.targetFrame && BrowserURL(action.request.URL.absoluteString)) [view loadRequest:action.request];
  return nil;
}
@end

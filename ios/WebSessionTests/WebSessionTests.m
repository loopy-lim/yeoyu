#import <XCTest/XCTest.h>
#import <WebKit/WebKit.h>
#import "YeoyuWebSessions.h"

@interface WebSessionTests : XCTestCase
@end

@implementation WebSessionTests
- (void)testPrivateStoreLifetimeAndSpaceIsolation {
  NSString *spaceA = NSUUID.UUID.UUIDString, *spaceB = NSUUID.UUID.UUIDString;
  NSArray *spaces = @[spaceA, spaceB];
  NSDictionary *a = @{@"id": @"a", @"spaceKey": spaceA, @"private": @NO};
  NSDictionary *b = @{@"id": @"b", @"spaceKey": spaceB, @"private": @NO};
  NSDictionary *p = @{@"id": @"p", @"spaceKey": spaceA, @"private": @YES};
  [YeoyuWebSessions reconcileTabs:@[a, b, p] workspaces:spaces];
  XCTAssertNil([YeoyuWebSessions attachTab:@"unknown" initialURL:@"about:blank"]);
  WKWebView *ordinary = [YeoyuWebSessions attachTab:@"a" initialURL:@"about:blank"];
  WKWebView *other = [YeoyuWebSessions attachTab:@"b" initialURL:@"about:blank"];
  WKWebView *private = [YeoyuWebSessions attachTab:@"p" initialURL:@"about:blank"];
  WKWebsiteDataStore *memory = private.configuration.websiteDataStore;
  XCTAssertTrue(ordinary.configuration.websiteDataStore.persistent);
  XCTAssertFalse(memory.persistent);
  XCTAssertNotEqualObjects(ordinary.configuration.websiteDataStore.identifier, other.configuration.websiteDataStore.identifier);
  XCTAssertEqual(ordinary, [YeoyuWebSessions attachTab:@"a" initialURL:@"about:blank"]);

  NSHTTPCookie *cookie = [NSHTTPCookie cookieWithProperties:@{NSHTTPCookieDomain:@"fixture.invalid", NSHTTPCookiePath:@"/", NSHTTPCookieName:@"private", NSHTTPCookieValue:@"yes"}];
  XCTestExpectation *written = [self expectationWithDescription:@"Set private cookie"];
  [memory.httpCookieStore setCookie:cookie completionHandler:^{ [written fulfill]; }];
  [self waitForExpectationsWithTimeout:10 handler:nil];
  XCTestExpectation *present = [self expectationWithDescription:@"Read private cookie before closing"];
  [memory.httpCookieStore getAllCookies:^(NSArray<NSHTTPCookie *> *cookies) {
    XCTAssertTrue([[cookies valueForKey:@"name"] containsObject:@"private"]);
    [present fulfill];
  }];
  WKWebsiteDataStore *regular = ordinary.configuration.websiteDataStore;
  NSHTTPCookie *control = [NSHTTPCookie cookieWithProperties:@{NSHTTPCookieDomain:@"fixture.invalid", NSHTTPCookiePath:@"/", NSHTTPCookieName:@"regular-control", NSHTTPCookieValue:@"yes"}];
  XCTestExpectation *controlWritten = [self expectationWithDescription:@"Set regular cookie"];
  [regular.httpCookieStore setCookie:control completionHandler:^{ [controlWritten fulfill]; }];
  [self waitForExpectationsWithTimeout:10 handler:nil];
  [YeoyuWebSessions reconcileTabs:@[a, b] workspaces:spaces];
  XCTAssertNil([YeoyuWebSessions webViewForTab:@"p"]);
  [YeoyuWebSessions reconcileTabs:@[a, b, p] workspaces:spaces];
  WKWebsiteDataStore *reopened = [YeoyuWebSessions attachTab:@"p" initialURL:@"about:blank"].configuration.websiteDataStore;
  XCTAssertNotEqual(reopened, memory);
  for (WKWebsiteDataStore *store in @[reopened, ordinary.configuration.websiteDataStore, other.configuration.websiteDataStore]) {
    XCTestExpectation *empty = [self expectationWithDescription:@"No private cookie"];
    [store.httpCookieStore getAllCookies:^(NSArray<NSHTTPCookie *> *cookies) {
      XCTAssertFalse([[cookies valueForKey:@"name"] containsObject:@"private"]);
      XCTAssertEqual([[cookies valueForKey:@"name"] containsObject:@"regular-control"], store == regular);
      [empty fulfill];
    }];
  }
  [self waitForExpectationsWithTimeout:10 handler:nil];
  [YeoyuWebSessions reconcileTabs:@[] workspaces:@[NSUUID.UUID.UUIDString]];
  [YeoyuWebSessions removeRetiredSpaces:[NSSet setWithArray:spaces]];
}
@end

#import <Foundation/Foundation.h>

@class WKWebView;

NS_ASSUME_NONNULL_BEGIN

FOUNDATION_EXPORT NSNotificationName const YeoyuWebSessionsDidReconcile;
FOUNDATION_EXPORT NSNotificationName const YeoyuLinkMenuRequested;
FOUNDATION_EXPORT NSNotificationName const YeoyuPageLoadFailed;

@interface YeoyuWebSessions : NSObject
+ (void)reconcileTabs:(NSArray<NSDictionary *> *)tabs workspaces:(NSArray<NSString *> *)workspaces;
+ (void)loadURL:(NSString *)url forTab:(NSString *)tabID;
+ (NSSet<NSString *> *)retiredSpaces;
+ (void)removeRetiredSpaces:(NSSet<NSString *> *)spaces;
+ (nullable NSString *)consumeLink:(NSString *)requestID;
+ (nullable WKWebView *)webViewForTab:(NSString *)tabID;
+ (nullable WKWebView *)attachTab:(NSString *)tabID initialURL:(NSString *)url;
@end

NS_ASSUME_NONNULL_END

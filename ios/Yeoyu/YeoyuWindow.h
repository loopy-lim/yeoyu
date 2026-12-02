#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface YeoyuWindow : UIWindow
+ (nullable instancetype)browserWindow;
@property (nonatomic, copy, nullable) void (^emitKeyEvent)(NSString *name, NSDictionary *body);
@property (nonatomic) BOOL addressInputActive;
@property (nonatomic) BOOL chromeModalActive;
- (void)configureBindings:(NSArray<NSDictionary *> *)bindings;
@end

NS_ASSUME_NONNULL_END

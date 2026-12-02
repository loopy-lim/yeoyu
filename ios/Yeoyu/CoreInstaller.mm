#import <BrowserSurfaceSpec/BrowserSurfaceSpec.h>
#import <ReactCommon/RCTTurboModuleWithJSIBindings.h>
#include "UnikitJSIBridge.hpp"

@interface YeoyuCoreInstaller : NSObject <NativeUnikitBridgeIOSSpec, RCTTurboModuleWithJSIBindings>
@end

@implementation YeoyuCoreInstaller {
  BOOL _installed;
}
RCT_EXPORT_MODULE(UnikitBridge)

+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue { return RCTJSThread; }

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::NativeUnikitBridgeIOSSpecJSI>(params);
}

- (void)installJSIBindingsWithRuntime:(facebook::jsi::Runtime &)runtime callInvoker:(const std::shared_ptr<facebook::react::CallInvoker> &)invoker {
  unikit_bridge::installUnikitJSIWithInvoker(runtime, invoker);
  _installed = YES;
}

- (NSNumber *)install { return @(_installed); }

- (void)invalidate {
  if (_installed) unikit_bridge::invalidateUnikitJSI();
  _installed = NO;
}
@end

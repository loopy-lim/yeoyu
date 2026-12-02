#import "YeoyuWindow.h"

@implementation YeoyuWindow {
  NSArray<UIKeyCommand *> *_bindings;
}

+ (instancetype)browserWindow {
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:UIWindowScene.class] || scene.activationState == UISceneActivationStateBackground) continue;
    for (UIWindow *window in ((UIWindowScene *)scene).windows) {
      if ([window isKindOfClass:self] && window.isKeyWindow) return (YeoyuWindow *)window;
    }
  }
  id<UIApplicationDelegate> delegate = UIApplication.sharedApplication.delegate;
  UIWindow *window = [delegate respondsToSelector:@selector(window)] ? delegate.window : nil;
  return [window isKindOfClass:self] ? (YeoyuWindow *)window : nil;
}

static NSString *keyInput(NSString *key) {
  NSDictionary *named = @{
    @"TAB": @"\t", @"ENTER": @"\r", @"SPACE": @" ", @"ESCAPE": UIKeyInputEscape,
    @"PLUS": @"+", @"EQUALS": @"=", @"MINUS": @"-", @"DPAD_LEFT": UIKeyInputLeftArrow,
    @"DPAD_RIGHT": UIKeyInputRightArrow, @"DPAD_UP": UIKeyInputUpArrow, @"DPAD_DOWN": UIKeyInputDownArrow,
    @"PAGE_UP": UIKeyInputPageUp, @"PAGE_DOWN": UIKeyInputPageDown,
    @"HOME": UIKeyInputHome, @"END": UIKeyInputEnd, @"F11": UIKeyInputF11
  };
  return key.length == 1 ? key.lowercaseString : named[key.uppercaseString];
}

static UIKeyCommand *shortcut(NSString *input, UIKeyModifierFlags flags, NSString *event, NSString *value) {
  UIKeyCommand *command = [UIKeyCommand commandWithTitle:value image:nil action:@selector(yeoyuShortcut:)
                                                   input:input modifierFlags:flags propertyList:@[event, value]];
  command.wantsPriorityOverSystemBehavior = YES;
  return command;
}

- (void)configureBindings:(NSArray<NSDictionary *> *)bindings {
  NSMutableArray *commands = [NSMutableArray array];
  for (NSDictionary *binding in bindings) {
    if (![binding isKindOfClass:NSDictionary.class] || ![binding[@"key"] isKindOfClass:NSString.class] ||
        ![binding[@"command"] isKindOfClass:NSString.class]) continue;
    NSString *input = keyInput(binding[@"key"]);
    if (!input) continue;
    UIKeyModifierFlags flags = 0;
    if ([binding[@"meta"] boolValue]) flags |= UIKeyModifierCommand;
    if ([binding[@"ctrl"] boolValue]) flags |= UIKeyModifierControl;
    if ([binding[@"shift"] boolValue]) flags |= UIKeyModifierShift;
    if ([binding[@"alt"] boolValue]) flags |= UIKeyModifierAlternate;
    [commands addObject:shortcut(input, flags, @"BrowserCommand", binding[@"command"])];
  }
  _bindings = commands.copy;
  [UIMenuSystem.mainSystem setNeedsRebuild];
}

- (void)setAddressInputActive:(BOOL)active {
  if (_addressInputActive == active) return;
  _addressInputActive = active;
  [UIMenuSystem.mainSystem setNeedsRebuild];
}

- (void)setChromeModalActive:(BOOL)active {
  if (_chromeModalActive == active) return;
  _chromeModalActive = active;
  [UIMenuSystem.mainSystem setNeedsRebuild];
}

- (NSArray<UIKeyCommand *> *)keyCommands {
  NSMutableArray *commands = [NSMutableArray arrayWithArray:super.keyCommands ?: @[]];
  UIViewController *presenter = self.rootViewController;
  while (presenter.presentedViewController) presenter = presenter.presentedViewController;
  if (!self.emitKeyEvent || [presenter isKindOfClass:UIActivityViewController.class]) return commands;
  NSMutableSet *reserved = [NSMutableSet set];
  if (self.addressInputActive) {
    NSDictionary *inputs = @{UIKeyInputUpArrow: @"ArrowUp", UIKeyInputDownArrow: @"ArrowDown",
                             UIKeyInputEscape: @"Escape", @"\t": @"Tab"};
    for (NSString *key in inputs) {
      [commands addObject:shortcut(key, 0, @"BrowserInputKey", inputs[key])];
      [reserved addObject:key];
    }
  } else if (self.chromeModalActive) {
    [commands addObject:shortcut(UIKeyInputEscape, 0, @"BrowserCommand", @"chrome.dismiss")];
    [reserved addObject:UIKeyInputEscape];
  }
  for (UIKeyCommand *binding in _bindings) {
    if (binding.modifierFlags || ![reserved containsObject:binding.input]) [commands addObject:binding];
  }
  return commands;
}

- (void)yeoyuShortcut:(UIKeyCommand *)sender {
  NSArray *payload = sender.propertyList;
  if (self.emitKeyEvent && payload.count == 2) {
    NSString *key = [payload[0] isEqual:@"BrowserCommand"] ? @"command" : @"key";
    self.emitKeyEvent(payload[0], @{key: payload[1]});
  }
}

@end

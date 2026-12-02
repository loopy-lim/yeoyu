#import "YeoyuBrowserSurface.h"
#import "YeoyuWebSessions.h"
#import <React/RCTUtils.h>
#import <WebKit/WebKit.h>
#import <react/renderer/components/BrowserSurfaceSpec/ComponentDescriptors.h>
#import <react/renderer/components/BrowserSurfaceSpec/EventEmitters.h>
#import <react/renderer/components/BrowserSurfaceSpec/Props.h>
#import <react/renderer/components/BrowserSurfaceSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

static NSArray<NSString *> *NavigationKeys() {
  return @[@"URL", @"title", @"loading", @"canGoBack", @"canGoForward", @"fullscreenState"];
}
static char NavigationContext;
static double NavigationSequence;

static UIColor *ColorFromHex(const std::string &value) {
  if (value.size() != 7 || value[0] != '#') return nil;
  unsigned int rgb;
  if (![[NSScanner scannerWithString:[NSString stringWithUTF8String:value.c_str() + 1]] scanHexInt:&rgb]) return nil;
  return [UIColor colorWithRed:(rgb >> 16) / 255.0 green:((rgb >> 8) & 255) / 255.0 blue:(rgb & 255) / 255.0 alpha:1];
}

@interface YeoyuBrowserSurface () <RCTBrowserSurfaceViewProtocol, UIGestureRecognizerDelegate>
@end

@implementation YeoyuBrowserSurface {
  NSString *_tabID;
  WKWebView *_web;
  UIRefreshControl *_refresh;
  UIScreenEdgePanGestureRecognizer *_back, *_forward;
  UITapGestureRecognizer *_focusProbe;
  BOOL _eventQueued, _active;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider {
  return concreteComponentDescriptorProvider<BrowserSurfaceComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    static const auto defaults = std::make_shared<const BrowserSurfaceProps>();
    _props = defaults;
    self.contentView = [[UIView alloc] initWithFrame:self.bounds];
    _refresh = [UIRefreshControl new];
    [_refresh addTarget:self action:@selector(refreshPage:) forControlEvents:UIControlEventValueChanged];
    _back = [[UIScreenEdgePanGestureRecognizer alloc] initWithTarget:self action:@selector(edgePan:)];
    _forward = [[UIScreenEdgePanGestureRecognizer alloc] initWithTarget:self action:@selector(edgePan:)];
    _back.edges = UIRectEdgeLeft;
    _forward.edges = UIRectEdgeRight;
    _back.delegate = self;
    _forward.delegate = self;
    [self.contentView addGestureRecognizer:_back];
    [self.contentView addGestureRecognizer:_forward];
    _focusProbe = [[UITapGestureRecognizer alloc] initWithTarget:nil action:nil];
    _focusProbe.delegate = self;
    [self.contentView addGestureRecognizer:_focusProbe];
    [[NSNotificationCenter defaultCenter] addObserver:self selector:@selector(reconciled:) name:YeoyuWebSessionsDidReconcile object:nil];
  }
  return self;
}

- (void)dealloc {
  [[NSNotificationCenter defaultCenter] removeObserver:self];
  [self unbind];
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  if (self.window) [self bind:YES];
  else [self unbind];
}

- (void)prepareForRecycle {
  [self unbind];
  _tabID = nil;
  [super prepareForRecycle];
}

- (void)finalizeUpdates:(RNComponentViewUpdateMask)mask {
  [super finalizeUpdates:mask];
  const auto &props = *std::static_pointer_cast<const BrowserSurfaceProps>(_props);
  NSString *tabID = [NSString stringWithUTF8String:props.tabId.c_str()];
  BOOL changed = ![_tabID isEqual:tabID];
  if (changed) {
    [self unbind];
    _tabID = tabID;
  }
  _back.enabled = !props.edgeSwipeDisabled && props.canEdgeBack;
  _forward.enabled = !props.edgeSwipeDisabled && props.canEdgeForward;
  _refresh.tintColor = ColorFromHex(props.refreshAccentColor);
  _refresh.backgroundColor = ColorFromHex(props.refreshSurfaceColor);
  [self bind:changed];
}

- (void)reconciled:(NSNotification *)note {
  [self bind:NO];
}

- (void)bind:(BOOL)mayTransfer {
  if (!self.window || !_tabID.length) return;
  const auto &props = *std::static_pointer_cast<const BrowserSurfaceProps>(_props);
  WKWebView *view = [YeoyuWebSessions attachTab:_tabID initialURL:[NSString stringWithUTF8String:props.initialUrl.c_str()]];
  if (view != _web) {
    [self unbind];
    if (!view || (view.superview && !mayTransfer)) return;
    if (view.superview) {
      UIResponder *parent = view.superview;
      while (parent && ![parent isKindOfClass:YeoyuBrowserSurface.class]) parent = parent.nextResponder;
      [(YeoyuBrowserSurface *)parent unbind];
    }
    _web = view;
    view.frame = self.contentView.bounds;
    view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    [self.contentView addSubview:view];
    for (NSString *key in NavigationKeys()) [view addObserver:self forKeyPath:key options:0 context:&NavigationContext];
    [self enqueueNavigation];
  }
  UIRefreshControl *control = props.pullToRefreshDisabled ? nil : _refresh;
  if (_web.scrollView.refreshControl != control) _web.scrollView.refreshControl = control;
  if (_web && props.active && !_active) [_web becomeFirstResponder];
  _active = _web && props.active;
}

- (void)unbind {
  if (!_web) return;
  for (NSString *key in NavigationKeys()) [_web removeObserver:self forKeyPath:key context:&NavigationContext];
  [_refresh endRefreshing];
  _web.scrollView.refreshControl = nil;
  [_web removeFromSuperview];
  _web = nil;
  _active = NO;
}

- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
  if (context == &NavigationContext) [self enqueueNavigation];
  else [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
}

- (void)enqueueNavigation {
  if (_eventQueued) return;
  _eventQueued = YES;
  __weak YeoyuBrowserSurface *owner = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    YeoyuBrowserSurface *surface = owner;
    if (surface) [surface emitNavigation];
  });
}

- (void)emitNavigation {
  _eventQueued = NO;
  if (!_web.loading) [_refresh endRefreshing];
  if (!_web.URL || !_eventEmitter || !self.window) return;
  auto emitter = std::static_pointer_cast<const BrowserSurfaceEventEmitter>(_eventEmitter);
  BrowserSurfaceEventEmitter::OnNavigation event{};
  event.tabId = _tabID.UTF8String;
  event.url = _web.URL.absoluteString.UTF8String ?: "";
  event.title = _web.title.UTF8String ?: "";
  event.loading = _web.loading;
  event.canGoBack = _web.canGoBack;
  event.canGoForward = _web.canGoForward;
  event.fullscreen = _web.fullscreenState == WKFullscreenStateInFullscreen || _web.fullscreenState == WKFullscreenStateEnteringFullscreen;
  event.navigationSequence = ++NavigationSequence;
  emitter->onNavigation(event);
}

- (void)refreshPage:(UIRefreshControl *)sender {
  if (_web && _eventEmitter) std::static_pointer_cast<const BrowserSurfaceEventEmitter>(_eventEmitter)->onRefresh({_tabID.UTF8String});
  [_web reload];
  if (!_web.loading) [sender endRefreshing];
}

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)recognizer shouldReceiveTouch:(UITouch *)touch {
  if (recognizer != _focusProbe) return YES;
  if (_web && _eventEmitter) std::static_pointer_cast<const BrowserSurfaceEventEmitter>(_eventEmitter)->onFocused({_tabID.UTF8String});
  return NO;
}

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)recognizer shouldRecognizeSimultaneouslyWithGestureRecognizer:(UIGestureRecognizer *)other {
  return (recognizer == _back || recognizer == _forward) && [other.view isDescendantOfView:_web];
}

- (void)edgePan:(UIScreenEdgePanGestureRecognizer *)pan {
  if (pan.state != UIGestureRecognizerStateEnded || !_web || !_eventEmitter) return;
  CGFloat sign = pan == _back ? 1 : -1;
  if (sign * [pan translationInView:self].x < 48 && sign * [pan velocityInView:self].x < 450) return;
  std::static_pointer_cast<const BrowserSurfaceEventEmitter>(_eventEmitter)->onEdgeNavigate({_tabID.UTF8String, pan == _back ? "back" : "forward"});
}

- (void)handleCommand:(const NSString *)name args:(const NSArray *)args {
  RCTBrowserSurfaceHandleCommand(self, name, args);
}
- (void)loadUrl:(NSString *)url { if (_web) [YeoyuWebSessions loadURL:url forTab:_tabID]; }
- (void)goBack { if (_web.canGoBack) [_web goBack]; }
- (void)goForward { if (_web.canGoForward) [_web goForward]; }
- (void)reload { [_web reload]; }
- (void)stop { [_web stopLoading]; }
- (void)focusContent { [_web becomeFirstResponder]; }
@end

//
//  ScreenGuard.m
//  Регистрация Swift-модуля ScreenGuard в React Native (Tests 87).
//

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(ScreenGuard, RCTEventEmitter)

RCT_EXTERN_METHOD(isCaptured:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end

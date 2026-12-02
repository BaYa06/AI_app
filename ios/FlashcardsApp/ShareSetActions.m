//
//  ShareSetActions.m
//  Регистрация Swift-модуля листа жалобы набора по ссылке в React Native (меню «…» — NativeMenuButton.m).
//

#import <React/RCTBridgeModule.h>
#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(ShareReportSheetModule, NSObject)

RCT_EXTERN_METHOD(present:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end

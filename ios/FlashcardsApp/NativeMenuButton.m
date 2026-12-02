//
//  NativeMenuButton.m
//  Регистрация Swift-компонента NativeMenuButton (системное меню UIMenu) в React Native.
//

#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(NativeMenuButtonManager, RCTViewManager)

RCT_EXPORT_VIEW_PROPERTY(items, NSArray)
RCT_EXPORT_VIEW_PROPERTY(menuTitle, NSString)
RCT_EXPORT_VIEW_PROPERTY(symbol, NSString)
RCT_EXPORT_VIEW_PROPERTY(symbolSize, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(symbolWeight, NSString)
RCT_EXPORT_VIEW_PROPERTY(tint, UIColor)
RCT_EXPORT_VIEW_PROPERTY(buttonLabel, NSString)
RCT_EXPORT_VIEW_PROPERTY(onSelect, RCTDirectEventBlock)

@end

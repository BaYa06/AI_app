//
//  NativeMenuButton.swift
//  Кнопка с системным меню UIMenu (plan/new/card_editor.md, Editor 13).
//
//  Общий компонент для меню «…» набора по ссылке (раньше ShareMenuButton, plan/new/share_set.md,
//  Share 6) и меню фото у стороны карточки. На iOS 26 меню системное — со стеклом и пружиной.
//  Пункты приходят из JS: [{ id, title, subtitle?, symbol?, destructive?, disabled? }],
//  выбор — событием onSelect { id }.
//

import UIKit

// Имя для Objective-C обязательно: без @objc(…) класс в рантайме называется
// FlashcardsApp.NativeMenuButton, и RCT_EXTERN_MODULE в NativeMenuButton.m его не находит
@objc(NativeMenuButton)
class NativeMenuButton: RCTView {
  @objc var items: NSArray = [] { didSet { rebuildMenu() } }
  @objc var menuTitle: NSString = "" { didSet { rebuildMenu() } }
  /// SF Symbol кнопки
  @objc var symbol: NSString = "ellipsis" { didSet { updateImage() } }
  @objc var symbolSize: CGFloat = 20 { didSet { updateImage() } }
  /// regular | medium | semibold
  @objc var symbolWeight: NSString = "semibold" { didSet { updateImage() } }
  @objc var tint: UIColor? { didSet { button.tintColor = tint } }
  /// Подпись для VoiceOver (сама кнопка — UIButton внутри RCTView)
  @objc var buttonLabel: NSString = "" { didSet { button.accessibilityLabel = buttonLabel as String } }
  @objc var onSelect: RCTDirectEventBlock?

  private let button = UIButton(type: .system)

  override init(frame: CGRect) {
    super.init(frame: frame)
    button.showsMenuAsPrimaryAction = true
    button.translatesAutoresizingMaskIntoConstraints = false
    addSubview(button)
    NSLayoutConstraint.activate([
      button.leadingAnchor.constraint(equalTo: leadingAnchor),
      button.trailingAnchor.constraint(equalTo: trailingAnchor),
      button.topAnchor.constraint(equalTo: topAnchor),
      button.bottomAnchor.constraint(equalTo: bottomAnchor),
    ])
    updateImage()
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  private func updateImage() {
    let weight: UIImage.SymbolWeight
    switch symbolWeight as String {
    case "regular": weight = .regular
    case "medium": weight = .medium
    default: weight = .semibold
    }
    let config = UIImage.SymbolConfiguration(pointSize: symbolSize, weight: weight)
    button.setImage(UIImage(systemName: symbol as String, withConfiguration: config), for: .normal)
  }

  private func rebuildMenu() {
    let actions: [UIMenuElement] = items.compactMap { $0 as? NSDictionary }.map { item in
      let id = item["id"] as? String ?? ""
      let image = (item["symbol"] as? String).flatMap { UIImage(systemName: $0) }
      var attributes: UIMenuElement.Attributes = []
      if item["destructive"] as? Bool ?? false { attributes.insert(.destructive) }
      if item["disabled"] as? Bool ?? false { attributes.insert(.disabled) }
      let action = UIAction(title: item["title"] as? String ?? "", image: image, attributes: attributes) { [weak self] _ in
        self?.onSelect?(["id": id])
      }
      if let subtitle = item["subtitle"] as? String, !subtitle.isEmpty {
        // subtitle у UIAction — с iOS 16; сборка с таргетом 15.1
        if #available(iOS 16.0, *) {
          action.subtitle = subtitle
        }
      }
      return action
    }
    button.menu = UIMenu(title: menuTitle as String, children: actions)
  }
}

@objc(NativeMenuButtonManager)
class NativeMenuButtonManager: RCTViewManager {
  override func view() -> UIView! { NativeMenuButton() }

  override static func requiresMainQueueSetup() -> Bool { true }
}

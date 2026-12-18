//
//  ScreenGuard.swift
//  Защита теста (plan/new/test_builder.md, этап 17, Tests 87–88).
//
//  Запретить скриншот на iOS нельзя. Модуль сообщает JS:
//  - captureChanged { captured } — идёт запись экрана, AirPlay или повтор экрана
//    (UIScreen.isCaptured): тест закрывается заглушкой, пока запись идёт;
//  - screenshot — ученик сделал скриншот (уведомление приходит уже после снимка): счётчик учителю.
//

import Foundation
import UIKit

@objc(ScreenGuard)
class ScreenGuard: RCTEventEmitter {
  private var listening = false

  @objc override static func requiresMainQueueSetup() -> Bool { true }

  override func supportedEvents() -> [String]! { ["captureChanged", "screenshot"] }

  override func startObserving() {
    listening = true
    let center = NotificationCenter.default
    center.addObserver(
      self, selector: #selector(captureDidChange),
      name: UIScreen.capturedDidChangeNotification, object: nil)
    center.addObserver(
      self, selector: #selector(didTakeScreenshot),
      name: UIApplication.userDidTakeScreenshotNotification, object: nil)
  }

  override func stopObserving() {
    listening = false
    NotificationCenter.default.removeObserver(self)
  }

  @objc private func captureDidChange() {
    guard listening else { return }
    sendEvent(withName: "captureChanged", body: ["captured": UIScreen.main.isCaptured])
  }

  @objc private func didTakeScreenshot() {
    guard listening else { return }
    sendEvent(withName: "screenshot", body: nil)
  }

  /// Запись идёт прямо сейчас — при открытии экрана теста (событие придёт только при смене)
  @objc(isCaptured:rejecter:)
  func isCaptured(
    _ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async { resolve(UIScreen.main.isCaptured) }
  }
}

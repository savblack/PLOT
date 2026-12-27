import ExpoModulesCore
import UIKit

struct PlotAlertButton: Record {
  @Field var text: String = ""
  // "default", "cancel" or "destructive", as UIAlertAction.Style.
  @Field var style: String = "default"
  // The main button: the one the system draws filled.
  @Field var preferred: Bool = false
}

// The system alert (UIAlertController), presented by the app so it can carry
// the app's tint. React Native's Alert shows the same controller in a window
// of its own and offers no tint, so its main button is always system blue.
public class PlotAlertModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlotAlert")

    // Resolves the index of the button pressed.
    AsyncFunction("show") { (title: String, message: String?, buttons: [PlotAlertButton], tint: UIColor?, promise: Promise) in
      guard let presenter = self.topViewController() else {
        promise.reject("ERR_NO_PRESENTER", "No view controller to present the alert from.")
        return
      }
      let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
      if let tint { alert.view.tintColor = tint }
      for (index, button) in buttons.enumerated() {
        let style: UIAlertAction.Style = button.style == "cancel" ? .cancel : button.style == "destructive" ? .destructive : .default
        let action = UIAlertAction(title: button.text, style: style) { _ in promise.resolve(index) }
        alert.addAction(action)
        if button.preferred { alert.preferredAction = action }
      }
      presenter.present(alert, animated: true)
    }.runOnQueue(.main)
  }

  // The controller on top, so the alert shows over an open sheet or modal.
  private func topViewController() -> UIViewController? {
    var top = appContext?.utilities?.currentViewController()
    while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
    return top
  }
}

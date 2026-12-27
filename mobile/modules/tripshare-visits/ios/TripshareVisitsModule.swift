import ExpoModulesCore
import CoreLocation
import UIKit

private let enabledKey = "tripshare.visits.enabled"
private let storeKey = "tripshare.visits.list"

/// Keeps the visits iOS reports (arrived at a place / left it). iOS works these out itself, uses very little
/// battery, and wakes the app to deliver them even after it has been closed.
final class VisitRecorder: NSObject, CLLocationManagerDelegate {
  static let shared = VisitRecorder()
  private let manager: CLLocationManager

  override init() {
    manager = CLLocationManager()
    super.init()
    manager.delegate = self
  }

  func start() {
    UserDefaults.standard.set(true, forKey: enabledKey)
    manager.startMonitoringVisits()
  }

  func stop() {
    UserDefaults.standard.set(false, forKey: enabledKey)
    manager.stopMonitoringVisits()
  }

  /// After the app is relaunched (also in the background, by a visit), carry on if a trip is recording
  func resumeIfEnabled() {
    if UserDefaults.standard.bool(forKey: enabledKey) {
      manager.startMonitoringVisits()
    }
  }

  func locationManager(_ manager: CLLocationManager, didVisit visit: CLVisit) {
    var list = (UserDefaults.standard.array(forKey: storeKey) as? [[String: Any]]) ?? []
    var item: [String: Any] = [
      "lat": visit.coordinate.latitude,
      "lng": visit.coordinate.longitude,
      "acc": visit.horizontalAccuracy,
      "seen": Date().timeIntervalSince1970 * 1000,
    ]
    if visit.arrivalDate != Date.distantPast { item["arrival"] = visit.arrivalDate.timeIntervalSince1970 * 1000 }
    if visit.departureDate != Date.distantFuture { item["departure"] = visit.departureDate.timeIntervalSince1970 * 1000 }
    list.append(item)
    if list.count > 2000 { list.removeFirst(list.count - 2000) }
    UserDefaults.standard.set(list, forKey: storeKey)
  }

  static func storedJSON() -> String {
    let list = (UserDefaults.standard.array(forKey: storeKey) as? [[String: Any]]) ?? []
    guard let data = try? JSONSerialization.data(withJSONObject: list), let text = String(data: data, encoding: .utf8) else { return "[]" }
    return text
  }

  static func clearStored() {
    UserDefaults.standard.removeObject(forKey: storeKey)
  }
}

public class TripshareVisitsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TripshareVisits")

    Function("isAvailable") { () -> Bool in
      return CLLocationManager.significantLocationChangeMonitoringAvailable()
    }

    Function("start") {
      DispatchQueue.main.async { VisitRecorder.shared.start() }
    }

    Function("stop") {
      DispatchQueue.main.async { VisitRecorder.shared.stop() }
    }

    Function("isEnabled") { () -> Bool in
      return UserDefaults.standard.bool(forKey: enabledKey)
    }

    Function("getVisits") { () -> String in
      return VisitRecorder.storedJSON()
    }

    Function("clear") {
      VisitRecorder.clearStored()
    }
  }
}

public class TripshareVisitsAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    VisitRecorder.shared.resumeIfEnabled()
    return true
  }
}

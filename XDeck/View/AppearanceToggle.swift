import SwiftUI

/// How the deck picks light or dark: always one of them, or whatever macOS uses (Match System).
enum AppearanceMode: String, CaseIterable {
    case light, dark, system

    static let storageKey = "appearanceMode"

    /// The menu item.
    var title: String {
        switch self {
        case .light: return "Light"
        case .dark: return "Dark"
        case .system: return "Match System"
        }
    }

    /// The saved mode. The first time, it's saved too: users from before Match System keep the light
    /// or dark they had, and new installs follow the system.
    static func saved(in defaults: UserDefaults = .standard) -> AppearanceMode {
        if let mode = defaults.string(forKey: storageKey).flatMap(AppearanceMode.init(rawValue:)) {
            return mode
        }
        let isExistingUser = defaults.object(forKey: "isDarkMode") != nil
            || defaults.object(forKey: "activeColumnIndex") != nil
        let mode: AppearanceMode = isExistingUser ? (defaults.bool(forKey: "isDarkMode") ? .dark : .light) : .system
        defaults.set(mode.rawValue, forKey: storageKey)
        return mode
    }

    /// Whether macOS is in dark mode right now.
    static var systemIsDark: Bool {
        NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
    }
}

/// The light/dark switch, drawn by hand but a real button underneath: it takes keyboard focus and
/// Space toggles it.
struct AppearanceToggle<Content: View>: View {
    @Binding var isOn: Bool
    var label: Content
    @Environment(\.isEnabled) private var isEnabled

    init(isOn: Binding<Bool>, @ViewBuilder label: () -> Content) {
        self._isOn = isOn
        self.label = label()
    }

    var body: some View {
        Button {
            isOn.toggle()
        } label: {
            HStack {
                label
                RoundedRectangle(cornerRadius: 25.0)
                    .frame(width: 60, height: 30, alignment: .center)
                    .overlay(
                        HStack(spacing: 0) {
                            if isOn {
                                MoonIcon()
                                    .foregroundColor(.white)
                                    .frame(width: 27, height: 27)
                            }
                            Circle()
                                .frame(width: 20, height: 20)
                                .foregroundColor(.white)
                                .padding(3)
                                .offset(x: isOn ? 2 : -5, y: 0)
                                .animation(.linear(duration: 0.15), value: isOn)
                            if !isOn {
                                SunIcon()
                                    .foregroundColor(.white)
                                    .frame(width: 20, height: 20)
                            }
                        }
                    )
                    .foregroundColor(isOn ? Color(hex: "#606D7C") : Color.switchOffTrack)
                    .opacity(isEnabled ? 1 : 0.5)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // set() rather than push()/pop(): an exit that never arrives can't leave the cursor stuck.
        .onHover { inside in
            (inside && isEnabled ? NSCursor.pointingHand : NSCursor.arrow).set()
        }
        .accessibilityValue(isOn ? "On" : "Off")
    }
}

struct AppearanceToggle_Previews: PreviewProvider {
    @State static var isOn: Bool = true
    @State static var isOn2: Bool = false

    static var previews: some View {
        VStack {
            AppearanceToggle(isOn: $isOn) {
                Text("Dark")
            }
            AppearanceToggle(isOn: $isOn2) {
                Text("Light")
            }
        }
    }
}

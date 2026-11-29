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

/// A look for 𝕏's pages and the deck's bars (shared/scripts/applyTheme.js themes the pages). Each
/// theme other than 𝕏 Default goes with 𝕏's own dark or light mode, which the deck switches to.
struct DeckTheme: Identifiable, Equatable {
    let id: String
    let name: String
    /// 𝕏's mode the theme needs; nil for 𝕏 Default, which follows the Appearance setting.
    let isDark: Bool?
    /// The page's background and text; nil for 𝕏 Default, whose colors depend on its mode.
    let background: String?
    let foreground: String?
    let brand: String

    static let x = DeckTheme(
        id: "x", name: "𝕏 Default", isDark: nil, background: nil, foreground: nil, brand: "#1d9bf0")

    /// In menu and grid order. The colors must match applyTheme.js.
    static let all: [DeckTheme] = [
        x,
        DeckTheme(id: "nord", name: "Nord", isDark: true, background: "#2e3440", foreground: "#eceff4", brand: "#88c0d0"),
        DeckTheme(id: "dracula", name: "Dracula", isDark: true, background: "#282a36", foreground: "#f8f8f2", brand: "#bd93f9"),
        DeckTheme(
            id: "solarizedDark", name: "Solarized Dark", isDark: true,
            background: "#002b36", foreground: "#eee8d5", brand: "#268bd2"),
        DeckTheme(
            id: "solarizedLight", name: "Solarized Light", isDark: false,
            background: "#fdf6e3", foreground: "#073642", brand: "#1f76b3"),
        DeckTheme(id: "sepia", name: "Sepia", isDark: false, background: "#f4ecd8", foreground: "#3b2f22", brand: "#a0522d"),
        DeckTheme(
            id: "highContrast", name: "High Contrast", isDark: true,
            background: "#000000", foreground: "#ffffff", brand: "#ffd400"),
    ]

    /// The saved theme, or 𝕏 Default for an id that isn't one.
    static func named(_ id: String) -> DeckTheme {
        all.first { $0.id == id } ?? x
    }

    /// Background, text and brand for the theme's preview card. 𝕏 Default shows the mode 𝕏 is in.
    func previewColors(isDarkMode: Bool) -> (background: Color, foreground: Color, brand: Color) {
        let background = self.background ?? (isDarkMode ? "#000000" : "#ffffff")
        let foreground = self.foreground ?? (isDarkMode ? "#e7e9ea" : "#0f1419")
        return (Color(hex: background), Color(hex: foreground), Color(hex: brand))
    }
}

/// The accent the deck and the pages use instead of the theme's own color.
struct DeckAccent: Identifiable, Equatable {
    let name: String
    /// nil: the theme's own accent ("Theme Default").
    let hex: String?
    var id: String { hex ?? "" }

    static let all: [DeckAccent] = [
        DeckAccent(name: "Theme Default", hex: nil),
        DeckAccent(name: "Blue", hex: "#1d9bf0"),
        DeckAccent(name: "Yellow", hex: "#ffd400"),
        DeckAccent(name: "Pink", hex: "#f91880"),
        DeckAccent(name: "Purple", hex: "#7856ff"),
        DeckAccent(name: "Orange", hex: "#ff7a00"),
        DeckAccent(name: "Green", hex: "#00ba7c"),
    ]

    /// The saved accent if it's one of the list, otherwise nil (Theme Default).
    static func saved(_ hex: String?) -> String? {
        all.first { $0.hex != nil && $0.hex == hex?.lowercased() }?.hex
    }
}

/// The toolbar's Themes popover: a card per theme and a swatch per accent. Choices apply at once.
struct ThemesView: View {
    let themeID: String
    let accentHex: String?
    /// Whether 𝕏 is in dark mode now, for 𝕏 Default's card.
    let isDarkMode: Bool
    /// The deck's accent, for the rings around the selected card and swatch.
    let accent: Color
    let onSelectTheme: (DeckTheme) -> Void
    let onSelectAccent: (String?) -> Void

    private static let gridColumns = Array(repeating: GridItem(.fixed(112), spacing: 10), count: 3)

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Themes")
                .font(.headline)
            themeGrid
            Text("Accent")
                .font(.system(size: 12, weight: .semibold))
            accentRow
        }
        .padding(16)
    }

    private var themeGrid: some View {
        LazyVGrid(columns: Self.gridColumns, alignment: .leading, spacing: 10) {
            ForEach(DeckTheme.all) { theme in
                ThemeCard(
                    theme: theme, colors: theme.previewColors(isDarkMode: isDarkMode),
                    isSelected: theme.id == themeID, accent: accent
                ) {
                    onSelectTheme(theme)
                }
            }
        }
        // VoiceOver gets a real radio group.
        .accessibilityRepresentation {
            Picker("Theme", selection: Binding(get: { themeID }, set: { onSelectTheme(DeckTheme.named($0)) })) {
                ForEach(DeckTheme.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    private var accentRow: some View {
        let brand = Color(hex: DeckTheme.named(themeID).brand)
        return HStack(spacing: 8) {
            ForEach(DeckAccent.all) { option in
                AccentSwatch(
                    option: option, themeBrand: brand, isSelected: option.hex == accentHex, ring: accent
                ) {
                    onSelectAccent(option.hex)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Accent", selection: Binding(get: { accentHex ?? "" }, set: { onSelectAccent($0.isEmpty ? nil : $0) })) {
                ForEach(DeckAccent.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }
}

/// A theme's card: a small page in its colors (two lines of text and a button) and its name.
private struct ThemeCard: View {
    let theme: DeckTheme
    let colors: (background: Color, foreground: Color, brand: Color)
    let isSelected: Bool
    let accent: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 4) {
                preview
                Text(theme.name)
                    .font(.system(size: 12))
                    .lineLimit(1)
            }
            .frame(width: 112, height: 76)
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .strokeBorder(accent, lineWidth: 2)
                    .opacity(isSelected ? 1 : 0))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(theme.name)
    }

    private var preview: some View {
        VStack(alignment: .leading, spacing: 5) {
            Capsule().fill(colors.foreground).frame(width: 58, height: 5)
            Capsule().fill(colors.foreground.opacity(0.5)).frame(width: 42, height: 5)
            Capsule().fill(colors.brand).frame(width: 26, height: 10)
        }
        .padding(8)
        .frame(width: 104, height: 50, alignment: .topLeading)
        .background(RoundedRectangle(cornerRadius: 6).fill(colors.background))
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Color.primary.opacity(0.15), lineWidth: 1))
    }
}

/// A round accent swatch. Theme Default is split between the theme's own accent and a neutral gray.
private struct AccentSwatch: View {
    let option: DeckAccent
    let themeBrand: Color
    let isSelected: Bool
    let ring: Color
    let action: () -> Void

    private static let neutral = Color(hex: "#8b98a5")

    var body: some View {
        Button(action: action) {
            Circle()
                .fill(fill)
                .frame(width: 24, height: 24)
                .padding(3)
                .overlay(Circle().strokeBorder(ring, lineWidth: 2).opacity(isSelected ? 1 : 0))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .help(option.name)
    }

    private var fill: LinearGradient {
        let color = option.hex.map { Color(hex: $0) }
        let stops: [Gradient.Stop] = [
            .init(color: color ?? themeBrand, location: 0),
            .init(color: color ?? themeBrand, location: 0.5),
            .init(color: color ?? Self.neutral, location: 0.5),
            .init(color: color ?? Self.neutral, location: 1),
        ]
        return LinearGradient(stops: stops, startPoint: .leading, endPoint: .trailing)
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

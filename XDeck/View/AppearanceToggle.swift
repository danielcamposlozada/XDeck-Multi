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

    /// The app's own lime (from its logo), which 𝕏 Default uses instead of 𝕏's blue.
    static let x = DeckTheme(
        id: "x", name: "𝕏 Default", isDark: nil, background: nil, foreground: nil, brand: "#d9f46a")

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
        DeckTheme(
            id: "catppuccinMocha", name: "Catppuccin Mocha", isDark: true,
            background: "#1e1e2e", foreground: "#cdd6f4", brand: "#cba6f7"),
        DeckTheme(
            id: "catppuccinLatte", name: "Catppuccin Latte", isDark: false,
            background: "#eff1f5", foreground: "#4c4f69", brand: "#8839ef"),
        DeckTheme(
            id: "tokyoNight", name: "Tokyo Night", isDark: true,
            background: "#1a1b26", foreground: "#c0caf5", brand: "#7aa2f7"),
        DeckTheme(
            id: "gruvboxDark", name: "Gruvbox Dark", isDark: true,
            background: "#282828", foreground: "#ebdbb2", brand: "#fe8019"),
        DeckTheme(
            id: "gruvboxLight", name: "Gruvbox Light", isDark: false,
            background: "#fbf1c7", foreground: "#3c3836", brand: "#af3a03"),
        DeckTheme(
            id: "rosePine", name: "Rosé Pine", isDark: true,
            background: "#191724", foreground: "#e0def4", brand: "#ebbcba"),
        DeckTheme(
            id: "oneDark", name: "One Dark", isDark: true,
            background: "#282c34", foreground: "#dcdfe4", brand: "#61afef"),
        DeckTheme(
            id: "everforest", name: "Everforest", isDark: true,
            background: "#2d353b", foreground: "#d3c6aa", brand: "#a7c080"),
    ]

    /// The saved theme, or 𝕏 Default for an id that isn't one.
    static func named(_ id: String) -> DeckTheme {
        all.first { $0.id == id } ?? x
    }

    /// The page's background and text ('#rrggbb'): the theme's, or 𝕏's for the mode it's in.
    func pageColors(isDarkMode: Bool) -> (background: String, foreground: String) {
        (background ?? (isDarkMode ? "#000000" : "#ffffff"), foreground ?? (isDarkMode ? "#e7e9ea" : "#0f1419"))
    }

    /// Background, text and brand for the theme's preview card. 𝕏 Default shows the mode 𝕏 is in.
    func previewColors(isDarkMode: Bool) -> (background: Color, foreground: Color, brand: Color) {
        let page = pageColors(isDarkMode: isDarkMode)
        return (Color(hex: page.background), Color(hex: page.foreground), Color(hex: brand))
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
        DeckAccent(name: "Lime", hex: "#d9f46a"),
        DeckAccent(name: "𝕏 Blue", hex: "#1d9bf0"),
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

/// Accent-colored text and lines that stay readable: an accent too light for the background behind
/// it (the lime on a light page) gets a darker shade for links, rings and lines, while fills keep
/// the accent itself. Same rule as the Electron edition.
enum AccentContrast {
    /// The lime's readable shade, fixed: 5.94:1 on white.
    static let limeText = "#5a6b00"

    private static func components(_ hex: String) -> (Double, Double, Double) {
        var value: UInt64 = 0
        Scanner(string: String(hex.dropFirst())).scanHexInt64(&value)
        return (Double(value >> 16 & 0xFF), Double(value >> 8 & 0xFF), Double(value & 0xFF))
    }

    /// WCAG relative luminance of '#rrggbb'.
    static func luminance(_ hex: String) -> Double {
        func linear(_ channel: Double) -> Double {
            let value = channel / 255
            return value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        let (red, green, blue) = components(hex)
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }

    static func contrast(_ first: Double, _ second: Double) -> Double {
        (max(first, second) + 0.05) / (min(first, second) + 0.05)
    }

    /// The accent mixed toward black in 5 % steps until it's 4.5:1 on the background (toward white
    /// on a background too dark for that, such as purple on Nord). The lime gets `limeText`
    /// wherever that reads.
    static func readableText(_ accent: String, backgroundLuminance: Double) -> String {
        if accent.lowercased() == DeckTheme.x.brand, contrast(luminance(limeText), backgroundLuminance) >= 4.5 {
            return limeText
        }
        let target: Double = contrast(0, backgroundLuminance) >= contrast(1, backgroundLuminance) ? 0 : 255
        let (red, green, blue) = components(accent)
        var mixed = accent.lowercased()
        for step in 1...20 {
            let amount = Double(step) * 0.05
            func mix(_ channel: Double) -> Int { Int((channel + (target - channel) * amount).rounded()) }
            mixed = String(format: "#%02x%02x%02x", mix(red), mix(green), mix(blue))
            if contrast(luminance(mixed), backgroundLuminance) >= 4.5 { break }
        }
        return mixed
    }

    /// nil when the accent itself is readable on the background (3:1, as for large text and
    /// lines), otherwise `readableText`.
    static func accentText(_ accent: String, backgroundLuminance: Double) -> String? {
        guard WebViewConfigurations.isHexColor(accent.lowercased()) else { return nil }
        if contrast(luminance(accent), backgroundLuminance) >= 3 { return nil }
        return readableText(accent, backgroundLuminance: backgroundLuminance)
    }

    static func accentText(_ accent: String, on background: String) -> String? {
        accentText(accent, backgroundLuminance: luminance(background))
    }
}

/// The toolbar's Themes popover: a card per theme and typography, a swatch per accent and a row per
/// post font. Choices apply at once. It scrolls when it's taller than the screen allows.
struct ThemesView: View {
    let themeID: String
    let accentHex: String?
    /// Whether 𝕏 is in dark mode now, for 𝕏 Default's card.
    let isDarkMode: Bool
    /// The deck's accent, for the tint behind the chosen post font.
    let accent: Color
    /// The deck's accent as text and lines (darker when the accent is too light for the
    /// background), for the rings around the selected card and swatch.
    let accentText: Color
    let typographyID: String
    let postFontID: String
    let onSelectTheme: (DeckTheme) -> Void
    let onSelectAccent: (String?) -> Void
    let onSelectTypography: (DeckTypography) -> Void
    let onSelectPostFont: (PostFont) -> Void

    @Environment(\.deckTypography) private var typography
    @State private var contentHeight: CGFloat = 0

    private static let gridColumns = Array(repeating: GridItem(.fixed(112), spacing: 10), count: 4)
    private static let typographyColumns = Array(repeating: GridItem(.fixed(152), spacing: 11), count: 3)
    private static let postFontColumns = Array(repeating: GridItem(.fixed(234), spacing: 10), count: 2)
    /// The grid's width plus the padding.
    private static let width: CGFloat = 4 * 112 + 3 * 10 + 32

    /// As tall as the content, but never more than fits on the screen under the toolbar.
    private var height: CGFloat {
        let screen = NSScreen.main?.visibleFrame.height ?? 800
        let limit = max(320, screen - 160)
        return contentHeight > 0 ? min(contentHeight, limit) : limit
    }

    var body: some View {
        ScrollView(.vertical) {
            content
                .background(GeometryReader { geometry in
                    Color.clear.preference(key: ThemesHeightKey.self, value: geometry.size.height)
                })
        }
        .onPreferenceChange(ThemesHeightKey.self) { contentHeight = $0 }
        .frame(width: Self.width, height: height)
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Themes")
                .font(typography.display(size: 13, fallback: .headline))
            themeGrid
            sectionTitle("Accent")
            accentRow
            sectionTitle("Typography")
                .padding(.top, 4)
            typographyGrid
            sectionTitle("Post Font")
                .padding(.top, 4)
            postFontList
        }
        .padding(16)
        .frame(width: Self.width, alignment: .leading)
    }

    private func sectionTitle(_ title: String) -> some View {
        Text(title)
            .font(typography.display(size: 12, fallback: .system(size: 12, weight: .semibold)))
    }

    private var typographyGrid: some View {
        LazyVGrid(columns: Self.typographyColumns, alignment: .leading, spacing: 10) {
            ForEach(DeckTypography.all) { option in
                TypographyCard(typography: option, isSelected: option.id == typographyID, accent: accentText) {
                    onSelectTypography(option)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Typography", selection: Binding(
                get: { typographyID }, set: { onSelectTypography(DeckTypography.named($0)) }
            )) {
                ForEach(DeckTypography.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    private var postFontList: some View {
        LazyVGrid(columns: Self.postFontColumns, alignment: .leading, spacing: 6) {
            ForEach(PostFont.all) { font in
                PostFontRow(font: font, isSelected: font.id == postFontID, accent: accent, accentText: accentText) {
                    onSelectPostFont(font)
                }
            }
        }
        .accessibilityRepresentation {
            Picker("Post Font", selection: Binding(
                get: { postFontID }, set: { onSelectPostFont(PostFont.named($0)) }
            )) {
                ForEach(PostFont.all) { Text($0.name).tag($0.id) }
            }
            .pickerStyle(.radioGroup)
        }
    }

    private var themeGrid: some View {
        LazyVGrid(columns: Self.gridColumns, alignment: .leading, spacing: 10) {
            ForEach(DeckTheme.all) { theme in
                ThemeCard(
                    theme: theme, colors: theme.previewColors(isDarkMode: isDarkMode),
                    isSelected: theme.id == themeID, accent: accentText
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
                    option: option, themeBrand: brand, isSelected: option.hex == accentHex, ring: accentText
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

private struct ThemesHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// A typography's card: "Aa" and its name in its display font, and a line in its text font.
private struct TypographyCard: View {
    let typography: DeckTypography
    let isSelected: Bool
    let accent: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Aa")
                    .font(typography.display(size: 24, fallback: .system(size: 24, weight: .semibold)))
                Text(typography.name)
                    .font(typography.display(size: 12, fallback: .system(size: 12, weight: .semibold)))
                    .lineLimit(1)
                Text(typography.sample)
                    .font(typography.text(size: 10, fallback: .system(size: 10)))
                    .foregroundColor(.secondary)
                    .lineLimit(1)
            }
            .padding(.horizontal, 10)
            .frame(width: 152, height: 80, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 8).fill(Color.primary.opacity(0.05)))
            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Color.primary.opacity(0.15), lineWidth: 1))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .strokeBorder(accent, lineWidth: 2)
                    .opacity(isSelected ? 1 : 0))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(typography.name)
    }
}

/// A post font's row: its name in its own font, with a check when it's the one chosen.
private struct PostFontRow: View {
    let font: PostFont
    let isSelected: Bool
    let accent: Color
    let accentText: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: "checkmark")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundColor(accentText)
                    .opacity(isSelected ? 1 : 0)
                Text(font.name)
                    .font(font.previewFont(size: 13))
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 8)
            .frame(width: 234, height: 28, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 6).fill(accent.opacity(isSelected ? 0.14 : 0)))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .strokeBorder(accentText, lineWidth: 1.5)
                    .opacity(isSelected ? 1 : 0))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help(font.name)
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

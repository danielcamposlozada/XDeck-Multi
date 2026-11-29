import AppKit
import SwiftUI

// Skins (shared/skins.json, contract: .claude/investigacion/skins-contract.md). The JSON is bundled
// with the app and decoded once; everything that paints the deck reads the resolved `DeckLook`.

/// Any JSON value, for the parts of skins.json that are merged and read by path (chrome, glass,
/// textures) instead of decoded into fixed types.
enum SkinJSON: Decodable, Equatable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([SkinJSON])
    case object([String: SkinJSON])

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Double.self) {
            self = .number(value)
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else if let value = try? container.decode([SkinJSON].self) {
            self = .array(value)
        } else {
            self = .object(try container.decode([String: SkinJSON].self))
        }
    }

    subscript(key: String) -> SkinJSON {
        if case .object(let object) = self { return object[key] ?? .null }
        return .null
    }

    /// A dotted path, such as "titleBar.fill".
    subscript(path path: String) -> SkinJSON {
        path.split(separator: ".").reduce(self) { $0[String($1)] }
    }

    var string: String? {
        if case .string(let value) = self { return value }
        return nil
    }

    var number: Double? {
        if case .number(let value) = self { return value }
        return nil
    }

    var bool: Bool? {
        if case .bool(let value) = self { return value }
        return nil
    }

    var array: [SkinJSON]? {
        if case .array(let value) = self { return value }
        return nil
    }

    var isNull: Bool { self == .null }

    /// Objects merge key by key; anything else (arrays, null, scalars) replaces.
    func merged(with other: SkinJSON?) -> SkinJSON {
        guard let other else { return self }
        guard case .object(let base) = self, case .object(let top) = other else { return other }
        var result = base
        for (key, value) in top {
            result[key] = (base[key] ?? .null).merged(with: value)
        }
        return .object(result)
    }
}

/// The 13 palettes the skins bring (applyTheme.js has the same colors), plus their chrome colors.
struct SkinPalette: Decodable, Equatable {
    struct Chrome: Decodable, Equatable {
        let text: String
        let rule: String
        let sheet: String
        let accent2: String
        let onAccent2: String
        let error: String
    }

    let name: String
    let isDark: Bool
    let bg: String
    let bg2: String
    let bg3: String
    let fg: String
    let fg2: String
    let fg3: String
    let brand: String
    let brandHover: String
    let brandPressed: String
    let onBrand: String
    let border: String
    let chrome: Chrome
    /// Fixed colors of its own (Béton's signal, Candy Block's candies), by name.
    let colors: [String: String]?
}

struct SkinVariant: Decodable, Equatable, Identifiable {
    let id: String
    let name: String
    let isDark: Bool?
    /// A palette id, or "x" for 𝕏's own colors.
    let palette: String
    /// The page treatment (applySkin.js), nil for none.
    let page: String?
    let typography: String?
    let chrome: SkinJSON?
    let glass: SkinJSON?
}

struct Skin: Decodable, Equatable, Identifiable {
    struct ExtraDefault: Decodable, Equatable {
        let id: String
        let isOn: Bool

        enum CodingKeys: String, CodingKey {
            case id
            case isOn = "default"
        }
    }

    let id: String
    let name: String
    let description: String
    /// "follows" (Day/Night variants follow Appearance) or "locked" (the variant is chosen).
    let appearance: String
    let typography: String
    let postFont: String
    let extras: [ExtraDefault]
    let chrome: SkinJSON
    let variants: [SkinVariant]

    var followsAppearance: Bool { appearance == "follows" }

    /// The variant for 𝕏's mode (follows) or the chosen one (locked); else the first.
    func variant(chosen: String?, isDarkMode: Bool) -> SkinVariant {
        let found = followsAppearance
            ? variants.first { $0.isDark == isDarkMode }
            : variants.first { $0.id == chosen }
        return found ?? variants[0]
    }
}

struct SkinExtra: Decodable, Equatable {
    let name: String
    let hint: String
    let scope: String
    let pageFlag: String?
}

/// A font file of a typography role, as skins.json describes it.
struct SkinFaceRecord: Decodable, Equatable {
    let file: String
    let axes: [String: Double]?
    let followsSize: Bool?
    let bold: String?
    let tabular: Bool?

    var face: FontFace {
        FontFace(
            file: file, axes: (axes ?? [:]).mapValues { CGFloat($0) }, followsSize: followsSize ?? false,
            bold: bold, tabular: tabular ?? false)
    }
}

struct SkinTypographyRecord: Decodable, Equatable {
    let id: String
    let name: String
    let listed: Bool
    let sample: String
    let display: SkinFaceRecord?
    let text: SkinFaceRecord?
    let numeric: SkinFaceRecord?
    let control: SkinFaceRecord?
}

struct SkinPostFontRecord: Decodable, Equatable {
    let id: String
    let name: String
    let stack: String?
    let file: String?
    let boldFile: String?
    let sizeAdjust: Double?
}

/// shared/skins.json, decoded once at launch.
struct SkinCatalog: Decodable {
    struct Page: Decodable {
        let treatments: [String]
        let flags: [String]
    }

    let version: Int
    let defaultSkin: String
    let page: Page
    let skins: [Skin]
    let extras: [String: SkinExtra]
    let palettes: [String: SkinPalette]
    let typography: [SkinTypographyRecord]
    let postFonts: [SkinPostFontRecord]
    let textures: SkinJSON
    let chromeDefaults: SkinJSON

    static let shared: SkinCatalog = load()

    private static func load() -> SkinCatalog {
        if let url = Bundle.main.url(forResource: "skins", withExtension: "json"),
           let data = try? Data(contentsOf: url),
           let catalog = try? JSONDecoder().decode(SkinCatalog.self, from: data),
           catalog.skins.contains(where: { $0.id == "none" }) {
            return catalog
        }
        NSLog("XDeck: skins.json is missing or invalid; only 𝕏 Default is available.")
        // swiftlint:disable:next force_try
        return try! JSONDecoder().decode(SkinCatalog.self, from: Data(fallbackJSON.utf8))
    }

    /// Just 𝕏 Default, System and 𝕏's own post font, if the bundled file can't be read.
    private static let fallbackJSON = """
        {"version":1,"defaultSkin":"none","page":{"treatments":[],"flags":[]},
         "skins":[{"id":"none","name":"𝕏 Default","description":"","appearance":"follows","typography":"system",
           "postFont":"x","extras":[],"chrome":{},
           "variants":[{"id":"default","name":"𝕏 Default","isDark":null,"palette":"x","page":null}]}],
         "extras":{},"palettes":{},
         "typography":[{"id":"system","name":"System","listed":true,"sample":"The native look","display":null,
           "text":null,"numeric":null,"control":null}],
         "postFonts":[{"id":"x","name":"𝕏 Default","stack":null,"file":null}],
         "textures":{},"chromeDefaults":{}}
        """

    var noneSkin: Skin { skins.first { $0.id == "none" } ?? skins[0] }

    func skin(_ id: String) -> Skin? { skins.first { $0.id == id } }

    /// The skins' palettes in skin and variant order (the dictionary has none).
    var orderedPaletteIDs: [String] {
        var ids: [String] = []
        for skin in skins {
            for variant in skin.variants where palettes[variant.palette] != nil && !ids.contains(variant.palette) {
                ids.append(variant.palette)
            }
        }
        return ids
    }
}

// MARK: - Settings

/// What the user changed in one skin; nil fields are the skin's defaults.
struct SkinCustomization: Codable, Equatable {
    var variant: String?
    var theme: String?
    var accent: String?
    var typography: String?
    var postFont: String?
    var extras: [String: Bool]?

    var isEmpty: Bool {
        variant == nil && theme == nil && accent == nil && typography == nil && postFont == nil
            && (extras ?? [:]).isEmpty
    }

    /// Without the values that aren't valid for the skin.
    func validated(for skin: Skin) -> SkinCustomization {
        var result = SkinCustomization()
        if let variant, !skin.followsAppearance, skin.variants.contains(where: { $0.id == variant }) {
            result.variant = variant
        }
        if let theme, DeckTheme.all.contains(where: { $0.id == theme }) { result.theme = theme }
        result.accent = DeckAccent.saved(accent)
        if let typography, DeckTypography.all.contains(where: { $0.id == typography }) {
            result.typography = typography
        }
        if let postFont, PostFont.all.contains(where: { $0.id == postFont }) { result.postFont = postFont }
        let known = Set(skin.extras.map(\.id))
        let extras = (extras ?? [:]).filter { known.contains($0.key) }
        result.extras = extras.isEmpty ? nil : extras
        return result
    }
}

/// The `skin` and `skinCustom` settings, and the one-time move of the settings from before skins.
enum SkinSettings {
    static let skinKey = "skin"
    static let customKey = "skinCustom"

    /// `skinCustom` (a JSON string), validated: unknown skins and values are dropped.
    static func decode(_ json: String) -> [String: SkinCustomization] {
        guard let data = json.data(using: .utf8),
              let raw = try? JSONDecoder().decode([String: SkinCustomization].self, from: data)
        else { return [:] }
        var result: [String: SkinCustomization] = [:]
        for (id, custom) in raw {
            guard let skin = SkinCatalog.shared.skin(id) else { continue }
            let valid = custom.validated(for: skin)
            if !valid.isEmpty { result[id] = valid }
        }
        return result
    }

    static func encode(_ custom: [String: SkinCustomization]) -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        guard let data = try? encoder.encode(custom.filter { !$0.value.isEmpty }),
              let json = String(data: data, encoding: .utf8) else { return "{}" }
        return json
    }

    /// Once, on the first launch with skins: the theme, accent, typography and post font chosen
    /// before become the customization of 𝕏 Default. The old keys stay, for a downgrade.
    static func migrateIfNeeded(_ defaults: UserDefaults = .standard) {
        guard defaults.object(forKey: customKey) == nil else { return }
        var none = SkinCustomization()
        if let theme = defaults.string(forKey: "theme"), theme != DeckTheme.x.id { none.theme = theme }
        none.accent = defaults.string(forKey: "accentColor")
        if let typography = defaults.string(forKey: DeckTypography.storageKey), typography != DeckTypography.system.id {
            none.typography = typography
        }
        if let postFont = defaults.string(forKey: PostFont.storageKey), postFont != PostFont.x.id {
            none.postFont = postFont
        }
        let valid = none.validated(for: SkinCatalog.shared.noneSkin)
        // Written even when empty: it marks the settings as moved.
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let json = (try? encoder.encode(["none": valid])).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        defaults.set(json, forKey: customKey)
        defaults.set("none", forKey: skinKey)
    }
}

// MARK: - The resolved look

/// Everything a skin, its variant and the user's customization add up to, for 𝕏's mode.
struct DeckLook: Equatable {
    let skin: Skin
    let variant: SkinVariant
    let customization: SkinCustomization
    let theme: DeckTheme
    /// The accent the user chose; nil for the skin's own.
    let accent: String?
    let typography: DeckTypography
    let postFont: PostFont
    /// Each extra of the skin, in its order, and whether it's on.
    let extras: [(id: String, isOn: Bool)]
    let isDark: Bool
    let chrome: SkinJSON
    let glass: SkinJSON
    /// Hex colors by name: bg bg2 bg3 fg fg2 fg3 border text rule sheet error brand onBrand
    /// brandText accent2 onAccent2.
    let colors: [String: String]
    /// The variant's own palette's fixed colors (signal, candy1…), whatever the theme.
    let variantColors: [String: String]
    let pageTreatment: String?
    let pageFlags: [String]
    let reduceMotion: Bool
    let increaseContrast: Bool
    let reduceTransparency: Bool

    var isNone: Bool { skin.id == "none" }

    static func == (lhs: DeckLook, rhs: DeckLook) -> Bool {
        lhs.skin.id == rhs.skin.id && lhs.variant.id == rhs.variant.id && lhs.customization == rhs.customization
            && lhs.isDark == rhs.isDark && lhs.colors == rhs.colors && lhs.reduceMotion == rhs.reduceMotion
            && lhs.increaseContrast == rhs.increaseContrast && lhs.reduceTransparency == rhs.reduceTransparency
    }

    func isOn(_ extra: String) -> Bool { extras.first { $0.id == extra }?.isOn ?? false }

    /// Glasshouse's bars blur the aurora: the `glass` extra, unless transparency is reduced or
    /// contrast increased.
    var usesTranslucentGlass: Bool { isOn("glass") && !reduceTransparency && !increaseContrast }

    var hasGlass: Bool { !glass.isNull }

    /// Paper grain: only while its extra is on, and never with Increase Contrast.
    var showsGrain: Bool { isOn("grain") && !increaseContrast }

    /// The chrome token at a dotted path ("titleBar.fill").
    func token(_ path: String) -> SkinJSON { chrome[path: path] }

    func number(_ path: String, _ fallback: CGFloat) -> CGFloat {
        token(path).number.map { CGFloat($0) } ?? fallback
    }

    func string(_ path: String) -> String? { token(path).string }

    /// A text or line color; nil when the token is null or unknown.
    func color(_ path: String) -> Color? { color(value: token(path)) }

    var bg: Color { hexColor("bg") }
    var fg: Color { hexColor("fg") }

    func hexColor(_ name: String) -> Color { SkinColor.color(colors[name] ?? "#000000") ?? .black }

    /// The skin's radius for buttons and rows, cards and sheets, pills, dots.
    var controlRadius: CGFloat { number("radius.control", 6) }
    var cardRadius: CGFloat { number("radius.card", 10) }
    var pillRadius: CGFloat { number("radius.pill", 999) }

    /// Rules use the text color with Increase Contrast.
    func ruleColor(_ path: String) -> Color? {
        increaseContrast ? fg : color(path)
    }
}

extension DeckLook {
    /// The one resolver (contract §3): skin → variant → theme, accent, typography, post font, extras,
    /// colors and chrome tokens.
    static func resolve(
        skinID: String, custom: [String: SkinCustomization], isDarkMode: Bool,
        catalog: SkinCatalog = .shared
    ) -> DeckLook {
        let skin = catalog.skin(skinID) ?? catalog.noneSkin
        let customization = (custom[skin.id] ?? SkinCustomization()).validated(for: skin)
        let variant = skin.variant(chosen: customization.variant, isDarkMode: isDarkMode)
        let theme = DeckTheme.named(customization.theme ?? variant.palette)
        let typography = DeckTypography.named(customization.typography ?? variant.typography ?? skin.typography)
        let postFont = PostFont.named(customization.postFont ?? skin.postFont)
        let extras = skin.extras.map { (id: $0.id, isOn: customization.extras?[$0.id] ?? $0.isOn) }
        let isDark = theme.isDark ?? isDarkMode
        let chrome = catalog.chromeDefaults.merged(with: skin.chrome).merged(with: variant.chrome)
        let colors = lookColors(
            theme: theme, accent: customization.accent, isDarkMode: isDarkMode, isNoneSkin: skin.id == "none")
        var flags: [String] = isDark ? ["night"] : []
        for extra in extras where extra.isOn {
            if let flag = catalog.extras[extra.id]?.pageFlag { flags.append(flag) }
        }
        let workspace = NSWorkspace.shared
        return DeckLook(
            skin: skin, variant: variant, customization: customization, theme: theme,
            accent: customization.accent, typography: typography, postFont: postFont, extras: extras,
            isDark: isDark, chrome: chrome, glass: variant.glass ?? .null, colors: colors,
            variantColors: catalog.palettes[variant.palette]?.colors ?? [:],
            pageTreatment: variant.page.flatMap { catalog.page.treatments.contains($0) ? $0 : nil },
            pageFlags: flags.filter { catalog.page.flags.contains($0) },
            reduceMotion: workspace.accessibilityDisplayShouldReduceMotion,
            increaseContrast: workspace.accessibilityDisplayShouldIncreaseContrast,
            reduceTransparency: workspace.accessibilityDisplayShouldReduceTransparency)
    }

    /// The look's named colors (contract §3, colors of the look).
    private static func lookColors(
        theme: DeckTheme, accent: String?, isDarkMode: Bool, isNoneSkin: Bool
    ) -> [String: String] {
        var colors: [String: String] = [:]
        if let palette = theme.palette {
            colors = [
                "bg": palette.bg, "bg2": palette.bg2, "bg3": palette.bg3, "fg": palette.fg, "fg2": palette.fg2,
                "fg3": palette.fg3, "border": palette.border, "text": palette.chrome.text,
                "rule": palette.chrome.rule, "sheet": palette.chrome.sheet, "error": palette.chrome.error,
            ]
            let brand = accent ?? palette.brand
            colors["brand"] = brand
            colors["onBrand"] = accent.map(SkinColor.textOn) ?? palette.onBrand
        } else {
            let page = theme.pageColors(isDarkMode: isDarkMode)
            let isLight = AccentContrast.luminance(page.background) > 0.5
            let text = isLight ? "#536471" : "#8b98a5"
            let border = isLight ? "#eff3f4" : "#38444d"
            colors = [
                "bg": page.background, "fg": page.foreground,
                "bg2": SkinColor.mix(page.foreground, 0.06, page.background),
                "bg3": SkinColor.mix(page.foreground, 0.12, page.background),
                "fg2": text, "fg3": text, "text": text, "border": border,
                "rule": isNoneSkin ? border : SkinColor.mix(text, 0.45, page.background),
                "sheet": page.background, "error": isLight ? "#c62828" : "#ff7b72",
            ]
            let brand = accent ?? theme.brand
            colors["brand"] = brand
            colors["onBrand"] = SkinColor.textOn(brand)
        }
        let brand = colors["brand"] ?? theme.brand
        let background = colors["bg"] ?? "#ffffff"
        let brandText = AccentContrast.accentText(brand, on: background) ?? brand
        colors["brandText"] = brandText
        if let palette = theme.palette, accent == nil {
            colors["accent2"] = palette.chrome.accent2
            colors["onAccent2"] = palette.chrome.onAccent2
        } else {
            colors["accent2"] = brandText
            colors["onAccent2"] = background
        }
        return colors
    }
}

extension DeckLook {
    private struct CacheKey: Equatable {
        let skinID: String
        let customJSON: String
        let isDarkMode: Bool
        let accessibility: [Bool]
    }

    private static var cache: (key: CacheKey, look: DeckLook)?

    /// `resolve` from the settings as stored, reusing the last result while nothing changed (views
    /// read the look many times per update).
    static func current(skinID: String, customJSON: String, isDarkMode: Bool) -> DeckLook {
        let workspace = NSWorkspace.shared
        let key = CacheKey(
            skinID: skinID, customJSON: customJSON, isDarkMode: isDarkMode,
            accessibility: [
                workspace.accessibilityDisplayShouldReduceMotion, workspace.accessibilityDisplayShouldIncreaseContrast,
                workspace.accessibilityDisplayShouldReduceTransparency,
            ])
        if let cache, cache.key == key { return cache.look }
        let look = resolve(skinID: skinID, custom: SkinSettings.decode(customJSON), isDarkMode: isDarkMode)
        cache = (key, look)
        return look
    }
}

extension DeckLook {
    /// The value for "Skin Default" of each picker, for this skin and variant.
    var defaultThemeID: String { variant.palette }
    var defaultTypographyID: String { variant.typography ?? skin.typography }
    var defaultPostFontID: String { skin.postFont }

    /// Why the Appearance switch is off, or nil when it can be used: it can with 𝕏's own colors,
    /// and with a Day/Night skin whose theme wasn't changed.
    var appearanceLockName: String? {
        if theme.isDark == nil { return nil }
        if skin.followsAppearance && customization.theme == nil { return nil }
        if customization.theme != nil { return "\(theme.name) theme" }
        return "\(theme.name) variant"
    }

    /// 𝕏's mode the look keeps, when it keeps one.
    var lockedDarkMode: Bool? { appearanceLockName == nil ? nil : theme.isDark }
}

/// The deck's resolved look, for the views inside it (next to `deckTypography` and `deckAccent`).
private struct DeckSkinKey: EnvironmentKey {
    static let defaultValue = DeckLook.resolve(skinID: "none", custom: [:], isDarkMode: false)
}

extension EnvironmentValues {
    var deckSkin: DeckLook {
        get { self[DeckSkinKey.self] }
        set { self[DeckSkinKey.self] = newValue }
    }
}

// MARK: - Colors

enum SkinColor {
    /// "#rrggbb" or "#rrggbbaa".
    static func color(_ hex: String, opacity: Double = 1) -> Color? {
        guard hex.hasPrefix("#") else { return nil }
        let digits = hex.dropFirst()
        guard digits.count == 6 || digits.count == 8, let value = UInt64(digits, radix: 16) else { return nil }
        let hasAlpha = digits.count == 8
        let rgb = hasAlpha ? value >> 8 : value
        let alpha = hasAlpha ? Double(value & 0xff) / 255 : 1
        return Color(
            .sRGB, red: Double(rgb >> 16 & 0xff) / 255, green: Double(rgb >> 8 & 0xff) / 255,
            blue: Double(rgb & 0xff) / 255, opacity: alpha * opacity)
    }

    private static func channels(_ hex: String) -> (Double, Double, Double) {
        let value = UInt64(hex.dropFirst().prefix(6), radix: 16) ?? 0
        return (Double(value >> 16 & 0xff), Double(value >> 8 & 0xff), Double(value & 0xff))
    }

    /// `amount` of `top` over `base`, both '#rrggbb'.
    static func mix(_ top: String, _ amount: Double, _ base: String) -> String {
        let (r1, g1, b1) = channels(top)
        let (r2, g2, b2) = channels(base)
        func blend(_ a: Double, _ b: Double) -> Int { Int((a * amount + b * (1 - amount)).rounded()) }
        return String(format: "#%02x%02x%02x", blend(r1, r2), blend(g1, g2), blend(b1, b2))
    }

    /// Text on a fill of this color (the same rule as `Color.textOnFill`).
    static func textOn(_ hex: String) -> String {
        AccentContrast.luminance(hex) > 0.4 ? "#0f1419" : "#ffffff"
    }
}

/// How a chrome fill is painted.
enum SkinPaint: Equatable {
    case color(Color)
    /// Left to right at a CSS angle (90 = left to right, 180 = top to bottom).
    case gradient([Color], angle: Double)
    /// By column position.
    case cycle([SkinPaint])
    /// A Glasshouse recipe: glass, gel, orb, glassPanel, secondaryGel, stripes, plate.
    case recipe(String)

    func forPosition(_ index: Int) -> SkinPaint {
        if case .cycle(let paints) = self, !paints.isEmpty { return paints[index % paints.count].forPosition(0) }
        return self
    }

    /// One color standing for it (for fades and fallbacks).
    var mainColor: Color? {
        switch self {
        case .color(let color): return color
        case .gradient(let colors, _): return colors.first
        case .cycle(let paints): return paints.first?.mainColor
        case .recipe: return nil
        }
    }
}

extension DeckLook {
    static let recipeNames: Set<String> = ["glass", "gel", "orb", "glassPanel", "secondaryGel", "stripes", "plate"]

    /// A color name ("brand/14", "glass.edge", "#rrggbbaa") as a hex string and an opacity.
    func hex(named value: String) -> (String, Double)? {
        var name = value
        var opacity = 1.0
        if let slash = value.firstIndex(of: "/"), let percent = Double(value[value.index(after: slash)...]) {
            name = String(value[..<slash])
            opacity = percent / 100
        }
        if name.hasPrefix("#") { return (name, opacity) }
        if name == "transparent" { return ("#00000000", 1) }
        if let hex = colors[name] ?? variantColors[name] { return (hex, opacity) }
        if name.hasPrefix("glass."), let hex = glass[path: String(name.dropFirst(6))].string { return (hex, opacity) }
        return nil
    }

    func color(value: SkinJSON) -> Color? {
        guard let name = value.string, !DeckLook.recipeNames.contains(name),
              let (hex, opacity) = hex(named: name) else { return nil }
        return SkinColor.color(hex, opacity: opacity)
    }

    func paint(_ path: String) -> SkinPaint? { paint(value: token(path)) }

    func paint(value: SkinJSON) -> SkinPaint? {
        if let name = value.string {
            if DeckLook.recipeNames.contains(name) { return .recipe(name) }
            return color(value: value).map { .color($0) }
        }
        if let stops = value["gradient"].array {
            let colors = stops.compactMap { color(value: $0) }
            return colors.isEmpty ? nil : .gradient(colors, angle: value["angle"].number ?? 90)
        }
        if let items = value["cycle"].array {
            let paints = items.compactMap { paint(value: $0) }
            return paints.isEmpty ? nil : .cycle(paints)
        }
        return nil
    }

    /// `[[x, y, blur, spread, color], …]`.
    func shadows(_ path: String) -> [SkinShadow] {
        (token(path).array ?? []).compactMap { item in
            guard let parts = item.array, parts.count == 5,
                  let color = color(value: parts[4]) else { return nil }
            let numbers = parts[0..<4].map { CGFloat($0.number ?? 0) }
            return SkinShadow(x: numbers[0], y: numbers[1], blur: numbers[2], spread: numbers[3], color: color)
        }
    }

    /// Stops like `[["#ffffff8c", 0], …]` (percent) in the variant's glass.
    func glassStops(_ path: String) -> [Gradient.Stop] {
        (glass[path: path].array ?? []).compactMap { item in
            guard let parts = item.array, parts.count == 2, let hex = parts[0].string,
                  let color = SkinColor.color(hex), let location = parts[1].number else { return nil }
            return Gradient.Stop(color: color, location: location / 100)
        }
    }

    func glassColor(_ path: String) -> Color? {
        glass[path: path].string.flatMap { SkinColor.color($0) }
    }
}

struct SkinShadow: Equatable {
    let x: CGFloat
    let y: CGFloat
    let blur: CGFloat
    let spread: CGFloat
    let color: Color
}

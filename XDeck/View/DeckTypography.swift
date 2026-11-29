import CoreText
import SwiftUI

/// The fonts the app brings (shared/fonts, copied into the app as its `fonts` folder): registered
/// for the app at launch, and read from their files to build fonts and the Post Font data URLs.
enum BundledFonts {
    private static let directory = Bundle.main.url(forResource: "fonts", withExtension: nil)
    private static var hasRegistered = false
    private static var descriptors: [String: CTFontDescriptor] = [:]
    /// Each file's variation axes: tag (such as "wght") to its range.
    private static var axisRanges: [String: [String: ClosedRange<CGFloat>]] = [:]
    private static var fonts: [String: Font] = [:]
    private static var base64Strings: [String: String] = [:]

    /// Makes every bundled font available to the app (not to other apps). Once, at launch.
    static func register() {
        guard !hasRegistered, let directory else { return }
        hasRegistered = true
        let files = (try? FileManager.default.contentsOfDirectory(
            at: directory, includingPropertiesForKeys: nil)) ?? []
        for url in files where url.pathExtension == "woff2" {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }

    static func url(of file: String) -> URL? {
        directory?.appendingPathComponent(file)
    }

    /// The file's own font (its first descriptor): named instances of variable fonts have odd family
    /// names, so fonts are built from this and their axes set explicitly.
    static func descriptor(of file: String) -> CTFontDescriptor? {
        if let cached = descriptors[file] { return cached }
        guard let url = url(of: file),
              let list = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
              let first = list.first else { return nil }
        descriptors[file] = first
        return first
    }

    /// The font's variation axes and their ranges; empty for a static font.
    static func axes(of file: String) -> [String: ClosedRange<CGFloat>] {
        if let cached = axisRanges[file] { return cached }
        guard let descriptor = descriptor(of: file) else { return [:] }
        let font = CTFontCreateWithFontDescriptor(descriptor, 12, nil)
        var ranges: [String: ClosedRange<CGFloat>] = [:]
        let list = CTFontCopyVariationAxes(font) as? [[CFString: Any]] ?? []
        for axis in list {
            guard let identifier = (axis[kCTFontVariationAxisIdentifierKey] as? NSNumber)?.uint32Value,
                  let minimum = (axis[kCTFontVariationAxisMinimumValueKey] as? NSNumber)?.doubleValue,
                  let maximum = (axis[kCTFontVariationAxisMaximumValueKey] as? NSNumber)?.doubleValue,
                  minimum <= maximum else { continue }
            ranges[tagName(identifier)] = CGFloat(minimum)...CGFloat(maximum)
        }
        axisRanges[file] = ranges
        return ranges
    }

    /// The face at `size` as a CoreText font, or nil when its file can't be read.
    static func ctFont(_ face: FontFace, size: CGFloat) -> CTFont? {
        guard let base = descriptor(of: face.file) else { return nil }
        let ranges = axes(of: face.file)
        var values = face.axes
        if face.followsSize { values["opsz"] = size }
        var variation: [NSNumber: NSNumber] = [:]
        for (tag, value) in values {
            // Only axes the font has, inside their range.
            guard let range = ranges[tag], let identifier = tagValue(tag) else { continue }
            let clamped = min(max(value, range.lowerBound), range.upperBound)
            variation[NSNumber(value: identifier)] = NSNumber(value: Double(clamped))
        }
        let attributes = [kCTFontVariationAttribute: variation] as CFDictionary
        let descriptor = variation.isEmpty ? base : CTFontDescriptorCreateCopyWithAttributes(base, attributes)
        return CTFontCreateWithFontDescriptor(descriptor, size, nil)
    }

    /// The face at `size`, cached; nil when its file can't be read (callers use the system font then).
    static func font(_ face: FontFace, size: CGFloat) -> Font? {
        let key = "\(face.file)|\(size)|\(face.axes.sorted { $0.key < $1.key })|\(face.followsSize)"
        if let cached = fonts[key] { return cached }
        guard let ctFont = ctFont(face, size: size) else { return nil }
        let font = Font(ctFont)
        fonts[key] = font
        return font
    }

    /// The file's bytes in base64, cached, for a `data:font/woff2;base64,…` URL.
    static func base64(of file: String) -> String? {
        if let cached = base64Strings[file] { return cached }
        guard let url = url(of: file), let data = try? Data(contentsOf: url) else { return nil }
        let string = data.base64EncodedString()
        base64Strings[file] = string
        return string
    }

    /// "wght" → its 32-bit OpenType tag.
    static func tagValue(_ tag: String) -> UInt32? {
        let bytes = Array(tag.utf8)
        guard bytes.count == 4 else { return nil }
        return bytes.reduce(0) { ($0 << 8) | UInt32($1) }
    }

    static func tagName(_ value: UInt32) -> String {
        let bytes = [24, 16, 8, 0].map { UInt8((value >> UInt32($0)) & 0xff) }
        return String(decoding: bytes, as: UTF8.self)
    }
}

/// A bundled font file with its variation axes set.
struct FontFace: Equatable {
    let file: String
    /// Axis values by tag, such as ["wght": 600]. Axes the font doesn't have are left out.
    var axes: [String: CGFloat] = [:]
    /// Whether the optical size (opsz) follows the point size.
    var followsSize = false
}

/// A typography for the app's own views (Typography setting). Display: column titles, headings of
/// sheets and the toast's title. Text: body and secondary text of sheets and cards. Numeric: unread
/// counts, zoom and download progress. Small controls (buttons, menus, toolbar) stay in the system
/// font, and so does any role a route doesn't change or whose font can't be read.
struct DeckTypography: Identifiable, Equatable {
    let id: String
    let name: String
    let displayFace: FontFace?
    let textFace: FontFace?
    /// Whether numbers use IBM Plex Mono; otherwise the system font with monospaced digits.
    let usesMono: Bool
    /// A short line for its card in the Themes sheet.
    let sample: String

    static let storageKey = "typography"

    static let system = DeckTypography(
        id: "system", name: "System", displayFace: nil, textFace: nil, usesMono: false, sample: "The native macOS look")

    /// In menu and grid order.
    static let all: [DeckTypography] = [
        system,
        DeckTypography(
            id: "technical", name: "Technical",
            displayFace: FontFace(file: "SpaceGrotesk.woff2", axes: ["wght": 600]),
            textFace: nil, usesMono: true, sample: "Grotesk titles, mono counts"),
        DeckTypography(
            id: "plex", name: "Plex",
            displayFace: FontFace(file: "IBMPlexSans.woff2", axes: ["wght": 600]),
            textFace: FontFace(file: "IBMPlexSans.woff2", axes: ["wght": 400]),
            usesMono: true, sample: "One family: IBM Plex"),
        DeckTypography(
            id: "character", name: "Character",
            displayFace: FontFace(file: "BricolageGrotesque.woff2", axes: ["wght": 650], followsSize: true),
            textFace: FontFace(file: "AtkinsonHyperlegibleNext.woff2", axes: ["wght": 400]),
            usesMono: false, sample: "Lively titles, legible text"),
        DeckTypography(
            id: "editorial", name: "Editorial",
            displayFace: FontFace(file: "Newsreader.woff2", axes: ["wght": 600], followsSize: true),
            textFace: FontFace(file: "Inter.woff2", axes: ["wght": 400], followsSize: true),
            usesMono: false, sample: "Serif titles, Inter text"),
        DeckTypography(
            id: "softSerif", name: "Soft Serif",
            displayFace: FontFace(
                file: "Fraunces.woff2", axes: ["wght": 600, "SOFT": 50, "WONK": 0], followsSize: true),
            textFace: FontFace(file: "AtkinsonHyperlegibleNext.woff2", axes: ["wght": 400]),
            usesMono: false, sample: "A soft serif, legible text"),
    ]

    /// The saved typography, or System for an id that isn't one.
    static func named(_ id: String) -> DeckTypography {
        all.first { $0.id == id } ?? system
    }

    /// The display font at `size`; `fallback` (what the view used before) when the route has none.
    func display(size: CGFloat, fallback: Font) -> Font {
        displayFace.flatMap { BundledFonts.font($0, size: size) } ?? fallback
    }

    func text(size: CGFloat, fallback: Font) -> Font {
        textFace.flatMap { BundledFonts.font($0, size: size) } ?? fallback
    }

    /// Numbers that change in place (counts, zoom, progress): their digits keep the same width.
    func numeric(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        let system = Font.system(size: size, weight: weight).monospacedDigit()
        guard usesMono else { return system }
        let isBold = weight == .semibold || weight == .bold || weight == .heavy || weight == .black
        let face = FontFace(file: isBold ? "IBMPlexMono-SemiBold.woff2" : "IBMPlexMono-Regular.woff2")
        return BundledFonts.font(face, size: size) ?? system
    }
}

/// The font of 𝕏's pages (Post Font setting); shared/scripts/applyPostFont.js applies it.
struct PostFont: Identifiable, Equatable {
    let id: String
    let name: String
    /// The CSS font-family list; nil for 𝕏's own font.
    let stack: String?
    /// The bundled woff2 that goes first in the list (as 'XDeck Post'); nil for a system font.
    let file: String?

    static let storageKey = "postFont"

    private static let sansFallback = "TwitterChirp, -apple-system, system-ui, 'Segoe UI', sans-serif"
    private static let serifFallback = "Georgia, 'Times New Roman', serif"

    static let x = PostFont(id: "x", name: "𝕏 Default", stack: nil, file: nil)

    /// In menu and list order.
    static let all: [PostFont] = [
        x,
        PostFont(
            id: "system", name: "System",
            stack: "-apple-system, system-ui, 'Segoe UI', Ubuntu, Cantarell, sans-serif", file: nil),
        PostFont(id: "inter", name: "Inter", stack: sansFallback, file: "Inter.woff2"),
        PostFont(
            id: "atkinson", name: "Atkinson Hyperlegible Next", stack: sansFallback,
            file: "AtkinsonHyperlegibleNext.woff2"),
        PostFont(id: "plexSans", name: "IBM Plex Sans", stack: sansFallback, file: "IBMPlexSans.woff2"),
        PostFont(id: "literata", name: "Literata", stack: serifFallback, file: "Literata.woff2"),
        PostFont(id: "sourceSerif", name: "Source Serif 4", stack: serifFallback, file: "SourceSerif4.woff2"),
    ]

    /// The saved post font, or 𝕏 Default for an id that isn't one.
    static func named(_ id: String) -> PostFont {
        all.first { $0.id == id } ?? x
    }

    /// Its name drawn in its own font (the system font for 𝕏 Default and System).
    func previewFont(size: CGFloat) -> Font {
        let system = Font.system(size: size)
        guard let file else { return system }
        return BundledFonts.font(FontFace(file: file, axes: ["wght": 400], followsSize: true), size: size) ?? system
    }
}

/// The deck's typography, for the views inside it.
private struct DeckTypographyKey: EnvironmentKey {
    static let defaultValue = DeckTypography.system
}

extension EnvironmentValues {
    var deckTypography: DeckTypography {
        get { self[DeckTypographyKey.self] }
        set { self[DeckTypographyKey.self] = newValue }
    }
}

import SwiftUI

// A column's title bar in a skin (contract §6–7): its fill, textures, rules, the active column's
// marker, the title, the decorative index and metrics, and the loading bar. Paint only: the bar
// keeps its 30 pt, its contents, their order and what they do. 𝕏 Default doesn't use these.

extension DeckLook {
    var markerType: String { string("marker.type") ?? "line" }

    /// Whether the active bar is filled by its marker (Slab's invert, Glasshouse's gel).
    var markerFillsBar: Bool { markerType == "invert" || markerType == "gel" }

    /// Icons, handle and other text on a bar.
    func titleBarForeground(isActive: Bool, position: Int) -> Color {
        if isActive && markerFillsBar, let color = color("marker.barFg") { return color }
        return color("titleBar.fg") ?? hexColor("text")
    }

    /// The column icon: the marker's icon color on the active bar, if it has one.
    func titleBarIconColor(isActive: Bool, position: Int) -> Color {
        if isActive, !markerFillsBar, let color = color("marker.iconColor") { return color }
        return titleBarForeground(isActive: isActive, position: position)
    }

    func titleColor(isActive: Bool) -> Color {
        if isActive {
            if let color = color("marker.titleColor") { return color }
            if markerFillsBar, let color = color("marker.barFg") { return color }
        }
        return color("title.color") ?? fg
    }
}

/// The bar's background: its fill (by column position), its texture, and the active marker's
/// fill or texture. Gel's glow stays inside the bar, so nothing paints over a web view.
struct SkinTitleBarBackground: View {
    let isActive: Bool
    let position: Int
    @Environment(\.deckSkin) private var look

    var body: some View {
        ZStack {
            SkinFill(paint: barPaint)
            SkinTexture(name: look.string("titleBar.texture"))
            if isActive {
                SkinTexture(name: look.string("marker.barTexture"))
                if look.markerType == "gel" && !look.increaseContrast {
                    innerGlow
                }
            }
        }
        .accessibilityHidden(true)
    }

    private var barPaint: SkinPaint? {
        if isActive && look.markerType == "invert" { return look.paint("marker.barFill") }
        if isActive && look.markerType == "gel" { return .recipe("gel") }
        return look.paint("titleBar.fill")?.forPosition(position)
    }

    private var innerGlow: some View {
        let glow = look.token("marker.glow")
        let blur = CGFloat(glow["blur"].number ?? 18)
        return Rectangle()
            .strokeBorder(look.color(value: glow["color"]) ?? .clear, lineWidth: CGFloat(glow["spread"].number ?? 2) * 2)
            .blur(radius: blur / 4)
            .clipped()
    }
}

/// Over the bar: its bottom rule (inside the 30 pt), the separator to the next column, the active
/// marker along the top, and the loading bar.
struct SkinTitleBarOverlay: View {
    let isActive: Bool
    let isLoading: Bool
    @Environment(\.deckSkin) private var look

    var body: some View {
        ZStack {
            VStack(spacing: 0) {
                if isActive { marker }
                Spacer(minLength: 0)
                if isLoading { SkinLoadingBar() }
                Rectangle()
                    .fill(look.ruleColor("titleBar.ruleColor") ?? .clear)
                    .frame(height: look.number("titleBar.ruleWidth", 1))
            }
            HStack(spacing: 0) {
                Spacer(minLength: 0)
                Rectangle()
                    .fill(look.ruleColor("titleBar.separatorColor") ?? .clear)
                    .frame(width: look.number("titleBar.separatorWidth", 1))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var marker: some View {
        switch look.markerType {
        case "doubleRule":
            let rule = look.token("marker.doubleRule")
            let color = look.color(value: rule["color"]) ?? look.fg
            let width = CGFloat(rule["lineWidth"].number ?? 1)
            VStack(spacing: max(CGFloat(rule["height"].number ?? 4) - 2 * width, 0)) {
                Rectangle().fill(color).frame(height: width)
                Rectangle().fill(color).frame(height: width)
            }
        default:
            if !look.token("marker.line").isNull {
                VStack(spacing: 0) {
                    SkinFill(paint: look.paint("marker.line.color"))
                        .frame(height: look.number("marker.line.height", 2))
                    if let under = look.color("marker.line.underRule") {
                        Rectangle().fill(under).frame(height: 1)
                    }
                }
            }
        }
    }
}

/// The column's title in the skin: case, tracking and color, and the marker's treatment of the
/// active title (Root's prompt, a filled block, italic, Béton's underline, Glasshouse's plate).
struct SkinTitleBarTitle: View {
    let title: String
    let isActive: Bool
    @Environment(\.deckSkin) private var look
    @Environment(\.deckTypography) private var typography

    private static let size: CGFloat = 12

    var body: some View {
        switch look.markerType {
        case "prompt":
            prompt
        case "titleBlock" where isActive:
            block
        default:
            plain
        }
    }

    private var font: Font { typography.display(size: Self.size, fallback: .system(size: Self.size, weight: .semibold)) }

    private func text(_ color: Color) -> some View {
        let isUpper = look.string("title.case") == "uppercase"
        return Text(isUpper ? title.uppercased() : title)
            .font(font)
            .italic(isActive && look.token("marker.titleItalic").bool == true)
            .tracking(look.number("title.tracking", 0) * Self.size)
            .foregroundColor(color)
            .lineLimit(1)
            .truncationMode(.middle)
    }

    @ViewBuilder
    private var plain: some View {
        let underline = look.token("marker.titleUnderline")
        if isActive, let color = look.color(value: underline["color"]) {
            text(look.titleColor(isActive: true))
                .overlay(alignment: .bottom) {
                    Rectangle()
                        .fill(color)
                        .frame(height: CGFloat(underline["thickness"].number ?? 2))
                        .offset(y: CGFloat(underline["offset"].number ?? 3))
                        .accessibilityHidden(true)
                }
        } else if !isActive && look.token("titleBar.titlePlate").bool == true && !look.increaseContrast {
            text(look.titleColor(isActive: false))
                .background(
                    RoundedRectangle(cornerRadius: 6)
                        .fill(look.glassColor("plate") ?? .clear)
                        .padding(-3)
                        .blur(radius: 2.5))
        } else {
            text(look.titleColor(isActive: isActive))
        }
    }

    private var block: some View {
        let block = look.token("marker.titleBlock")
        let radius = CGFloat(block["radius"].number ?? 0)
        return text(look.color(value: block["fg"]) ?? look.bg)
            .padding(.horizontal, CGFloat(block["padX"].number ?? 6))
            .padding(.vertical, CGFloat(block["padY"].number ?? 1))
            .background(SkinFill(paint: look.paint(value: block["fill"]), radius: radius))
            .skinShadows(look.shadows("marker.titleBlock.shadow"), radius: radius)
    }

    /// "> Home ▮" on the active bar, "  Home" on the others, so nothing shifts. Static.
    private var prompt: some View {
        let prompt = look.token("marker.prompt")
        let color = look.color(value: prompt["color"]) ?? look.hexColor("brand")
        let prefix = isActive ? prompt["prefix"].string ?? "> " : prompt["inactivePrefix"].string ?? "  "
        return HStack(spacing: 0) {
            Text(prefix).font(font).foregroundColor(color).accessibilityHidden(true)
            text(look.titleColor(isActive: isActive))
                .layoutPriority(1)
            if isActive {
                Text(prompt["suffix"].string ?? " ▮").font(font).foregroundColor(color).accessibilityHidden(true)
            }
        }
    }
}

/// Slab's big numeral ("01") or Béton's coordinate box ("A1") before the column icon. Decorative.
struct SkinColumnIndex: View {
    let position: Int
    let isActive: Bool
    @Environment(\.deckSkin) private var look

    var body: some View {
        let index = look.token("titleBar.index")
        switch index["type"].string {
        case "numeral"?:
            numeral(index)
        case "coordinate"?:
            coordinate(index)
        default:
            EmptyView()
        }
    }

    private func numeral(_ index: SkinJSON) -> some View {
        let size = CGFloat(index["size"].number ?? 35)
        let color = isActive && look.markerFillsBar ? look.color("marker.barFg") : look.color(value: index["color"])
        return Text(String(format: "%02d", position + 1))
            .font(
                BundledFonts.font(FontFace(file: "Inter.woff2", axes: ["wght": CGFloat(index["weight"].number ?? 900)]), size: size)
                    ?? .system(size: size, weight: .black))
            .tracking(CGFloat(index["tracking"].number ?? 0) * size)
            .foregroundColor(color ?? look.fg)
            .frame(height: CGFloat(index["lineHeight"].number ?? 31), alignment: .top)
            .padding(.leading, CGFloat(index["offsetX"].number ?? 0))
            .fixedSize()
            .frame(height: 30, alignment: .top)
            .clipped()
            .accessibilityHidden(true)
    }

    private func coordinate(_ index: SkinJSON) -> some View {
        let size = CGFloat(index["size"].number ?? 10)
        let letters = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
        let label = "\(letters[position % letters.count])1"
        let fill = isActive ? look.color("marker.indexFill") : nil
        let foreground = isActive ? look.color("marker.indexFg") : look.color(value: index["color"])
        let border = index["border"]
        let face = FontFace(file: "IBMPlexMono-SemiBold.woff2")
        return Text(label)
            .font(BundledFonts.font(face, size: size) ?? .system(size: size, weight: .semibold, design: .monospaced))
            .foregroundColor(foreground ?? look.fg)
            .padding(.horizontal, CGFloat(index["padX"].number ?? 3))
            .padding(.vertical, CGFloat(index["padY"].number ?? 2))
            .background(Rectangle().fill(fill ?? .clear))
            .overlay(Rectangle().strokeBorder(
                look.color(value: border["color"]) ?? .clear, lineWidth: CGFloat(border["width"].number ?? 1)))
            .fixedSize()
            .accessibilityHidden(true)
    }
}

enum SkinFontWeight {
    static func weight(_ value: Double) -> Font.Weight {
        switch value {
        case ..<450: return .regular
        case ..<550: return .medium
        case ..<650: return .semibold
        case ..<850: return .bold
        default: return .black
        }
    }
}

/// Béton's "X000 W320": the column's offset and width, on bars at least 300 pt wide. Decorative.
struct SkinColumnMetrics: View {
    let x: CGFloat
    let width: CGFloat
    @Environment(\.deckSkin) private var look
    @Environment(\.deckTypography) private var typography

    var body: some View {
        if look.token("titleBar.metrics").bool == true && width >= 300 {
            Text(String(format: "X%03d W%d", Int(x.rounded()), Int(width.rounded())))
                .font(typography.numeric(size: 10))
                .foregroundColor(look.hexColor("text"))
                .lineLimit(1)
                .fixedSize()
                .accessibilityHidden(true)
        }
    }
}

/// The loading bar in the skin (`loading.*`): sliding (as before), in steps, a sliding gradient,
/// or Glasshouse's moving stripes. Still at half opacity with Reduce Motion.
struct SkinLoadingBar: View {
    @Environment(\.deckSkin) private var look
    private static let period: TimeInterval = 1.2

    var body: some View {
        let height = look.number("loading.height", 2)
        Group {
            if look.string("loading.style") == "stripes" {
                GlassStripes(colors: look.glassColorList("loadingStripes"), stripeWidth: 7, moves: true)
                    .opacity(look.reduceMotion ? 0.5 : 1)
            } else if look.reduceMotion {
                SkinFill(paint: look.paint("loading.color")).opacity(0.5)
            } else {
                moving
            }
        }
        .frame(height: height)
        .clipped()
        .accessibilityHidden(true)
    }

    private var moving: some View {
        let steps = look.token("loading.steps").number.map { max(Int($0), 1) }
        return TimelineView(.animation) { timeline in
            let raw = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: Self.period) / Self.period
            let phase = steps.map { (raw * Double($0)).rounded(.down) / Double($0) } ?? raw
            GeometryReader { geometry in
                let segment = geometry.size.width * 0.3
                SkinFill(paint: look.paint("loading.color"))
                    .frame(width: segment)
                    .offset(x: (geometry.size.width + segment) * phase - segment)
            }
        }
    }
}

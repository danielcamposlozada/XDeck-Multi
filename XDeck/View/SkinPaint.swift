import AppKit
import SwiftUI

// How the deck paints a skin's chrome tokens: fills, textures, Glasshouse's glass, shadows, buttons,
// sheets and headings. Skin 𝕏 Default never reaches these: its views keep their 1.13.0 drawing.

/// A CSS gradient angle as SwiftUI's start and end points (90 = left to right, 180 = top to bottom).
enum SkinAngle {
    static func start(_ degrees: Double) -> UnitPoint {
        let radians = degrees * .pi / 180
        return UnitPoint(x: 0.5 - sin(radians) / 2, y: 0.5 + cos(radians) / 2)
    }

    static func end(_ degrees: Double) -> UnitPoint {
        let radians = degrees * .pi / 180
        return UnitPoint(x: 0.5 + sin(radians) / 2, y: 0.5 - cos(radians) / 2)
    }

    static func gradient(_ colors: [Color], _ degrees: Double) -> LinearGradient {
        LinearGradient(colors: colors, startPoint: start(degrees), endPoint: end(degrees))
    }
}

/// A chrome fill in a rounded rectangle (999 is a capsule).
struct SkinFill: View {
    let paint: SkinPaint?
    var radius: CGFloat = 0

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius)
        switch paint {
        case .color(let color)?:
            shape.fill(color)
        case .gradient(let colors, let angle)?:
            shape.fill(SkinAngle.gradient(colors, angle))
        case .cycle(let paints)?:
            shape.fill(paints.first?.mainColor ?? .clear)
        case .recipe(let name)?:
            GlassRecipe(name: name).clipShape(shape)
        case nil:
            Color.clear
        }
    }
}

// MARK: - Glasshouse

/// Glasshouse's fills (contract §7.3), drawn from the variant's `glass` values.
struct GlassRecipe: View {
    let name: String
    @Environment(\.deckSkin) private var look

    var body: some View {
        switch name {
        case "glass": bar
        case "gel": GelFill()
        case "orb": orb
        case "secondaryGel": secondaryGel
        case "glassPanel": panel
        case "stripes": GlassStripes(colors: look.glassColorList("loadingStripes"), stripeWidth: 7, moves: false)
        case "plate": look.glassColor("plate") ?? Color.clear
        default: Color.clear
        }
    }

    private static let top = UnitPoint.top
    private static let bottom = UnitPoint.bottom

    /// Bars: gloss over a tint that blurs the aurora (or an opaque gradient), with a top highlight.
    private var bar: some View {
        ZStack {
            if look.usesTranslucentGlass {
                WithinWindowBlur()
                look.glassColor("barTint") ?? Color.clear
            } else {
                LinearGradient(stops: look.glassStops("barOpaque"), startPoint: Self.top, endPoint: Self.bottom)
            }
            LinearGradient(stops: look.glassStops("gloss"), startPoint: Self.top, endPoint: Self.bottom)
            VStack(spacing: 0) {
                Rectangle().fill(look.glassColor("highlight") ?? .clear).frame(height: 1)
                Spacer(minLength: 0)
            }
        }
    }

    private var orb: some View {
        ZStack {
            LinearGradient(
                colors: [look.glassColor("orb.top") ?? .green, look.glassColor("orb.bottom") ?? .green],
                startPoint: Self.top, endPoint: Self.bottom)
            LinearGradient(
                stops: [
                    .init(color: .white.opacity(0.75), location: 0), .init(color: .white.opacity(0.16), location: 0.18),
                    .init(color: .white.opacity(0), location: 0.28),
                ], startPoint: Self.top, endPoint: Self.bottom)
        }
    }

    private var secondaryGel: some View {
        ZStack {
            LinearGradient(
                colors: [look.glassColor("secondary.top") ?? .white, look.glassColor("secondary.bottom") ?? .white],
                startPoint: Self.top, endPoint: Self.bottom)
            LinearGradient(
                stops: [
                    .init(color: .white.opacity(0.95), location: 0), .init(color: .white.opacity(0.35), location: 0.46),
                    .init(color: .white.opacity(0), location: 0.47),
                ], startPoint: Self.top, endPoint: Self.bottom)
        }
    }

    /// Sheets, toasts and cards: always the opaque gradient on the Mac (sheets are windows of their
    /// own, and toasts and cards sit over web views, which nothing may blur), with the top gloss and
    /// two diagonal sheen bands.
    private var panel: some View {
        let sheen = look.glassColor("sheen") ?? .clear
        return ZStack {
            LinearGradient(stops: look.glassStops("sheetOpaque"), startPoint: Self.top, endPoint: Self.bottom)
            VStack(spacing: 0) {
                LinearGradient(
                    colors: [look.glassColor("sheetGloss") ?? .clear, .clear], startPoint: Self.top,
                    endPoint: Self.bottom)
                    .frame(height: 46)
                Spacer(minLength: 0)
            }
            LinearGradient(
                stops: [
                    .init(color: .clear, location: 0.28), .init(color: sheen, location: 0.36),
                    .init(color: .clear, location: 0.44), .init(color: .clear, location: 0.58),
                    .init(color: sheen, location: 0.62), .init(color: .clear, location: 0.66),
                ], startPoint: SkinAngle.start(115), endPoint: SkinAngle.end(115))
        }
    }
}

/// The gel of the active bar, primary buttons and hovered orbs.
struct GelFill: View {
    @Environment(\.deckSkin) private var look

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [look.glassColor("gel.top") ?? .blue, look.glassColor("gel.bottom") ?? .blue],
                startPoint: .top, endPoint: .bottom)
            LinearGradient(
                stops: [
                    .init(color: .white.opacity(0.66), location: 0), .init(color: .white.opacity(0.30), location: 0.22),
                    .init(color: .white.opacity(0.08), location: 0.26), .init(color: .white.opacity(0), location: 0.60),
                ], startPoint: .top, endPoint: .bottom)
            EllipticalGradient(
                colors: [look.glassColor("gel.caustic") ?? .clear, .clear], center: UnitPoint(x: 0.5, y: 1.3),
                startRadiusFraction: 0, endRadiusFraction: 0.7)
            VStack(spacing: 0) {
                Rectangle().fill(Color.white.opacity(0.55)).frame(height: 1)
                Spacer(minLength: 0)
            }
        }
    }
}

extension DeckLook {
    func glassColorList(_ path: String) -> [Color] {
        (glass[path: path].array ?? []).compactMap { $0.string.flatMap { SkinColor.color($0) } }
    }
}

/// 115° stripes: the loading bar's move one period every 800 ms (still with Reduce Motion), the
/// download bar's stay still.
struct GlassStripes: View {
    let colors: [Color]
    let stripeWidth: CGFloat
    let moves: Bool
    @Environment(\.deckSkin) private var look

    var body: some View {
        if moves && !look.reduceMotion {
            TimelineView(.animation) { timeline in
                let phase = timeline.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 0.8) / 0.8
                stripes(phase: phase)
            }
        } else {
            stripes(phase: 0)
        }
    }

    private func stripes(phase: Double) -> some View {
        Canvas { context, size in
            guard colors.count >= 2 else { return }
            let period = stripeWidth * 2
            // 115° CSS: the stripes lean 25° from vertical.
            let slant = tan(25 * Double.pi / 180) * size.height
            var x = -period * 2 - slant + period * phase
            var index = 0
            while x < size.width + period {
                var path = Path()
                path.move(to: CGPoint(x: x + slant, y: 0))
                path.addLine(to: CGPoint(x: x + slant + stripeWidth, y: 0))
                path.addLine(to: CGPoint(x: x + stripeWidth, y: size.height))
                path.addLine(to: CGPoint(x: x, y: size.height))
                path.closeSubpath()
                context.fill(path, with: .color(colors[index % colors.count]))
                x += stripeWidth
                index += 1
            }
        }
    }
}

/// A blur of what's behind it in the window (never the desktop: `.withinWindow`).
struct WithinWindowBlur: NSViewRepresentable {
    func makeNSView(context: Context) -> NSVisualEffectView {
        let view = NSVisualEffectView()
        view.blendingMode = .withinWindow
        view.material = .underWindowBackground
        view.state = .active
        return view
    }

    func updateNSView(_ nsView: NSVisualEffectView, context: Context) {}
}

/// Glasshouse's aurora wallpaper behind the bars, drawn once from its structured values: the base
/// gradient, then the blobs, then the ribbons (each list's first item on top, as in CSS).
struct AuroraView: View {
    let aurora: SkinJSON

    var body: some View {
        Canvas { context, size in
            drawBase(&context, size)
            for blob in (aurora["blobs"].array ?? []).reversed() {
                guard let color = blob["color"].string.flatMap({ SkinColor.color($0) }) else { continue }
                let fade = (blob["fade"].number ?? 70) / 100
                drawEllipse(&context, size, blob, stops: [.init(color: color, location: 0), .init(color: .clear, location: fade)])
            }
            for ribbon in (aurora["ribbons"].array ?? []).reversed() {
                guard let color = ribbon["color"].string.flatMap({ SkinColor.color($0) }) else { continue }
                let stops: [Gradient.Stop] = [
                    .init(color: .clear, location: (ribbon["from"].number ?? 0) / 100),
                    .init(color: color, location: (ribbon["peak"].number ?? 0) / 100),
                    .init(color: .clear, location: (ribbon["to"].number ?? 0) / 100),
                ]
                drawEllipse(&context, size, ribbon, stops: stops)
            }
        }
    }

    private func drawBase(_ context: inout GraphicsContext, _ size: CGSize) {
        let base = aurora["base"]
        let stops: [Gradient.Stop] = (base["stops"].array ?? []).compactMap { item in
            guard let parts = item.array, parts.count == 2, let color = parts[0].string.flatMap({ SkinColor.color($0) }),
                  let location = parts[1].number else { return nil }
            return .init(color: color, location: location / 100)
        }
        guard !stops.isEmpty else { return }
        // CSS: the gradient line crosses the box through its center, as long as the box needs.
        let radians = (base["angle"].number ?? 180) * .pi / 180
        let direction = CGVector(dx: sin(radians), dy: -cos(radians))
        let length = abs(size.width * direction.dx) + abs(size.height * direction.dy)
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        let start = CGPoint(x: center.x - direction.dx * length / 2, y: center.y - direction.dy * length / 2)
        let end = CGPoint(x: center.x + direction.dx * length / 2, y: center.y + direction.dy * length / 2)
        context.fill(
            Path(CGRect(origin: .zero, size: size)),
            with: .linearGradient(Gradient(stops: stops), startPoint: start, endPoint: end))
    }

    /// An elliptical radial gradient: a unit circle's gradient through a context scaled to the ellipse.
    private func drawEllipse(_ context: inout GraphicsContext, _ size: CGSize, _ item: SkinJSON, stops: [Gradient.Stop]) {
        let rx = max(size.width * (item["rx"].number ?? 50) / 100, 1)
        let ry = max(size.height * (item["ry"].number ?? 50) / 100, 1)
        let cx = size.width * (item["cx"].number ?? 50) / 100
        let cy = size.height * (item["cy"].number ?? 50) / 100
        var local = context
        local.translateBy(x: cx, y: cy)
        local.scaleBy(x: rx, y: ry)
        let area = CGRect(x: -cx / rx, y: -cy / ry, width: size.width / rx, height: size.height / ry)
        local.fill(
            Path(area),
            with: .radialGradient(Gradient(stops: stops), center: .zero, startRadius: 0, endRadius: 1))
    }
}

// MARK: - Textures

/// The tiles of the textures, made once.
enum SkinTextureImages {
    /// One layer of the paper grain: its tile (an image of twice as many pixels) and its side in points.
    struct GrainLayer {
        let image: NSImage
        let size: CGFloat
    }

    /// `textures.grain.layers`: tiles of prime sizes (241 and 389 pt), stacked, so the grain never
    /// shows a pattern. Dark specks for light palettes, light ones for dark palettes.
    static let grainOnLight = grainLayers("light")
    static let grainOnDark = grainLayers("dark")

    static func grain(for look: DeckLook) -> [GrainLayer] {
        look.isDark ? grainOnDark : grainOnLight
    }

    private static func grainLayers(_ key: String) -> [GrainLayer] {
        (SkinCatalog.shared.textures["grain"]["layers"].array ?? []).compactMap { layer in
            guard let file = layer[key].string, let size = layer["size"].number, size > 0 else { return nil }
            guard let url = Bundle.main.resourceURL?.appendingPathComponent(file),
                  let image = NSImage(contentsOf: url) else {
                NSLog("XDeck: the paper grain %@ is missing.", file)
                return nil
            }
            image.size = NSSize(width: size, height: size)
            return GrainLayer(image: image, size: CGFloat(size))
        }
    }

    /// Acid's dot screen: one 0.8 pt dot every 6 pt.
    static let halftone: NSImage = {
        let image = NSImage(size: NSSize(width: 6, height: 6))
        image.lockFocus()
        NSColor(white: 1, alpha: 0x17 / 255).setFill()
        NSBezierPath(ovalIn: NSRect(x: 3 - 0.8, y: 3 - 0.8, width: 1.6, height: 1.6)).fill()
        image.unlockFocus()
        return image
    }()
}

/// One sheet of paper for the whole window: the grain tiles are laid from the deck's origin
/// (`PaperGrain.space`), so title bars, toolbar, gutters, toasts and cards continue each other's
/// grain. A view outside the deck (a sheet is a window of its own) falls back to its window's origin.
struct PaperGrain: View {
    /// The coordinate space the deck names at its root.
    static let space = "skinPaper"

    @Environment(\.deckSkin) private var look

    var body: some View {
        let layers = SkinTextureImages.grain(for: look)
        if !layers.isEmpty {
            GeometryReader { geometry in
                let frame = geometry.frame(in: .named(Self.space))
                ZStack(alignment: .topLeading) {
                    ForEach(layers.indices, id: \.self) { index in
                        Self.tiled(layers[index], frame: frame)
                    }
                }
            }
            .clipped()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }

    /// One layer, its tiles starting at multiples of its size from the deck's origin.
    private static func tiled(_ layer: SkinTextureImages.GrainLayer, frame: CGRect) -> some View {
        Image(nsImage: layer.image)
            .resizable(resizingMode: .tile)
            .frame(width: frame.width + layer.size, height: frame.height + layer.size)
            .offset(x: -phase(frame.minX, layer.size), y: -phase(frame.minY, layer.size))
    }

    /// How far into a tile `position` falls (0 ..< tile, also for negative positions).
    static func phase(_ position: CGFloat, _ tile: CGFloat) -> CGFloat {
        let remainder = position.truncatingRemainder(dividingBy: tile)
        return remainder < 0 ? remainder + tile : remainder
    }
}

/// A texture of `textures` over a bar: grain (only with its extra on), halftone, ruler, horizon.
/// None with Increase Contrast. Decorative.
struct SkinTexture: View {
    let name: String?
    @Environment(\.deckSkin) private var look

    var body: some View {
        Group {
            if look.increaseContrast {
                EmptyView()
            } else {
                switch name {
                case "grain"?:
                    if look.showsGrain {
                        PaperGrain()
                    }
                case "halftone"?:
                    Image(nsImage: SkinTextureImages.halftone).resizable(resizingMode: .tile)
                case "ruler"?:
                    RulerTicks(color: look.color(value: SkinCatalog.shared.textures["ruler"]["color"]) ?? look.fg)
                case "horizon"?:
                    HorizonWash()
                default:
                    EmptyView()
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Béton's ruler along the bottom of a title bar: a tick every 10 pt, a longer one every 50 pt.
private struct RulerTicks: View {
    let color: Color

    var body: some View {
        Canvas { context, size in
            var x: CGFloat = 0
            while x < size.width {
                let height: CGFloat = Int(x) % 50 == 0 ? 6 : 3
                context.fill(Path(CGRect(x: x, y: size.height - height, width: 1, height: height)), with: .color(color))
                x += 10
            }
        }
    }
}

/// Sunset Strip's active bar: a brand wash fading to the right over 1 pt horizon stripes.
private struct HorizonWash: View {
    @Environment(\.deckSkin) private var look

    var body: some View {
        let texture = SkinCatalog.shared.textures["horizon"]
        let wash = look.color(value: texture["wash"]["from"]) ?? .clear
        let stripe = look.color(value: texture["stripe"]) ?? .clear
        let end = (texture["wash"]["end"].number ?? 75) / 100
        return ZStack {
            Canvas { context, size in
                var y = size.height - 5
                while y > 0 {
                    context.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 1)), with: .color(stripe))
                    y -= 5
                }
            }
            LinearGradient(
                stops: [.init(color: wash, location: 0), .init(color: .clear, location: end)],
                startPoint: .leading, endPoint: .trailing)
        }
    }
}

// MARK: - Shadows

/// A skin's shadow list behind a rounded rectangle: hard ones (no blur) as offset shapes, outlines
/// (spread only) as a ring, soft ones as shadows. Glows go with Increase Contrast.
struct SkinShadowed: ViewModifier {
    let shadows: [SkinShadow]
    let radius: CGFloat
    @Environment(\.deckSkin) private var look

    func body(content: Content) -> some View {
        content.background(layers)
    }

    private var layers: some View {
        ZStack {
            ForEach(Array(shadows.enumerated()), id: \.offset) { _, shadow in
                let shape = RoundedRectangle(cornerRadius: radius + shadow.spread)
                if shadow.blur == 0 {
                    shape.fill(shadow.color)
                        .padding(-shadow.spread)
                        .offset(x: shadow.x, y: shadow.y)
                } else if !look.increaseContrast {
                    RoundedRectangle(cornerRadius: radius)
                        .fill(shadow.color)
                        .padding(-shadow.spread)
                        .shadow(color: shadow.color, radius: shadow.blur / 2, x: shadow.x, y: shadow.y)
                }
            }
        }
        .allowsHitTesting(false)
    }
}

extension View {
    func skinShadows(_ shadows: [SkinShadow], radius: CGFloat) -> some View {
        modifier(SkinShadowed(shadows: shadows, radius: radius))
    }
}

// MARK: - Panels: sheets, toasts, cards

/// The background of a sheet, toast or error card (`sheet.*`, `toast.*`, `errorCard.*`): fill,
/// grain, border, accent edge and shadow.
struct SkinPanel: ViewModifier {
    /// "sheet", "toast" or "errorCard".
    let token: String
    let radius: CGFloat
    /// Sheets are windows: the system draws their outline and shadow.
    var drawsShadow = true
    @Environment(\.deckSkin) private var look

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius)
        let borderWidth = look.number("\(token).borderWidth", 1)
        let border = look.increaseContrast ? look.fg : look.color("\(token).borderColor")
        return content
            .background(
                ZStack {
                    SkinFill(paint: look.paint("\(token).fill"), radius: radius)
                    SkinTexture(name: "grain").clipShape(shape)
                }
            )
            .overlay(alignment: .leading) { accentEdge }
            .overlay(shape.strokeBorder(border ?? .clear, lineWidth: border == nil ? 0 : borderWidth))
            .clipShape(shape)
            .skinShadows(drawsShadow ? look.shadows("\(token).shadow") : [], radius: radius)
    }

    @ViewBuilder
    private var accentEdge: some View {
        let edge = look.token("\(token).accentEdge")
        if !edge.isNull, let color = look.color(value: edge["color"]) {
            Rectangle()
                .fill(color)
                .frame(width: CGFloat(edge["width"].number ?? 3))
                .accessibilityHidden(true)
        }
    }
}

/// The content of a sheet or popover in the skin: its colors and panel. 𝕏 Default leaves it as is.
struct SkinSheetModifier: ViewModifier {
    @Environment(\.deckSkin) private var look

    func body(content: Content) -> some View {
        if look.isNone {
            content
        } else {
            content
                .foregroundColor(look.fg)
                .modifier(SkinPanel(token: "sheet", radius: 0, drawsShadow: false))
        }
    }
}

extension View {
    func skinSheet() -> some View { modifier(SkinSheetModifier()) }

    func skinButton(_ role: SkinButtonStyle.Role) -> some View { modifier(SkinButtonModifier(role: role)) }
}

/// A sheet's heading in the skin: display font, case, tracking, color and decoration (hairline,
/// accent rule, a prefix, gradient text). 𝕏 Default: the display font only, as before.
struct SkinHeading: View {
    let text: String
    let size: CGFloat
    let fallback: Font
    @Environment(\.deckSkin) private var look
    @Environment(\.deckTypography) private var typography

    init(_ text: String, size: CGFloat, fallback: Font) {
        self.text = text
        self.size = size
        self.fallback = fallback
    }

    var body: some View {
        if look.isNone {
            Text(text).font(typography.display(size: size, fallback: fallback))
        } else {
            decorated
        }
    }

    private var headingSize: CGFloat { look.number("sheet.heading.size", size) }

    private var title: some View {
        let tracking = look.token("sheet.heading.tracking").number ?? look.token("title.tracking").number ?? 0
        let isUpper = look.string("title.case") == "uppercase"
        return Text(isUpper ? text.uppercased() : text)
            .font(typography.display(size: headingSize, fallback: fallback.weight(.bold)))
            .tracking(CGFloat(tracking) * headingSize)
            .foregroundColor(look.color("title.color") ?? look.fg)
            .shadow(color: look.color("sheet.heading.textShadow") ?? .clear, radius: 0, x: 0, y: 1)
    }

    @ViewBuilder
    private var decorated: some View {
        switch look.string("sheet.heading.decoration") {
        case "hairline"?:
            title
                .padding(.bottom, 6)
                .overlay(alignment: .bottom) { Rectangle().fill(look.fg).frame(height: 1).accessibilityHidden(true) }
        case "accentRule"?:
            VStack(alignment: .leading, spacing: 6) {
                title
                Rectangle().fill(look.hexColor("brand")).frame(width: 24, height: 2).accessibilityHidden(true)
            }
        case "prefix"?:
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                prefix
                title
            }
        case "gradientText"?:
            if case .gradient(let colors, let angle)? = look.paint(value: look.token("sheet.heading.gradient")),
               !look.increaseContrast {
                title.foregroundColor(.clear)
                    .overlay(SkinAngle.gradient(colors, angle).mask(title))
            } else {
                title.foregroundColor(look.hexColor("accent2"))
            }
        default:
            title
        }
    }

    private var prefix: some View {
        let usesNumeric = look.string("sheet.heading.prefixFont") == "numeric"
        let prefixSize = look.number("sheet.heading.prefixSize", headingSize)
        return Text(look.string("sheet.heading.prefix") ?? "")
            .font(usesNumeric ? typography.numeric(size: prefixSize) : typography.display(size: headingSize, fallback: fallback))
            .foregroundColor(look.color("sheet.heading.prefixColor") ?? look.color("title.color") ?? look.fg)
            .accessibilityHidden(true)
    }
}

// MARK: - Buttons

/// Buttons in the skin (`button.*`): flat, outline (hover inverts), block (hard shadow; pressed
/// moves by `pressOffset` and drops it) or gel. Sizes stay those of a regular push button.
struct SkinButtonStyle: ButtonStyle {
    enum Role: String {
        case primary, secondary
    }

    let role: Role
    let look: DeckLook

    func makeBody(configuration: Configuration) -> some View {
        SkinButtonBody(label: configuration.label, isPressed: configuration.isPressed, role: role, look: look)
    }
}

private struct SkinButtonBody<Label: View>: View {
    let label: Label
    let isPressed: Bool
    let role: SkinButtonStyle.Role
    let look: DeckLook
    @State private var isHovering = false
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.deckTypography) private var typography

    private var key: String { "button.\(role.rawValue)" }
    private var style: String { look.string("button.style") ?? "flat" }
    private var radius: CGFloat { look.controlRadius }
    private var inverts: Bool { style == "outline" && isHovering && isEnabled }

    var body: some View {
        let size = look.number("button.size", 13)
        let weight = Self.weight(look.number("button.weight", 600))
        let pressOffset = style == "block" && isPressed ? look.number("button.pressOffset", 0) : 0
        let shadows = style == "block" && isPressed ? [] : look.shadows("\(key).shadow")
        return label
            .font(typography.control(size: size, weight: weight, fallback: .system(size: size, weight: weight)))
            .textCase(look.string("button.case") == "uppercase" ? .uppercase : nil)
            .tracking(look.number("button.tracking", 0) * size)
            .foregroundColor(foreground)
            .padding(.horizontal, 12)
            .padding(.vertical, 3)
            .background(background)
            .overlay(border)
            .contentShape(RoundedRectangle(cornerRadius: radius))
            .skinShadows(shadows, radius: radius)
            .offset(x: pressOffset, y: pressOffset)
            .opacity(isEnabled ? (isPressed && style != "block" ? 0.8 : 1) : 0.5)
            .onHover { isHovering = $0 }
            .animation(
                look.reduceMotion ? nil : .easeOut(duration: look.number("motion.hoverMs", 120) / 1000),
                value: isHovering)
    }

    private var foreground: Color {
        if inverts { return look.color("\(key).fill") ?? look.bg }
        return look.color("\(key).fg") ?? look.fg
    }

    @ViewBuilder
    private var background: some View {
        if inverts {
            RoundedRectangle(cornerRadius: radius).fill(look.color("\(key).fg") ?? look.fg)
        } else {
            SkinFill(paint: look.paint("\(key).fill"), radius: radius)
        }
    }

    private var border: some View {
        let width = look.number("\(key).borderWidth", style == "outline" ? 1 : 0)
        let color = look.color("\(key).borderColor") ?? (style == "outline" ? look.color("\(key).fg") : nil)
        return RoundedRectangle(cornerRadius: radius)
            .strokeBorder(color ?? .clear, lineWidth: color == nil ? 0 : max(width, style == "outline" ? 1 : 0))
    }

    static func weight(_ value: CGFloat) -> Font.Weight {
        switch value {
        case ..<450: return .regular
        case ..<550: return .medium
        case ..<650: return .semibold
        case ..<850: return .bold
        default: return .black
        }
    }
}

/// `.skinButton(.primary)`: the skin's button, or the system's with 𝕏 Default.
struct SkinButtonModifier: ViewModifier {
    let role: SkinButtonStyle.Role
    @Environment(\.deckSkin) private var look

    func body(content: Content) -> some View {
        if look.isNone {
            content
        } else {
            content.buttonStyle(SkinButtonStyle(role: role, look: look))
        }
    }
}

// MARK: - Small pieces

/// A determinate (or still, half-full) progress bar in the skin (`progress.*`).
struct SkinProgressBar: View {
    let fraction: Double?
    @Environment(\.deckSkin) private var look

    var body: some View {
        let height = look.number("progress.height", 4)
        let radius = look.pillRadius
        let outline = look.token("progress.outline")
        GeometryReader { geometry in
            ZStack(alignment: .leading) {
                SkinFill(paint: look.paint("progress.track"), radius: radius)
                fill
                    .frame(width: geometry.size.width * CGFloat(min(max(fraction ?? 0.5, 0), 1)))
                    .clipShape(RoundedRectangle(cornerRadius: radius))
                    .opacity(fraction == nil ? 0.5 : 1)
            }
        }
        .frame(height: height)
        .overlay(
            RoundedRectangle(cornerRadius: radius).strokeBorder(
                look.color(value: outline["color"]) ?? .clear, lineWidth: CGFloat(outline["width"].number ?? 0)))
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var fill: some View {
        if look.string("progress.fill") == "stripes" {
            GlassStripes(colors: look.glassColorList("progressStripes"), stripeWidth: 6, moves: false)
        } else {
            SkinFill(paint: look.paint("progress.fill"), radius: 0)
        }
    }
}

/// The account dot in the skin (`dot.*`): its size, an outline, or Glasshouse's bead. The color is
/// always the account's own.
struct SkinAccountDot: View {
    let color: Color
    @Environment(\.deckSkin) private var look

    var body: some View {
        if look.isNone {
            AccountDot(color: color)
        } else {
            skinned
        }
    }

    private var skinned: some View {
        let size = look.number("dot.size", 8)
        let shape = RoundedRectangle(cornerRadius: min(look.number("radius.dot", 999), size / 2))
        let outline = look.token("dot.outline")
        let isBead = look.token("dot.bead").bool == true
        return shape
            .fill(color)
            .overlay {
                if isBead {
                    ZStack {
                        RadialGradient(
                            colors: [.white, .white.opacity(0)], center: UnitPoint(x: 0.32, y: 0.28), startRadius: 0,
                            endRadius: size * 0.34)
                        shape.strokeBorder(Color.white.opacity(0.85), lineWidth: 1)
                    }
                    .clipShape(shape)
                }
            }
            .overlay(
                shape.strokeBorder(look.color(value: outline["color"]) ?? .clear, lineWidth: CGFloat(outline["width"].number ?? 0))
                    .padding(-CGFloat(outline["width"].number ?? 0)))
            .shadow(color: isBead ? .black.opacity(0.5) : .clear, radius: 0.5)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

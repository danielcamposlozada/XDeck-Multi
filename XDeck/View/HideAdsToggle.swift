import SwiftUI

/// A switch drawn by hand to match 𝕏, but a real button underneath: it takes keyboard focus and
/// Space toggles it.
struct HideAdsToggle<Content: View>: View {
    @Binding var isOn: Bool
    var label: Content
    @Environment(\.deckSkin) private var look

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
                if look.isNone {
                    defaultSwitch
                } else {
                    SkinSwitch(isOn: isOn)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // set() rather than push()/pop(): an exit that never arrives can't leave the cursor stuck.
        .onHover { inside in
            (inside ? NSCursor.pointingHand : NSCursor.arrow).set()
        }
        .accessibilityValue(isOn ? "On" : "Off")
    }

    /// 𝕏 Default's switch, as before skins.
    private var defaultSwitch: some View {
        RoundedRectangle(cornerRadius: 25.0)
            .frame(width: 60, height: 30, alignment: .center)
            .overlay(
                Circle()
                    .frame(width: 20, height: 20)
                    .foregroundColor(.white)
                    .padding(3)
                    .offset(x: isOn ? 15 : -15, y: 0)
                    .animation(.linear(duration: 0.15), value: isOn)
            )
            .foregroundColor(isOn ? Color.accentColor : Color.switchOffTrack)
    }
}

// MARK: - Switches in a skin

/// A skin's switch tokens (`switch.*`, merged like the other chrome tokens) for one state.
struct SkinSwitchStyle {
    /// Track fill: no colors is transparent, one is a color, more are a gradient (left to right, or
    /// top to bottom with gloss).
    let track: [Color]
    let knob: Color
    let radius: CGFloat
    let knobRadius: CGFloat
    let borderWidth: CGFloat
    let borderColor: Color?
    let shadows: [SkinShadow]
    let glow: Color?
    let gloss: Bool
    /// The sun and moon: the knob's color where it reads on the track, else fg or bg.
    let iconColor: Color

    init(look: DeckLook, isOn: Bool) {
        let increaseContrast = look.increaseContrast
        track = Self.colors(look, look.token(isOn ? "switch.trackOn" : "switch.track"))
        knob = look.color(isOn ? "switch.knobOn" : "switch.knob") ?? .white
        radius = min(look.number("switch.radius", 999), SkinSwitch.size.height / 2)
        knobRadius = min(radius, SkinSwitch.knobSize / 2)
        let width = look.number("switch.borderWidth", 0)
        let color = look.color(isOn ? "switch.borderColorOn" : "switch.borderColor") ?? look.color("switch.borderColor")
        borderWidth = increaseContrast ? max(width, 1) : (color == nil ? 0 : width)
        borderColor = increaseContrast ? look.fg : color
        shadows = increaseContrast ? [] : look.shadows("switch.shadow")
        glow = increaseContrast || !isOn ? nil : look.color("switch.glow")
        gloss = !increaseContrast && look.token("switch.gloss").bool == true
        iconColor = Self.iconColor(look: look, track: track, knob: knob)
    }

    private static func colors(_ look: DeckLook, _ value: SkinJSON) -> [Color] {
        if let items = value.array { return items.compactMap { look.color(value: $0) } }
        switch look.paint(value: value) {
        case .color(let color)?: return [color]
        case .gradient(let colors, _)?: return colors
        default: return []
        }
    }

    /// The knob's color if it stands 3:1 against the track (over the toolbar), else whichever of
    /// fg and bg stands out more.
    private static func iconColor(look: DeckLook, track: [Color], knob: Color) -> Color {
        let base = look.paint("toolbar.fill")?.mainColor ?? look.glassStops("barOpaque").first?.color ?? look.bg
        let behind = SkinColorMath.flatten(track, over: base).relativeLuminance
        if AccentContrast.contrast(knob.relativeLuminance, behind) >= 3 { return knob }
        let fg = look.fg
        let bg = look.bg
        return AccentContrast.contrast(fg.relativeLuminance, behind) >= AccentContrast.contrast(bg.relativeLuminance, behind)
            ? fg : bg
    }
}

enum SkinColorMath {
    /// The average of `colors`, each with its alpha, over an opaque `base`.
    static func flatten(_ colors: [Color], over base: Color) -> Color {
        guard let below = NSColor(base).usingColorSpace(.sRGB) else { return base }
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        let layers = colors.isEmpty ? [Color.clear] : colors
        for color in layers {
            let top = NSColor(color).usingColorSpace(.sRGB) ?? below
            let alpha = top.alphaComponent
            red += top.redComponent * alpha + below.redComponent * (1 - alpha)
            green += top.greenComponent * alpha + below.greenComponent * (1 - alpha)
            blue += top.blueComponent * alpha + below.blueComponent * (1 - alpha)
        }
        let count = CGFloat(layers.count)
        return Color(.sRGB, red: Double(red / count), green: Double(green / count), blue: Double(blue / count))
    }
}

/// The toolbar's switches in a skin: the same 60 × 30 track and 20 pt knob as 𝕏 Default's, painted
/// with `switch.*`. The appearance switch adds the sun (right of the knob, off) or the moon (left of
/// it, on). Reduce Motion: the knob jumps. Increase Contrast: no glow, gloss or shadow; fg borders.
struct SkinSwitch: View {
    let isOn: Bool
    var showsSunAndMoon = false
    @Environment(\.deckSkin) private var look

    static let size = CGSize(width: 60, height: 30)
    static let knobSize: CGFloat = 20
    /// The knob's center from the track's center.
    static let knobTravel: CGFloat = 15

    var body: some View {
        let style = SkinSwitchStyle(look: look, isOn: isOn)
        let shape = RoundedRectangle(cornerRadius: style.radius)
        return ZStack {
            trackFill(style)
                .clipShape(shape)
                .shadow(color: style.glow ?? .clear, radius: style.glow == nil ? 0 : 5)
            if style.gloss { trackGloss.clipShape(shape) }
            shape.strokeBorder(style.borderColor ?? .clear, lineWidth: style.borderWidth)
            if showsSunAndMoon { icon(style) }
            knob(style)
                .offset(x: isOn ? Self.knobTravel : -Self.knobTravel)
                .animation(look.reduceMotion ? nil : .linear(duration: 0.15), value: isOn)
        }
        .frame(width: Self.size.width, height: Self.size.height)
        .skinShadows(style.shadows, radius: style.radius)
    }

    @ViewBuilder
    private func trackFill(_ style: SkinSwitchStyle) -> some View {
        if style.track.count > 1 {
            LinearGradient(
                colors: style.track, startPoint: style.gloss ? .top : .leading,
                endPoint: style.gloss ? .bottom : .trailing)
        } else {
            style.track.first ?? Color.clear
        }
    }

    /// The top highlight of a glossy track.
    private var trackGloss: some View {
        LinearGradient(
            stops: [
                .init(color: .white.opacity(0.55), location: 0), .init(color: .white.opacity(0.12), location: 0.5),
                .init(color: .white.opacity(0), location: 0.51),
            ], startPoint: .top, endPoint: .bottom)
    }

    private func knob(_ style: SkinSwitchStyle) -> some View {
        let shape = RoundedRectangle(cornerRadius: style.knobRadius)
        return shape
            .fill(style.knob)
            .overlay {
                if style.gloss {
                    // A spherical highlight up and to the left, and a soft edge below.
                    RadialGradient(
                        colors: [.white.opacity(0.95), .white.opacity(0)], center: UnitPoint(x: 0.36, y: 0.3),
                        startRadius: 0, endRadius: Self.knobSize * 0.55)
                        .clipShape(shape)
                }
            }
            .frame(width: Self.knobSize, height: Self.knobSize)
            .shadow(color: style.gloss ? .black.opacity(0.35) : .clear, radius: 1, x: 0, y: 1)
    }

    @ViewBuilder
    private func icon(_ style: SkinSwitchStyle) -> some View {
        if isOn {
            MoonIcon().fill(style.iconColor).frame(width: 27, height: 27).offset(x: -13)
        } else {
            SunIcon().fill(style.iconColor).frame(width: 20, height: 20).offset(x: 13)
        }
    }
}

struct HideAdsToggle_Previews: PreviewProvider {
    @State static var isOn: Bool = true
    @State static var isOn2: Bool = false

    static var previews: some View {
        VStack {
            HideAdsToggle(isOn: $isOn) {
                Text("On")
            }
            HideAdsToggle(isOn: $isOn2) {
                Text("Off")
            }
        }
    }
}

import SwiftUI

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

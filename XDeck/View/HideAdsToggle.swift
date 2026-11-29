import SwiftUI

/// A switch drawn by hand to match 𝕏, but a real button underneath: it takes keyboard focus and
/// Space toggles it.
struct HideAdsToggle<Content: View>: View {
    @Binding var isOn: Bool
    var label: Content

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
                        Circle()
                            .frame(width: 20, height: 20)
                            .foregroundColor(.white)
                            .padding(3)
                            .offset(x: isOn ? 15 : -15, y: 0)
                            .animation(.linear(duration: 0.15), value: isOn)
                    )
                    .foregroundColor(isOn ? Color.accentColor : Color.switchOffTrack)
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

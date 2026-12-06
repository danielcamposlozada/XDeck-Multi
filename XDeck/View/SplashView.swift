import SwiftUI

/// The launch screen. It covers the window while the app checks, account by account, whether each
/// one is already signed in, so the login page only shows when an account really needs it.
struct SplashView: View {
    /// Shown as a small fact under the tagline, such as "6 columns · 2 accounts".
    let columnCount: Int
    let accountCount: Int

    static let graphite = Color(hex: "#12181C")
    static let lime = Color(hex: "#D9F46A")

    @State private var isPulsing = false

    private var version: String? {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
    }

    private var deckFact: String {
        let columns = columnCount == 1 ? "1 column" : "\(columnCount) columns"
        guard accountCount > 1 else { return columns }
        return "\(columns) · \(accountCount) accounts"
    }

    var body: some View {
        ZStack {
            Self.graphite
            // A soft lime glow behind the mark.
            RadialGradient(
                colors: [Self.lime.opacity(0.10), .clear],
                center: .center, startRadius: 0, endRadius: 360)

            VStack(spacing: 0) {
                Spacer()
                XDeckMark()
                    .fill(Self.lime)
                    .frame(width: 92, height: 92)
                    .shadow(color: Self.lime.opacity(0.25), radius: 24)
                    .padding(.bottom, 26)

                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("XDeck")
                        .font(.system(size: 34, weight: .heavy, design: .rounded))
                        .foregroundColor(.white)
                    Text("Multi")
                        .font(.system(size: 34, weight: .heavy, design: .rounded))
                        .foregroundColor(Self.lime)
                }
                .padding(.bottom, 8)

                Text("Every account. One deck.")
                    .font(.system(size: 14, weight: .medium))
                    .foregroundColor(.white.opacity(0.62))
                    .padding(.bottom, 28)

                HStack(spacing: 8) {
                    Circle()
                        .fill(Self.lime)
                        .frame(width: 6, height: 6)
                        .opacity(isPulsing ? 1 : 0.25)
                    Text(deckFact.uppercased())
                        .font(.system(size: 10, weight: .semibold, design: .monospaced))
                        .tracking(1.4)
                        .foregroundColor(.white.opacity(0.45))
                }
                Spacer()

                VStack(spacing: 4) {
                    Text("Polished by Daniel Campos Lozada · noamdan.com")
                        .foregroundColor(.white.opacity(0.55))
                    Text("Based on XDeck by Shintaro Morikawa" + (version.map { " · v\($0)" } ?? ""))
                        .foregroundColor(.white.opacity(0.32))
                }
                .font(.system(size: 10.5))
                .padding(.bottom, 26)
            }
            .padding(.horizontal, 24)
        }
        .ignoresSafeArea()
        .colorScheme(.dark)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("XDeck Multi. Opening \(deckFact).")
        .onAppear {
            guard !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else {
                isPulsing = true
                return
            }
            withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) {
                isPulsing = true
            }
        }
    }
}

/// The app's mark (the three lime strokes of xdeck-icon.svg), drawn from its 1024-point paths.
struct XDeckMark: Shape {
    func path(in rect: CGRect) -> Path {
        // The strokes span x 198…831 and y 180…834 of the 1024 canvas; fit that box into rect.
        let box = CGRect(x: 198, y: 180, width: 633, height: 654)
        let scale = min(rect.width / box.width, rect.height / box.height)
        let dx = rect.midX - box.midX * scale
        let dy = rect.midY - box.midY * scale
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * scale + dx, y: y * scale + dy) }

        var path = Path()
        // rear-upper
        path.move(to: p(235, 180))
        path.addLine(to: p(365, 180))
        path.addQuadCurve(to: p(389, 191), control: p(379, 180))
        path.addLine(to: p(490, 306))
        path.addLine(to: p(362, 471))
        path.addLine(to: p(208, 288))
        path.addQuadCurve(to: p(198, 260), control: p(198, 275))
        path.addLine(to: p(198, 217))
        path.addCurve(to: p(235, 180), control1: p(198, 196), control2: p(214, 180))
        path.closeSubpath()
        // rear-lower
        path.move(to: p(674, 528))
        path.addLine(to: p(820, 708))
        path.addQuadCurve(to: p(831, 738), control: p(831, 722))
        path.addLine(to: p(831, 797))
        path.addCurve(to: p(793, 834), control1: p(831, 818), control2: p(815, 834))
        path.addLine(to: p(654, 834))
        path.addQuadCurve(to: p(632, 824), control: p(641, 834))
        path.addLine(to: p(529, 708))
        path.closeSubpath()
        // front-diagonal
        path.move(to: p(657, 180))
        path.addLine(to: p(793, 180))
        path.addCurve(to: p(831, 218), control1: p(814, 180), control2: p(831, 197))
        path.addLine(to: p(831, 264))
        path.addQuadCurve(to: p(824, 284), control: p(831, 275))
        path.addLine(to: p(391, 825))
        path.addQuadCurve(to: p(373, 834), control: p(384, 834))
        path.addLine(to: p(235, 834))
        path.addCurve(to: p(198, 797), control1: p(214, 834), control2: p(198, 818))
        path.addLine(to: p(198, 744))
        path.addQuadCurve(to: p(207, 716), control: p(198, 729))
        path.addLine(to: p(633, 190))
        path.addQuadCurve(to: p(657, 180), control: p(641, 180))
        path.closeSubpath()
        return path
    }
}

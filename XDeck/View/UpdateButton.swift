import SwiftUI

/// Checks GitHub for a newer release at launch, then every 24 hours while the app runs, and when
/// the app becomes active if the last check was longer ago than that. Never two checks at once.
final class UpdateChecker: ObservableObject {
    static let shared = UpdateChecker()

    private static let checkInterval: TimeInterval = 24 * 60 * 60
    private static let latestReleaseUrl = URL(string: "https://github.com/danielcamposlozada/XDeck-Multi/releases/latest")!

    /// The newer version, once one has been found.
    @Published private(set) var latestVersion: String? = nil

    private var isChecking = false
    private var lastCheck: Date? = nil
    private var timer: Timer?
    private var activeObserver: NSObjectProtocol?

    static var currentVersion: String? {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String
    }

    static func releaseUrl(for version: String) -> URL? {
        URL(string: "https://github.com/danielcamposlozada/XDeck-Multi/releases/tag/\(version)")
    }

    /// Starts checking; calling it again does nothing.
    func start() {
        guard timer == nil else { return }
        check()
        timer = Timer.scheduledTimer(withTimeInterval: Self.checkInterval, repeats: true) { [weak self] _ in
            self?.check()
        }
        activeObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main
        ) { [weak self] _ in
            self?.checkIfDue()
        }
    }

    private func checkIfDue() {
        guard let lastCheck else { return check() }
        if Date().timeIntervalSince(lastCheck) >= Self.checkInterval { check() }
    }

    private func check() {
        guard !isChecking else { return }
        isChecking = true
        lastCheck = Date()
        Task {
            let version = await Self.fetchLatestVersion()
            await MainActor.run {
                isChecking = false
                guard let version, let current = Self.currentVersion,
                      current.compare(version, options: .numeric) == .orderedAscending else { return }
                latestVersion = version
            }
        }
    }

    /// The version `releases/latest` redirects to, or nil when it can't be found (offline…).
    private static func fetchLatestVersion() async -> String? {
        var request = URLRequest(url: latestReleaseUrl)
        request.httpMethod = "HEAD"
        guard let (_, response) = try? await URLSession.shared.data(for: request),
              let latestReleaseUrlString = response.url?.absoluteString else { return nil }
        return extractVersion(from: latestReleaseUrlString)
    }

    static func extractVersion(from url: String) -> String? {
        guard let regex = try? NSRegularExpression(pattern: "/tag/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)"),
              let match = regex.firstMatch(in: url, range: NSRange(location: 0, length: url.utf16.count)),
              let range = Range(match.range(at: 1), in: url) else {
            return nil
        }
        return String(url[range])
    }
}

struct UpdateButton: View {
    @ObservedObject private var checker = UpdateChecker.shared
    @Environment(\.openURL) private var openURL

    private static var isDebug: Bool {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }

    var body: some View {
        if let currentVersion = UpdateChecker.currentVersion {
            HStack {
                if let latestVersion = checker.latestVersion {
                    HStack {
                        Text("v\(currentVersion) (v\(latestVersion) is available)")
                        // The release page of the new version, with what changed in it.
                        Button("Update", action: {
                            if let url = UpdateChecker.releaseUrl(for: latestVersion) { openURL(url) }
                        })
                        .buttonStyle(.bordered)
                    }
                    .help("XDeck Multi \(latestVersion) is available — see what's new")
                } else {
                    Button("v\(currentVersion)" + (Self.isDebug ? " (dev)" : ""), action: {
                        if let url = UpdateChecker.releaseUrl(for: currentVersion) { openURL(url) }
                    }).buttonStyle(.plain)
                }
            }
            .onHover { inside in
                if inside {
                    NSCursor.pointingHand.push()
                } else {
                    NSCursor.pop()
                }
            }
            .onAppear {
                checker.start()
            }
        } else {
            EmptyView()
        }
    }
}

#Preview {
    UpdateButton().frame(maxWidth: .infinity)
}
